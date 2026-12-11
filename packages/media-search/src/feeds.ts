import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fetchFeed, type FetchDeps, type NewsHit } from "./index.js";
import { articleFromHit } from "./article.js";

/**
 * Catálogo de feeds RSS/Atom (≈ 830), derivado de https://github.com/plenaryapp/awesome-rss-feeds (CC0 1.0).
 * Regenerable con `node --import tsx tools/build-feed-catalog.ts <clon>`. Las URL no se han verificado una a una:
 * usa `cms feeds:check` en tu equipo para ver cuáles responden hoy.
 */
export interface CatalogFeed {
  id: string;
  title: string;
  url: string;
  description?: string;
  /** `country`: periódicos de un país; `topic`: lista temática. */
  kind: "country" | "topic";
  groups: string[];
  /** Categoría del proyecto (economy, technology, sports, science, culture, world, other) o `general` para prensa generalista de un país. */
  category: string;
  lang?: string;
  country?: string;
  /** false = tema poco adecuado para noticias (memes, belleza, moda…): se cataloga pero se oculta por defecto. */
  newsy: boolean;
  /** Catálogo de origen cuando no es el incluido (p. ej. «atlas»). */
  source?: string;
  tags?: string[];
}
export interface FeedQuery {
  kind?: "country" | "topic";
  group?: string;
  category?: string;
  lang?: string;
  q?: string;
  includeNonNews?: boolean;
  /** Solo feeds validados como utilizables (nota A/B con texto tratable). Los sin validar quedan fuera salvo `unchecked`. */
  onlyUsable?: boolean;
  unchecked?: boolean;
}

type Catalog = {
  feeds: CatalogFeed[];
  count: number;
  license: string;
  source: string;
  groupKinds: Record<string, "country" | "topic">;
  extras: { name: string; count: number; license: string; fetchedAt?: string }[];
};
let cache: Catalog | undefined;
export const normUrl = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.host.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`;
  } catch {
    return u;
  }
};

/**
 * Catálogo incluido (CC0) + catálogos EXTRA opcionales del usuario: todos los `*.json` de `CMS_CATALOG_DIR` (p. ej. el importado de Atlas Feed).
 * Los extra no se redistribuyen con el proyecto; si una URL ya está en el catálogo base, se fusionan sus grupos y etiquetas.
 */
export function loadCatalog(): Catalog {
  if (cache) return cache;
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/feeds.json");
  const base = JSON.parse(readFileSync(file, "utf8")) as Omit<Catalog, "extras">;
  const out: Catalog = { ...base, extras: [] };
  const dir = process.env.CMS_CATALOG_DIR;
  if (dir && existsSync(dir)) {
    const byUrl = new Map(out.feeds.map((f) => [normUrl(f.url), f]));
    for (const name of readdirSync(dir)
      .filter((n) => n.endsWith(".json") && !n.startsWith("feeds-health"))
      .sort()) {
      try {
        const x = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as {
          feeds: CatalogFeed[];
          license?: string;
          fetchedAt?: string;
          groupKinds?: Record<string, "country" | "topic">;
        };
        for (const f of x.feeds) {
          const prev = byUrl.get(normUrl(f.url));
          if (prev) {
            for (const g of f.groups) if (!prev.groups.includes(g)) prev.groups.push(g);
            prev.tags = [...new Set([...(prev.tags ?? []), ...(f.tags ?? [])])];
            continue;
          }
          out.feeds.push(f);
          byUrl.set(normUrl(f.url), f);
        }
        Object.assign(out.groupKinds, x.groupKinds ?? {});
        out.extras.push({
          name: name.replace(/\.json$/, ""),
          count: x.feeds.length,
          license: x.license ?? "desconocida",
          fetchedAt: x.fetchedAt
        });
      } catch {
        /* archivo extra dañado: se ignora */
      }
    }
  }
  cache = out;
  return out;
}
export function reloadCatalog(): Catalog {
  cache = undefined;
  healthCache = undefined;
  return loadCatalog();
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function listFeeds(q: FeedQuery = {}): CatalogFeed[] {
  const needle = q.q ? fold(q.q) : "";
  return loadCatalog().feeds.filter(
    (f) =>
      (q.includeNonNews || f.newsy) &&
      (!q.onlyUsable || isUsable(f.id, q.unchecked)) &&
      (!q.kind || f.kind === q.kind) &&
      (!q.group || f.groups.some((g) => fold(g) === fold(q.group!))) &&
      (!q.category || f.category === q.category) &&
      (!q.lang || (f.lang ?? "en") === q.lang) &&
      (!needle ||
        fold(`${f.title} ${f.description ?? ""} ${f.groups.join(" ")} ${(f.tags ?? []).join(" ")} ${f.url}`).includes(
          needle
        ))
  );
}

export interface FeedGroup {
  name: string;
  kind: "country" | "topic";
  count: number;
  lang?: string;
}
/** Países y temas con su número de feeds (por defecto solo los aptos para noticias). */
export function feedGroups(includeNonNews = false, onlyUsable = false): FeedGroup[] {
  const m = new Map<string, FeedGroup>();
  for (const f of loadCatalog().feeds) {
    if (!includeNonNews && !f.newsy) continue;
    if (onlyUsable && !isUsable(f.id)) continue;
    for (const g of f.groups) {
      const k = g;
      const e = m.get(k) ?? { name: g, kind: loadCatalog().groupKinds[g] ?? "topic", count: 0, lang: f.lang };
      e.count++;
      m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

/**
 * Comprobación estática de que un feed no apunta a la red interna (SSRF desde n8n o desde nuestras descargas): solo http/https en puertos
 * estándar, sin credenciales, sin IP literales, sin `localhost`, `*.local`, `*.internal` ni nombres de una sola etiqueta.
 */
export function isSafeFeedUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[") || h.includes(":")) return false;
  return (
    !/(^|\.)(localhost|local|internal|lan|home|corp|intranet|docker)$/.test(h) &&
    !h.endsWith(".host.docker.internal") &&
    h !== "host.docker.internal"
  );
}

/** Muchos feeds del catálogo están en http: nuestras descargas exigen https, así que se prueba primero su versión https. */
export const httpsUrl = (u: string) => u.replace(/^http:\/\//i, "https://");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** Exporta feeds como OPML (para importarlos en n8n, un lector RSS, etc.). */
export function toOpml(feeds: CatalogFeed[], title = "Media Factory"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="1.0"><head><title>${esc(title)}</title></head><body>\n${feeds.map((f) => `  <outline type="rss" text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(httpsUrl(f.url))}"${f.description ? ` description="${esc(f.description)}"` : ""}/>`).join("\n")}\n</body></opml>\n`;
}

