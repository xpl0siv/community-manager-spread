import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { latestMetrics } from "@cms/database";
import {
  aggregateRetention,
  analyzeRetention,
  powerLaw,
  type RetentionReport,
  type VideoTimeline
} from "@cms/renderer";

const num = (v: string | number | null) => (v === null || v === undefined ? undefined : Number(v));

/**
 * Retención real (solo lectura): la última medición de cada publicación, su curva cruzada con las escenas del vídeo y las conclusiones
 * agregadas. Lo recoge el worker cada METRICS_INTERVAL_MIN minutos con los permisos de lectura de estadísticas de cada cuenta.
 */
export async function retention(pool: Pool, days = 30) {
  const rows = await latestMetrics(pool, Math.min(90, Math.max(1, Math.floor(days))));
  const reports: RetentionReport[] = [];
  const items = rows.map((r) => {
    const tl = r.timeline as VideoTimeline | null;
    const dur = (r.duration_ms ?? 0) / 1000;
    const report = r.retention && tl?.scenes?.length && dur > 0 ? analyzeRetention(r.retention, dur, tl) : undefined;
    if (report) reports.push(report);
    return {
      publicationId: r.publication_id,
      platform: r.platform,
      account: r.account_label,
      title: r.title,
      url: r.remote_url,
      publishedAt: r.published_at,
      fetchedAt: r.fetched_at,
      views: num(r.views),
      avgViewSec: r.avg_view_sec ?? undefined,
      durationSec: dur || undefined,
      likes: num(r.likes),
      comments: num(r.comments),
      shares: num(r.shares),
      saves: num(r.saves),
      reach: num(r.reach),
      unavailable: r.unavailable,
      error: r.error ?? undefined,
      curve: r.retention ?? undefined,
      report
    };
  });
  return {
    days,
    items,
    insights: aggregateRetention(reports),
    powerLaw: powerLaw(items.map((i) => ({ title: i.title, platform: i.platform, views: i.views, shares: i.shares })))
  };
}

export function registerAdminRetention(app: FastifyInstance, pool: Pool) {
  app.get<{ Querystring: { days?: string } }>("/v1/admin/retention", async (req) =>
    retention(pool, Number(req.query.days) || 30)
  );
}
