import { readFileSync } from "node:fs";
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
}
export interface FeedQuery { kind?: "country" | "topic"; group?: string; category?: string; lang?: string; q?: string; includeNonNews?: boolean }

let cache: { feeds: CatalogFeed[]; count: number; license: string; source: string; groupKinds: Record<string, "country" | "topic"> } | undefined;
export function loadCatalog() {
  if (!cache) {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/feeds.json");
    cache = JSON.parse(readFileSync(file, "utf8"));
  }
  return cache!;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function listFeeds(q: FeedQuery = {}): CatalogFeed[] {
  const needle = q.q ? fold(q.q) : "";
  return loadCatalog().feeds.filter((f) =>
    (q.includeNonNews || f.newsy) && (!q.kind || f.kind === q.kind) &&
    (!q.group || f.groups.some((g) => fold(g) === fold(q.group!))) && (!q.category || f.category === q.category) &&
    (!q.lang || (f.lang ?? "en") === q.lang) &&
    (!needle || fold(`${f.title} ${f.description ?? ""} ${f.groups.join(" ")} ${f.url}`).includes(needle)));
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

/** Muchos feeds del catálogo están en http: nuestras descargas exigen https, así que se prueba primero su versión https. */
export const httpsUrl = (u: string) => u.replace(/^http:\/\//i, "https://");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** Exporta feeds como OPML (para importarlos en n8n, un lector RSS, etc.). */
export function toOpml(feeds: CatalogFeed[], title = "Media Factory"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="1.0"><head><title>${esc(title)}</title></head><body>\n${feeds.map((f) => `  <outline type="rss" text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(httpsUrl(f.url))}"${f.description ? ` description="${esc(f.description)}"` : ""}/>`).join("\n")}\n</body></opml>\n`;
}

export interface FeedCheck { id: string; title: string; url: string; ok: boolean; items?: number; fullText?: number; error?: string; ms: number }
/** Comprueba qué feeds responden y cuántas entradas traen (y cuántas con texto completo). Solo GET públicos, con concurrencia limitada. */
export async function checkFeeds(feeds: CatalogFeed[], o: FetchDeps & { concurrency?: number; onResult?: (r: FeedCheck) => void } = {}): Promise<FeedCheck[]> {
  const out: FeedCheck[] = []; let next = 0;
  const worker = async () => {
    while (next < feeds.length) {
      const f = feeds[next++]!; const t0 = Date.now();
      let r: FeedCheck;
      try { const hits: NewsHit[] = await fetchFeed(httpsUrl(f.url), { ...o, timeoutMs: o.timeoutMs ?? 12_000, limit: 30 }); r = { id: f.id, title: f.title, url: f.url, ok: hits.length > 0, items: hits.length, fullText: hits.filter((h) => (h.content?.length ?? 0) >= 600).length, error: hits.length ? undefined : "sin entradas", ms: Date.now() - t0 }; }
      catch (e) { r = { id: f.id, title: f.title, url: f.url, ok: false, error: (e as Error).message.slice(0, 90), ms: Date.now() - t0 }; }
      out.push(r); o.onResult?.(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 6, feeds.length) }, worker));
  return out;
}
