import { assertPublicUrl, outboundUserAgent, type FetchDeps } from "./index.js";
import { fetchFollowing } from "./shield.js";

/**
 * Logotipo de una empresa sacado de SU WEB OFICIAL en el momento de crear el vídeo (nunca se guarda en el repositorio: es una marca de
 * terceros; uso informativo, con su crédito). Del SVG solo se conservan los trazos (`<path d>`), validados carácter a carácter, y se
 * reconstruye un SVG limpio y monocromo: sin scripts, estilos, enlaces, imágenes ni referencias externas.
 */
export interface CompanyLogo {
  /** SVG saneado (solo `<path>`), en el color pedido. */
  svg: string;
  /** Proporción ancho/alto del viewBox. */
  aspect: number;
  /** De dónde sale (para el crédito), p. ej. «asml.com». */
  source: string;
}

const MAX_BYTES = 300_000;
const D_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+$/;

/** SVG (o sprite con `<symbol>`) → solo sus trazos, en `color`. Devuelve undefined si no hay trazos válidos o el viewBox no es numérico. */
export function sanitizeLogoSvg(raw: string, color = "#ffffff"): { svg: string; aspect: number } | undefined {
  if (raw.length > MAX_BYTES) return undefined;
  const vb = /viewBox\s*=\s*"([^"]+)"/i
    .exec(raw)?.[1]
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!vb || vb.length !== 4 || vb.some((x) => !Number.isFinite(x)) || vb[2]! <= 0 || vb[3]! <= 0) return undefined;
  const paths: { d: string; evenodd: boolean }[] = [];
  for (const m of raw.matchAll(/<path\b([^>]*)>/gi)) {
    const attrs = m[1]!;
    const d = /\sd\s*=\s*"([^"]*)"/i.exec(` ${attrs}`)?.[1];
    if (!d || d.length > 60_000 || !D_RE.test(d)) continue;
    paths.push({ d, evenodd: /fill-rule\s*=\s*"evenodd"/i.test(attrs) });
  }
  if (!paths.length || !/^#[0-9a-f]{3,8}$/i.test(color)) return undefined;
  const body = paths
    .map((p) => `<path d="${p.d}" fill="${color}"${p.evenodd ? ' fill-rule="evenodd"' : ""}/>`)
    .join("");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}">${body}</svg>`,
    aspect: vb[2]! / vb[3]!
  };
}

async function getText(url: URL, o: FetchDeps): Promise<string> {
  // cada redirección se revalida (https, puerto 443, DNS público): una web no puede mandarnos a la red interna ni a los metadatos de la nube
  const { res: r } = await fetchFollowing(url.href, {
    fetch: o.fetch,
    check: (raw) => assertPublicUrl(raw, o.lookup),
    headers: { "user-agent": outboundUserAgent(), accept: "text/html,image/svg+xml,*/*" },
    timeoutMs: o.timeoutMs ?? 15_000,
    maxHops: 3
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url.host}`);
  const t = await r.text();
  if (t.length > 3_000_000) throw new Error("respuesta demasiado grande");
  return t;
}

/**
 * Busca el logotipo en la portada de la web oficial: un `<svg>` en línea cuyo título/clase lo nombre como logo, o un fichero `*logo*.svg`
 * del MISMO sitio. Solo https y hosts públicos. Devuelve undefined si no hay un logo vectorial utilizable (no se inventa ni se sustituye).
 */
export async function fetchSiteLogo(
  site: string,
  o: FetchDeps & { color?: string } = {}
): Promise<CompanyLogo | undefined> {
  const home = await assertPublicUrl(site, o.lookup);
  const html = await getText(home, o);
  const source = home.hostname.replace(/^www\./, "");
  // 1) <svg> en línea marcado como logo
  for (const m of html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)) {
    const open = /<svg\b[^>]*>/i.exec(m[0])![0];
    if (!/logo/i.test(open)) continue;
    const s = sanitizeLogoSvg(m[0], o.color);
    if (s) return { ...s, source };
  }
  // 2) fichero *logo*.svg del mismo sitio (href o src; un sprite «…svg#logo» vale)
  const refs = [...html.matchAll(/(?:href|src)\s*=\s*"([^"]*logo[^"]*\.svg)(?:#[^"]*)?"/gi)].map((m) => m[1]!);
  for (const ref of [...new Set(refs)].slice(0, 4)) {
    const u = new URL(ref, home);
    if (u.hostname.replace(/^www\./, "") !== source) continue; // solo del propio sitio
    await assertPublicUrl(u.href, o.lookup);
    const s = sanitizeLogoSvg(await getText(u, o), o.color);
    if (s) return { ...s, source };
  }
  return undefined;
}