/** Nota de cada feed según la validación real: la incluida con el catálogo y la tuya (`feeds:check` la guarda en CMS_CATALOG_DIR; la tuya manda). */
type Health = {
  checkedAt?: string;
  grades: Map<string, FeedGrade>;
  userCheckedAt?: string;
  /** id → [entradas, con texto completo, días desde la última, texto]. */ detail: Map<
    string,
    [number, number, number | null, string | null]
  >;
};
let healthCache: { dir: string | undefined; value: Health } | undefined;
export function feedHealth(): Health {
  // cacheado: se consulta por cada feed al filtrar el catálogo (miles de veces); `saveHealth` y `reloadCatalog` lo invalidan
  if (healthCache && healthCache.dir === process.env.CMS_CATALOG_DIR) return healthCache.value;
  const value = readHealth();
  healthCache = { dir: process.env.CMS_CATALOG_DIR, value };
  return value;
}
function readHealth(): Health {
  const read = (file: string) => {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as {
        checkedAt?: string;
        feeds: Record<string, [FeedGrade, number?, number?, (number | null)?, (string | null)?]>;
      };
    } catch {
      return undefined;
    }
  };
  const bundled = read(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/feeds-health.json"));
  const dir = process.env.CMS_CATALOG_DIR;
  const mine = dir ? read(path.join(dir, "feeds-health.local.json")) : undefined;
  const grades = new Map<string, FeedGrade>(),
    detail: Health["detail"] = new Map();
  for (const src of [bundled, mine])
    for (const [id, v] of Object.entries(src?.feeds ?? {})) {
      grades.set(id, v[0]);
      detail.set(id, [v[1] ?? 0, v[2] ?? 0, v[3] ?? null, v[4] ?? null]);
    }
  return { checkedAt: bundled?.checkedAt, grades, userCheckedAt: mine?.checkedAt, detail };
}
/** ¿Se puede usar este feed sin problemas? A/B sí; C/X no; sin validar solo si se pide `unchecked`. */
export function isUsable(id: string, unchecked = false): boolean {
  const g = feedHealth().grades.get(id);
  return g ? g === "A" || g === "B" : unchecked;
}
/** Guarda (fusionando con lo anterior) el resultado de un check en tu carpeta de catálogos: a partir de ahí el listado solo ofrece los buenos. */
export function saveHealth(results: FeedCheck[], dir = process.env.CMS_CATALOG_DIR): string | undefined {
  if (!dir) return undefined;
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "feeds-health.local.json");
  let prev: { feeds: Record<string, unknown[]> } = { feeds: {} };
  try {
    prev = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    /* primera vez */
  }
  for (const r of results)
    prev.feeds[r.id] = [r.grade ?? "X", r.items ?? 0, r.fullText ?? 0, r.newestDays ?? null, r.text ?? null];
  writeFileSync(file, JSON.stringify({ checkedAt: new Date().toISOString(), feeds: prev.feeds }));
  healthCache = undefined;
  return file;
}

