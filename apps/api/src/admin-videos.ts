import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { access, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { Category, EditorialAnalysis, UploadName, type PinnedImage } from "@cms/contracts";
import { resolveInside, sha256File } from "@cms/storage";
import { resolveMarketChart } from "@cms/market";
import { LAND_PATH, resolveQuake } from "@cms/quakes";
import { resolveMatch, withBadges } from "@cms/sports";
import {
  COVER_VARIANTS,
  depthModelPath,
  loadWatermark,
  pickPalette,
  nativeBinary,
  renderCover,
  type CoverVariant
} from "@cms/renderer";
import { assessScript, fixScriptWithOllama, ollamaErrorKind } from "@cms/ai";
import {
  getArticleSource,
  getSetting,
  getVideoEditRow,
  getVisuals,
  listReviewQueue,
  listVideos,
  listVideoTargets,
  publishVideoNow,
  requestRegenerate,
  saveVideoEdits
} from "@cms/database";
import { EMOJI_ICONS, ICON_KEYS, PRO_ICONS, iconAsset, iconCategory, strip } from "@cms/icons";
import { cachedAverages, computeProgress, phaseViews } from "./progress.js";
import { checkTikTokPublish, registerAdminTikTok } from "./admin-tiktok.js";
import { downloadImage, searchImages, searchPixabay, USER_AGENT, type ImageCandidate } from "@cms/media-search";

/**
 * Editor de vídeos de /admin: ver (y cambiar) título, texto, categoría, iconos de cada escena y fondos; guardar y mandar a regenerar.
 * Todo lo que se guarda pasa por el esquema EditorialAnalysis; los fondos se eligen por token (nunca por URL libre) y se descargan
 * en el worker con las protecciones SSRF. Las vistas previas externas se sirven desde NUESTRO servidor (la CSP no permite hotlinking).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{32}$/;
/** Escenas cuyos iconos se pueden cambiar (las de cifra, cita o comparación no llevan iconos). */
const ICON_LAYOUTS = new Set(["hero", "rise", "fall", "crowd", "travel", "duo", "place", "orbit", "steps", "alert"]);

const Patch = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    script: z.string().trim().min(20).max(2500).optional(),
    category: Category.optional(),
    description: z.string().trim().min(1).max(500).optional(),
    hashtags: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[\p{L}\p{N}_]{1,40}$/u)
      )
      .max(10)
      .optional(),
    scenes: z
      .array(
        z.object({
          index: z.number().int().min(0).max(7),
          icons: z.array(z.string().max(40)).max(5).optional(),
          /** Equivalente absoluto de la cifra de la escena (p. ej. «≈ 27 M de personas»). */
          context: z.string().trim().max(90).optional(),
          items: z
            .array(z.object({ index: z.number().int().min(0).max(1), unit: z.string().trim().max(8).optional() }))
            .max(2)
            .optional()
        })
      )
      .max(8)
      .optional(),
    /** Etiquetas/unidades/valores de los puntos de datos (los alimenta el gráfico DATOS y las escenas compare/stat). */
    dataPoints: z
      .array(
        z.object({
          index: z.number().int().min(0).max(5),
          label: z.string().trim().min(1).max(60).optional(),
          unit: z.string().trim().max(40).optional(),
          value: z.number().finite().optional()
        })
      )
      .max(6)
      .optional(),
    imageQueries: z.array(z.string().trim().min(2).max(60)).max(3).optional(),
    /** Efecto «parallax» en las fotos de fondo (profundidad + luz en movimiento, solo motor nativo). */
    parallax: z.boolean().optional(),
    images: z
      .object({
        mode: z.enum(["auto", "none", "pinned"]),
        pinned: z
          .array(
            z.union([
              z.object({ token: z.string().regex(TOKEN) }),
              z.object({ keep: z.number().int().min(0).max(2) }),
              z.object({ file: UploadName }),
              z.object({ visual: z.number().int().min(0).max(2) })
            ])
          )
          .max(3)
          .optional()
      })
      .optional(),
    /** Imagen propia superpuesta (logotipo/marca); `null` la quita. */
    overlay: z
      .union([
        z.null(),
        z.object({
          file: UploadName,
          position: z.enum(["tl", "tr", "center"]),
          size: z.enum(["s", "m", "l"]),
          opacity: z.number().min(0.2).max(1).optional()
        })
      ])
      .optional()
  })
  .strict();

// ---- vistas previas de candidatos (token → candidato en memoria; caducan a los 20 min) ----
interface Thumb {
  cand: ImageCandidate;
  at: number;
  bytes?: Buffer;
  type?: string;
  /** Último fallo (motivo legible) y cuándo: durante 5 s no se vuelve a insistir con el mismo candidato. */
  err?: string;
  errAt?: number;
}
const thumbs = new Map<string, Thumb>();
const TTL = 20 * 60 * 1000;
function putThumb(cand: ImageCandidate): string {
  const now = Date.now();
  for (const [k, v] of thumbs) if (now - v.at > TTL) thumbs.delete(k);
  while (thumbs.size >= 400) thumbs.delete(thumbs.keys().next().value as string);
  const t = randomBytes(16).toString("hex");
  thumbs.set(t, { cand, at: now });
  return t;
}
export const _thumbs = thumbs; // tests

// Descargas de miniaturas: como mucho 3 a la vez (el navegador pide 12-24 de golpe y las APIs de miniaturas limitan por ráfaga).
let thumbBusy = 0;
const thumbWaiters: (() => void)[] = [];
async function withThumbSlot<T>(fn: () => Promise<T>): Promise<T> {
  // el hueco se TRASPASA al que espera (no se libera y se vuelve a coger): entre medias no puede colarse una petición nueva y pasar de 3
  if (thumbBusy >= 3) await new Promise<void>((r) => thumbWaiters.push(r));
  else thumbBusy++;
  try {
    return await fn();
  } finally {
    const next = thumbWaiters.shift();
    if (next) next();
    else thumbBusy--;
  }
}
/** Solo para tests: cuántas descargas simultáneas hay y la espera entre reintentos. */
export const thumbTuning: { retryWaitMs: number; peak: number; lookup?: (host: string) => Promise<string[]> } = {
  retryWaitMs: 1500,
  peak: 0
};

