import type {
  EditorialAnalysis,
  EditorialMode,
  IncomingArticle,
  Platform,
  PublicationStatus,
  ArticleStatus
} from "@cms/contracts";
import { idempotencyKey } from "@cms/domain";
import pg from "pg";
import type { Pool, PoolClient } from "pg";

export type Db = Pool;
export const { Pool: PgPool } = pg;

export function createPool(url: string): Pool {
  return new PgPool({ connectionString: url, max: 10 });
}

export async function withTx<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

async function enqueue(c: PoolClient, queue: string, payload: object): Promise<void> {
  await c.query("INSERT INTO outbox (queue, payload) VALUES ($1, $2)", [queue, JSON.stringify(payload)]);
}

async function audit(
  c: PoolClient,
  actor: string,
  action: string,
  target: string,
  correlationId?: string,
  detail?: object
) {
  await c.query("INSERT INTO audit_logs (actor, action, target, correlation_id, detail) VALUES ($1,$2,$3,$4,$5)", [
    actor,
    action,
    target,
    correlationId ?? null,
    detail ? JSON.stringify(detail) : null
  ]);
}

export interface ArticleRow {
  id: string;
  correlation_id: string;
  url: string;
  title: string;
  content: string;
  language: string | null;
  status: ArticleStatus;
  error: string | null;
}

export async function receiveArticle(
  pool: Pool,
  a: IncomingArticle
): Promise<{ id: string; correlationId: string; created: boolean }> {
  return withTx(pool, async (c) => {
    const s = await c.query<{ id: string }>(
      "INSERT INTO sources (name, kind, slug) VALUES ($1,'rss',$1) ON CONFLICT (slug) DO UPDATE SET name = sources.name RETURNING id",
      [a.sourceId]
    );
    const sourceId = s.rows[0]!.id;
    const ins = await c.query<{ id: string; correlation_id: string }>(
      `INSERT INTO articles (source_id, external_id, url, title, content, language)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (source_id, external_id) DO NOTHING RETURNING id, correlation_id`,
      [sourceId, a.externalId, a.url, a.title, a.content, a.language ?? null]
    );
    if (ins.rows[0]) {
      const r = ins.rows[0];
      await c.query("INSERT INTO article_sources (article_id, url) VALUES ($1,$2)", [r.id, a.url]);
      await enqueue(c, "editorial", { articleId: r.id, correlationId: r.correlation_id });
      await audit(c, "api", "article.received", r.id, r.correlation_id, { source: a.sourceId });
      return { id: r.id, correlationId: r.correlation_id, created: true };
    }
    const ex = await c.query<{ id: string; correlation_id: string }>(
      "SELECT id, correlation_id FROM articles WHERE source_id=$1 AND external_id=$2",
      [sourceId, a.externalId]
    );
    return { id: ex.rows[0]!.id, correlationId: ex.rows[0]!.correlation_id, created: false };
  });
}

export async function getArticle(pool: Pool, id: string): Promise<ArticleRow | undefined> {
  return (
    await pool.query<ArticleRow>(
      "SELECT id, correlation_id, url, title, content, language, status, error FROM articles WHERE id=$1",
      [id]
    )
  ).rows[0];
}

/** Transición atómica: devuelve true solo si el artículo estaba en `from`. */
export async function claimArticle(
  pool: Pool,
  id: string,
  from: ArticleStatus | ArticleStatus[],
  to: ArticleStatus
): Promise<boolean> {
  const r = await pool.query("UPDATE articles SET status=$3, error=NULL WHERE id=$1 AND status = ANY($2)", [
    id,
    Array.isArray(from) ? from : [from],
    to
  ]);
  return r.rowCount === 1;
}

export interface RenderInput {
  title: string;
  script: string;
  language: string | null;
  url: string;
  analysis: unknown;
  /** Texto de la noticia (de ahí sale la unidad de las cifras: €, puntos…). */
  content: string | null;
  /** Voz elegida en la revisión del guion («elvira»/«alvaro»/«duo» = las dos intercaladas); null si no se eligió. */
  voice: string | null;
}

export async function getRenderInput(pool: Pool, articleId: string): Promise<RenderInput | undefined> {
  const r = await pool.query(
    `SELECT COALESCE(e.analysis->>'title', a.title) AS title, s.body AS script, COALESCE(e.analysis->>'language', a.language) AS language,
            a.url, e.analysis, s.voice, a.content
     FROM articles a JOIN scripts s ON s.article_id=a.id
     LEFT JOIN LATERAL (SELECT analysis FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
     WHERE a.id=$1`,
    [articleId]
  );
  return r.rows[0];
}

/**
 * Añade a la última revisión editorial del artículo motivos de revisión (`reasons`, bloqueantes: piden revisión humana) y notas
 * informativas (`notes`). Sin duplicados. Se ven en «Revisión» y en el editor de vídeos.
 */
export async function addReviewFlags(
  pool: Pool,
  articleId: string,
  flags: { reasons?: string[]; notes?: string[] }
): Promise<void> {
  const reasons = flags.reasons ?? [];
  const notes = flags.notes ?? [];
  if (!reasons.length && !notes.length) return;
  await pool.query(
    `UPDATE editorial_reviews e
        SET analysis = jsonb_set(
              jsonb_set(
                e.analysis || CASE WHEN $4 THEN '{"needsHumanReview": true}'::jsonb ELSE '{}'::jsonb END,
                '{reviewReasons}',
                (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb)
                   FROM jsonb_array_elements_text(COALESCE(e.analysis->'reviewReasons', '[]'::jsonb) || to_jsonb($2::text[])) AS x)
              ),
              '{notes}',
              (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb)
                 FROM jsonb_array_elements_text(COALESCE(e.analysis->'notes', '[]'::jsonb) || to_jsonb($3::text[])) AS x)
            ),
            needs_human_review = e.needs_human_review OR $4
      WHERE e.id = (SELECT id FROM editorial_reviews WHERE article_id = $1 ORDER BY created_at DESC LIMIT 1)`,
    [articleId, reasons, notes, reasons.length > 0]
  );
}

export async function setArticleStatus(pool: Pool, id: string, status: ArticleStatus, error?: string): Promise<void> {
  await pool.query("UPDATE articles SET status=$2, error=$3 WHERE id=$1", [id, status, error ?? null]);
}

/** Vuelve a lanzar el guion de una noticia que falló (p. ej. porque Ollama estaba apagado). false si no está en un estado reintentable. */
export async function retryEditorial(pool: Pool, id: string, actor: string): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query<{ correlation_id: string }>(
      `UPDATE articles SET status='RECEIVED', error=NULL WHERE id=$1 AND (status='FAILED' OR (status='RECEIVED' AND error IS NOT NULL))
       RETURNING correlation_id`,
      [id]
    );
    if (!r.rows[0]) return false;
    await enqueue(c, "editorial", { articleId: id, correlationId: r.rows[0].correlation_id });
    await audit(c, actor, "article.retry_editorial", id, r.rows[0].correlation_id);
    return true;
  });
}

