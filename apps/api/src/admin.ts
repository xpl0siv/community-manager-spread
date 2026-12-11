import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { z } from "zod";
import { getChannelContext, listChannelContexts, setAccountEnabled, setChannelContext } from "@cms/database";
import { resolveInside } from "@cms/storage";
import { analytics } from "./analytics.js";
import { registerAdminFeeds } from "./admin-feeds.js";
import { registerAuto } from "./auto.js";
import { registerAdminVideos } from "./admin-videos.js";
import { registerAdminSources } from "./admin-sources.js";
import { registerAdminDossier } from "./admin-dossier.js";
import { registerAdminTopic } from "./admin-topic.js";
import { registerAdminSportsBrief } from "./admin-sports-brief.js";
import { registerAdminClips } from "./admin-clips.js";
import { registerAdminRetention } from "./admin-retention.js";
import { registerAdminOAuth } from "./admin-oauth.js";
import { ollamaErrorKind } from "@cms/ai";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { registerAdminNet } from "./admin-net.js";
import { registerAdminOllama } from "./admin-ollama.js";
import { registerAdminProduct } from "./admin-product.js";
import { ADMIN_DIR, panelScripts } from "./admin-files.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIR = ADMIN_DIR;
// el panel son módulos ES por dominio (core/, shell/, features/, main.js): se listan al arrancar, así que solo se sirve lo que hay en disco
const STATIC: Record<string, [string, string]> = {
  "/admin": ["index.html", "text/html; charset=utf-8"],
  "/admin/app.css": ["app.css", "text/css; charset=utf-8"],
  "/admin/logo.png": ["logo.png", "image/png"],
  ...Object.fromEntries(panelScripts().map((f) => [`/admin/${f}`, [f, "text/javascript; charset=utf-8"]]))
};
/** Huella del panel que sirve ESTE servidor (HTML+JS+CSS): permite saber si el contenedor está al día tras actualizar el repositorio. */
export const PANEL_BUILD = createHash("sha1")
  .update(["index.html", ...panelScripts(), "app.css"].map((f) => readFileSync(path.join(DIR, f))).join("\n"))
  .digest("hex")
  .slice(0, 7);
/** Rutas que no llevan x-api-key: el HTML/JS/CSS (inertes, sin datos) y los vídeos con enlace firmado y caducable. */
export const isPublicAdminPath = (url: string) =>
  Object.hasOwn(STATIC, url) || url.startsWith("/media/") || url.startsWith("/oauth/callback/");

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const sign = (key: string, id: string, exp: number) =>
  createHmac("sha256", key).update(`media:${id}:${exp}`).digest("hex");
const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const lim = (v: unknown, d = 50, max = 200) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : d;
};

/** Interpreta `Range: bytes=a-b` (un único rango). Devuelve undefined si no es válido. */
export function parseRange(h: string, size: number): { start: number; end: number } | undefined {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h.trim());
  if (!m || (m[1] === "" && m[2] === "")) return undefined;
  let start: number, end: number;
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n === 0) return undefined;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start <= end && start < size ? { start, end } : undefined;
}