/**
 * Descarga la vista previa de un candidato: primero su miniatura y, si falla, la imagen original; cada una con un reintento si el fallo
 * parece pasajero (429, 5xx, tiempo agotado). Openverse recibe la identificación del proyecto (su API la pide); el resto, la neutra.
 * Los rechazos no ponen el servidor en pausa (el control de ráfagas es el límite de 3 a la vez). Lanza con el motivo de cada intento.
 */
async function fetchPreview(cand: ImageCandidate): Promise<{ data: Buffer; contentType: string }> {
  const sources = [
    ...(cand.thumbUrl ? [{ label: "miniatura", url: cand.thumbUrl, max: 3 * 1024 * 1024 }] : []),
    { label: "original", url: cand.url, max: 8 * 1024 * 1024 }
  ];
  const why: string[] = [];
  for (const s of sources) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const host = new URL(s.url).hostname;
        thumbTuning.peak = Math.max(thumbTuning.peak, thumbBusy);
        return await downloadImage(s.url, {
          maxBytes: s.max,
          timeoutMs: 15_000,
          pause: false,
          lookup: thumbTuning.lookup,
          userAgent: host === "api.openverse.org" ? USER_AGENT : undefined
        });
      } catch (e) {
        const m = (e as Error).message;
        const transient = /HTTP (429|5\d\d)|abort|timeout|tiempo/i.test(m);
        if (attempt === 1 || !transient) {
          why.push(`${s.label}: ${m}`);
          break;
        }
        await new Promise((r) => setTimeout(r, thumbTuning.retryWaitMs));
      }
    }
  }
  throw new Error(why.join(" · "));
}
/** Solo para tests: sustituye `fetch` en las llamadas a Ollama. */
export const ollamaFetch: { fn?: typeof fetch } = {};

