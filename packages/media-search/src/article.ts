import { assertPublicUrl, USER_AGENT, type FetchDeps } from "./index.js";
import { attr, blocks, firstBlock, openTags, removeBlocks, removeComments, stripTags } from "./scan.js";

/**
 * Obtener una noticia real a partir de una URL (o buscar noticias sobre un tema). El texto descargado es DATO no confiable:
 * el pipeline lo trata como tal (nunca como instrucciones) y todo lo que se muestre en el vídeo debe figurar literalmente en él.
 */
export interface FetchedArticle {
  url: string;
  title: string;
  content: string;
  language?: string;
  siteName?: string;
}
export interface NewsHit {
  title: string;
  url: string;
  source?: string;
  published?: string;
  /** Resumen que acompaña al titular en el RSS (texto plano). */ summary?: string;
  /** Texto completo si el feed lo incluye (`content:encoded`, Atom `content`). */ content?: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  iexcl: "¡",
  iquest: "¿",
  ntilde: "ñ",
  Ntilde: "Ñ",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  uuml: "ü",
  agrave: "à",
  egrave: "è",
  ograve: "ò",
  ccedil: "ç",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“"
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e] ?? m;
  });
}
const text = (html: string) => decodeEntities(stripTags(html)).replace(/\s+/g, " ").trim();

export async function get(
  url: string,
  o: FetchDeps & {
    maxBytes?: number;
    accept: string;
    /** Si se supera maxBytes, devuelve lo leído en vez de fallar (feeds enormes: las entradas del principio bastan). */ truncate?: boolean;
  }
): Promise<{ body: Uint8Array; type: string; finalUrl: string }> {
  const f = o.fetch ?? fetch;
  const max = o.maxBytes ?? 2 * 1024 * 1024;
  let current = url;
  for (let hop = 0; hop <= 4; hop++) {
    const u = await assertPublicUrl(current, o.lookup);
    const res = await f(u, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: o.accept, "accept-language": "es,en;q=0.8" },
      signal: AbortSignal.timeout(o.timeoutMs ?? 20_000)
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("Redirección sin destino");
      current = new URL(loc, u).href;
      if (!current.startsWith("https://"))
        throw new Error("Redirige a una URL que no es https (no se sigue por seguridad)");
      continue;
    }
    if (!res.ok)
      throw Object.assign(new Error(`HTTP ${res.status}`), {
        retryAfter: Number(res.headers.get("retry-after")) || undefined
      });
    if (!o.truncate && Number(res.headers.get("content-length") ?? 0) > max) throw new Error("Página demasiado grande");
    // lectura en streaming con tope: un servidor que miente (o no declara) el tamaño no puede agotar la memoria
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
          await reader.cancel();
          if (!o.truncate) throw new Error("Página demasiado grande");
          chunks.push(value.subarray(0, value.byteLength - (total - max)));
          total = max;
          break;
        }
        chunks.push(value);
      }
    }
    const body = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      body.set(c, off);
      off += c.byteLength;
    }
    return { body, type: (res.headers.get("content-type") ?? "").toLowerCase(), finalUrl: u.href };
  }
  throw new Error("Demasiadas redirecciones");
}

