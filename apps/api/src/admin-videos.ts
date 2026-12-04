import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { Category, EditorialAnalysis, type PinnedImage } from "@cms/contracts";
import { assessScript, fixScriptWithOllama } from "@cms/ai";
import { getArticleSource, getVideoEditRow, getVisuals, listReviewQueue, listVideos, listVideoTargets, requestRegenerate, saveVideoEdits } from "@cms/database";
import { EMOJI_ICONS, ICON_KEYS, PRO_ICONS, iconAsset, iconCategory, strip } from "@cms/icons";
import { downloadImage, searchImages, searchPixabay, type ImageCandidate } from "@cms/media-search";

/**
 * Editor de vídeos de /admin: ver (y cambiar) título, texto, categoría, iconos de cada escena y fondos; guardar y mandar a regenerar.
 * Todo lo que se guarda pasa por el esquema EditorialAnalysis; los fondos se eligen por token (nunca por URL libre) y se descargan
 * en el worker con las protecciones SSRF. Las vistas previas externas se sirven desde NUESTRO servidor (la CSP no permite hotlinking).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{32}$/;
/** Escenas cuyos iconos se pueden cambiar (las de cifra, cita o comparación no llevan iconos). */
const ICON_LAYOUTS = new Set(["hero", "rise", "fall", "crowd", "travel", "duo", "place", "orbit", "steps", "alert"]);

const Patch = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  script: z.string().trim().min(20).max(2500).optional(),
  category: Category.optional(),
  description: z.string().trim().min(1).max(500).optional(),
  hashtags: z.array(z.string().trim().regex(/^[\p{L}\p{N}_]{1,40}$/u)).max(10).optional(),
  scenes: z.array(z.object({ index: z.number().int().min(0).max(7), icons: z.array(z.string().max(40)).max(5) })).max(8).optional(),
  imageQueries: z.array(z.string().trim().min(2).max(60)).max(3).optional(),
  images: z.object({
    mode: z.enum(["auto", "none", "pinned"]),
    pinned: z.array(z.union([z.object({ token: z.string().regex(TOKEN) }), z.object({ keep: z.number().int().min(0).max(2) })])).max(3).optional()
  }).optional()
}).strict();

// ---- vistas previas de candidatos (token → candidato en memoria; caducan a los 20 min) ----
interface Thumb { cand: ImageCandidate; at: number; bytes?: Buffer; type?: string }
const thumbs = new Map<string, Thumb>();
const TTL = 20 * 60 * 1000;
function putThumb(cand: ImageCandidate): string {
  const now = Date.now();
  for (const [k, v] of thumbs) if (now - v.at > TTL) thumbs.delete(k);
  while (thumbs.size >= 400) thumbs.delete(thumbs.keys().next().value as string);
  const t = randomBytes(16).toString("hex"); thumbs.set(t, { cand, at: now }); return t;
}
export const _thumbs = thumbs; // tests
/** Solo para tests: sustituye `fetch` en las llamadas a Ollama. */
export const ollamaFetch: { fn?: typeof fetch } = {};

