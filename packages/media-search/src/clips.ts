import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { assertPublicUrl, USER_AGENT, type FetchDeps } from "./index.js";

const run = promisify(execFile);

/**
 * Clips de vídeo ilustrativos (stock) para sustituir el icono de las escenas «hero».
 *  - Las palabras de búsqueda salen de un catálogo cerrado por categoría (nunca del texto del artículo).
 *  - Proveedores: Pixabay Vídeos (necesita clave) y NASA (sin clave, solo ciencia/espacio). Host fijo por proveedor.
 *  - El clip se descarga con límites, se recorta y se convierte a un GIF pequeño en bucle que el renderizador ya sabe dibujar.
 *  - Es material genérico: no es la jugada ni la noticia real; el vídeo lo rotula «Vídeo ilustrativo».
 */
export const CLIP_CREDIT_PIXABAY = "Vídeo ilustrativo: Pixabay";
export const CLIP_CREDIT_NASA = "Vídeo ilustrativo: NASA";

/** Consultas cerradas por categoría (elegidas por nuestro código). */
export const CLIP_QUERIES: Record<string, string[]> = {
  technology: ["circuit board", "server room", "code screen", "robot arm"],
  science: ["laboratory", "microscope", "galaxy", "telescope"],
  space: ["rocket launch", "earth from space", "galaxy", "planet"],
  economy: ["stock market", "city skyline night", "container port", "coins"],
  business: ["office", "city skyline night", "handshake", "factory"],
  sports: ["stadium lights", "running track", "ball", "crowd stadium"],
  politics: ["parliament building", "flag waving", "city street", "voting"],
  health: ["hospital", "laboratory", "medicine", "walking park"],
  environment: ["forest", "ocean waves", "wind turbines", "glacier"],
  weather: ["storm clouds", "rain window", "snow falling", "sunrise clouds"],
  culture: ["theatre stage", "museum", "concert lights", "library"],
  other: ["city traffic", "city skyline", "clouds timelapse", "street night"]
};
const NASA_CATEGORIES = new Set(["science", "space", "technology"]);

export interface ClipCandidate {
  provider: "pixabay" | "nasa";
  id: string;
  url: string;
  pageUrl: string;
  creator?: string;
  width: number;
  height: number;
  duration: number;
  bytes?: number;
}
export interface ClipOptions extends FetchDeps {
  pixabayKey?: string;
  maxBytes?: number;
  ffmpeg?: string;
  ffprobe?: string;
}

export function clipQuery(category: string, pick: number): string {
  const qs = CLIP_QUERIES[category] ?? CLIP_QUERIES.other!;
  return qs[pick % qs.length]!;
}

const HOSTS: Record<ClipCandidate["provider"], RegExp> = {
  pixabay: /(^|\.)pixabay\.com$/i,
  nasa: /(^|\.)nasa\.gov$/i
};

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export async function searchPixabayVideos(query: string, o: ClipOptions): Promise<ClipCandidate[]> {
  if (!o.pixabayKey) return [];
  const u = new URL("https://pixabay.com/api/videos/");
  u.searchParams.set("key", o.pixabayKey);
  u.searchParams.set("q", query.replace(/[^\p{L}\p{N} ]/gu, " ").slice(0, 80));
  u.searchParams.set("safesearch", "true");
  u.searchParams.set("per_page", "20");
  const res = await (o.fetch ?? fetch)(u, {
    redirect: "error",
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(o.timeoutMs ?? 20_000)
  });
  if (!res.ok) throw new Error(`Pixabay vídeos: HTTP ${res.status}`);
  const j = (await res.json()) as { hits?: any[] };
  const out: ClipCandidate[] = [];
  for (const h of j.hits ?? []) {
    const v = h?.videos?.tiny; // siempre «tiny» (1280×720 o menos): basta para el recorte cuadrado de 540 px y evita descargas de decenas de MB
    if (!v?.url || typeof v.url !== "string") continue;
    out.push({
      provider: "pixabay",
      id: String(h.id),
      url: v.url,
      pageUrl: typeof h.pageURL === "string" ? h.pageURL : "https://pixabay.com/videos/",
      creator: typeof h.user === "string" ? h.user.slice(0, 60) : undefined,
      width: num(v.width, 640),
      height: num(v.height, 360),
      duration: num(h.duration),
      bytes: num(v.size) || undefined
    });
  }
  return out;
}

