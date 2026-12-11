/** Métricas de audiencia. */
import type { Platform } from "@cms/contracts";
import type { Pool } from "pg";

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