/**
 * Guion NUEVO para un vídeo ya montado (p. ej. reescrito desde Telegram): se sustituye el texto base y se vuelve a ANALIZAR desde cero
 * (cifras, escenas y lugar salen del guion nuevo: nada del anterior puede quedarse en pantalla) y después se monta. Mismas condiciones que
 * regenerar: no si ya se publicó o se está publicando.
 */
export async function replaceContentAndReanalyze(
  pool: Pool,
  articleId: string,
  content: string,
  by: string,
  /** Título nuevo (opcional): si la persona lo pidió al pedir el cambio. */
  title?: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  return withTx(pool, async (c) => {
    const a = await c.query<{ status: ArticleStatus; correlation_id: string }>(
      "SELECT status, correlation_id FROM articles WHERE id=$1 FOR UPDATE",
      [articleId]
    );
    const row = a.rows[0];
    if (!row) return { ok: false as const, reason: "not_found" };
    if (!["AWAITING_VIDEO_REVIEW", "REJECTED", "FAILED"].includes(row.status))
      return { ok: false as const, reason: `status_${row.status}` };
    const busy = await c.query(
      `SELECT 1 FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id
       WHERE m.article_id=$1 AND j.status IN ('PUBLISHED','PROCESSING','UNKNOWN') LIMIT 1`,
      [articleId]
    );
    if (busy.rows[0]) return { ok: false as const, reason: "already_published" };
    await c.query(
      `UPDATE publication_jobs SET status='PENDING', updated_at=now()
       WHERE status='CANCELLED' AND media_asset_id IN (SELECT id FROM media_assets WHERE article_id=$1)`,
      [articleId]
    );
    await c.query(
      "UPDATE articles SET content=$2, title=COALESCE($3, title), status='RECEIVED', error=NULL WHERE id=$1",
      [articleId, content, title ?? null]
    );
    await enqueue(c, "editorial", { articleId, correlationId: row.correlation_id });
    await audit(c, by, "article.script_replaced", articleId, row.correlation_id, { from: row.status });
    return { ok: true as const };
  });
}

export async function listAwaitingReview(pool: Pool) {
  return (
    await pool.query(
      `SELECT a.id, a.title, a.url, r.analysis, r.needs_human_review, s.voice
     FROM articles a JOIN LATERAL (SELECT * FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) r ON true
     LEFT JOIN scripts s ON s.article_id=a.id
     WHERE a.status='AWAITING_REVIEW' ORDER BY a.received_at`
    )
  ).rows;
}