// ---- iconos ----
interface IconEntry { key: string; style: "pro" | "emoji"; category: string; names: string[] }
let iconIndex: IconEntry[] | undefined;
const icons = (): IconEntry[] => {
  if (iconIndex) return iconIndex;
  const seen = new Set<string>(); const out: IconEntry[] = [];
  for (const i of PRO_ICONS) { seen.add(i.key); out.push({ key: i.key, style: "pro", category: i.category, names: [i.key, ...i.es, ...i.en].map(strip) }); }
  for (const i of EMOJI_ICONS) if (!seen.has(i.key)) out.push({ key: `emoji:${i.key}`, style: "emoji", category: i.category, names: [i.key, ...i.es, ...i.en].map(strip) });
  return (iconIndex = out);
};
/** SVG completo de un icono del catálogo (solo claves del catálogo; nunca derivado de texto externo). */
export function iconSvg(key: string): string | undefined {
  try {
    const a = iconAsset(key);
    return a.style === "pro" ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}" fill="currentColor">${a.body}</svg>` : readFileSync(a.file, "utf8");
  } catch { return undefined; }
}
export function searchIcons(q: string, category?: string, limit = 48): { key: string; style: string; category: string; svg: string }[] {
  const n = strip(q.trim());
  const scored = icons().filter((i) => !category || i.category === category).map((i) => {
    const s = !n ? 1 : i.names.some((x) => x === n) ? 4 : i.names.some((x) => x.startsWith(n)) ? 3 : i.names.some((x) => x.includes(n)) ? 2 : 0;
    return { i, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit);
  return scored.flatMap(({ i }) => { const svg = iconSvg(i.key); return svg ? [{ key: i.key, style: i.style, category: i.category, svg }] : []; });
}

export function registerAdminVideos(app: FastifyInstance, config: Config, pool: Pool, signUrl: (id: string, exp: number) => string) {
  const root = config.DATA_ROOT;
  const signed = (name: string, id: string) => { const exp = Math.floor(Date.now() / 1000) + 600; return `/media/${name}?exp=${exp}&sig=${signUrl(id, exp)}`; };
  const bg = (id: string, n: number) => (existsSync(path.join(root, "renders", `${id}-bg${n}.jpg`)) ? signed(`${id}-bg${n}.jpg`, `${id}-bg${n}`) : null);

  app.get("/v1/admin/videos", async () => ({
    items: (await listVideos(pool)).map((v: { id: string }) => ({ ...v, thumb: bg(v.id, 0) }))
  }));

  app.get<{ Params: { id: string } }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    const parsed = EditorialAnalysis.safeParse(row.analysis);
    const a = parsed.success ? parsed.data : undefined;
    const visuals = (await getVisuals(pool, req.params.id)).filter((v: { provider?: string }) => v.provider !== "giphy");
    const backgrounds = [0, 1, 2].flatMap((n) => { const url = bg(req.params.id, n); const v = visuals[n]; return url ? [{ n, url, provider: v?.provider ?? null, creator: v?.creator ?? null, license: v?.license ?? null }] : []; });
    const pinned = (a?.pinnedImages ?? []).map((p, index) => ({ index, provider: p.provider ?? null, creator: p.creator ?? null, license: p.license, thumb: `/media/thumb/${putThumb({ url: p.url, thumbUrl: p.thumbUrl, license: p.license, creator: p.creator, provider: p.provider })}` }));
    const jobs = row.hasVideo ? (await pool.query("SELECT 1 FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1 AND m.kind='video' AND j.status IN ('PUBLISHED','PROCESSING','UNKNOWN') LIMIT 1", [req.params.id])).rows.length : 0;
    const regenOk = row.hasVideo && (row.status === "AWAITING_VIDEO_REVIEW" || row.status === "REJECTED") && !jobs;
    return {
      id: row.id, status: row.status, error: row.error, title: row.title, script: row.script, language: row.language, category: a?.category ?? "other",
      description: a?.description ?? "", hashtags: a?.hashtags ?? [], reasons: a?.reviewReasons ?? [], notes: a?.notes ?? [], sourceUrl: row.sourceUrl ?? null, needsReview: a?.needsHumanReview ?? false,
      targets: row.hasVideo ? await listVideoTargets(pool, req.params.id) : [],
      editable: !!a && ["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"].includes(row.status),
      canRegenerate: regenOk, regenerateReason: regenOk ? null : jobs ? "Ya hay publicaciones hechas o en curso: no se puede rehacer." : !row.hasVideo ? "Todavía no hay vídeo." : `El estado ${row.status} no permite regenerar.`,
      busy: row.status === "APPROVED" || row.status === "RENDERING",
      scenes: (a?.scenes ?? []).map((s, index) => ({ index, layout: s.layout, keyword: s.keyword ?? null, editable: ICON_LAYOUTS.has(s.layout), icons: s.icons.flatMap((key) => { const svg = iconSvg(key); return svg ? [{ key, svg }] : []; }) })),
      imageQueries: a?.imageQueries ?? [], imagesMode: a?.imagesMode ?? "auto", pinned, backgrounds,
      video: row.hasVideo ? { url: signed(`${row.id}.mp4`, row.id), durationSec: row.durationMs ? Math.round(row.durationMs / 100) / 10 : null } : null,
      categories: Category.options, imagesEnabled: config.IMAGES_ENABLED
    };
  });

  app.patch<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const p = Patch.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "invalid_body", detail: p.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`) });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    const cur = EditorialAnalysis.safeParse(row.analysis);
    if (!cur.success) return reply.code(422).send({ error: "analysis_not_editable" });
    const next = structuredClone(cur.data); const changed: string[] = [];
    const d = p.data;
    if (d.title !== undefined && d.title !== next.title) { next.title = d.title; changed.push("title"); }
    if (d.script !== undefined && d.script !== next.script) {
      next.script = d.script; changed.push("script");
      // los avisos dependían del guion anterior: se recalculan con las mismas reglas (si no, quedarían avisos obsoletos)
      const src = await getArticleSource(pool, req.params.id);
      if (src) { const a2 = assessScript(src, d.script, { targetLanguage: cur.data.language }); next.reviewReasons = a2.reasons; next.notes = a2.notes; next.needsHumanReview = a2.reasons.length > 0; changed.push("warnings"); }
    }
    if (d.category !== undefined && d.category !== next.category) { next.category = d.category; changed.push("category"); }
    if (d.description !== undefined && d.description !== next.description) { next.description = d.description; changed.push("description"); }
    if (d.hashtags && JSON.stringify(d.hashtags) !== JSON.stringify(next.hashtags)) { next.hashtags = d.hashtags; changed.push("hashtags"); }
    if (d.imageQueries) { next.imageQueries = d.imageQueries; changed.push("imageQueries"); }
    if (d.scenes) {
      for (const s of d.scenes) {
        const sc = next.scenes[s.index];
        if (!sc) return reply.code(400).send({ error: "unknown_scene", index: s.index });
        if (!ICON_LAYOUTS.has(sc.layout)) return reply.code(400).send({ error: "scene_has_no_icons", index: s.index });
        const bad = s.icons.filter((k) => !ICON_KEYS.includes(k) && !(k.startsWith("emoji:") && iconCategory(k)));
        if (bad.length) return reply.code(400).send({ error: "unknown_icon", icons: bad.slice(0, 5) });
        if (!s.icons.length) return reply.code(400).send({ error: "scene_needs_an_icon", index: s.index });
        if (JSON.stringify(sc.icons) !== JSON.stringify(s.icons)) { sc.icons = s.icons; changed.push(`scene${s.index}.icons`); }
      }
    }
    if (d.images) {
      if (d.images.mode === "pinned") {
        const list: PinnedImage[] = [];
        for (const it of d.images.pinned ?? []) {
          if ("token" in it) {
            const t = thumbs.get(it.token);
            if (!t) return reply.code(410).send({ error: "preview_expired", message: "La búsqueda de fondos caducó: vuelve a buscar." });
            const c = t.cand;
            list.push({ url: c.url, provider: c.provider, landingUrl: c.landingUrl, license: c.license, licenseVersion: c.licenseVersion, creator: c.creator, title: c.title, thumbUrl: c.thumbUrl });
          } else { const k = cur.data.pinnedImages?.[it.keep]; if (!k) return reply.code(400).send({ error: "unknown_pinned", index: it.keep }); list.push(k); }
        }
        if (!list.length) return reply.code(400).send({ error: "pinned_needs_at_least_one_image" });
        next.pinnedImages = list; next.imagesMode = "pinned";
      } else { next.imagesMode = d.images.mode; if (d.images.mode === "none") next.pinnedImages = []; }
      changed.push("images");
    }
    if (!changed.length) return { ok: true, changed };
    const v = EditorialAnalysis.safeParse(next);
    if (!v.success) return reply.code(400).send({ error: "invalid_result", detail: v.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`) });
    const res = await saveVideoEdits(pool, req.params.id, v.data, "admin-panel", changed);
    if (res === "busy") return reply.code(409).send({ error: "render_in_progress" });
    if (res === "not_found") return reply.code(404).send({ error: "not_found" });
    return { ok: true, changed };
  });

  app.post<{ Params: { id: string } }>("/v1/admin/videos/:id/regenerate", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await requestRegenerate(pool, req.params.id, "admin-panel");
    return r.ok ? { ok: true } : reply.code(r.reason === "not_found" ? 404 : 409).send({ error: r.reason });
  });

  // Pide a Ollama una PROPUESTA de guion que resuelva los avisos actuales. No guarda nada: la persona la acepta (PATCH) o la descarta.
  const fixing = new Set<string>();
  app.post<{ Params: { id: string }; Body: { script?: unknown; hint?: unknown } }>("/v1/admin/videos/:id/fix-warnings", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    if (!config.OLLAMA_MODEL) return reply.code(503).send({ error: "ollama_not_configured", message: "Falta OLLAMA_MODEL en la configuración." });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    if (row.status !== "AWAITING_REVIEW" && row.status !== "AWAITING_VIDEO_REVIEW" && row.status !== "REJECTED") return reply.code(409).send({ error: `status_${row.status}` });
    const cur = EditorialAnalysis.safeParse(row.analysis);
    const src = await getArticleSource(pool, req.params.id);
    if (!cur.success || !src) return reply.code(422).send({ error: "analysis_not_editable" });
    const script = typeof req.body?.script === "string" && req.body.script.trim().length >= 20 ? req.body.script.trim().slice(0, 2500) : row.script;
    const hint = typeof req.body?.hint === "string" ? req.body.hint.trim().slice(0, 300) : "";
    // lo que ve la persona en pantalla: los avisos guardados (del análisis) más los del texto actual si lo ha editado
    const now = assessScript(src, script, { targetLanguage: cur.data.language });
    const before = { reasons: [...new Set([...(script === row.script ? cur.data.reviewReasons : []), ...now.reasons])], notes: [...new Set([...(script === row.script ? cur.data.notes : []), ...now.notes])] };
    const warnings = [...before.reasons, ...before.notes];
    if (!warnings.length && !hint) return reply.code(400).send({ error: "no_warnings", message: "No hay avisos que corregir." });
    if (fixing.has(req.params.id)) return reply.code(409).send({ error: "already_fixing" });
    fixing.add(req.params.id);
    try {
      const out = await fixScriptWithOllama(src, script, warnings.length ? warnings : ["(sin avisos: aplica solo las indicaciones del editor)"], { baseUrl: config.OLLAMA_BASE_URL, model: config.OLLAMA_MODEL, numCtx: config.OLLAMA_NUM_CTX, allowRemote: config.ALLOW_REMOTE_OLLAMA, fetch: ollamaFetch.fn, hint, targetLanguage: cur.data.language ?? config.CONTENT_LANGUAGE });
      const after = assessScript(src, out.script, { targetLanguage: cur.data.language });
      return { script: out.script, ms: out.ms, before, after, resolved: warnings.filter((w) => ![...after.reasons, ...after.notes].includes(w)).length, remaining: after.reasons.length + after.notes.length };
    } catch (e) {
      return reply.code(502).send({ error: "ollama_failed", message: (e as Error).message });
    } finally { fixing.delete(req.params.id); }
  });

  app.get("/v1/admin/queue", async () => listReviewQueue(pool));

  app.get<{ Querystring: { q?: string; category?: string } }>("/v1/admin/icons", async (req) => ({ items: searchIcons((req.query.q ?? "").slice(0, 40), req.query.category) }));

  // Búsqueda de fondos en los servicios activos (Openverse siempre que IMAGES_ENABLED; Pixabay si está activo y con clave).
  let searches: number[] = [];
  app.post<{ Body: { q?: unknown } }>("/v1/admin/images/search", async (req, reply) => {
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/[^\p{L}\p{N} \-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (q.length < 2) return reply.code(400).send({ error: "query_too_short" });
    const now = Date.now(); searches = searches.filter((t) => now - t < 60_000);
    if (searches.length >= 20) return reply.code(429).send({ error: "too_many_searches" });
    searches.push(now);
    const warnings: string[] = []; const found: ImageCandidate[] = [];
    if (config.IMAGES_ENABLED) { try { found.push(...(await searchImages(q, { licenses: config.IMAGE_LICENSES, pageSize: 12 })).filter((c) => !/\.svg(\?|$)/i.test(c.url))); } catch (e) { warnings.push(`Openverse: ${(e as Error).message}`); } }
    if (config.PIXABAY_ENABLED && config.PIXABAY_API_KEY) { try { found.push(...(await searchPixabay(q, { apiKey: config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") })).slice(0, 12)); } catch (e) { warnings.push(`Pixabay: ${(e as Error).message}`); } }
    return {
      warnings, services: { openverse: config.IMAGES_ENABLED, pixabay: config.PIXABAY_ENABLED && !!config.PIXABAY_API_KEY },
      items: found.map((c) => { const token = putThumb(c); return { token, provider: c.provider ?? "openverse", title: c.title ?? "", creator: c.creator ?? "", license: c.license, width: c.width ?? null, height: c.height ?? null, thumb: `/media/thumb/${token}`, landing: c.landingUrl ?? null }; })
    };
  });

  // Miniatura de un candidato: se descarga aquí (con protección SSRF) para no depender de ningún dominio externo en el navegador.
  app.get<{ Params: { token: string } }>("/media/thumb/:token", async (req, reply) => {
    const t = TOKEN.test(req.params.token) ? thumbs.get(req.params.token) : undefined;
    if (!t || Date.now() - t.at > TTL) return reply.code(404).send({ error: "not_found" });
    try {
      if (!t.bytes) { const dl = await downloadImage(t.cand.thumbUrl ?? t.cand.url, { maxBytes: t.cand.thumbUrl ? 3 * 1024 * 1024 : 8 * 1024 * 1024, timeoutMs: 15_000 }); t.bytes = dl.data; t.type = dl.contentType; }
    } catch { return reply.code(502).send({ error: "preview_unavailable" }); }
    return reply.header("content-type", t.type ?? "image/jpeg").header("cache-control", "private, max-age=600").header("x-content-type-options", "nosniff").send(t.bytes);
  });
}
