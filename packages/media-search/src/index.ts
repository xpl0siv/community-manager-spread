import { lookup as dnsLookup } from "node:dns/promises";
import net from "node:net";
import { createHash } from "node:crypto";
import { searchPixabay, type PixabayOptions } from "./pixabay.js";

export const USER_AGENT = "community-manager-spread/0.0 (+https://github.com/xpl0siv/community-manager-spread)";
export type LicenseCode = "cc0" | "pdm" | "by";
export const LICENSE_LABEL: Record<string, string> = { cc0: "CC0", pdm: "Dominio público", by: "CC BY" };

// ---------- protección SSRF ----------
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const l = ip.toLowerCase();
    const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return l === "::" || l === "::1" || /^f[cd]/.test(l) || /^fe[89ab]/.test(l) || l.startsWith("ff");
  }
  return true; // no es una IP válida: se trata como no seguro
}

export type Lookup = (host: string) => Promise<string[]>;
const defaultLookup: Lookup = async (h) => (await dnsLookup(h, { all: true })).map((r) => r.address);

/** Solo HTTPS hacia direcciones públicas. */
export async function assertPublicUrl(raw: string, lookup: Lookup = defaultLookup): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("Solo se permiten URLs https");
  if (u.username || u.password) throw new Error("URL con credenciales no permitida");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [host] : await lookup(host);
  if (!addrs.length || addrs.some(isPrivateAddress)) throw new Error("La URL apunta a una dirección no pública");
  return u;
}

export interface FetchDeps {
  fetch?: typeof fetch;
  lookup?: Lookup;
  timeoutMs?: number;
}

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Descarga con límite de tamaño, tipo permitido y redirecciones revalidadas una a una. */
export async function downloadImage(
  url: string,
  o: FetchDeps & { maxBytes?: number; maxRedirects?: number } = {}
): Promise<{ data: Buffer; contentType: string }> {
  const f = o.fetch ?? fetch;
  const max = o.maxBytes ?? 15 * 1024 * 1024;
  let current = url;
  for (let hop = 0; hop <= (o.maxRedirects ?? 3); hop++) {
    const u = await assertPublicUrl(current, o.lookup);
    const res = await f(u, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: "image/jpeg,image/png,image/webp" },
      signal: AbortSignal.timeout(o.timeoutMs ?? 30_000)
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("Redirección sin destino");
      current = new URL(loc, u).href;
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!ALLOWED_TYPES.has(type)) throw new Error(`Tipo no permitido: ${type || "desconocido"}`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > max) throw new Error("Imagen demasiado grande");
    const chunks: Buffer[] = [];
    let total = 0;
    const reader = res.body?.getReader();
    if (!reader) throw new Error("Respuesta sin cuerpo");
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new Error("Imagen demasiado grande");
      }
      chunks.push(Buffer.from(value));
    }
    if (total === 0) throw new Error("Imagen vacía");
    return { data: Buffer.concat(chunks), contentType: type };
  }
  throw new Error("Demasiadas redirecciones");
}

// ---------- búsqueda (Openverse) ----------
export interface ImageCandidate {
  url: string;
  landingUrl?: string;
  license: string;
  licenseVersion?: string;
  creator?: string;
  title?: string;
  width?: number;
  height?: number;
  provider?: string;
  /** Miniatura pequeña (para la vista previa del panel; evita descargar la imagen completa). */
  thumbUrl?: string;
}
export interface SearchOptions extends FetchDeps {
  licenses: LicenseCode[];
  apiBase?: string;
  pageSize?: number;
}