/** Guarda el análisis y decide el siguiente estado según el modo editorial. */
export async function saveAnalysis(
  pool: Pool,
  article: ArticleRow,
  model: string,
  analysis: EditorialAnalysis,
  mode: EditorialMode
): Promise<ArticleStatus> {
  return withTx(pool, async (c) => {
    const auto = mode === "fully_automatic" || (mode === "review_flagged" && !analysis.needsHumanReview);
    const next: ArticleStatus = auto ? "APPROVED" : "AWAITING_REVIEW";
    await c.query(
      `INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review, decision, decided_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        article.id,
        model,
        JSON.stringify(analysis),
        analysis.needsHumanReview,
        auto ? "approve" : null,
        auto ? `system:${mode}` : null
      ]
    );
    await c.query(
      "INSERT INTO scripts (article_id, body) VALUES ($1,$2) ON CONFLICT (article_id) DO UPDATE SET body=EXCLUDED.body",
      [article.id, analysis.script]
    );
    await c.query("UPDATE articles SET status=$2, error=NULL WHERE id=$1", [article.id, next]);
    if (next === "APPROVED")
      await enqueue(c, "render", { articleId: article.id, correlationId: article.correlation_id });
    await audit(c, "worker", "article.analyzed", article.id, article.correlation_id, {
      model,
      next,
      flagged: analysis.needsHumanReview
    });
    return next;
  });
}

export async function decideReview(
  pool: Pool,
  articleId: string,
  decision: "approve" | "reject",
  by: string,
  voice?: "elvira" | "alvaro" | "duo" | null
): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query<{ correlation_id: string }>(
      "UPDATE articles SET status=$2 WHERE id=$1 AND status='AWAITING_REVIEW' RETURNING correlation_id",
      [articleId, decision === "approve" ? "APPROVED" : "REJECTED"]
    );
    if (!r.rows[0]) return false;
    await c.query(
      `UPDATE editorial_reviews SET decision=$2, decided_by=$3
       WHERE id = (SELECT id FROM editorial_reviews WHERE article_id=$1 ORDER BY created_at DESC LIMIT 1)`,
      [articleId, decision, by]
    );
    // la voz elegida en la revisión queda guardada con el guion: el render (TTS) la usa
    if (decision === "approve" && voice)
      await c.query("UPDATE scripts SET voice=$2 WHERE article_id=$1", [articleId, voice]);
    if (decision === "approve") await enqueue(c, "render", { articleId, correlationId: r.rows[0].correlation_id });
    await audit(c, by, `review.${decision}`, articleId, r.rows[0].correlation_id, { voice: voice ?? null });
    return true;
  });
}

export interface AssetInput {
  kind: "audio" | "video";
  path: string;
  sha256: string;
  durationMs: number;
  /** Escenas, clips y subtítulos del vídeo (para cruzarlos con la curva de retención real de cada red). */
  timeline?: unknown;
}
export interface VisualRecord {
  query: string;
  provider?: string;
  sourceUrl: string;
  landingUrl?: string;
  license: string;
  licenseVersion?: string;
  creator?: string;
}
export interface RenderMeta {
  template: string;
  templateVersion: string;
  visuals: VisualRecord[];
  requireVideoApproval: boolean;
}

/**
 * Registra los medios y las imágenes usadas, y crea (de forma idempotente) un trabajo por cuenta habilitada.
 * Con `requireVideoApproval` el artículo queda en AWAITING_VIDEO_REVIEW y NO se encola ninguna publicación.
 */
export async function saveRender(
  pool: Pool,
  article: ArticleRow,
  assets: AssetInput[],
  renderMs: number,
  meta: RenderMeta
): Promise<string[]> {
  return withTx(pool, async (c) => {
    let videoId = "";
    for (const a of assets) {
      const r = await c.query<{ id: string }>(
        `INSERT INTO media_assets (article_id, kind, path, sha256, duration_ms, validated, timeline) VALUES ($1,$2,$3,$4,$5,true,$6)
         ON CONFLICT (article_id, kind) DO UPDATE SET path=EXCLUDED.path, sha256=EXCLUDED.sha256, duration_ms=EXCLUDED.duration_ms, validated=true,
           timeline=EXCLUDED.timeline
         RETURNING id`,
        [
          article.id,
          a.kind,
          a.path,
          a.sha256,
          a.durationMs,
          a.timeline === undefined ? null : JSON.stringify(a.timeline)
        ]
      );
      if (a.kind === "video") videoId = r.rows[0]!.id;
    }
    await c.query(
      "INSERT INTO render_jobs (script_id, status, render_ms) SELECT id,'DONE',$2 FROM scripts WHERE article_id=$1",
      [article.id, renderMs]
    );
    await c.query("UPDATE scripts SET template=$2, template_version=$3 WHERE article_id=$1", [
      article.id,
      meta.template,
      meta.templateVersion
    ]);
    await c.query("DELETE FROM article_visuals WHERE article_id=$1", [article.id]);
    for (const [pos, v] of meta.visuals.entries()) {
      await c.query(
        `INSERT INTO article_visuals (article_id, query, provider, source_url, landing_url, license, license_version, creator, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          article.id,
          v.query,
          v.provider ?? null,
          v.sourceUrl,
          v.landingUrl ?? null,
          v.license,
          v.licenseVersion ?? null,
          v.creator ?? null,
          pos
        ]
      );
    }
    await c.query("UPDATE articles SET status=$2, error=NULL WHERE id=$1", [
      article.id,
      meta.requireVideoApproval ? "AWAITING_VIDEO_REVIEW" : "RENDERED"
    ]);
    const accounts = await c.query<{ id: string; platform: Platform }>(
      "SELECT id, platform FROM social_accounts WHERE enabled"
    );
    const jobIds: string[] = [];
    for (const acc of accounts.rows) {
      const key = idempotencyKey(videoId, acc.platform, acc.id);
      const j = await c.query<{ id: string }>(
        `INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key) VALUES ($1,$2,$3)
         ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
        [videoId, acc.id, key]
      );
      if (j.rows[0]) {
        jobIds.push(j.rows[0].id);
        if (!meta.requireVideoApproval)
          await enqueue(c, "publish", { jobId: j.rows[0].id, correlationId: article.correlation_id });
      }
    }
    await audit(c, "worker", "article.rendered", article.id, article.correlation_id, {
      renderMs,
      jobs: jobIds.length,
      visuals: meta.visuals.length,
      awaitingVideoReview: meta.requireVideoApproval
    });
    return jobIds;
  });
}

export async function listAwaitingVideo(pool: Pool) {
  return (
    await pool.query(
      `SELECT a.id, a.title, a.url, m.path AS video_path, r.needs_human_review,
            COALESCE((SELECT json_agg(json_build_object('license', v.license, 'creator', v.creator, 'landing_url', v.landing_url)) FROM article_visuals v WHERE v.article_id=a.id), '[]'::json) AS visuals
     FROM articles a JOIN media_assets m ON m.article_id=a.id AND m.kind='video'
     LEFT JOIN LATERAL (SELECT needs_human_review FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) r ON true
     WHERE a.status='AWAITING_VIDEO_REVIEW' ORDER BY a.received_at`
    )
  ).rows;
}

/** Aprobar el vídeo encola las publicaciones pendientes; rechazarlo las cancela. */
/** `accountIds` (solo al aprobar): publicar únicamente en esas cuentas; el resto de envíos pendientes se cancelan. Sin él, se publica en todas. */
export async function decideVideo(
  pool: Pool,
  articleId: string,
  decision: "approve" | "reject",
  by: string,
  accountIds?: string[],
  /** Ajustes por cuenta (hoy solo TikTok) elegidos a mano al aprobar: se guardan con el envío (`publication_jobs.options`). */
  optionsByAccount: Record<string, object> = {}
): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query<{ correlation_id: string }>(
      "UPDATE articles SET status=$2 WHERE id=$1 AND status='AWAITING_VIDEO_REVIEW' RETURNING correlation_id",
      [articleId, decision === "approve" ? "RENDERED" : "REJECTED"]
    );
    if (!r.rows[0]) return false;
    if (decision === "approve" && accountIds?.length) {
      // cuentas conectadas o activadas DESPUÉS del render no tienen envío todavía: se crea ahora (idempotente)
      const vid = await c.query<{ id: string }>("SELECT id FROM media_assets WHERE article_id=$1 AND kind='video'", [
        articleId
      ]);
      if (vid.rows[0])
        for (const id of accountIds) {
          const acc = await c.query<{ platform: Platform }>(
            "SELECT platform FROM social_accounts WHERE id=$1 AND enabled",
            [id]
          );
          if (acc.rows[0])
            await c.query(
              "INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key) VALUES ($1,$2,$3) ON CONFLICT (idempotency_key) DO NOTHING",
              [vid.rows[0].id, id, idempotencyKey(vid.rows[0].id, acc.rows[0].platform, id)]
            );
        }
    }
    const jobs = await c.query<{ id: string; account_id: string }>(
      `SELECT j.id, j.account_id FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id
       WHERE m.article_id=$1 AND m.kind='video' AND j.status='PENDING' FOR UPDATE OF j`,
      [articleId]
    );
    let sent = 0;
    for (const j of jobs.rows) {
      if (decision === "approve" && (!accountIds || accountIds.includes(j.account_id))) {
        const o = optionsByAccount[j.account_id];
        if (o) await c.query("UPDATE publication_jobs SET options=$2 WHERE id=$1", [j.id, JSON.stringify(o)]);
        await enqueue(c, "publish", { jobId: j.id, correlationId: r.rows[0].correlation_id });
        sent++;
      } else await c.query("UPDATE publication_jobs SET status='CANCELLED', updated_at=now() WHERE id=$1", [j.id]);
    }
    await audit(c, by, `video.${decision}`, articleId, r.rows[0].correlation_id, {
      jobs: jobs.rows.length,
      published_to: decision === "approve" ? sent : 0,
      chosen: accountIds ? accountIds.length : "all"
    });
    return true;
  });
}

export interface PublishNowResult {
  queued: string[];
  skipped: {
    accountId: string;
    reason: "already_published" | "in_progress" | "account_disabled" | "unknown_account";
  }[];
}

/**
 * Publica un vídeo YA aprobado (RENDERED) en las cuentas elegidas, aunque se hayan conectado o activado después del render
 * (en ese caso no tenían envío). Idempotente: no duplica lo ya publicado o en curso; reactiva envíos cancelados o fallidos.
 * Devuelve `undefined` si el artículo no está en un estado publicable.
 */
export async function publishVideoNow(
  pool: Pool,
  articleId: string,
  accountIds: string[],
  by: string,
  /** Ajustes por cuenta (accountId → opciones de la plataforma); se guardan con el trabajo para que el worker los use. */
  optionsByAccount: Record<string, Record<string, unknown>> = {}
): Promise<PublishNowResult | { error: string }> {
  return withTx(pool, async (c) => {
    const a = await c.query<{ status: ArticleStatus; correlation_id: string }>(
      "SELECT status, correlation_id FROM articles WHERE id=$1 FOR UPDATE",
      [articleId]
    );
    if (!a.rows[0]) return { error: "not_found" };
    if (a.rows[0].status !== "RENDERED") return { error: `status_${a.rows[0].status}` };
    const m = await c.query<{ id: string }>("SELECT id FROM media_assets WHERE article_id=$1 AND kind='video'", [
      articleId
    ]);
    if (!m.rows[0]) return { error: "no_video" };
    const videoId = m.rows[0].id,
      corr = a.rows[0].correlation_id;
    const res: PublishNowResult = { queued: [], skipped: [] };
    for (const accountId of [...new Set(accountIds)]) {
      const acc = await c.query<{ platform: Platform; enabled: boolean }>(
        "SELECT platform, enabled FROM social_accounts WHERE id=$1",
        [accountId]
      );
      if (!acc.rows[0]) {
        res.skipped.push({ accountId, reason: "unknown_account" });
        continue;
      }
      if (!acc.rows[0].enabled) {
        res.skipped.push({ accountId, reason: "account_disabled" });
        continue;
      }
      const key = idempotencyKey(videoId, acc.rows[0].platform, accountId);
      const opts = optionsByAccount[accountId] ? JSON.stringify(optionsByAccount[accountId]) : null;
      const ins = await c.query<{ id: string }>(
        `INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key, options) VALUES ($1,$2,$3,$4) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
        [videoId, accountId, key, opts]
      );
      let jobId = ins.rows[0]?.id;
      if (!jobId) {
        const ex = await c.query<{ id: string; status: PublicationStatus }>(
          "SELECT id, status FROM publication_jobs WHERE idempotency_key=$1 FOR UPDATE",
          [key]
        );
        const j = ex.rows[0]!;
        if (j.status === "PUBLISHED") {
          res.skipped.push({ accountId, reason: "already_published" });
          continue;
        }
        if (j.status === "PROCESSING" || j.status === "UNKNOWN") {
          res.skipped.push({ accountId, reason: "in_progress" });
          continue;
        }
        // PENDING (sin encolar tras el render), CANCELLED o FAILED: se reactiva
        await c.query(
          "UPDATE publication_jobs SET status='PENDING', last_error=NULL, options=COALESCE($2::jsonb, options), updated_at=now() WHERE id=$1",
          [j.id, opts]
        );
        jobId = j.id;
      }
      await enqueue(c, "publish", { jobId, correlationId: corr });
      res.queued.push(accountId);
    }
    await audit(c, by, "video.publish_now", articleId, corr, {
      queued: res.queued.length,
      skipped: res.skipped.length
    });
    return res;
  });
}

