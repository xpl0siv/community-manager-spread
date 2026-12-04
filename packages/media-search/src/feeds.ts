import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fetchFeed, type FetchDeps, type NewsHit } from "./index.js";

/**
 * Catálogo de feeds RSS/Atom (≈ 830), derivado de https://github.com/plenaryapp/awesome-rss-feeds (CC0 1.0).
 * Regenerable con `node --import tsx tools/build-feed-catalog.ts <clon>`. Las URL no se han verificado una a una:
 * usa `cms feeds:check` en tu equipo para ver cuáles responden hoy.
 */
export interface CatalogFeed {
  id: string; title: string; url: string; description?: string;
  /** `country`: periódicos de un país; `topic`: lista temática. */
  kind: "country" | "topic"; groups: string[];
  /** Categoría del proyecto (economy, technology, sports, science, culture, world, other) o `general` para prensa generalista de un país. */
  category: string; lang?: string; country?: string;
  /** false = tema poco adecuado para noticias (memes, belleza, moda…): se cataloga pero se oculta por defecto. */
  newsy: boolean;
  /** Catálogo de origen cuando no es el incluido (p. ej. «atlas»). */
  source?: string; tags?: string[];
}
export interface FeedQuery { kind?: "country" | "topic"; group?: string; category?: string; lang?: string; q?: string; includeNonNews?: boolean }

type Catalog = { feeds: CatalogFeed[]; count: number; license: string; source: string; groupKinds: Record<string, "country" | "topic">; extras: { name: string; count: number; license: string; fetchedAt?: string }[] };
let cache: Catalog | undefined;
const normUrl = (u: string) => { try { const x = new URL(u); return `${x.host.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`; } catch { return u; } };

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
    for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
      try {
        const x = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as { feeds: CatalogFeed[]; license?: string; fetchedAt?: string; groupKinds?: Record<string, "country" | "topic"> };
        for (const f of x.feeds) {
          const prev = byUrl.get(normUrl(f.url));
          if (prev) { for (const g of f.groups) if (!prev.groups.includes(g)) prev.groups.push(g); prev.tags = [...new Set([...(prev.tags ?? []), ...(f.tags ?? [])])]; continue; }
          out.feeds.push(f); byUrl.set(normUrl(f.url), f);
        }
        Object.assign(out.groupKinds, x.groupKinds ?? {});
        out.extras.push({ name: name.replace(/\.json$/, ""), count: x.feeds.length, license: x.license ?? "desconocida", fetchedAt: x.fetchedAt });
      } catch { /* archivo extra dañado: se ignora */ }
    }
  }
  cache = out;
  return out;
}
export function reloadCatalog(): Catalog { cache = undefined; return loadCatalog(); }

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function listFeeds(q: FeedQuery = {}): CatalogFeed[] {
  const needle = q.q ? fold(q.q) : "";
  return loadCatalog().feeds.filter((f) =>
    (q.includeNonNews || f.newsy) && (!q.kind || f.kind === q.kind) &&
    (!q.group || f.groups.some((g) => fold(g) === fold(q.group!))) && (!q.category || f.category === q.category) &&
    (!q.lang || (f.lang ?? "en") === q.lang) &&
    (!needle || fold(`${f.title} ${f.description ?? ""} ${f.groups.join(" ")} ${(f.tags ?? []).join(" ")} ${f.url}`).includes(needle)));
}

