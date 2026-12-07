import { timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { ollamaErrorKind } from "@cms/ai";
import { IncomingArticle, ReviewDecision } from "@cms/contracts";
import {
  feedGroups,
  httpsUrl,
  isSafeFeedUrl,
  htmlToText,
  listFeeds,
  looksLikeHtml,
  loadCatalog
} from "@cms/media-search";
import path from "node:path";
import { isPublicAdminPath, registerAdmin } from "./admin.js";
import { checkTikTokPublish } from "./admin-tiktok.js";
import {
  articlesLastHour,
  getFeedSubscriptions,
  saveFeedSubscriptions,
  decideReview,
  decideVideo,
  getArticle,
  listAwaitingReview,
  listAwaitingVideo,
  receiveArticle,
  requestReconcile,
  requeueFailedPublication,
  withTx
} from "@cms/database";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildServer(config: Config, pool: Pool) {
  const app = Fastify({
    logger:
      config.APP_ENV === "test"
        ? false
        : {
            serializers: {
              req: (r: { method: string; url: string }) => ({ method: r.method, url: r.url.split("?")[0] })
            }
          },
    bodyLimit: 1_000_000
  });

  app.addHook("onRequest", async (req, reply) => {
    if (req.url === "/health" || isPublicAdminPath(req.url.split("?")[0]!)) return;
    const key = req.headers["x-api-key"];
    if (typeof key !== "string" || !safeEqual(key, config.API_KEY)) {
      // el mensaje orienta (sin revelar nada): abrir la URL en el navegador no envía la cabecera; el panel /admin sí la pide al entrar
      return reply.code(401).send({
        error: "unauthorized",
        hint:
          typeof key === "string"
            ? "La API key no coincide con la del servidor (¿docker.env o .env?)."
            : "Falta la cabecera x-api-key. Desde el navegador usa el panel /admin; con n8n, revisa la credencial Header Auth."
      });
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
    // protección: un RSS desbocado no debe saturar a Ollama ni a la cola
    if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
      return reply
        .code(429)
        .header("retry-after", "600")
        .send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
    // los feeds suelen traer HTML (content:encoded): el pipeline trabaja con texto plano
    const art = {
      ...parsed.data,
      title: htmlToText(parsed.data.title).replace(/\s+/g, " ").slice(0, 500) || parsed.data.title,
      content: looksLikeHtml(parsed.data.content) ? htmlToText(parsed.data.content) : parsed.data.content
    };
    const r = await receiveArticle(pool, art);
    return reply
      .code(r.created ? 202 : 200)
      .send({ status: r.created ? "accepted" : "duplicate", id: r.id, correlationId: r.correlationId });
  });

  app.get<{ Params: { id: string } }>("/v1/articles/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const a = await getArticle(pool, req.params.id);
    if (!a) return reply.code(404).send({ error: "not_found" });
    return {
      id: a.id,
      status: a.status,
      title: a.title,
      url: a.url,
      error: a.error,
      errorKind: ollamaErrorKind(a.error) ?? null,
      correlationId: a.correlation_id
    };
  });

  app.get("/v1/review", async () => ({ items: await listAwaitingReview(pool) }));

  app.post<{ Params: { id: string } }>("/v1/articles/:id/decision", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const d = ReviewDecision.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "invalid_decision", issues: d.error.issues });
    const ok = await decideReview(pool, req.params.id, d.data.decision, d.data.decidedBy, d.data.voice);
    return ok
      ? { status: d.data.decision === "approve" ? "APPROVED" : "REJECTED" }
      : reply.code(409).send({ error: "not_awaiting_review" });
  });

  // Aprobación del vídeo final: sin ella, en review_all no se publica nada.
  app.get("/v1/review/videos", async () => ({ items: await listAwaitingVideo(pool) }));

  app.post<{ Params: { id: string } }>("/v1/articles/:id/video-decision", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const d = ReviewDecision.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "invalid_decision", issues: d.error.issues });
    // TikTok no se publica «a ciegas»: con TikTok entre las cuentas hacen falta los ajustes elegidos a mano y el consentimiento (igual que en «Publicar»)
    let tiktokOptions: Record<string, object> = {};
    if (d.data.decision === "approve") {
      const ids =
        d.data.accountIds ??
        (
          await pool.query<{ account_id: string }>(
            `SELECT j.account_id FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id
             WHERE m.article_id=$1 AND m.kind='video' AND j.status='PENDING'`,
            [req.params.id]
          )
        ).rows.map((x) => x.account_id);
      const tt = await checkTikTokPublish(pool, ids, d.data);
      if (tt.error) return reply.code(400).send({ error: "tiktok_options_required", message: tt.error });
      tiktokOptions = tt.options;
    }
    const ok = await decideVideo(
      pool,
      req.params.id,
      d.data.decision,
      d.data.decidedBy,
      d.data.accountIds,
      tiktokOptions
    );
    return ok
      ? { status: d.data.decision === "approve" ? "RENDERED" : "REJECTED" }
      : reply.code(409).send({ error: "not_awaiting_video_review" });
  });

  app.get("/v1/publications", async () => ({
    items: (
      await pool.query(
        `SELECT j.id, j.status, (j.ack_at IS NOT NULL) AS acked, j.attempts, j.last_error, j.updated_at, s.platform, s.label, p.remote_id, p.remote_url, a.title AS article_title, a.id AS article_id
       FROM publication_jobs j JOIN social_accounts s ON s.id=j.account_id LEFT JOIN publications p ON p.job_id=j.id
       LEFT JOIN media_assets m ON m.id=j.media_asset_id LEFT JOIN articles a ON a.id=m.article_id
       ORDER BY j.updated_at DESC LIMIT 100`
      )
    ).rows
  }));

  app.post<{ Params: { id: string } }>("/v1/publications/:id/retry", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    return (await requeueFailedPublication(pool, req.params.id))
      ? { status: "PENDING" }
      : reply.code(409).send({ error: "only_failed_can_retry" });
  });

  // Reconciliación automática de UNKNOWN con la pista guardada (el worker consulta a la plataforma).
  app.post<{ Params: { id: string } }>("/v1/publications/:id/reconcile", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await requestReconcile(pool, req.params.id);
    return r === "queued" ? reply.code(202).send({ status: "queued" }) : reply.code(409).send({ error: r });
  });

  // Reconciliación manual de UNKNOWN: el operador comprueba en la red social y resuelve.
  app.post<{ Params: { id: string }; Body: { outcome?: string; remoteId?: string } }>(
    "/v1/publications/:id/resolve",
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      const { outcome, remoteId } = req.body ?? {};
      if (outcome !== "published" && outcome !== "failed")
        return reply.code(400).send({ error: "outcome_must_be_published_or_failed" });
      if (outcome === "published" && (!remoteId || remoteId.length > 200))
        return reply.code(400).send({ error: "remoteId_required" });
      const ok = await withTx(pool, async (c) => {
        const r = await c.query(
          "UPDATE publication_jobs SET status=$2, updated_at=now() WHERE id=$1 AND status='UNKNOWN'",
          [req.params.id, outcome === "published" ? "PUBLISHED" : "FAILED"]
        );
        if (r.rowCount !== 1) return false;
        if (outcome === "published")
          await c.query(
            "INSERT INTO publications (job_id, remote_id, published_at) VALUES ($1,$2,now()) ON CONFLICT (job_id) DO NOTHING",
            [req.params.id, remoteId]
          );
        await c.query(
          "INSERT INTO audit_logs (actor, action, target, detail) VALUES ('operator','publication.resolved',$1,$2)",
          [req.params.id, JSON.stringify({ outcome })]
        );
        return true;
      });
      return ok
        ? { status: outcome === "published" ? "PUBLISHED" : "FAILED" }
        : reply.code(409).send({ error: "not_unknown" });
    }
  );

  // ---- catálogo de feeds y suscripciones (las lee el workflow de n8n) ----
  process.env.CMS_CATALOG_DIR ??= path.join(config.DATA_ROOT, "catalogs");
  const q1 = (v: unknown) => (typeof v === "string" && v.length <= 80 ? v : undefined);
  app.get<{ Querystring: Record<string, string> }>("/v1/feeds/catalog", async (req) => {
    const subs = new Set((await getFeedSubscriptions(pool)).ids);
    const all = listFeeds({
      group: q1(req.query.group),
      category: q1(req.query.category),
      lang: q1(req.query.lang),
      q: q1(req.query.q),
      kind: req.query.kind === "country" || req.query.kind === "topic" ? req.query.kind : undefined,
      includeNonNews: req.query.all !== undefined
    });
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    return {
      total: all.length,
      items: all.slice(0, limit).map((f) => ({
        id: f.id,
        title: f.title,
        url: f.url,
        groups: f.groups,
        category: f.category,
        lang: f.lang,
        country: f.country,
        source: f.source ?? "base",
        subscribed: subs.has(f.id)
      }))
    };
  });
  app.get("/v1/feeds/groups", async () => ({ groups: feedGroups() }));
  app.get("/v1/feeds/subscriptions", async () => {
    const s = await getFeedSubscriptions(pool);
    const byId = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
    return {
      maxItems: s.maxItems,
      items: s.ids.flatMap((id) => {
        const f = byId.get(id);
        return f ? [{ id, title: f.title, url: httpsUrl(f.url), lang: f.lang ?? "es", category: f.category }] : [];
      })
    };
  });
  app.put<{ Body: { ids?: unknown; maxItems?: unknown } }>("/v1/feeds/subscriptions", async (req, reply) => {
    const { ids, maxItems } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length > 200 || ids.some((x) => typeof x !== "string"))
      return reply.code(400).send({ error: "ids_must_be_an_array_of_at_most_200_strings" });
    const byId = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
    const unknown = (ids as string[]).filter((x) => !byId.has(x));
    if (unknown.length) return reply.code(400).send({ error: "unknown_feed_ids", ids: unknown.slice(0, 10) });
    const unsafe = (ids as string[]).filter((x) => !isSafeFeedUrl(byId.get(x)!.url));
    if (unsafe.length) return reply.code(400).send({ error: "unsafe_feed_url", ids: unsafe.slice(0, 10) });
    const cur = await getFeedSubscriptions(pool);
    const n = maxItems === undefined ? cur.maxItems : Number(maxItems);
    if (!Number.isInteger(n) || n < 1 || n > 20) return reply.code(400).send({ error: "maxItems_must_be_1_to_20" });
    await saveFeedSubscriptions(pool, { ids: [...new Set(ids as string[])], maxItems: n }, "api");
    return { saved: [...new Set(ids as string[])].length, maxItems: n };
  });

  registerAdmin(app, config, pool);
  return app;
}