export interface FeedCheck {
  id: string;
  title: string;
  url: string;
  ok: boolean;
  items?: number;
  fullText?: number;
  /** Días desde la entrada más reciente (si el feed trae fechas). */ newestDays?: number;
  /** Tratamiento del texto (solo con `deep`): full = el feed trae el texto; page = se lee la web; summary = solo resumen; none = nada utilizable. */ text?:
    | "full"
    | "page"
    | "summary"
    | "none";
  grade?: FeedGrade;
  error?: string;
  /** Host al que redirige el feed si es OTRO sitio (n8n sigue redirecciones sin validarlas: esos feeds no se suscriben solos). */
  redirect?: string;
  ms: number;
}
/**
 * Calidad para el pipeline: A = texto completo en la mayoría de entradas y activo (≤ 30 d); B = activo (≤ 90 d) con ≥ 5 entradas
 * (el resumen del RSS basta o se lee la web); C = responde pero con pocas entradas o desactualizado; X = no responde / no es un feed.
 */
export type FeedGrade = "A" | "B" | "C" | "X";
export function gradeFeed(r: {
  ok: boolean;
  items?: number;
  fullText?: number;
  newestDays?: number;
  text?: "full" | "page" | "summary" | "none";
}): FeedGrade {
  if (!r.ok) return "X";
  const items = r.items ?? 0,
    fresh = r.newestDays ?? 0; // sin fechas: no se penaliza
  if (r.text === "summary" || r.text === "none") return "C"; // validación profunda: sin texto tratable no es «utilizable sin problemas»
  if (items >= 5 && (r.fullText ?? 0) >= items / 2 && fresh <= 30) return "A";
  if (items >= 5 && fresh <= 90) return "B";
  return "C";
}
/** Comprueba qué feeds responden y cuántas entradas traen (y cuántas con texto completo). Solo GET públicos, con concurrencia limitada. */
export async function checkFeeds(
  feeds: CatalogFeed[],
  o: FetchDeps & {
    concurrency?: number;
    onResult?: (r: FeedCheck) => void;
    /** Además lee la noticia más reciente de cada feed para comprobar que su texto se puede extraer. */ deep?: boolean;
  } = {}
): Promise<FeedCheck[]> {
  const out: FeedCheck[] = [];
  let next = 0;
  // cortesía con cada servidor: ≥ 700 ms entre peticiones al mismo host y un reintento si responde 429 (límite de peticiones)
  const hostNext = new Map<string, number>();
  const polite = async (url: string) => {
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      /* url inválida: fetchFeed la rechazará */
    }
    const at = Math.max(Date.now(), hostNext.get(host) ?? 0);
    hostNext.set(host, at + 700);
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const worker = async () => {
    while (next < feeds.length) {
      const f = feeds[next++]!;
      const t0 = Date.now();
      let r: FeedCheck;
      let seen: string | undefined;
      const read = async (): Promise<NewsHit[]> => {
        await polite(f.url);
        return fetchFeed(httpsUrl(f.url), {
          ...o,
          timeoutMs: o.timeoutMs ?? 12_000,
          limit: 30,
          onFollow: (x) => void (seen = x.crossSite)
        });
      };
      try {
        const hits: NewsHit[] = await read().catch(async (e: Error & { retryAfter?: number }) => {
          if (e.message !== "HTTP 429") throw e;
          await sleep(Math.min(10_000, (e.retryAfter ?? 3) * 1000));
          return read();
        });
        const ts = hits.map((h) => Date.parse(h.published ?? "")).filter(Number.isFinite);
        const newestDays = ts.length ? Math.max(0, Math.round((Date.now() - Math.max(...ts)) / 86_400_000)) : undefined;
        r = {
          id: f.id,
          title: f.title,
          url: f.url,
          ok: hits.length > 0,
          items: hits.length,
          fullText: hits.filter((h) => (h.content?.length ?? 0) >= 600).length,
          newestDays,
          error: hits.length ? undefined : "sin entradas",
          ms: Date.now() - t0
        };
      } catch (e) {
        r = {
          id: f.id,
          title: f.title,
          url: f.url,
          ok: false,
          error: (e as Error).message.slice(0, 90),
          ms: Date.now() - t0
        };
      }
      if (o.deep && r.ok) {
        if ((r.fullText ?? 0) >= (r.items ?? 1) / 2) r.text = "full";
        else {
          try {
            const hits = await fetchFeed(httpsUrl(f.url), { ...o, timeoutMs: o.timeoutMs ?? 12_000, limit: 3 });
            await polite(hits[0]!.url);
            const art = await articleFromHit(hits[0]!, {
              fetch: o.fetch,
              lookup: o.lookup,
              timeoutMs: o.timeoutMs ?? 12_000
            });
            r.text =
              !art.limited && art.content.length >= 400 ? "page" : art.content.length >= 200 ? "summary" : "none";
          } catch {
            r.text = "none";
          }
        }
      }
      if (seen) r.redirect = seen;
      r.grade = gradeFeed(r);
      out.push(r);
      o.onResult?.(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 6, feeds.length) }, worker));
  return out;
}