export interface FeedGroup { name: string; kind: "country" | "topic"; count: number; lang?: string }
/** Países y temas con su número de feeds (por defecto solo los aptos para noticias). */
export function feedGroups(includeNonNews = false): FeedGroup[] {
  const m = new Map<string, FeedGroup>();
  for (const f of loadCatalog().feeds) {
    if (!includeNonNews && !f.newsy) continue;
    for (const g of f.groups) {
      const k = g;
      const e = m.get(k) ?? { name: g, kind: loadCatalog().groupKinds[g] ?? "topic", count: 0, lang: f.lang };
      e.count++; m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

/**
 * Comprobación estática de que un feed no apunta a la red interna (SSRF desde n8n o desde nuestras descargas): solo http/https en puertos
 * estándar, sin credenciales, sin IP literales, sin `localhost`, `*.local`, `*.internal` ni nombres de una sola etiqueta.
 */
export function isSafeFeedUrl(raw: string): boolean {
  let u: URL; try { u = new URL(raw); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[") || h.includes(":")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp|intranet|docker)$/.test(h) && !h.endsWith(".host.docker.internal") && h !== "host.docker.internal";
}

/** Muchos feeds del catálogo están en http: nuestras descargas exigen https, así que se prueba primero su versión https. */
export const httpsUrl = (u: string) => u.replace(/^http:\/\//i, "https://");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** Exporta feeds como OPML (para importarlos en n8n, un lector RSS, etc.). */
export function toOpml(feeds: CatalogFeed[], title = "Media Factory"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="1.0"><head><title>${esc(title)}</title></head><body>\n${feeds.map((f) => `  <outline type="rss" text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(httpsUrl(f.url))}"${f.description ? ` description="${esc(f.description)}"` : ""}/>`).join("\n")}\n</body></opml>\n`;
}

/** Estado de salud de cada feed según la última validación real publicada con el catálogo (id → nota). Vacío si no hay datos. */
export function feedHealth(): { checkedAt?: string; grades: Map<string, FeedGrade> } {
  try {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/feeds-health.json");
    const j = JSON.parse(readFileSync(file, "utf8")) as { checkedAt?: string; feeds: Record<string, [FeedGrade]> };
    return { checkedAt: j.checkedAt, grades: new Map(Object.entries(j.feeds).map(([id, v]) => [id, v[0]])) };
  } catch { return { grades: new Map() }; }
}

export interface FeedCheck { id: string; title: string; url: string; ok: boolean; items?: number; fullText?: number; /** Días desde la entrada más reciente (si el feed trae fechas). */ newestDays?: number; grade?: FeedGrade; error?: string; ms: number }
/**
 * Calidad para el pipeline: A = texto completo en la mayoría de entradas y activo (≤ 30 d); B = activo (≤ 90 d) con ≥ 5 entradas
 * (el resumen del RSS basta o se lee la web); C = responde pero con pocas entradas o desactualizado; X = no responde / no es un feed.
 */
export type FeedGrade = "A" | "B" | "C" | "X";
export function gradeFeed(r: { ok: boolean; items?: number; fullText?: number; newestDays?: number }): FeedGrade {
  if (!r.ok) return "X";
  const items = r.items ?? 0, fresh = r.newestDays ?? 0; // sin fechas: no se penaliza
  if (items >= 5 && (r.fullText ?? 0) >= items / 2 && fresh <= 30) return "A";
  if (items >= 5 && fresh <= 90) return "B";
  return "C";
}
/** Comprueba qué feeds responden y cuántas entradas traen (y cuántas con texto completo). Solo GET públicos, con concurrencia limitada. */
export async function checkFeeds(feeds: CatalogFeed[], o: FetchDeps & { concurrency?: number; onResult?: (r: FeedCheck) => void } = {}): Promise<FeedCheck[]> {
  const out: FeedCheck[] = []; let next = 0;
  // cortesía con cada servidor: ≥ 700 ms entre peticiones al mismo host y un reintento si responde 429 (límite de peticiones)
  const hostNext = new Map<string, number>();
  const polite = async (url: string) => {
    let host = ""; try { host = new URL(url).hostname; } catch { /* url inválida: fetchFeed la rechazará */ }
    const at = Math.max(Date.now(), hostNext.get(host) ?? 0); hostNext.set(host, at + 700);
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const worker = async () => {
    while (next < feeds.length) {
      const f = feeds[next++]!; const t0 = Date.now();
      let r: FeedCheck;
      const read = async (): Promise<NewsHit[]> => { await polite(f.url); return fetchFeed(httpsUrl(f.url), { ...o, timeoutMs: o.timeoutMs ?? 12_000, limit: 30 }); };
      try { const hits: NewsHit[] = await read().catch(async (e: Error & { retryAfter?: number }) => { if (e.message !== "HTTP 429") throw e; await sleep(Math.min(10_000, (e.retryAfter ?? 3) * 1000)); return read(); }); const ts = hits.map((h) => Date.parse(h.published ?? "")).filter(Number.isFinite); const newestDays = ts.length ? Math.max(0, Math.round((Date.now() - Math.max(...ts)) / 86_400_000)) : undefined;
        r = { id: f.id, title: f.title, url: f.url, ok: hits.length > 0, items: hits.length, fullText: hits.filter((h) => (h.content?.length ?? 0) >= 600).length, newestDays, error: hits.length ? undefined : "sin entradas", ms: Date.now() - t0 }; }
      catch (e) { r = { id: f.id, title: f.title, url: f.url, ok: false, error: (e as Error).message.slice(0, 90), ms: Date.now() - t0 }; }
      r.grade = gradeFeed(r);
      out.push(r); o.onResult?.(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 6, feeds.length) }, worker));
  return out;
}