export function decode(body: Uint8Array, type: string): string {
  const head = new TextDecoder("latin1").decode(body.subarray(0, 4096));
  const cs =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(cs).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

const meta = (html: string, prop: string) => {
  const want = prop.toLowerCase();
  for (const a of openTags(html, "meta")) {
    const key = (attr(a, "property") ?? attr(a, "name"))?.toLowerCase();
    if (key === want) return decodeEntities(attr(a, "content") ?? "").trim();
  }
  return undefined;
};

/** Extrae título y texto de un HTML de noticia: JSON-LD `articleBody` si existe; si no, los párrafos de <article>/<main>/<body>. */
export function extractArticle(html: string, url: string): FetchedArticle {
  const title =
    decodeEntities(meta(html, "og:title") ?? text(firstBlock(html, "title")?.inner ?? "") ?? "").trim() ||
    text(firstBlock(html, "h1")?.inner ?? "");
  const language = (() => {
    for (const a of openTags(html, "html")) return /^[a-zA-Z]{2}/.exec(attr(a, "lang") ?? "")?.[0]?.toLowerCase();
    return undefined;
  })();
  const siteName = meta(html, "og:site_name");
  let content = "";
  for (const sc of blocks(html, "script")) {
    if (!/application\/ld\+json/i.test(sc.attrs)) continue;
    try {
      const walk = (v: unknown): string | undefined => {
        if (Array.isArray(v)) return v.map(walk).find(Boolean);
        if (v && typeof v === "object") {
          const o = v as Record<string, unknown>;
          if (typeof o.articleBody === "string" && o.articleBody.length > 300) return o.articleBody;
          return Object.values(o).map(walk).find(Boolean);
        }
        return undefined;
      };
      const b = walk(JSON.parse(sc.inner));
      if (b) {
        content = text(b);
        break;
      }
    } catch {
      /* JSON-LD inválido: se ignora */
    }
  }
  if (!content) {
    const clean = removeComments(
      removeBlocks(html, [
        "script",
        "style",
        "noscript",
        "nav",
        "header",
        "footer",
        "aside",
        "form",
        "iframe",
        "svg",
        "figure"
      ])
    );
    const scope =
      firstBlock(clean, "article")?.inner ??
      firstBlock(clean, "main")?.inner ??
      firstBlock(clean, "body")?.inner ??
      clean;
    const paras = [...blocks(scope, "p")]
      .map((m) => text(m.inner))
      .filter((p) => p.length >= 40 && !/^(cookies?|suscr[íi]b|©|copyright)/i.test(p));
    content = paras.join("\n\n");
  }
  content = content.slice(0, 14_000);
  if (content.length < 200)
    throw new Error(
      "No se pudo extraer el texto de la noticia (¿muro de pago, página dinámica o no es una noticia?). Pega el texto con --text o --file."
    );
  return { url, title: title.slice(0, 300) || url, content, language, siteName };
}

export async function fetchArticle(url: string, o: FetchDeps = {}): Promise<FetchedArticle> {
  const r = await get(url, { ...o, accept: "text/html,application/xhtml+xml" });
  if (!/html|xml/.test(r.type)) throw new Error(`Tipo no permitido: ${r.type || "desconocido"}`);
  return extractArticle(decode(r.body, r.type), r.finalUrl);
}

const strip = (s: string) => text(s.replace(/<!\[CDATA\[|\]\]>/g, ""));

/** Interpreta un feed RSS 2.0 o Atom. `realUrl` permite resolver el enlace verdadero (p. ej. el parámetro `url` de Bing). */
export function parseFeed(xml: string, realUrl: (link: string) => string | undefined = (l) => l): NewsHit[] {
  const out: NewsHit[] = [];
  for (const m of [...blocks(xml, "item"), ...blocks(xml, "entry")]) {
    const b = m.inner;
    const tag = (n: string) => {
      const x = firstBlock(b, n);
      return x && !x.selfClosing && x.inner ? x.inner : undefined;
    };
    const link =
      (tag("link") && /^\s*(https?:|<!\[CDATA)/i.test(tag("link")!) ? strip(tag("link")!) : undefined) ??
      (() => {
        for (const a of openTags(b, "link")) {
          const h = attr(a, "href");
          if (h) return h;
        }
        return undefined;
      })();
    const title = tag("title") && strip(tag("title")!);
    if (!link || !title) continue;
    let url: string | undefined;
    try {
      url = realUrl(decodeEntities(link));
    } catch {
      continue;
    }
    if (!url || !/^https:\/\//i.test(url)) continue;
    const summary = tag("description") ?? tag("summary");
    const full = tag("content:encoded") ?? tag("content");
    out.push({
      title,
      url,
      source: tag("News:Source") ? strip(tag("News:Source")!) : tag("source") ? strip(tag("source")!) : undefined,
      published:
        (tag("pubDate") ?? tag("updated") ?? tag("published"))
          ? strip((tag("pubDate") ?? tag("updated") ?? tag("published"))!)
          : undefined,
      summary: summary ? strip(summary).slice(0, 1500) || undefined : undefined,
      content: full ? strip(full).slice(0, 14_000) || undefined : undefined
    });
  }
  return out;
}

/** Noticias recientes sobre un tema (RSS de Bing Noticias; el enlace real va en el parámetro `url` del redireccionamiento). */
export async function searchNews(
  topic: string,
  o: FetchDeps & { lang?: string; limit?: number } = {}
): Promise<NewsHit[]> {
  const q = topic.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!q) throw new Error("Tema vacío");
  const url = `https://www.bing.com/news/search?${new URLSearchParams({ q, format: "rss", setlang: o.lang ?? "es" }).toString()}`;
  const r = await get(url, { ...o, accept: "application/rss+xml,application/xml,text/xml", maxBytes: 1024 * 1024 });
  return parseFeed(decode(r.body, r.type), (l) => new URL(l).searchParams.get("url") ?? l).slice(0, o.limit ?? 8);
}

/** Feed RSS/Atom de un medio (muchos incluyen el texto completo o un resumen largo y permiten su uso como fuente). */
export async function fetchFeed(url: string, o: FetchDeps & { limit?: number } = {}): Promise<NewsHit[]> {
  const r = await get(url, {
    ...o,
    accept: "application/rss+xml,application/atom+xml,application/xml,text/xml",
    maxBytes: 3 * 1024 * 1024,
    truncate: true
  });
  const xml = decode(r.body, r.type);
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 8000)))
    throw new Error(
      /<html[\s>]|<!doctype html/i.test(xml.slice(0, 2000))
        ? "Devuelve una página HTML, no un feed (¿bloqueo anti-bot o URL cambiada?)"
        : "La URL no es un feed RSS/Atom"
    );
  return parseFeed(xml).slice(0, o.limit ?? 15);
}

