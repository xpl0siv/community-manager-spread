import { timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { IncomingArticle, ReviewDecision } from "@cms/contracts";
import { isPublicAdminPath, registerAdmin } from "./admin.js";
import { decideReview, decideVideo, getArticle, listAwaitingReview, listAwaitingVideo, receiveArticle, requestReconcile, requeueFailedPublication, withTx } from "@cms/database";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildServer(config: Config, pool: Pool) {
  const app = Fastify({ logger: config.APP_ENV === "test" ? false : { serializers: { req: (r: { method: string; url: string }) => ({ method: r.method, url: r.url.split("?")[0] }) } }, bodyLimit: 1_000_000 });

  app.addHook("onRequest", async (req, reply) => {
    if (req.url === "/health" || isPublicAdminPath(req.url.split("?")[0]!)) return;
    const key = req.headers["x-api-key"];
    if (typeof key !== "string" || !safeEqual(key, config.API_KEY)) {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/health", async (_req, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "ok", editorialMode: config.EDITORIAL_MODE };
    } catch {
      return reply.code(503).send({ status: "degraded", reason: "database_unreachable" });
    }
  });

  // n8n envía metadatos de la noticia; nunca binarios de vídeo.
  app.post("/v1/articles", async (req, reply) => {
    const parsed = IncomingArticle.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_article", issues: parsed.error.issues });
    const r = await receiveArticle(pool, parsed.data);
    return reply.code(r.created ? 202 : 200).send({ status: r.created ? "accepted" : "duplicate", id: r.id, correlationId: r.correlationId });
  });

  app.get<{ Params: { id: string } }>("/v1/articles/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const a = await getArticle(pool, req.params.id);
    if (!a) return reply.code(404).send({ error: "not_found" });
    return { id: a.id, status: a.status, title: a.title, url: a.url, error: a.error, correlationId: a.correlation_id };
  });

  app.get("/v1/review", async () => ({ items: await listAwaitingReview(pool) }));

  app.post<{ Params: { id: string } }>("/v1/articles/:id/decision", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const d = ReviewDecision.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "invalid_decision", issues: d.error.issues });
    const ok = await decideReview(pool, req.params.id, d.data.decision, d.data.decidedBy);
    return ok ? { status: d.data.decision === "approve" ? "APPROVED" : "REJECTED" } : reply.code(409).send({ error: "not_awaiting_review" });
  });

  // Aprobación del vídeo final: sin ella, en review_all no se publica nada.
  app.get("/v1/review/videos", async () => ({ items: await listAwaitingVideo(pool) }));

  app.post<{ Params: { id: string } }>("/v1/articles/:id/video-decision", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const d = ReviewDecision.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "invalid_decision", issues: d.error.issues });
    const ok = await decideVideo(pool, req.params.id, d.data.decision, d.data.decidedBy);
    return ok ? { status: d.data.decision === "approve" ? "RENDERED" : "REJECTED" } : reply.code(409).send({ error: "not_awaiting_video_review" });
  });

  app.get("/v1/publications", async () => ({
    items: (await pool.query(
      `SELECT j.id, j.status, j.attempts, j.last_error, s.platform, s.label, p.remote_id, p.remote_url
       FROM publication_jobs j JOIN social_accounts s ON s.id=j.account_id LEFT JOIN publications p ON p.job_id=j.id
       ORDER BY j.updated_at DESC LIMIT 100`)).rows
  }));

  app.post<{ Params: { id: string } }>("/v1/publications/:id/retry", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    return (await requeueFailedPublication(pool, req.params.id)) ? { status: "PENDING" } : reply.code(409).send({ error: "only_failed_can_retry" });
  });

  // Reconciliación automática de UNKNOWN con la pista guardada (el worker consulta a la plataforma).
  app.post<{ Params: { id: string } }>("/v1/publications/:id/reconcile", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await requestReconcile(pool, req.params.id);
    return r === "queued" ? reply.code(202).send({ status: "queued" }) : reply.code(409).send({ error: r });
  });

  // Reconciliación manual de UNKNOWN: el operador comprueba en la red social y resuelve.
  app.post<{ Params: { id: string }; Body: { outcome?: string; remoteId?: string } }>("/v1/publications/:id/resolve", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const { outcome, remoteId } = req.body ?? {};
    if (outcome !== "published" && outcome !== "failed") return reply.code(400).send({ error: "outcome_must_be_published_or_failed" });
    if (outcome === "published" && (!remoteId || remoteId.length > 200)) return reply.code(400).send({ error: "remoteId_required" });
    const ok = await withTx(pool, async (c) => {
      const r = await c.query("UPDATE publication_jobs SET status=$2, updated_at=now() WHERE id=$1 AND status='UNKNOWN'", [req.params.id, outcome === "published" ? "PUBLISHED" : "FAILED"]);
      if (r.rowCount !== 1) return false;
      if (outcome === "published") await c.query("INSERT INTO publications (job_id, remote_id, published_at) VALUES ($1,$2,now()) ON CONFLICT (job_id) DO NOTHING", [req.params.id, remoteId]);
      await c.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ('operator','publication.resolved',$1,$2)", [req.params.id, JSON.stringify({ outcome })]);
      return true;
    });
    return ok ? { status: outcome === "published" ? "PUBLISHED" : "FAILED" } : reply.code(409).send({ error: "not_unknown" });
  });

  registerAdmin(app, config, pool);
  return app;
}