export interface PublicationJobRow {
  id: string;
  status: PublicationStatus;
  attempts: number;
  idempotency_key: string;
  media_path: string;
  article_id: string;
  article_title: string;
  correlation_id: string;
  platform: Platform;
  account_id: string;
  config: Record<string, unknown>;
  credentials_encrypted: Buffer;
  description: string;
  hashtags: string[];
  source_url: string;
  remote_hint: string | null;
  account_label: string;
  account_enabled: boolean;
  /** miniatura elegida en el panel (JPEG), si la hay */ thumbnail_path: string | null;
  /** ajustes de publicación elegidos en el panel para esta cuenta (TikTok…), si los hay */ options: Record<
    string,
    unknown
  > | null;
}

export async function loadPublicationJob(pool: Pool, id: string): Promise<PublicationJobRow | undefined> {
  const r = await pool.query(
    `SELECT j.id, j.status, j.attempts, j.idempotency_key, m.path AS media_path, a.id AS article_id, a.title AS article_title,
            a.correlation_id, a.url AS source_url, s.platform, s.id AS account_id, s.label AS account_label, s.enabled AS account_enabled, s.config, s.credentials_encrypted, j.remote_hint, j.options,
            COALESCE(r.analysis->>'description','') AS description,
            (SELECT t.path FROM media_assets t WHERE t.article_id=a.id AND t.kind='thumbnail') AS thumbnail_path,
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(r.analysis->'hashtags')), '{}') AS hashtags
     FROM publication_jobs j
     JOIN media_assets m ON m.id=j.media_asset_id JOIN articles a ON a.id=m.article_id
     JOIN social_accounts s ON s.id=j.account_id
     LEFT JOIN LATERAL (SELECT analysis FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) r ON true
     WHERE j.id=$1`,
    [id]
  );
  return r.rows[0];
}

/** PENDING -> PROCESSING de forma atómica. */
export async function claimPublication(pool: Pool, id: string): Promise<boolean> {
  const r = await pool.query(
    "UPDATE publication_jobs SET status='PROCESSING', attempts=attempts+1, updated_at=now() WHERE id=$1 AND status='PENDING'",
    [id]
  );
  return r.rowCount === 1;
}

export async function setPublicationStatus(
  pool: Pool,
  id: string,
  from: PublicationStatus[],
  to: PublicationStatus,
  error?: string,
  hint?: string
): Promise<boolean> {
  const r = await pool.query(
    "UPDATE publication_jobs SET status=$3, last_error=$4, remote_hint=COALESCE($5, remote_hint), updated_at=now() WHERE id=$1 AND status = ANY($2)",
    [id, from, to, error ?? null, hint ?? null]
  );
  return r.rowCount === 1;
}

export async function completePublication(
  pool: Pool,
  id: string,
  remoteId: string,
  remoteUrl?: string,
  correlationId?: string
): Promise<void> {
  await withTx(pool, async (c) => {
    await c.query("UPDATE publication_jobs SET status='PUBLISHED', last_error=NULL, updated_at=now() WHERE id=$1", [
      id
    ]);
    await c.query(
      "INSERT INTO publications (job_id, remote_id, remote_url, published_at) VALUES ($1,$2,$3,now()) ON CONFLICT (job_id) DO NOTHING",
      [id, remoteId, remoteUrl ?? null]
    );
    await audit(c, "worker", "publication.published", id, correlationId, { remoteId });
  });
}