export async function searchNasaVideos(query: string, o: ClipOptions): Promise<ClipCandidate[]> {
  const f = o.fetch ?? fetch;
  const u = new URL("https://images-api.nasa.gov/search");
  u.searchParams.set("q", query.replace(/[^\p{L}\p{N} ]/gu, " ").slice(0, 80));
  u.searchParams.set("media_type", "video");
  const res = await f(u, {
    redirect: "error",
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(o.timeoutMs ?? 20_000)
  });
  if (!res.ok) throw new Error(`NASA: HTTP ${res.status}`);
  const j = (await res.json()) as { collection?: { items?: any[] } };
  const out: ClipCandidate[] = [];
  for (const it of (j.collection?.items ?? []).slice(0, 8)) {
    const id = String(it?.data?.[0]?.nasa_id ?? "");
    const list = typeof it?.href === "string" ? it.href : "";
    if (!id || !list) continue;
    try {
      const lu = await assertPublicUrl(list, o.lookup);
      if (!HOSTS.nasa.test(lu.hostname)) continue;
      const lr = await f(lu, { redirect: "error", signal: AbortSignal.timeout(o.timeoutMs ?? 20_000) });
      if (!lr.ok) continue;
      const files = (await lr.json()) as unknown;
      const mp4 = (Array.isArray(files) ? files : [])
        .filter((x): x is string => typeof x === "string" && /\.mp4$/i.test(x))
        .sort((a, b) => Number(/~(small|mobile)/.test(b)) - Number(/~(small|mobile)/.test(a)))[0];
      if (!mp4) continue;
      out.push({
        provider: "nasa",
        id,
        url: mp4.replace(/^http:/, "https:"),
        pageUrl: `https://images.nasa.gov/details/${encodeURIComponent(id)}`,
        creator: "NASA",
        width: 640,
        height: 360,
        duration: 0
      });
    } catch {
      /* siguiente */
    }
  }
  return out;
}

export async function searchClips(
  category: string,
  pick: number,
  o: ClipOptions,
  /** Consulta de un concepto del catálogo cerrado (p. ej. «solar panel»); sin ella, la del catálogo por categoría. */
  query?: string
): Promise<ClipCandidate[]> {
  const q = query ?? clipQuery(category, pick);
  const found: ClipCandidate[] = [];
  if (o.pixabayKey) found.push(...(await searchPixabayVideos(q, o).catch(() => [])));
  if (!found.length && NASA_CATEGORIES.has(category)) found.push(...(await searchNasaVideos(q, o).catch(() => [])));
  return found.filter((c) => !c.duration || (c.duration >= 4 && c.duration <= 90));
}

/** Descarga limitada (host del proveedor, https, sin redirecciones, tamaño máximo) a un archivo. */
export async function downloadClip(c: ClipCandidate, file: string, o: ClipOptions = {}): Promise<void> {
  const u = await assertPublicUrl(c.url, o.lookup);
  if (!HOSTS[c.provider].test(u.hostname)) throw new Error("El clip no está en el servidor del proveedor");
  const max = o.maxBytes ?? 25 * 1024 * 1024;
  const res = await (o.fetch ?? fetch)(u, {
    redirect: "error",
    headers: { "user-agent": USER_AGENT, accept: "video/mp4" },
    signal: AbortSignal.timeout(o.timeoutMs ?? 60_000)
  });
  if (!res.ok) throw new Error(`Descarga del clip: HTTP ${res.status}`);
  if (num(res.headers.get("content-length")) > max) throw new Error("Clip demasiado grande");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > max) throw new Error("Clip demasiado grande");
  if (buf.subarray(4, 8).toString("latin1") !== "ftyp") throw new Error("El archivo no es un MP4");
  await writeFile(file, buf);
}

