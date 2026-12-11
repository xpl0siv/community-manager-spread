/** Publicaciones: trabajos, reclamación atómica, estados y reconciliación. */
import type { Platform, PublicationStatus } from "@cms/contracts";
import type { Pool } from "pg";
import { audit, enqueue, withTx } from "./core.js";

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