// ---- iconos ----
interface IconEntry {
  key: string;
  style: "pro" | "emoji";
  category: string;
  names: string[];
}
let iconIndex: IconEntry[] | undefined;
const icons = (): IconEntry[] => {
  if (iconIndex) return iconIndex;
  const seen = new Set<string>();
  const out: IconEntry[] = [];
  for (const i of PRO_ICONS) {
    seen.add(i.key);
    out.push({ key: i.key, style: "pro", category: i.category, names: [i.key, ...i.es, ...i.en].map(strip) });
  }
  for (const i of EMOJI_ICONS)
    if (!seen.has(i.key))
      out.push({
        key: `emoji:${i.key}`,
        style: "emoji",
        category: i.category,
        names: [i.key, ...i.es, ...i.en].map(strip)
      });
  return (iconIndex = out);
};
/** SVG completo de un icono del catálogo (solo claves del catálogo; nunca derivado de texto externo). */
export function iconSvg(key: string): string | undefined {
  try {
    const a = iconAsset(key);
    return a.style === "pro"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}" fill="currentColor">${a.body}</svg>`
      : readFileSync(a.file, "utf8");
  } catch {
    return undefined;
  }
}
export function searchIcons(
  q: string,
  category?: string,
  limit = 48
): { key: string; style: string; category: string; svg: string }[] {
  const n = strip(q.trim());
  const scored = icons()
    .filter((i) => !category || i.category === category)
    .map((i) => {
      const s = !n
        ? 1
        : i.names.some((x) => x === n)
          ? 4
          : i.names.some((x) => x.startsWith(n))
            ? 3
            : i.names.some((x) => x.includes(n))
              ? 2
              : 0;
      return { i, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);
  return scored.flatMap(({ i }) => {
    const svg = iconSvg(i.key);
    return svg ? [{ key: i.key, style: i.style, category: i.category, svg }] : [];
  });
}

/** Tipo real de una imagen por sus primeros bytes (no se confía en la cabecera ni en la extensión). SVG y demás: rechazados. */
export function sniffImage(b: Buffer): { ext: "jpg" | "png" | "webp"; mime: string } | undefined {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { ext: "png", mime: "image/png" };
  if (
    b.length > 12 &&
    b.subarray(0, 4).toString("latin1") === "RIFF" &&
    b.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return { ext: "webp", mime: "image/webp" };
  return undefined;
}
const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const MAX_UPLOAD = 8 * 1024 * 1024,
  MAX_UPLOADS_PER_ARTICLE = 12;

export function registerAdminVideos(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string
) {
  const root = config.DATA_ROOT;
  const upDir = (id: string) => resolveInside(root, "uploads", id);
  const upUrl = (id: string, file: string) => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    return `/media/upload/${id}/${file}?exp=${exp}&sig=${signUrl(`up:${id}/${file}`, exp)}`;
  };
  /** Borra los archivos subidos que ya no usa ningún fondo ni la imagen superpuesta. */
  const sweepUploads = async (id: string, a: { pinnedImages?: { file?: string }[]; overlay?: { file: string } }) => {
    const keep = new Set([...(a.pinnedImages ?? []).map((p) => p.file), a.overlay?.file].filter(Boolean) as string[]);
    try {
      for (const f of await readdir(upDir(id))) if (!keep.has(f)) await rm(path.join(upDir(id), f), { force: true });
    } catch {
      /* aún no hay carpeta */
    }
  };
  const uploadsOf = async (id: string) => {
    try {
      return (await readdir(upDir(id))).filter((f) => UploadName.safeParse(f).success);
    } catch {
      return [];
    }
  };
  const signed = (name: string, id: string) => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    return `/media/${name}?exp=${exp}&sig=${signUrl(id, exp)}`;
  };
  const bg = (id: string, n: number) =>
    existsSync(path.join(root, "renders", `${id}-bg${n}.jpg`)) ? signed(`${id}-bg${n}.jpg`, `${id}-bg${n}`) : null;

  app.get("/v1/admin/videos", async () => ({
    items: (await listVideos(pool)).map((v: { id: string }) => ({ ...v, thumb: bg(v.id, 0) }))
  }));

  app.get<{ Params: { id: string } }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    // voz elegida en la revisión del guion (el panel la muestra y la envía con la aprobación)
    const voice =
      (await pool.query<{ voice: string | null }>("SELECT voice FROM scripts WHERE article_id=$1", [req.params.id]))
        .rows[0]?.voice ?? null;
    const parsed = EditorialAnalysis.safeParse(row.analysis);
    const a = parsed.success ? parsed.data : undefined;
    const visuals = (await getVisuals(pool, req.params.id)).filter(
      (v: { provider?: string }) => v.provider !== "giphy"
    );
    const backgrounds = [0, 1, 2].flatMap((n) => {
      const url = bg(req.params.id, n);
      const v = visuals[n];
      return url
        ? [
            {
              n,
              url,
              provider: v?.provider ?? null,
              creator: v?.creator ?? null,
              license: v?.license ?? null,
              src: v?.sourceUrl && !v.sourceUrl.startsWith("upload://") ? v.sourceUrl : null
            }
          ]
        : [];
    });
    const pinned = (a?.pinnedImages ?? []).map((p, index) => ({
      index,
      own: !!p.file,
      src: p.url ?? null,
      provider: p.provider ?? null,
      creator: p.creator ?? null,
      license: p.license,
      thumb: p.file
        ? upUrl(req.params.id, p.file)
        : `/media/thumb/${putThumb({ url: p.url!, thumbUrl: p.thumbUrl, license: p.license, creator: p.creator, provider: p.provider })}`
    }));
    const overlay =
      a?.overlay && existsSync(path.join(upDir(req.params.id), a.overlay.file))
        ? { ...a.overlay, preview: upUrl(req.params.id, a.overlay.file) }
        : null;
    // miniatura elegida (portada): sirve de «poster» del vídeo en la revisión y el editor
    let thumbnail: { url: string; format: string; variant: string } | null = null;
    if (existsSync(path.join(root, "renders", `${row.id}-thumb.jpg`))) {
      let meta: { variant?: string; format?: string } = {};
      try {
        meta = JSON.parse(await readFile(path.join(root, "renders", `${row.id}-thumb.json`), "utf8"));
      } catch {
        /* sin metadatos: se asume horizontal */
      }
      thumbnail = {
        url: signed(`${row.id}-thumb.jpg`, `${row.id}-thumb`),
        format: meta.format === "tall" ? "tall" : "wide",
        variant: meta.variant ?? ""
      };
    }
    const uploads = (await uploadsOf(req.params.id)).map((file) => ({ file, preview: upUrl(req.params.id, file) }));
    const jobs = row.hasVideo
      ? (
          await pool.query(
            "SELECT 1 FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1 AND m.kind='video' AND j.status IN ('PUBLISHED','PROCESSING','UNKNOWN') LIMIT 1",
            [req.params.id]
          )
        ).rows.length
      : 0;
    const regenOk = row.hasVideo && (row.status === "AWAITING_VIDEO_REVIEW" || row.status === "REJECTED") && !jobs;
    return {
      id: row.id,
      status: row.status,
      error: row.error,
      title: row.title,
      script: row.script,
      voice,
      language: row.language,
      category: a?.category ?? "other",
      description: a?.description ?? "",
      hashtags: a?.hashtags ?? [],
      reasons: a?.reviewReasons ?? [],
      notes: a?.notes ?? [],
      // revisión del vídeo hecha al renderizar (escenas que no se leen, tramos sin cambios, subtítulos rápidos, cierre sin tiempo…)
      visualNotes:
        (await getSetting<{ warnings?: string[] }>(pool, `visual_lint:${req.params.id}`).catch(() => undefined))
          ?.warnings ?? [],
      // contraste de las cifras de la noticia con series reales (se hizo antes de escribir el guion): confirmadas y corregidas
      contrast:
        a?.dossier?.checks ??
        (await getSetting<{ checks?: unknown[] }>(pool, `contrast:${req.params.id}`).catch(() => undefined))?.checks ??
        [],
      sourceUrl: row.sourceUrl ?? null,
      // texto completo de la noticia (para añadir datos al guion mientras se edita) y contexto de canal que se aplicó al escribir el guion
      sourceText: (
        (await pool.query("SELECT content FROM articles WHERE id=$1", [req.params.id])).rows[0]?.content ?? ""
      ).slice(0, 40_000),
      context:
        (await getSetting<{ label: string; seconds: number; origin: string }>(pool, `context_used:${req.params.id}`)) ??
        null,
      // paleta del vídeo según la categoría (si la IA fijó una, manda): se muestra junto al selector de categoría
      palette: pickPalette(a?.direction?.palette, a?.category ?? "other", (a?.urgency ?? 0) >= 0.8).name,
      palettes: Object.fromEntries(
        Category.options.map((c) => {
          const p = pickPalette(a?.direction?.palette, c, (a?.urgency ?? 0) >= 0.8);
          return [c, { name: p.name, a: p.a, b: p.b, bg0: p.bg0, bg1: p.bg1 }];
        })
      ),
      needsReview: a?.needsHumanReview ?? false,
      targets: row.hasVideo ? await listVideoTargets(pool, req.params.id) : [],
      accounts: (await pool.query("SELECT id, platform, label, enabled FROM social_accounts ORDER BY platform, label"))
        .rows,
      canPublish: row.hasVideo && row.status === "RENDERED",
      // TikTok pide no superponer marcas de agua ni logotipos: si están activadas, el panel avisa en la pantalla de TikTok
      watermark: config.WATERMARK,
      editable: !!a && ["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"].includes(row.status),
      canRegenerate: regenOk,
      regenerateReason: regenOk
        ? null
        : jobs
          ? "Ya hay publicaciones hechas o en curso: no se puede rehacer."
          : !row.hasVideo
            ? "Todavía no hay vídeo."
            : `El estado ${row.status} no permite regenerar.`,
      busy: row.status === "APPROVED" || row.status === "RENDERING",
      scenes: (a?.scenes ?? []).map((s, index) => ({
        index,
        layout: s.layout,
        keyword: s.keyword ?? null,
        editable: ICON_LAYOUTS.has(s.layout),
        icons: s.icons.flatMap((key) => {
          const svg = iconSvg(key);
          return svg ? [{ key, svg }] : [];
        })
      })),
      imageQueries: a?.imageQueries ?? [],
      imagesMode: a?.imagesMode ?? "auto",
      parallax: a?.parallax ?? config.PARALLAX_DEFAULT,
      parallaxReady: await access(depthModelPath(config)).then(
        () => true,
        () => false
      ),
      pinned,
      backgrounds,
      overlay,
      uploads,
      visualsPinnable: visuals.slice(0, 3).length,
      thumbnail,
      video: row.hasVideo
        ? {
            url: signed(`${row.id}.mp4`, row.id),
            durationSec: row.durationMs ? Math.round(row.durationMs / 100) / 10 : null
          }
        : null,
      categories: Category.options,
      imagesEnabled: config.IMAGES_ENABLED
    };
  });

  app.patch<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const p = Patch.safeParse(req.body);
    if (!p.success)
      return reply.code(400).send({
        error: "invalid_body",
        detail: p.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`)
      });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    const cur = EditorialAnalysis.safeParse(row.analysis);
    if (!cur.success) return reply.code(422).send({ error: "analysis_not_editable" });
    const next = structuredClone(cur.data);
    const changed: string[] = [];
    const d = p.data;
    if (d.title !== undefined && d.title !== next.title) {
      next.title = d.title;
      changed.push("title");
    }
    if (d.script !== undefined && d.script !== next.script) {
      next.script = d.script;
      changed.push("script");
      // los avisos dependían del guion anterior: se recalculan con las mismas reglas (si no, quedarían avisos obsoletos)
      const src = await getArticleSource(pool, req.params.id);
      if (src) {
        const a2 = assessScript(src, d.script, { targetLanguage: cur.data.language });
        next.reviewReasons = a2.reasons;
        next.notes = a2.notes;
        next.needsHumanReview = a2.reasons.length > 0;
        changed.push("warnings");
      }
    }
    if (d.category !== undefined && d.category !== next.category) {
      next.category = d.category;
      changed.push("category");
    }
    if (d.description !== undefined && d.description !== next.description) {
      next.description = d.description;
      changed.push("description");
    }
    if (d.hashtags && JSON.stringify(d.hashtags) !== JSON.stringify(next.hashtags)) {
      next.hashtags = d.hashtags;
      changed.push("hashtags");
    }
    if (d.imageQueries) {
      next.imageQueries = d.imageQueries;
      changed.push("imageQueries");
    }
    if (d.scenes) {
      for (const s of d.scenes) {
        const sc = next.scenes[s.index];
        if (!sc) return reply.code(400).send({ error: "unknown_scene", index: s.index });
        if (s.icons !== undefined) {
          if (!ICON_LAYOUTS.has(sc.layout))
            return reply.code(400).send({ error: "scene_has_no_icons", index: s.index });
          const bad = s.icons.filter((k) => !ICON_KEYS.includes(k) && !(k.startsWith("emoji:") && iconCategory(k)));
          if (bad.length) return reply.code(400).send({ error: "unknown_icon", icons: bad.slice(0, 5) });
          if (!s.icons.length) return reply.code(400).send({ error: "scene_needs_an_icon", index: s.index });
          if (JSON.stringify(sc.icons) !== JSON.stringify(s.icons)) {
            sc.icons = s.icons;
            changed.push(`scene${s.index}.icons`);
          }
        }
        if (s.context !== undefined && s.context !== sc.context) {
          sc.context = s.context;
          changed.push(`scene${s.index}.context`);
        }
        for (const it of s.items ?? []) {
          const target = sc.items?.[it.index];
          if (!target) return reply.code(400).send({ error: "unknown_scene_item", scene: s.index, index: it.index });
          if (it.unit !== undefined && it.unit !== target.unit) {
            target.unit = it.unit;
            changed.push(`scene${s.index}.item${it.index}.unit`);
          }
        }
      }
    }
    if (d.dataPoints) {
      for (const dp of d.dataPoints) {
        const target = next.dataPoints[dp.index];
        if (!target) return reply.code(400).send({ error: "unknown_data_point", index: dp.index });
        if (dp.label !== undefined && dp.label !== target.label) {
          target.label = dp.label;
          changed.push(`dataPoint${dp.index}.label`);
        }
        if (dp.unit !== undefined && dp.unit !== target.unit) {
          target.unit = dp.unit;
          changed.push(`dataPoint${dp.index}.unit`);
        }
        if (dp.value !== undefined && dp.value !== target.value) {
          target.value = dp.value;
          changed.push(`dataPoint${dp.index}.value`);
        }
      }
    }
    if (d.images) {
      if (d.images.mode === "pinned") {
        const list: PinnedImage[] = [];
        for (const it of d.images.pinned ?? []) {
          if ("token" in it) {
            const t = thumbs.get(it.token);
            if (!t)
              return reply
                .code(410)
                .send({ error: "preview_expired", message: "La búsqueda de fondos caducó: vuelve a buscar." });
            const c = t.cand;
            list.push({
              url: c.url,
              provider: c.provider,
              landingUrl: c.landingUrl,
              license: c.license,
              licenseVersion: c.licenseVersion,
              creator: c.creator,
              title: c.title,
              thumbUrl: c.thumbUrl
            });
          } else if ("file" in it) {
            if (!existsSync(path.join(upDir(req.params.id), it.file)))
              return reply.code(400).send({ error: "unknown_upload", file: it.file });
            list.push({ file: it.file, provider: "own", license: "propia", creator: "Imagen propia" });
          } else if ("visual" in it) {
            // «fijar» un fondo usado en el último render para poder reordenarlo o quitarlo
            const v0 = (await getVisuals(pool, req.params.id)).filter(
              (x: { provider?: string }) => x.provider !== "giphy"
            )[it.visual] as
              | {
                  sourceUrl: string;
                  provider?: string;
                  landingUrl?: string;
                  license: string;
                  licenseVersion?: string;
                  creator?: string;
                }
              | undefined;
            if (!v0) return reply.code(400).send({ error: "unknown_visual", index: it.visual });
            if (v0.sourceUrl.startsWith("upload://"))
              list.push({ file: v0.sourceUrl.slice(9), provider: "own", license: "propia", creator: "Imagen propia" });
            else
              list.push({
                url: v0.sourceUrl,
                provider: v0.provider ?? undefined,
                landingUrl: v0.landingUrl ?? undefined,
                license: v0.license,
                licenseVersion: v0.licenseVersion ?? undefined,
                creator: v0.creator ?? undefined
              });
          } else {
            const k = cur.data.pinnedImages?.[it.keep];
            if (!k) return reply.code(400).send({ error: "unknown_pinned", index: it.keep });
            list.push(k);
          }
        }
        if (!list.length) return reply.code(400).send({ error: "pinned_needs_at_least_one_image" });
        next.pinnedImages = list;
        next.imagesMode = "pinned";
      } else {
        next.imagesMode = d.images.mode;
        if (d.images.mode === "none") next.pinnedImages = [];
      }
      changed.push("images");
    }
    if (d.parallax !== undefined && d.parallax !== (next.parallax ?? config.PARALLAX_DEFAULT)) {
      next.parallax = d.parallax;
      changed.push("parallax");
    }
    if (d.overlay !== undefined) {
      if (d.overlay === null) {
        if (next.overlay) {
          delete next.overlay;
          changed.push("overlay");
        }
      } else {
        if (!existsSync(path.join(upDir(req.params.id), d.overlay.file)))
          return reply.code(400).send({ error: "unknown_upload", file: d.overlay.file });
        next.overlay = {
          file: d.overlay.file,
          position: d.overlay.position,
          size: d.overlay.size,
          opacity: d.overlay.opacity ?? (d.overlay.position === "center" ? 0.4 : 1)
        };
        changed.push("overlay");
      }
    }
    if (!changed.length) return { ok: true, changed };
    const v = EditorialAnalysis.safeParse(next);
    if (!v.success)
      return reply.code(400).send({
        error: "invalid_result",
        detail: v.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`)
      });
    const res = await saveVideoEdits(pool, req.params.id, v.data, "admin-panel", changed);
    if (res === "busy") return reply.code(409).send({ error: "render_in_progress" });
    if (res === "not_found") return reply.code(404).send({ error: "not_found" });
    await sweepUploads(req.params.id, v.data);
    return { ok: true, changed };
  });

  app.post<{ Params: { id: string } }>("/v1/admin/videos/:id/regenerate", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await requestRegenerate(pool, req.params.id, "admin-panel");
    return r.ok ? { ok: true } : reply.code(r.reason === "not_found" ? 404 : 409).send({ error: r.reason });
  });

  // Publicar un vídeo ya aprobado en las cuentas elegidas (también las conectadas o activadas después del render).
  registerAdminTikTok(app, config, pool);
  const PublishBody = z
    .object({
      accountIds: z.array(z.string().regex(UUID)).min(1).max(20),
      // ajustes por cuenta elegidos en el panel (TikTok: privacidad, interacciones, marca) y consentimiento expreso para enviar el archivo
      options: z.record(z.string().regex(UUID), z.record(z.string(), z.unknown())).optional(),
      consent: z.boolean().optional()
    })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/publish", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const b = PublishBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    const tt = await checkTikTokPublish(pool, b.data.accountIds, b.data);
    if (tt.error) return reply.code(400).send({ error: "tiktok_options_required", message: tt.error });
    const r = await publishVideoNow(pool, req.params.id, b.data.accountIds, "admin-panel", { ...tt.options });
    if ("error" in r) return reply.code(r.error === "not_found" ? 404 : 409).send({ error: r.error });
    return r;
  });

  // ---- portadas (miniaturas) con el título superpuesto: candidatas → elegir una → se sube a YouTube al publicar ----
  const rDir = () => resolveInside(root, "renders");
  const coverName = (id: string, v: string, f: string) => `${id}-cover-${v}-${f}.jpg`;
  const covering = new Set<string>();
  const coverList = async (id: string) => {
    const items = COVER_VARIANTS.flatMap((variant) =>
      (["wide", "tall"] as const).flatMap((format) =>
        existsSync(path.join(rDir(), coverName(id, variant, format)))
          ? [{ variant, format, url: signed(coverName(id, variant, format), `${id}-cover-${variant}-${format}`) }]
          : []
      )
    );
    let selected: { variant: string; format: string; title: string } | null = null;
    try {
      selected = JSON.parse(await readFile(path.join(rDir(), `${id}-thumb.json`), "utf8"));
    } catch {
      /* sin selección */
    }
    const hasThumb = !!selected && existsSync(path.join(rDir(), `${id}-thumb.jpg`));
    return {
      items,
      selected: hasThumb ? selected : null,
      thumbUrl: hasThumb ? signed(`${id}-thumb.jpg`, `${id}-thumb`) : null,
      backgrounds: [0, 1, 2].filter((n) => existsSync(path.join(rDir(), `${id}-bg${n}.jpg`)))
    };
  };
  app.get<{ Params: { id: string } }>("/v1/admin/videos/:id/covers", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    return { ...(await coverList(req.params.id)), engineReady: !!nativeBinary() };
  });

  const CoverBody = z
    .object({
      title: z.string().trim().min(3).max(80).optional(),
      format: z.enum(["wide", "tall"]).default("wide"),
      bg: z.union([z.literal("none"), z.number().int().min(0).max(2)]).optional(),
      /** Imagen de fondo de la portada elegida entre cualquiera de las que se ven: de la búsqueda (token), subida (file) o de los fondos guardados (pinned). Sirve aunque el vídeo no lleve fotos. */
      bgImage: z
        .union([
          z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
          z.object({ file: UploadName }).strict(),
          z.object({ pinned: z.number().int().min(0).max(2) }).strict()
        ])
        .optional()
    })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/covers", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = CoverBody.safeParse(req.body ?? {});
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    if (!nativeBinary())
      return reply.code(503).send({
        error: "render_native_missing",
        message: "Las portadas se componen con el motor nativo (cms-render), que no está disponible en este equipo."
      });
    const row = await getVideoEditRow(pool, id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    if (!row.hasVideo) return reply.code(409).send({ error: "no_video" });
    if (covering.has(id)) return reply.code(409).send({ error: "busy" });
    covering.add(id);
    try {
      const a = EditorialAnalysis.safeParse(row.analysis);
      const title = b.data.title ?? row.title;
      const bgN =
        b.data.bg === "none"
          ? undefined
          : (b.data.bg ?? [0, 1, 2].find((n) => existsSync(path.join(rDir(), `${id}-bg${n}.jpg`))));
      let bgPath = bgN === undefined ? undefined : path.join(rDir(), `${id}-bg${bgN}.jpg`);
      if (b.data.bgImage) {
        const pick = b.data.bgImage;
        let cand: ImageCandidate | undefined;
        let own: string | undefined;
        if ("token" in pick) cand = thumbs.get(pick.token)?.cand;
        else if ("file" in pick) own = pick.file;
        else {
          const k = a.success ? a.data.pinnedImages?.[pick.pinned] : undefined;
          if (k?.file) own = k.file;
          else if (k?.url) cand = { url: k.url, license: k.license } as ImageCandidate;
        }
        try {
          if (own) {
            if (path.basename(own) !== own) throw new Error("archivo no válido");
            const f = path.join(upDir(id), own);
            if (!existsSync(f)) throw new Error("la imagen ya no existe");
            bgPath = f;
          } else if (cand) {
            // se baja el ORIGINAL (no la miniatura) con la misma protección SSRF; se guarda junto a las portadas
            const dl = await downloadImage(cand.url, { maxBytes: 8 * 1024 * 1024, timeoutMs: 20_000, pause: false });
            const kind = sniffImage(dl.data);
            if (!kind) throw new Error("formato de imagen no admitido");
            bgPath = path.join(rDir(), `${id}-coverbg.${kind.ext}`);
            await writeFile(bgPath, dl.data);
          } else throw new Error("la imagen elegida ya no está disponible: vuelve a buscarla");
        } catch (e) {
          return reply.code(400).send({ error: "cover_bg_unavailable", message: (e as Error).message.slice(0, 160) });
        }
      }
      const category = a.success ? a.data.category : undefined;
      const text = `${row.script} ${a.success ? a.data.description : ""}`;
      const market = config.MARKET_DATA
        ? await resolveMarketChart(row.title, text, {
            twelveDataKey: config.TWELVEDATA_API_KEY || undefined,
            cacheDir: path.join(root, "market")
          }).catch(() => undefined)
        : undefined;
      // marcador (deportes) y terremoto (mundo/ciencia): los mismos datos reales que usa el vídeo
      let score;
      if (!market && config.SPORTS_DATA && category === "sports") {
        const match = await resolveMatch(row.title, row.script, {
          apiKey: config.SPORTSDB_API_KEY,
          cacheDir: path.join(root, "sports")
        }).catch(() => undefined);
        score = match ? await withBadges(match, path.join(root, "badges")) : undefined;
      }
      let quake;
      if (!market && !score && config.QUAKES_DATA && (category === "world" || category === "science")) {
        const r = await resolveQuake(row.title, text, { cacheDir: path.join(root, "quakes") }).catch(() => undefined);
        quake = r && (!r.contrast || r.contrast.ok) ? { ...r.data, landPath: LAND_PATH } : undefined;
      }
      const available: Record<CoverVariant, boolean> = {
        bold: true,
        split: true,
        neon: true,
        market: !!market,
        score: !!score,
        quake: !!quake
      };
      const made: string[] = [];
      for (const variant of COVER_VARIANTS as readonly CoverVariant[]) {
        if (!available[variant]) continue;
        await renderCover(
          {
            variant,
            format: b.data.format,
            title,
            category,
            language: row.language,
            bgPath: bgPath && existsSync(bgPath) ? bgPath : undefined,
            market,
            score,
            quake,
            watermark: config.WATERMARK ? loadWatermark(config.WATERMARK_PATH || undefined) : undefined
          },
          {
            dir: rDir(),
            basename: coverName(id, variant, b.data.format).replace(/\.jpg$/, ""),
            ffmpeg: config.FFMPEG_PATH
          }
        );
        made.push(variant);
      }
      return {
        ...(await coverList(id)),
        made,
        marketAvailable: !!market,
        scoreAvailable: !!score,
        quakeAvailable: !!quake
      };
    } catch (e) {
      return reply.code(500).send({ error: "cover_failed", message: (e as Error).message.slice(0, 200) });
    } finally {
      covering.delete(id);
    }
  });

  const SelectBody = z
    .object({ variant: z.enum(COVER_VARIANTS), format: z.enum(["wide", "tall"]), title: z.string().max(80).optional() })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/covers/select", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = SelectBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    const src = path.join(rDir(), coverName(id, b.data.variant, b.data.format));
    if (!existsSync(src)) return reply.code(404).send({ error: "cover_not_found" });
    const dst = path.join(rDir(), `${id}-thumb.jpg`);
    await copyFile(src, dst);
    await writeFile(
      path.join(rDir(), `${id}-thumb.json`),
      JSON.stringify({ variant: b.data.variant, format: b.data.format, title: b.data.title ?? "" })
    );
    await pool.query(
      "INSERT INTO media_assets (article_id, kind, path, sha256, validated) VALUES ($1,'thumbnail',$2,$3,true) ON CONFLICT (article_id, kind) DO UPDATE SET path=EXCLUDED.path, sha256=EXCLUDED.sha256, validated=true",
      [id, dst, await sha256File(dst)]
    );
    await pool.query(
      "INSERT INTO audit_logs (actor, action, target, detail) VALUES ('admin-panel','video.cover_selected',$1,$2)",
      [id, JSON.stringify({ variant: b.data.variant, format: b.data.format })]
    );
    return coverList(id);
  });
  app.delete<{ Params: { id: string } }>("/v1/admin/videos/:id/covers/selected", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    await pool.query("DELETE FROM media_assets WHERE article_id=$1 AND kind='thumbnail'", [id]);
    await rm(path.join(rDir(), `${id}-thumb.jpg`), { force: true });
    await rm(path.join(rDir(), `${id}-thumb.json`), { force: true });
    return coverList(id);
  });

  // Pide a Ollama una PROPUESTA de guion que resuelva los avisos actuales. No guarda nada: la persona la acepta (PATCH) o la descarta.
  const fixing = new Set<string>();
  app.post<{ Params: { id: string }; Body: { script?: unknown; hint?: unknown } }>(
    "/v1/admin/videos/:id/fix-warnings",
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      if (!config.OLLAMA_MODEL)
        return reply
          .code(503)
          .send({ error: "ollama_not_configured", message: "Falta OLLAMA_MODEL en la configuración." });
      const row = await getVideoEditRow(pool, req.params.id);
      if (!row) return reply.code(404).send({ error: "not_found" });
      if (row.status !== "AWAITING_REVIEW" && row.status !== "AWAITING_VIDEO_REVIEW" && row.status !== "REJECTED")
        return reply.code(409).send({ error: `status_${row.status}` });
      const cur = EditorialAnalysis.safeParse(row.analysis);
      const src = await getArticleSource(pool, req.params.id);
      if (!cur.success || !src) return reply.code(422).send({ error: "analysis_not_editable" });
      const script =
        typeof req.body?.script === "string" && req.body.script.trim().length >= 20
          ? req.body.script.trim().slice(0, 2500)
          : row.script;
      const hint = typeof req.body?.hint === "string" ? req.body.hint.trim().slice(0, 300) : "";
      // lo que ve la persona en pantalla: los avisos guardados (del análisis) más los del texto actual si lo ha editado
      const now = assessScript(src, script, { targetLanguage: cur.data.language });
      const before = {
        reasons: [...new Set([...(script === row.script ? cur.data.reviewReasons : []), ...now.reasons])],
        notes: [...new Set([...(script === row.script ? cur.data.notes : []), ...now.notes])]
      };
      const warnings = [...before.reasons, ...before.notes];
      if (!warnings.length && !hint)
        return reply.code(400).send({ error: "no_warnings", message: "No hay avisos que corregir." });
      if (fixing.has(req.params.id)) return reply.code(409).send({ error: "already_fixing" });
      fixing.add(req.params.id);
      try {
        const out = await fixScriptWithOllama(
          src,
          script,
          warnings.length ? warnings : ["(sin avisos: aplica solo las indicaciones del editor)"],
          {
            baseUrl: config.OLLAMA_BASE_URL,
            model: config.OLLAMA_MODEL,
            numCtx: config.OLLAMA_NUM_CTX,
            allowRemote: config.ALLOW_REMOTE_OLLAMA,
            fetch: ollamaFetch.fn,
            hint,
            targetLanguage: cur.data.language ?? config.CONTENT_LANGUAGE
          }
        );
        const after = assessScript(src, out.script, { targetLanguage: cur.data.language });
        return {
          script: out.script,
          ms: out.ms,
          before,
          after,
          resolved: warnings.filter((w) => ![...after.reasons, ...after.notes].includes(w)).length,
          remaining: after.reasons.length + after.notes.length
        };
      } catch (e) {
        return reply.code(502).send({ error: "ollama_failed", message: (e as Error).message });
      } finally {
        fixing.delete(req.params.id);
      }
    }
  );

  // Imagen propia: cuerpo binario (image/jpeg|png|webp), ≤ 8 MB, tipo real comprobado por sus bytes. Se guarda con el hash del contenido.
  app.addContentTypeParser(
    ["image/jpeg", "image/png", "image/webp"],
    { parseAs: "buffer", bodyLimit: MAX_UPLOAD + 1024 },
    (_req, body, done) => done(null, body)
  );
  app.post<{ Params: { id: string } }>(
    "/v1/admin/videos/:id/uploads",
    { bodyLimit: MAX_UPLOAD + 1024 },
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      const row = await getVideoEditRow(pool, req.params.id);
      if (!row) return reply.code(404).send({ error: "not_found" });
      if (!["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"].includes(row.status))
        return reply.code(409).send({ error: "render_in_progress" });
      const body = req.body;
      if (!Buffer.isBuffer(body) || !body.length)
        return reply.code(400).send({
          error: "image_required",
          message: "Envía la imagen como cuerpo (image/jpeg, image/png o image/webp)."
        });
      if (body.length > MAX_UPLOAD) return reply.code(413).send({ error: "image_too_large", maxBytes: MAX_UPLOAD });
      const kind = sniffImage(body);
      if (!kind)
        return reply
          .code(415)
          .send({ error: "unsupported_image", message: "Solo JPEG, PNG o WebP (no SVG ni otros formatos)." });
      const file = `${createHash("sha256").update(body).digest("hex").slice(0, 16)}.${kind.ext}`;
      const have = await uploadsOf(req.params.id);
      if (!have.includes(file) && have.length >= MAX_UPLOADS_PER_ARTICLE)
        return reply.code(409).send({ error: "too_many_uploads", limit: MAX_UPLOADS_PER_ARTICLE });
      await mkdir(upDir(req.params.id), { recursive: true });
      await writeFile(path.join(upDir(req.params.id), file), body);
      return { file, bytes: body.length, type: kind.mime, preview: upUrl(req.params.id, file) };
    }
  );

  app.get<{ Params: { id: string; file: string }; Querystring: { exp?: string; sig?: string } }>(
    "/media/upload/:id/:file",
    async (req, reply) => {
      const { id, file } = req.params;
      const exp = Number(req.query.exp);
      const sig = typeof req.query.sig === "string" ? req.query.sig : "";
      if (
        !UUID.test(id) ||
        !UploadName.safeParse(file).success ||
        !Number.isInteger(exp) ||
        exp < Date.now() / 1000 ||
        !safeEq(sig, signUrl(`up:${id}/${file}`, exp))
      )
        return reply.code(403).send({ error: "forbidden" });
      let p: string, size: number;
      try {
        p = path.join(upDir(id), file);
        size = (await stat(p)).size;
      } catch {
        return reply.code(404).send({ error: "not_found" });
      }
      const ext = file.split(".")[1]!;
      return reply
        .header("content-type", ext === "jpg" ? "image/jpeg" : `image/${ext}`)
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .header("content-length", size)
        .send(createReadStream(p));
    }
  );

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

  app.get<{ Querystring: { q?: string; category?: string } }>("/v1/admin/icons", async (req) => ({
    items: searchIcons((req.query.q ?? "").slice(0, 40), req.query.category)
  }));

  // Búsqueda de fondos en los servicios activos (Openverse siempre que IMAGES_ENABLED; Pixabay si está activo y con clave).
  let searches: number[] = [];
  app.post<{ Body: { q?: unknown } }>("/v1/admin/images/search", async (req, reply) => {
    const q =
      typeof req.body?.q === "string"
        ? req.body.q
            .replace(/[^\p{L}\p{N} \-]/gu, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 60)
        : "";
    if (q.length < 2) return reply.code(400).send({ error: "query_too_short" });
    const now = Date.now();
    searches = searches.filter((t) => now - t < 60_000);
    if (searches.length >= 20) return reply.code(429).send({ error: "too_many_searches" });
    searches.push(now);
    const warnings: string[] = [];
    const found: ImageCandidate[] = [];
    if (config.IMAGES_ENABLED) {
      try {
        found.push(
          ...(await searchImages(q, { licenses: config.IMAGE_LICENSES, pageSize: 12 })).filter(
            (c) => !/\.svg(\?|$)/i.test(c.url)
          )
        );
      } catch (e) {
        warnings.push(`Openverse: ${(e as Error).message}`);
      }
    }
    if (config.PIXABAY_ENABLED && config.PIXABAY_API_KEY) {
      try {
        found.push(
          ...(
            await searchPixabay(q, { apiKey: config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") })
          ).slice(0, 12)
        );
      } catch (e) {
        warnings.push(`Pixabay: ${(e as Error).message}`);
      }
    }
    return {
      warnings,
      services: { openverse: config.IMAGES_ENABLED, pixabay: config.PIXABAY_ENABLED && !!config.PIXABAY_API_KEY },
      items: found.map((c) => {
        const token = putThumb(c);
        return {
          token,
          provider: c.provider ?? "openverse",
          title: c.title ?? "",
          creator: c.creator ?? "",
          license: c.license,
          width: c.width ?? null,
          height: c.height ?? null,
          thumb: `/media/thumb/${token}`,
          src: c.url ?? null,
          landing: c.landingUrl ?? null
        };
      })
    };
  });

  // Miniatura de un candidato: se descarga aquí (con protección SSRF) para no depender de ningún dominio externo en el navegador.
  app.get<{ Params: { token: string } }>("/media/thumb/:token", async (req, reply) => {
    const t = TOKEN.test(req.params.token) ? thumbs.get(req.params.token) : undefined;
    if (!t || Date.now() - t.at > TTL) return reply.code(404).send({ error: "not_found" });
    if (!t.bytes) {
      if (t.err && Date.now() - (t.errAt ?? 0) < 5_000)
        return reply.code(502).send({ error: "preview_unavailable", reason: t.err });
      try {
        const dl = await withThumbSlot(() => fetchPreview(t.cand));
        t.bytes = dl.data;
        t.type = dl.contentType;
        t.err = undefined;
      } catch (e) {
        t.err = (e as Error).message.slice(0, 300);
        t.errAt = Date.now();
        req.log.warn({ provider: t.cand.provider, reason: t.err }, "vista previa no disponible");
        return reply.code(502).send({ error: "preview_unavailable", reason: t.err });
      }
    }
    return reply
      .header("content-type", t.type ?? "image/jpeg")
      .header("cache-control", "private, max-age=600")
      .header("x-content-type-options", "nosniff")
      .send(t.bytes);
  });
}
