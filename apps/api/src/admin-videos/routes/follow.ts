/** Cola de revisión y seguimiento del progreso. */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { ollamaErrorKind } from "@cms/ai";
import { getSetting, listReviewQueue } from "@cms/database";
import { cachedAverages, computeProgress, phaseViews } from "../../progress.js";

export function registerFollowRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: object
) {
  app.get("/v1/admin/queue", async () => listReviewQueue(pool));
  // Seguimiento de UNA publicación en una sola petición (antes: cola + noticia + …) con su progreso estimado.
  const averages = cachedAverages(async () => {
    const s = await pool.query(
      `SELECT COALESCE(avg(extract(epoch FROM (r.created_at - a.received_at))), 45)::float AS s
       FROM (SELECT article_id, created_at FROM editorial_reviews ORDER BY created_at DESC LIMIT 20) r JOIN articles a ON a.id=r.article_id
       WHERE r.created_at - a.received_at < interval '10 minutes'`
    );
    const r = await pool.query(
      "SELECT COALESCE(avg(render_ms), 90000)::float AS r FROM (SELECT render_ms FROM render_jobs WHERE render_ms IS NOT NULL ORDER BY created_at DESC LIMIT 20) x"
    );
    return { avgScriptSec: Math.max(10, s.rows[0].s), avgRenderSec: Math.max(10, r.rows[0].r / 1000) };
  });
  app.get<{ Params: { id: string } }>("/v1/admin/follow/:id", async (req, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))
      return reply.code(400).send({ error: "invalid_id" });
    const a = await pool.query<{ id: string; status: string; title: string; error: string | null; status_at: string }>(
      "SELECT id, status, title, error, status_at FROM articles WHERE id=$1",
      [req.params.id]
    );
    const row = a.rows[0];
    if (!row) return reply.code(404).send({ error: "not_found" });
    const q = await listReviewQueue(pool);
    return {
      fs: {
        id: row.id,
        status: row.status,
        title: row.title,
        error: row.error,
        errorKind: ollamaErrorKind(row.error) ?? null
      },
      q: {
        ...q,
        items: q.items.filter((x: { id: string }) => x.id === row.id),
        processing: q.processing.filter((x: { id: string }) => x.id === row.id)
      },
      progress: await (async () => {
        const av = await averages();
        const base = computeProgress({ status: row.status, error: row.error, statusAt: row.status_at, ...av });
        if (row.status !== "APPROVED" && row.status !== "RENDERING") return base;
        // las dos cargas: voz y vídeo (el worker las registra en system_settings)
        const [raw, avg] = await Promise.all([
          getSetting<{ voice?: unknown; video?: unknown }>(pool, `phase:${row.id}`).catch(() => undefined),
          getSetting<{ voiceMs?: number; videoMs?: number }>(pool, "phase_avg").catch(() => undefined)
        ]);
        return { ...base, phases: phaseViews(raw as never, avg, av.avgRenderSec * 1000) };
      })()
    };
  });
  return {};
}