/** Pide reconciliar un UNKNOWN con su pista guardada (la comprobación la hace el worker). */
export async function requestReconcile(pool: Pool, id: string): Promise<"queued" | "not_unknown" | "no_hint"> {
  return withTx(pool, async (c) => {
    const r = await c.query<{ remote_hint: string | null }>(
      "SELECT remote_hint FROM publication_jobs WHERE id=$1 AND status='UNKNOWN' FOR UPDATE",
      [id]
    );
    if (!r.rows[0]) return "not_unknown";
    if (!r.rows[0].remote_hint) return "no_hint";
    await enqueue(c, "publish", { jobId: id, reconcile: true });
    await audit(c, "operator", "publication.reconcile_requested", id);
    return "queued";
  });
}

/** Reintento manual de un trabajo FAILED (nunca de UNKNOWN). */
export async function requeueFailedPublication(pool: Pool, id: string): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query(
      "UPDATE publication_jobs SET status='PENDING', updated_at=now() WHERE id=$1 AND status='FAILED'",
      [id]
    );
    if (r.rowCount !== 1) return false;
    await enqueue(c, "publish", { jobId: id });
    return true;
  });
}

/** Guarda credenciales rotadas (p. ej. un refresh token de un solo uso). Fusiona con las existentes. */
export async function updateAccountCredentials(
  pool: Pool,
  accountId: string,
  merge: (current: Record<string, string>) => Record<string, string>,
  crypt: { decrypt(b: Buffer): string; encrypt(s: string): Buffer }
): Promise<void> {
  await withTx(pool, async (c) => {
    const r = await c.query<{ credentials_encrypted: Buffer }>(
      "SELECT credentials_encrypted FROM social_accounts WHERE id=$1 FOR UPDATE",
      [accountId]
    );
    if (!r.rows[0]) return;
    const next = merge(JSON.parse(crypt.decrypt(r.rows[0].credentials_encrypted)) as Record<string, string>);
    await c.query("UPDATE social_accounts SET credentials_encrypted=$2 WHERE id=$1", [
      accountId,
      crypt.encrypt(JSON.stringify(next))
    ]);
    await audit(c, "worker", "account.credentials_rotated", accountId, undefined, { keys: Object.keys(next) });
  });
}

/** Credenciales cifradas ACTUALES de una cuenta (tras un posible token rotado por otro trabajo). */
export async function loadAccountCredentials(pool: Pool, accountId: string): Promise<Buffer | undefined> {
  return (
    await pool.query<{ credentials_encrypted: Buffer }>(
      "SELECT credentials_encrypted FROM social_accounts WHERE id=$1",
      [accountId]
    )
  ).rows[0]?.credentials_encrypted;
}

/** No se pudo tomar el candado de la cuenta a tiempo: otro trabajo la está usando (reintentable). */
export class AccountBusyError extends Error {
  constructor(accountId: string) {
    super(`La cuenta ${accountId} está ocupada por otro trabajo; se reintentará`);
    this.name = "AccountBusyError";
  }
}

/**
 * Ejecuta `fn` con un candado de Postgres EXCLUSIVO por cuenta (pg_advisory_lock de sesión). Los refresh tokens de un solo uso (X, TikTok…)
 * no pueden renovarse a la vez desde dos trabajos: el segundo usaría un token ya gastado. Quien espera más de `waitMs` recibe AccountBusyError.
 */
export async function withAccountLock<T>(
  pool: Pool,
  accountId: string,
  fn: () => Promise<T>,
  waitMs = 300_000
): Promise<T> {
  const c = await pool.connect();
  let locked = false;
  try {
    await c.query(`SET lock_timeout = ${Math.max(1, Math.floor(waitMs))}`);
    try {
      await c.query("SELECT pg_advisory_lock(hashtextextended('cms:account:' || $1, 0))", [accountId]);
      locked = true;
    } catch (e) {
      if ((e as { code?: string }).code === "55P03") throw new AccountBusyError(accountId);
      throw e;
    }
    return await fn();
  } finally {
    if (locked)
      await c
        .query("SELECT pg_advisory_unlock(hashtextextended('cms:account:' || $1, 0))", [accountId])
        .catch(() => undefined);
    await c.query("RESET lock_timeout").catch(() => undefined);
    c.release();
  }
}

export async function getAccountSecrets(pool: Pool, id: string) {
  return (
    await pool.query<{
      id: string;
      platform: Platform;
      label: string;
      config: Record<string, unknown>;
      credentials_encrypted: Buffer;
    }>("SELECT id, platform, label, config, credentials_encrypted FROM social_accounts WHERE id=$1", [id])
  ).rows[0];
}

export async function setAccountEnabled(pool: Pool, id: string, enabled: boolean): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query("UPDATE social_accounts SET enabled=$2 WHERE id=$1", [id, enabled]);
    if (r.rowCount === 1) await audit(c, "operator", enabled ? "account.enabled" : "account.disabled", id);
    return r.rowCount === 1;
  });
}

export async function listAccounts(pool: Pool) {
  return (await pool.query("SELECT id, platform, label, enabled, config FROM social_accounts ORDER BY created_at"))
    .rows;
}