export interface ResolvedArticle extends FetchedArticle {
  /** true si no se pudo leer la página y solo se dispone del texto del feed (resumen o contenido incluido). */
  limited: boolean;
  reason?: string;
}

/**
 * Convierte un titular del RSS en una noticia utilizable. Orden: texto completo del propio feed → lectura de la página →
 * resumen del feed (fuente LIMITADA). No se intenta eludir bloqueos de las webs (403, muros de pago): se usa lo que el feed ofrece.
 */
export async function articleFromHit(hit: NewsHit, o: FetchDeps = {}): Promise<ResolvedArticle> {
  if (hit.content && hit.content.length >= 600)
    return { url: hit.url, title: hit.title, content: hit.content, siteName: hit.source, limited: false };
  let reason: string | undefined;
  try {
    return { ...(await fetchArticle(hit.url, o)), siteName: hit.source, limited: false };
  } catch (e) {
    reason = (e as Error).message;
  }
  const body = [hit.content, hit.summary].filter(Boolean).sort((a, b) => b!.length - a!.length)[0];
  if (!body || body.length < 40)
    throw new Error(
      `No se pudo leer la página (${reason}) y el feed no incluye resumen. Pega el texto con --text o --file.`
    );
  return { url: hit.url, title: hit.title, content: body, siteName: hit.source, limited: true, reason };
}

/** HTML (p. ej. `content:encoded` de un feed) → texto plano con párrafos separados por línea en blanco. Sin scripts, estilos ni etiquetas. */
export function htmlToText(html: string): string {
  const s = removeComments(removeBlocks(html, ["script", "style", "noscript", "iframe", "svg"])).replace(
    /<\/(p|div|li|h[1-6]|blockquote|tr)>|<br\s*\/?>/gi,
    "\n\n"
  );
  return decodeEntities(stripTags(s))
    .split(/\n{2,}/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}
export const looksLikeHtml = (s: string) => /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i.test(s);