/** Consulta Openverse. Solo se envían las palabras clave (nunca el texto de la noticia). */
export async function searchImages(query: string, o: SearchOptions): Promise<ImageCandidate[]> {
  const q = query.trim().slice(0, 60);
  if (!q || !o.licenses.length) return [];
  const u = new URL("/v1/images/", o.apiBase ?? "https://api.openverse.org");
  u.searchParams.set("q", q);
  u.searchParams.set("license", o.licenses.join(","));
  u.searchParams.set("mature", "false");
  u.searchParams.set("page_size", String(o.pageSize ?? 12));
  const res = await (o.fetch ?? fetch)(u, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(o.timeoutMs ?? 20_000)
  });
  if (!res.ok) throw new Error(`Openverse respondió ${res.status}`);
  const body = (await res.json()) as { results?: Record<string, unknown>[] };
  const out: ImageCandidate[] = [];
  for (const r of body.results ?? []) {
    const url = typeof r.url === "string" ? r.url : "";
    const license = typeof r.license === "string" ? r.license.toLowerCase() : "";
    if (!url.startsWith("https://") || !license || r.mature === true) continue;
    out.push({
      url,
      license,
      landingUrl: typeof r.foreign_landing_url === "string" ? r.foreign_landing_url : undefined,
      licenseVersion: typeof r.license_version === "string" ? r.license_version : undefined,
      creator: typeof r.creator === "string" ? r.creator.slice(0, 80) : undefined,
      title: typeof r.title === "string" ? r.title.slice(0, 120) : undefined,
      width: typeof r.width === "number" ? r.width : undefined,
      height: typeof r.height === "number" ? r.height : undefined,
      provider: typeof r.provider === "string" ? r.provider : undefined,
      thumbUrl: typeof r.thumbnail === "string" && r.thumbnail.startsWith("https://") ? r.thumbnail : undefined
    });
  }
  return out;
}

export interface Illustration {
  query: string;
  candidate: ImageCandidate;
  data: Buffer;
  contentType: string;
}

export interface FetchIllustrationsOptions extends SearchOptions {
  maxImages?: number;
  minSide?: number;
  maxAttemptsPerQuery?: number;
  onWarn?: (msg: string) => void;
  /** Segunda fuente (Pixabay): da variedad; sus resultados se mezclan con los de Openverse. */
  pixabay?: PixabayOptions;
  /** Semilla (p. ej. id del artículo): la elección entre candidatos varía por artículo pero es reproducible. */
  seed?: string;
}
const rank = (seed: string, url: string) => createHash("sha256").update(`${seed}|${url}`).digest().readUInt32BE(0);

/** Una imagen por consulta (hasta `maxImages`). Los fallos de red nunca interrumpen el render. */
export async function fetchIllustrations(queries: string[], o: FetchIllustrationsOptions): Promise<Illustration[]> {
  const out: Illustration[] = [];
  const used = new Set<string>();
  const minSide = o.minSide ?? 900;
  for (const query of queries) {
    if (out.length >= (o.maxImages ?? 3)) break;
    let candidates: ImageCandidate[] = [];
    try {
      candidates = await searchImages(query, o);
    } catch (e) {
      o.onWarn?.(`búsqueda "${query}": ${(e as Error).message}`);
    }
    if (o.pixabay) {
      try {
        const px = await searchPixabay(query, o.pixabay);
        candidates = [...candidates, ...px];
      } catch (e) {
        o.onWarn?.(`pixabay "${query}": ${(e as Error).message}`);
      }
    }
    if (!candidates.length) continue;
    // los SVG no se pueden usar como foto (y gastaban los intentos): se descartan antes de descargar
    const usable = candidates.filter(
      (c) =>
        (c.provider === "pixabay" || o.licenses.includes(c.license as LicenseCode)) &&
        !used.has(c.url) &&
        !/\.svg(\?|$)/i.test(c.url) &&
        (c.width === undefined || c.height === undefined || Math.min(c.width, c.height) >= minSide)
    );
    // sin semilla: orden del proveedor; con semilla: orden estable pero distinto en cada artículo (evita repetir siempre la misma foto)
    if (o.seed) usable.sort((a, b) => rank(o.seed!, a.url) - rank(o.seed!, b.url));
    for (const c of usable.slice(0, o.maxAttemptsPerQuery ?? 3)) {
      try {
        const d = await downloadImage(c.url, o);
        used.add(c.url);
        out.push({ query, candidate: c, ...d });
        break;
      } catch (e) {
        o.onWarn?.(`descarga ${new URL(c.url).hostname}: ${(e as Error).message}`);
      }
    }
  }
  return out;
}

export function creditLine(c: ImageCandidate): string {
  if (c.provider === "own") return "Imagen propia";
  if (c.provider === "pixabay") return ["Pixabay", c.creator].filter(Boolean).join(" · ");
  const lic = `${LICENSE_LABEL[c.license] ?? c.license.toUpperCase()}${c.licenseVersion && c.license === "by" ? ` ${c.licenseVersion}` : ""}`;
  return [c.creator, lic].filter(Boolean).join(" · ");
}
export * from "./giphy.js";
export { searchPixabay, PIXABAY_CREDIT, type PixabayOptions } from "./pixabay.js";
export * from "./article.js";
export * from "./feeds.js";
export * from "./atlas.js";
export * from "./import.js";