export async function addAccount(
  pool: Pool,
  a: { platform: Platform; label: string; credentials: Buffer; config: object; enabled: boolean }
): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO social_accounts (platform, label, credentials_encrypted, config, enabled) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (platform, label) DO UPDATE SET credentials_encrypted=EXCLUDED.credentials_encrypted, config=EXCLUDED.config, enabled=EXCLUDED.enabled
     RETURNING id`,
    [a.platform, a.label, a.credentials, JSON.stringify(a.config), a.enabled]
  );
  return r.rows[0]!.id;
}

/** Outbox: envía lote dentro de una transacción con FOR UPDATE SKIP LOCKED (varios dispatchers seguros). */
export async function dispatchOutbox(
  pool: Pool,
  send: (row: { id: string; queue: string; payload: unknown }) => Promise<void>,
  limit = 50
): Promise<number> {
  return withTx(pool, async (c) => {
    const { rows } = await c.query<{ id: string; queue: string; payload: unknown }>(
      "SELECT id, queue, payload FROM outbox WHERE dispatched_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED",
      [limit]
    );
    for (const r of rows) await send(r);
    if (rows.length)
      await c.query("UPDATE outbox SET dispatched_at=now() WHERE id = ANY($1::bigint[])", [rows.map((r) => r.id)]);
    return rows.length;
  });
}

export async function getSetting<T>(pool: Pool, key: string): Promise<T | undefined> {
  return (await pool.query<{ value: T }>("SELECT value FROM system_settings WHERE key=$1", [key])).rows[0]?.value;
}
export async function setSetting(pool: Pool, key: string, value: unknown): Promise<void> {
  await pool.query(
    "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
    [key, JSON.stringify(value)]
  );
}

/**
 * Contexto predeterminado de una cuenta (p. ej. el canal «porquecae»): instrucción fija para el guion y duración objetivo del vídeo.
 * Se guarda en `system_settings` (no en `social_accounts.config`, que se reescribe al reconectar la cuenta). Solo UNA cuenta puede ser la
 * predeterminada: es la que se aplica a los vídeos nuevos.
 */
export interface ChannelContext {
  text: string;
  seconds: number;
  default: boolean;
}
const CTX_PREFIX = "channel_context:";
export async function getChannelContext(pool: Pool, accountId: string): Promise<ChannelContext | undefined> {
  return getSetting<ChannelContext>(pool, `${CTX_PREFIX}${accountId}`);
}
export async function listChannelContexts(pool: Pool): Promise<Record<string, ChannelContext>> {
  const rows = (
    await pool.query<{ key: string; value: ChannelContext }>(
      "SELECT key, value FROM system_settings WHERE key LIKE $1",
      [`${CTX_PREFIX}%`]
    )
  ).rows;
  return Object.fromEntries(rows.map((r) => [r.key.slice(CTX_PREFIX.length), r.value]));
}
/** Guarda (o borra con `null`) el contexto de una cuenta. Si es el predeterminado, quita la marca a las demás. */
export async function setChannelContext(pool: Pool, accountId: string, ctx: ChannelContext | null): Promise<void> {
  await withTx(pool, async (c) => {
    if (!ctx) {
      await c.query("DELETE FROM system_settings WHERE key=$1", [`${CTX_PREFIX}${accountId}`]);
      return;
    }
    if (ctx.default)
      await c.query(
        "UPDATE system_settings SET value = jsonb_set(value, '{default}', 'false'), updated_at=now() WHERE key LIKE $1 AND key <> $2",
        [`${CTX_PREFIX}%`, `${CTX_PREFIX}${accountId}`]
      );
    await c.query(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [`${CTX_PREFIX}${accountId}`, JSON.stringify(ctx)]
    );
  });
}
/** El contexto predeterminado (de la cuenta marcada), si lo hay. */
export async function getDefaultChannelContext(
  pool: Pool
): Promise<(ChannelContext & { accountId: string }) | undefined> {
  const r = (
    await pool.query<{ key: string; value: ChannelContext }>(
      "SELECT key, value FROM system_settings WHERE key LIKE $1 AND value->>'default'='true' ORDER BY updated_at DESC LIMIT 1",
      [`${CTX_PREFIX}%`]
    )
  ).rows[0];
  return r ? { ...r.value, accountId: r.key.slice(CTX_PREFIX.length) } : undefined;
}

/**
 * Contexto elegido para UN vídeo al crearlo: el id de una cuenta con contexto, o «none» (sin contexto). Si no se eligió nada se usa el
 * predeterminado. Se guarda aparte del artículo (en `system_settings`) y lo lee el análisis editorial.
 */
/** Fondos elegidos AL CREAR el vídeo (casillas «sin imágenes de fondo» y «parallax»). Se aplican al análisis; el editor puede cambiarlos. */
export type ArticleVisuals = { images: boolean; parallax: boolean };
/** Lee la elección del cuerpo de una petición; `undefined` si no viene o no es válida (entonces manda la configuración). */
export function parseArticleVisuals(v: unknown): ArticleVisuals | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.images !== "boolean") return undefined;
  return { images: o.images, parallax: o.images && o.parallax === true };
}
export async function setArticleVisuals(pool: Pool, articleId: string, v: ArticleVisuals): Promise<void> {
  await setSetting(pool, `article_visuals:${articleId}`, v);
}
export async function getArticleVisuals(pool: Pool, articleId: string): Promise<ArticleVisuals | undefined> {
  return parseArticleVisuals(await getSetting<unknown>(pool, `article_visuals:${articleId}`));
}
export type ArticleContextChoice = string | "none";
export async function setArticleContext(
  pool: Pool,
  articleId: string,
  choice: ArticleContextChoice | null
): Promise<void> {
  if (choice === null) await pool.query("DELETE FROM system_settings WHERE key=$1", [`article_context:${articleId}`]);
  else await setSetting(pool, `article_context:${articleId}`, choice);
}
/** Contexto que se aplica a un artículo: su elección, o el predeterminado; `undefined` si no hay (o se eligió «none»). */
export async function resolveArticleContext(
  pool: Pool,
  articleId: string
): Promise<(ChannelContext & { accountId: string; label: string; origin: "elegido" | "predeterminado" }) | undefined> {
  const choice = await getSetting<string>(pool, `article_context:${articleId}`);
  if (choice === "none") return undefined;
  const label = async (id: string) =>
    (
      await pool.query<{ label: string; platform: string }>("SELECT label, platform FROM social_accounts WHERE id=$1", [
        id
      ])
    ).rows[0];
  if (choice) {
    const c = await getChannelContext(pool, choice);
    const a = c ? await label(choice) : undefined;
    if (c && a) return { ...c, accountId: choice, label: a.label, origin: "elegido" };
  }
  const d = await getDefaultChannelContext(pool);
  if (!d) return undefined;
  const a = await label(d.accountId);
  return a ? { ...d, label: a.label, origin: "predeterminado" } : undefined;
}

/** Suscripciones a feeds (ids del catálogo) que sondea el workflow de n8n. */
export interface FeedSubscriptions {
  ids: string[];
  maxItems: number;
}
export async function getFeedSubscriptions(pool: Pool): Promise<FeedSubscriptions> {
  const v = await getSetting<Partial<FeedSubscriptions>>(pool, "feed_subscriptions");
  return {
    ids: Array.isArray(v?.ids) ? v!.ids!.filter((x) => typeof x === "string") : [],
    maxItems: Math.min(20, Math.max(1, Number(v?.maxItems ?? 3)))
  };
}
export async function saveFeedSubscriptions(pool: Pool, s: FeedSubscriptions, by = "operator"): Promise<void> {
  await withTx(pool, async (c) => {
    await c.query(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ('feed_subscriptions',$1,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [JSON.stringify(s)]
    );
    await audit(c, by, "feeds.subscriptions_saved", "feed_subscriptions", undefined, {
      count: s.ids.length,
      maxItems: s.maxItems
    });
  });
}

/** Noticias aceptadas en la última hora (para el límite de ingesta). */
export async function articlesLastHour(pool: Pool): Promise<number> {
  return (
    await pool.query<{ n: number }>(
      "SELECT count(*)::int n FROM articles WHERE received_at > now() - interval '1 hour'"
    )
  ).rows[0]!.n;
}

// ---------- edición de un vídeo desde el panel ----------
export interface VideoEditRow {
  id: string;
  status: ArticleStatus;
  error: string | null;
  title: string;
  script: string;
  language: string | null;
  analysis: unknown;
  sourceUrl: string | null;
  hasVideo: boolean;
  durationMs: number | null;
  updatedAt: string | null;
}

/** Datos editables de un vídeo: análisis vigente (el último), guion, estado y si existe el MP4. */
export async function getVideoEditRow(pool: Pool, articleId: string): Promise<VideoEditRow | undefined> {
  const r = await pool.query(
    `SELECT a.id, a.status, a.error, COALESCE(e.analysis->>'title', a.title) AS title, COALESCE(s.body, '') AS script, COALESCE(e.analysis->>'language', a.language) AS language,
            e.analysis, a.url AS "sourceUrl", m.id IS NOT NULL AS "hasVideo", m.duration_ms AS "durationMs", m.created_at AS "updatedAt"
     FROM articles a
     LEFT JOIN scripts s ON s.article_id=a.id
     LEFT JOIN LATERAL (SELECT analysis FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
     LEFT JOIN media_assets m ON m.article_id=a.id AND m.kind='video'
     WHERE a.id=$1`,
    [articleId]
  );
  return r.rows[0];
}

/** Estados en los que se puede editar sin pisar un render en curso. */
const EDITABLE: ArticleStatus[] = ["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"];

/** Guarda el análisis editado (el último de editorial_reviews) y, si cambió, el guion. `changed` se anota en la auditoría. */
export async function saveVideoEdits(
  pool: Pool,
  articleId: string,
  analysis: EditorialAnalysis,
  by: string,
  changed: string[]
): Promise<"ok" | "not_found" | "busy"> {
  return withTx(pool, async (c) => {
    const a = await c.query<{ status: ArticleStatus; correlation_id: string }>(
      "SELECT status, correlation_id FROM articles WHERE id=$1 FOR UPDATE",
      [articleId]
    );
    if (!a.rows[0]) return "not_found";
    if (!EDITABLE.includes(a.rows[0].status)) return "busy";
    const e = await c.query<{ id: string }>(
      "SELECT id FROM editorial_reviews WHERE article_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [articleId]
    );
    if (!e.rows[0]) return "not_found";
    await c.query("UPDATE editorial_reviews SET analysis=$2 WHERE id=$1", [e.rows[0].id, JSON.stringify(analysis)]);
    await c.query(
      "INSERT INTO scripts (article_id, body) VALUES ($1,$2) ON CONFLICT (article_id) DO UPDATE SET body=EXCLUDED.body",
      [articleId, analysis.script]
    );
    await audit(c, by, "video.edit", articleId, a.rows[0].correlation_id, { changed });
    return "ok";
  });
}

/**
 * Manda el vídeo a regenerar con los datos actuales. Solo si no hay publicaciones en marcha ni hechas (no se puede «rehacer» algo ya publicado).
 * Desde REJECTED se reactivan los envíos que se cancelaron al rechazar el vídeo.
 */
export async function requestRegenerate(
  pool: Pool,
  articleId: string,
  by: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  return withTx(pool, async (c) => {
    const a = await c.query<{ status: ArticleStatus; correlation_id: string }>(
      "SELECT status, correlation_id FROM articles WHERE id=$1 FOR UPDATE",
      [articleId]
    );
    const row = a.rows[0];
    if (!row) return { ok: false as const, reason: "not_found" };
    if (row.status !== "AWAITING_VIDEO_REVIEW" && row.status !== "REJECTED")
      return { ok: false as const, reason: `status_${row.status}` };
    const m = await c.query<{ id: string }>("SELECT id FROM media_assets WHERE article_id=$1 AND kind='video'", [
      articleId
    ]);
    if (!m.rows[0]) return { ok: false as const, reason: "no_video" };
    const busy = await c.query(
      "SELECT 1 FROM publication_jobs WHERE media_asset_id=$1 AND status IN ('PUBLISHED','PROCESSING','UNKNOWN') LIMIT 1",
      [m.rows[0].id]
    );
    if (busy.rows[0]) return { ok: false as const, reason: "already_published" };
    if (row.status === "REJECTED")
      await c.query(
        "UPDATE publication_jobs SET status='PENDING', updated_at=now() WHERE media_asset_id=$1 AND status='CANCELLED'",
        [m.rows[0].id]
      );
    await c.query("UPDATE articles SET status='APPROVED', error=NULL WHERE id=$1", [articleId]);
    await enqueue(c, "render", { articleId, correlationId: row.correlation_id });
    await audit(c, by, "video.regenerate", articleId, row.correlation_id, { from: row.status });
    return { ok: true as const };
  });
}

/** Vídeos gestionables desde el panel: con MP4 o pendientes de render. */
export async function listVideos(pool: Pool, limit = 60) {
  return (
    await pool.query(
      `SELECT a.id, a.status, a.error, COALESCE(e.analysis->>'title', a.title) AS title, COALESCE(e.analysis->>'category', 'other') AS category,
            m.duration_ms AS "durationMs", COALESCE(m.created_at, a.received_at) AS "updatedAt"
     FROM articles a
     LEFT JOIN LATERAL (SELECT analysis FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
     LEFT JOIN media_assets m ON m.article_id=a.id AND m.kind='video'
     WHERE m.id IS NOT NULL OR a.status IN ('APPROVED','RENDERING','AWAITING_VIDEO_REVIEW')
     ORDER BY COALESCE(m.created_at, a.received_at) DESC LIMIT $1`,
      [limit]
    )
  ).rows;
}

export async function getVisuals(pool: Pool, articleId: string) {
  return (
    await pool.query(
      'SELECT query, provider, source_url AS "sourceUrl", landing_url AS "landingUrl", license, license_version AS "licenseVersion", creator FROM article_visuals WHERE article_id=$1 ORDER BY position, created_at, id',
      [articleId]
    )
  ).rows;
}

/** Cola de trabajo humano: guiones y vídeos por aprobar (lo más cercano a publicar primero) y lo que se está procesando. */
export async function listReviewQueue(pool: Pool) {
  const items = (
    await pool.query(
      `SELECT a.id, CASE WHEN a.status='AWAITING_VIDEO_REVIEW' THEN 'video' ELSE 'script' END AS kind, a.status,
            COALESCE(e.analysis->>'title', a.title) AS title, COALESCE(e.analysis->>'category','other') AS category, COALESCE(e.needs_human_review,false) AS "needsReview", a.received_at AS since
     FROM articles a LEFT JOIN LATERAL (SELECT analysis, needs_human_review FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
     WHERE a.status IN ('AWAITING_REVIEW','AWAITING_VIDEO_REVIEW')
     ORDER BY (a.status='AWAITING_VIDEO_REVIEW') DESC, a.received_at`
    )
  ).rows;
  const processing = (
    await pool.query(
      `SELECT a.id, a.status, COALESCE(e.analysis->>'title', a.title) AS title FROM articles a
     LEFT JOIN LATERAL (SELECT analysis FROM editorial_reviews WHERE article_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
     WHERE a.status IN ('RECEIVED','ANALYZING','APPROVED','RENDERING') ORDER BY a.received_at LIMIT 30`
    )
  ).rows;
  const accounts = (
    await pool.query("SELECT id, platform, label FROM social_accounts WHERE enabled ORDER BY platform, label")
  ).rows;
  const pubs = (
    await pool.query(
      `SELECT count(*) FILTER (WHERE status='FAILED' AND ack_at IS NULL)::int AS failed, count(*) FILTER (WHERE status='UNKNOWN')::int AS unknown,
              (SELECT count(*)::int FROM articles WHERE status='FAILED' AND ack_at IS NULL) AS "articlesFailed" FROM publication_jobs`
    )
  ).rows[0];
  return { items, processing, accounts, publications: pubs };
}

/** Envíos que se harían al aprobar este vídeo (uno por cuenta activa). */
export async function listVideoTargets(pool: Pool, articleId: string) {
  return (
    await pool.query(
      `SELECT s.id AS "accountId", s.platform, s.label, s.enabled, j.status FROM publication_jobs j
     JOIN media_assets m ON m.id=j.media_asset_id JOIN social_accounts s ON s.id=j.account_id
     WHERE m.article_id=$1 AND m.kind='video' ORDER BY s.platform, s.label`,
      [articleId]
    )
  ).rows;
}

/** Texto de la fuente (para recalcular avisos del guion o pedir su corrección). */
export async function getArticleSource(
  pool: Pool,
  articleId: string
): Promise<{ title: string; content: string; url: string; language: string | null } | undefined> {
  const a = (await pool.query("SELECT title, content, url, language FROM articles WHERE id=$1", [articleId]))
    .rows[0] as { title: string; content: string; url: string; language: string | null } | undefined;
  if (!a) return undefined;
  // el contraste con datos reales también es «fuente» del guion: sus cifras (confirmadas, datos propios, cifra real) no deben salir como «sin respaldo» al editar
  const c = (
    await pool
      .query("SELECT value FROM system_settings WHERE key=$1", [`contrast:${articleId}`])
      .catch(() => ({ rows: [] }))
  ).rows[0]?.value as { block?: unknown } | undefined;
  return typeof c?.block === "string" && !a.content.includes("CONTRASTE DE DATOS")
    ? { ...a, content: `${c.block}\n\n${a.content}` }
    : a;
}

// ---------- métricas de audiencia (retención real) ----------
export interface MetricsDueRow {
  publication_id: string;
  remote_id: string;
  published_at: string;
  platform: Platform;
  config: Record<string, unknown>;
  credentials_encrypted: Buffer;
  account_id: string;
  account_label: string;
}

/** Publicaciones con id remoto de los últimos `maxAgeDays` días cuya última medición tiene más de `minGapHours` horas (o ninguna). */
export async function publicationsDueForMetrics(
  pool: Pool,
  o: { platforms: string[]; maxAgeDays?: number; minGapHours?: number; limit?: number }
): Promise<MetricsDueRow[]> {
  const r = await pool.query<MetricsDueRow>(
    `SELECT p.id AS publication_id, p.remote_id, p.published_at, s.platform, s.config, s.credentials_encrypted, s.id AS account_id,
            s.label AS account_label
     FROM publications p JOIN publication_jobs j ON j.id=p.job_id JOIN social_accounts s ON s.id=j.account_id
     WHERE p.remote_id IS NOT NULL AND p.published_at IS NOT NULL AND s.enabled AND s.platform = ANY($1)
       AND p.published_at > now() - make_interval(days => $2)
       AND NOT EXISTS (SELECT 1 FROM publication_metrics x WHERE x.publication_id=p.id AND x.fetched_at > now() - make_interval(hours => $3))
     ORDER BY p.published_at DESC LIMIT $4`,
    [o.platforms, o.maxAgeDays ?? 30, o.minGapHours ?? 6, o.limit ?? 25]
  );
  return r.rows;
}

export interface MetricsInput {
  views?: number;
  avgViewSec?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  retention?: { at: number; ratio: number }[];
  unavailable?: string[];
}

/** Guarda una medición (o el error de la consulta, para verlo en el panel sin reintentar en bucle). */
export async function saveMetrics(
  pool: Pool,
  publicationId: string,
  m: MetricsInput | { error: string }
): Promise<void> {
  const e = "error" in m ? m.error.slice(0, 300) : null;
  const x = "error" in m ? {} : m;
  await pool.query(
    `INSERT INTO publication_metrics (publication_id, views, avg_view_sec, likes, comments, shares, saves, reach, retention, unavailable, error)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      publicationId,
      x.views ?? null,
      x.avgViewSec ?? null,
      x.likes ?? null,
      x.comments ?? null,
      x.shares ?? null,
      x.saves ?? null,
      x.reach ?? null,
      x.retention?.length ? JSON.stringify(x.retention) : null,
      x.unavailable ?? [],
      e
    ]
  );
}

export interface LatestMetricsRow {
  publication_id: string;
  platform: string;
  account_label: string;
  title: string;
  remote_url: string | null;
  published_at: string;
  fetched_at: string;
  views: string | null;
  avg_view_sec: number | null;
  likes: string | null;
  comments: string | null;
  shares: string | null;
  saves: string | null;
  reach: string | null;
  retention: { at: number; ratio: number }[] | null;
  unavailable: string[];
  error: string | null;
  duration_ms: number | null;
  timeline: unknown;
}

/** Última medición de cada publicación de los últimos `days` días, con la línea de tiempo y la duración del vídeo. */
export async function latestMetrics(pool: Pool, days = 30): Promise<LatestMetricsRow[]> {
  const r = await pool.query<LatestMetricsRow>(
    `SELECT DISTINCT ON (x.publication_id) x.publication_id, s.platform, s.label AS account_label, a.title, p.remote_url, p.published_at,
            x.fetched_at, x.views, x.avg_view_sec, x.likes, x.comments, x.shares, x.saves, x.reach, x.retention, x.unavailable, x.error,
            m.duration_ms, m.timeline
     FROM publication_metrics x JOIN publications p ON p.id=x.publication_id JOIN publication_jobs j ON j.id=p.job_id
     JOIN social_accounts s ON s.id=j.account_id JOIN media_assets m ON m.id=j.media_asset_id JOIN articles a ON a.id=m.article_id
     WHERE p.published_at > now() - make_interval(days => $1)
     ORDER BY x.publication_id, x.fetched_at DESC`,
    [days]
  );
  return r.rows;
}
