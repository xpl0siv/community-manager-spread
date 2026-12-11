/** Noticias: recepción, análisis, revisión y estado. */
import type { ArticleStatus, EditorialAnalysis, EditorialMode, IncomingArticle } from "@cms/contracts";
import type { Pool } from "pg";
import { audit, enqueue, withTx } from "./core.js";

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

/** Noticias aceptadas en la última hora (para el límite de ingesta). */
export async function articlesLastHour(pool: Pool): Promise<number> {
  return (
    await pool.query<{ n: number }>(
      "SELECT count(*)::int n FROM articles WHERE received_at > now() - interval '1 hour'"
    )
  ).rows[0]!.n;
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