export function registerAdmin(app: FastifyInstance, config: Config, pool: Pool) {
  for (const [url, [file, type]] of Object.entries(STATIC)) {
    app.get(url, async (_req, reply) =>
      reply
        .header("content-type", type)
        .header("content-security-policy", CSP)
        .header("x-content-type-options", "nosniff")
        .header("referrer-policy", "no-referrer")
        .header("cache-control", "no-store")
        .send(await readFile(path.join(DIR, file)))
    );
  }

  app.get("/v1/admin/overview", async () => {
    const q = async (sql: string) =>
      Object.fromEntries((await pool.query<{ k: string; n: number }>(sql)).rows.map((r) => [r.k, r.n]));
    return {
      articles: await q("SELECT status k, count(*)::int n FROM articles GROUP BY status"),
      publications: await q("SELECT status k, count(*)::int n FROM publication_jobs GROUP BY status"),
      editorialMode: config.EDITORIAL_MODE,
      panel: { build: PANEL_BUILD }
    };
  });

  app.get<{ Querystring: { status?: string; limit?: string } }>("/v1/admin/articles", async (req) => {
    const st =
      typeof req.query.status === "string" && /^[A-Z_]{3,20}$/.test(req.query.status) ? req.query.status : null;
    return {
      items: (
        await pool.query(
          `SELECT id, status, title, url, error, received_at, (ack_at IS NOT NULL) AS acked,
              EXISTS(SELECT 1 FROM media_assets m WHERE m.article_id=a.id AND m.kind='video' AND m.validated) AS has_video
       FROM articles a WHERE ($1::text IS NULL OR status=$1) ORDER BY received_at DESC LIMIT $2`,
          [st, lim(req.query.limit)]
        )
      ).rows
    };
  });

  // Calendario: publicaciones por día y plataforma (últimos N días). No existe programación futura todavía.
  app.get<{ Querystring: { days?: string } }>("/v1/admin/calendar", async (req) => ({
    days: lim(req.query.days, 30, 120),
    items: (
      await pool.query(
        `SELECT to_char(date_trunc('day', j.updated_at), 'YYYY-MM-DD') AS day, s.platform, j.status, count(*)::int AS n
       FROM publication_jobs j JOIN social_accounts s ON s.id=j.account_id
       WHERE j.updated_at > now() - make_interval(days => $1) GROUP BY 1,2,3 ORDER BY 1 DESC, 2`,
        [lim(req.query.days, 30, 120)]
      )
    ).rows
  }));

  // Fallos ANTES de publicar: noticias cuyo guion o vídeo no se pudo generar (p. ej. Ollama apagado). Se muestran en «Publicaciones → Fallidas».
  app.get("/v1/admin/failures", async () => ({
    items: (
      await pool.query<{ id: string; title: string; url: string; error: string | null; at: string; acked: boolean }>(
        "SELECT id, title, url, error, received_at AS at, (ack_at IS NOT NULL) AS acked FROM articles WHERE status='FAILED' ORDER BY received_at DESC LIMIT 100"
      )
    ).rows.map((r) => ({ ...r, errorKind: ollamaErrorKind(r.error) ?? null })),
    byDay: (
      await pool.query(
        `SELECT to_char(date_trunc('day', received_at), 'YYYY-MM-DD') AS day, count(*)::int AS n FROM articles
         WHERE status='FAILED' AND received_at > now() - interval '120 days' GROUP BY 1 ORDER BY 1 DESC`
      )
    ).rows
  }));

  // «Marcar como visto»: el usuario ya revisó esos fallos y dejan de contar en Panorama 360° y en el contador del menú (siguen en su lista).
  // Si la noticia o la publicación cambia de estado (p. ej. se reintenta y vuelve a fallar) el aviso reaparece (lo hace un disparador de la BD).
  app.post<{ Body: { kind?: unknown; ids?: unknown; all?: unknown; undo?: unknown } }>(
    "/v1/admin/acknowledge",
    async (req, reply) => {
      const { kind, ids, all, undo } = req.body ?? {};
      if (kind !== "articles" && kind !== "publications") return reply.code(400).send({ error: "kind_invalid" });
      const list = Array.isArray(ids) ? ids : [];
      if (list.length > 200 || list.some((x) => typeof x !== "string" || !UUID_RE.test(x)))
        return reply.code(400).send({ error: "ids_invalid" });
      if (all !== true && !list.length) return reply.code(400).send({ error: "ids_or_all_required" });
      const table = kind === "articles" ? "articles" : "publication_jobs";
      const r = await pool.query(
        `UPDATE ${table} SET ack_at = ${undo === true ? "NULL" : "now()"}
         WHERE status='FAILED' AND (${all === true ? "true" : "id = ANY($1::uuid[])"}) AND (ack_at IS NULL) = ${undo === true ? "false" : "true"}`,
        all === true ? [] : [list]
      );
      await pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ('admin-panel',$1,$2,$3)", [
        undo === true ? "attention.unack" : "attention.ack",
        kind,
        JSON.stringify({ n: r.rowCount, all: all === true })
      ]);
      return { changed: r.rowCount ?? 0 };
    }
  );

  registerAdminFeeds(app, pool);
  registerAdminOllama(app, config, pool);
  registerAdminProduct(app, config);
  registerAdminNet(app);
  registerAdminSources(app, config, pool);
  registerAdminDossier(app, config, pool);
  registerAdminTopic(app, config, pool);
  registerAdminSportsBrief(app, config, pool);
  registerAdminClips(app, config);
  registerAdminRetention(app, pool);
  registerAdminOAuth(app, config, pool);
  registerAdminVideos(app, config, pool, (id, exp) => sign(config.API_KEY, id, exp));
  // automatización con n8n + Telegram (ver auto.ts)
  registerAuto(app, config, pool, (id, exp) => sign(config.API_KEY, id, exp));

  app.get<{ Querystring: { days?: string } }>("/v1/admin/analytics", async (req) =>
    analytics(pool, Number(req.query.days) || 14)
  );

  app.get("/v1/admin/stats", async () => ({
    perPlatform: (
      await pool.query(
        `SELECT s.platform, count(*) FILTER (WHERE j.status='PUBLISHED')::int published, count(*) FILTER (WHERE j.status='FAILED')::int failed,
              count(*) FILTER (WHERE j.status='UNKNOWN')::int unknown, count(*) FILTER (WHERE j.status IN ('PENDING','PROCESSING'))::int pending
       FROM publication_jobs j JOIN social_accounts s ON s.id=j.account_id GROUP BY s.platform ORDER BY s.platform`
      )
    ).rows,
    render: (
      await pool.query(
        "SELECT count(*)::int n, COALESCE(round(avg(render_ms)),0)::int avg_ms FROM render_jobs WHERE render_ms IS NOT NULL"
      )
    ).rows[0]
  }));

  // Nunca se devuelven credenciales; `config` son identificadores públicos (pageId, chatId…).
  app.get("/v1/admin/accounts", async () => {
    const ctx = await listChannelContexts(pool);
    return {
      items: (
        await pool.query(
          "SELECT id, platform, label, enabled, config, created_at FROM social_accounts ORDER BY platform, label"
        )
      ).rows.map((a) => ({
        ...a,
        context: ctx[a.id]
          ? { seconds: ctx[a.id]!.seconds, default: ctx[a.id]!.default, hasText: !!ctx[a.id]!.text }
          : null
      }))
    };
  });

  const audit = (actor: string, action: string, target: string, detail: object) =>
    pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,$2,$3,$4)", [
      actor,
      action,
      target,
      JSON.stringify(detail)
    ]);
  // Contexto predeterminado de la cuenta (p. ej. «porquecae»): instrucción fija para el guion de la IA y duración objetivo.
  const ContextBody = z
    .object({
      text: z.string().max(1500),
      seconds: z.number().int().min(20).max(90),
      default: z.boolean()
    })
    .strict();
  app.get<{ Params: { id: string } }>("/v1/admin/accounts/:id/context", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    return (await getChannelContext(pool, req.params.id)) ?? { text: "", seconds: 40, default: false };
  });
  app.put<{ Params: { id: string } }>("/v1/admin/accounts/:id/context", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const b = ContextBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_context", issues: b.error.issues });
    if (!(await pool.query("SELECT 1 FROM social_accounts WHERE id=$1", [req.params.id])).rowCount)
      return reply.code(404).send({ error: "not_found" });
    const text = b.data.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
    if (b.data.default && !text)
      return reply.code(400).send({ error: "context_empty", message: "Para usarlo por defecto escribe el contexto." });
    await setChannelContext(pool, req.params.id, text || b.data.seconds !== 40 ? { ...b.data, text } : null);
    await audit("admin-panel", "account.context", req.params.id, { seconds: b.data.seconds, default: b.data.default });
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>("/v1/admin/accounts/:id/context", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    await setChannelContext(pool, req.params.id, null);
    await audit("admin-panel", "account.context_removed", req.params.id, {});
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { enabled?: unknown } }>(
    "/v1/admin/accounts/:id/enabled",
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      if (typeof req.body?.enabled !== "boolean") return reply.code(400).send({ error: "enabled_must_be_boolean" });
      return (await setAccountEnabled(pool, req.params.id, req.body.enabled))
        ? { enabled: req.body.enabled }
        : reply.code(404).send({ error: "not_found" });
    }
  );

  app.get<{ Querystring: { limit?: string } }>("/v1/admin/audit", async (req) => ({
    items: (
      await pool.query("SELECT id, actor, action, target, detail, at FROM audit_logs ORDER BY id DESC LIMIT $1", [
        lim(req.query.limit)
      ])
    ).rows
  }));

  // Enlace firmado y de vida corta: <video> no puede enviar cabeceras, y la API key no debe ir en una URL.
  app.post<{ Params: { id: string } }>("/v1/admin/articles/:id/video-link", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const exp = Math.floor(Date.now() / 1000) + 600;
    return { url: `/media/${req.params.id}.mp4?exp=${exp}&sig=${sign(config.API_KEY, req.params.id, exp)}` };
  });

  app.get<{ Params: { name: string }; Querystring: { exp?: string; sig?: string } }>(
    "/media/:name",
    async (req, reply) => {
      // <id>.mp4 (el vídeo) o <id>-bg<0-2>.jpg (fondo usado en el último render); la firma cubre el nombre sin extensión
      const m =
        /^([0-9a-f-]{36})(?:-bg([0-2])\.jpg|-cover-(?:bold|split|neon|market|score|quake)-(?:wide|tall)\.jpg|-thumb\.jpg|\.mp4)$/i.exec(
          req.params.name
        );
      const exp = Number(req.query.exp);
      const signedId = m ? req.params.name.replace(/\.(jpg|mp4)$/i, "") : "";
      if (
        !m ||
        !UUID.test(m[1]!) ||
        !Number.isInteger(exp) ||
        exp < Date.now() / 1000 ||
        typeof req.query.sig !== "string" ||
        !safeEq(req.query.sig, sign(config.API_KEY, signedId, exp))
      ) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const isImg = /\.jpg$/i.test(req.params.name);
      let file: string, size: number;
      try {
        file = resolveInside(config.DATA_ROOT, "renders", req.params.name);
        size = (await stat(file)).size;
      } catch {
        return reply.code(404).send({ error: "not_found" });
      }
      if (isImg)
        return reply
          .header("content-type", "image/jpeg")
          .header("cache-control", "private, no-store")
          .header("x-content-type-options", "nosniff")
          .header("content-length", size)
          .send(createReadStream(file));
      reply
        .header("content-type", "video/mp4")
        .header("accept-ranges", "bytes")
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff");
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const r = parseRange(rangeHeader, size);
        if (!r) return reply.code(416).header("content-range", `bytes */${size}`).send();
        return reply
          .code(206)
          .header("content-range", `bytes ${r.start}-${r.end}/${size}`)
          .header("content-length", r.end - r.start + 1)
          .send(createReadStream(file, { start: r.start, end: r.end }));
      }
      return reply.header("content-length", size).send(createReadStream(file));
    }
  );
}
