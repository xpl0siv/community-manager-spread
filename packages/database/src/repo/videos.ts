/** Vídeos: render, aprobación, edición, regeneración y listados. */
import type { ArticleStatus, EditorialAnalysis, Platform, PublicationStatus } from "@cms/contracts";
import { idempotencyKey } from "@cms/domain";
import type { Pool } from "pg";
import type { ArticleRow } from "./articles.js";
import { audit, enqueue, withTx } from "./core.js";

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