/** MP4 → GIF pequeño y cuadrado en bucle (recorte centrado, ≤ `seconds`, `fps`, `size` px). */
export async function clipToGif(
  src: string,
  dst: string,
  o: { ffmpeg?: string; seconds?: number; fps?: number; size?: number } = {}
): Promise<void> {
  const size = o.size ?? 360;
  const vf =
    `fps=${o.fps ?? 12},crop='min(iw,ih)':'min(iw,ih)',scale=${size}:${size}:flags=lanczos,` +
    `split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`;
  await run(
    o.ffmpeg ?? "ffmpeg",
    ["-v", "error", "-y", "-t", String(o.seconds ?? 5), "-i", src, "-an", "-filter_complex", vf, "-loop", "0", dst],
    { timeout: 90_000 }
  );
  const s = await stat(dst);
  if (s.size < 200 || s.size > 12 * 1024 * 1024) throw new Error("GIF del clip fuera de límites");
  const magic = (await readFile(dst)).subarray(0, 6).toString("latin1");
  if (magic !== "GIF87a" && magic !== "GIF89a") throw new Error("La conversión no produjo un GIF");
}

/**
 * MP4 → MP4 sin audio con la proporción de la zona de vídeo del render (852×779 sobre 1080×1920): recorte centrado, ≤ `seconds`, 15 fps, 720×658.
 */
export const CLIP_W = 720;
export const CLIP_H = 658;
export async function clipToMp4(
  src: string,
  dst: string,
  o: { ffmpeg?: string; seconds?: number } = {}
): Promise<void> {
  const ar = CLIP_W / CLIP_H;
  const vf = `fps=15,crop='min(iw,ih*${ar})':'min(ih,iw/${ar})',scale=${CLIP_W}:${CLIP_H}:flags=lanczos,format=yuv420p`;
  await run(
    o.ffmpeg ?? "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-t",
      String(o.seconds ?? 6),
      "-i",
      src,
      "-an",
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-crf",
      "23",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      dst
    ],
    { timeout: 90_000 }
  );
  const s = await stat(dst);
  if (s.size < 500 || s.size > 20 * 1024 * 1024) throw new Error("Clip convertido fuera de límites");
  if ((await readFile(dst)).subarray(4, 8).toString("latin1") !== "ftyp")
    throw new Error("La conversión no produjo un MP4");
}

export interface FetchedClip {
  path: string;
  width: number;
  height: number;
  credit: string;
  record: {
    query: string;
    provider: string;
    sourceUrl: string;
    landingUrl?: string;
    license: string;
    creator?: string;
  };
}

/** Busca, descarga y convierte un clip para la categoría; devuelve undefined si no hay ninguno utilizable. */
export async function fetchClip(
  o: ClipOptions & { category: string; seed: string; dir: string; query?: string }
): Promise<FetchedClip | undefined> {
  const pick = [...o.seed].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 11);
  const hits = await searchClips(o.category, pick, o, o.query);
  if (!hits.length) return undefined;
  const c = hits[pick % hits.length]!;
  await mkdir(o.dir, { recursive: true });
  const tag = createHash("sha256").update(`${c.provider}:${c.id}`).digest("hex").slice(0, 12);
  const raw = path.join(o.dir, `clip-${tag}-src.mp4`),
    mp4 = path.join(o.dir, `clip-${tag}.mp4`);
  try {
    await downloadClip(c, raw, o);
    await clipToMp4(raw, mp4, { ffmpeg: o.ffmpeg });
  } finally {
    await rm(raw, { force: true });
  }
  return {
    path: mp4,
    width: CLIP_W,
    height: CLIP_H,
    credit: c.provider === "nasa" ? CLIP_CREDIT_NASA : CLIP_CREDIT_PIXABAY,
    record: {
      query: o.query ?? clipQuery(o.category, pick),
      provider: c.provider === "nasa" ? "nasa" : "pixabay",
      sourceUrl: c.url,
      landingUrl: c.pageUrl,
      license: c.provider === "nasa" ? "nasa-media" : "pixabay",
      creator: c.creator
    }
  };
}
