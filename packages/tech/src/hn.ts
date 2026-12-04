import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Portada REAL de Hacker News (API pública de Algolia, sin clave) para las noticias de tecnología: solo se muestra si la noticia
 * trata de una historia que está AHORA en la portada. Los puntos y comentarios los pone Hacker News, nunca un modelo.
 */
export interface HnRow {
  /** Puesto por puntos entre las historias de la portada. */
  rank: number;
  title: string;
  points: number;
  comments: number;
  /** La historia de la que habla la noticia. */
  main: boolean;
}
export interface HnRanking {
  rows: HnRow[];
  asOf: string;
  source: string;
}
export interface HnOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const STOP = new Set([
  "para",
  "como",
  "pero",
  "sobre",
  "desde",
  "entre",
  "esta",
  "este",
  "estos",
  "that",
  "this",
  "with",
  "from",
  "your",
  "have",
  "will",
  "what",
  "when",
  "into",
  "about",
  "nuevo",
  "nueva",
  "anuncia",
  "llega",
  "show"
]);
const tokens = (s: string) => new Set((strip(s).match(/[a-z0-9][a-z0-9.+#]{2,}/g) ?? []).filter((t) => !STOP.has(t)));

interface Hit {
  title?: string;
  points?: number | null;
  num_comments?: number | null;
}

/** ¿La noticia habla de esta historia? Exige al menos dos palabras (o versiones) significativas en común. */
export function sameStory(news: string, hnTitle: string): boolean {
  const a = tokens(news),
    b = tokens(hnTitle);
  let shared = 0;
  for (const t of b) if (a.has(t)) shared++;
  return shared >= 2;
}

/** Se queda con 5 filas: las 4 primeras y la de la noticia (si no estaba entre ellas, entra en último lugar con su puesto real). */
export function pickRows(hits: Hit[], news: string): HnRow[] | undefined {
  const ranked = hits
    .filter((h) => typeof h.title === "string" && Number.isFinite(h.points) && (h.points as number) > 0)
    .sort((x, y) => (y.points as number) - (x.points as number))
    .map<HnRow>((h, k) => ({
      rank: k + 1,
      title: String(h.title).slice(0, 90),
      points: Math.round(h.points as number),
      comments: Math.max(0, Math.round(Number(h.num_comments ?? 0))),
      main: false
    }));
  const at = ranked.findIndex((r) => sameStory(news, r.title));
  if (at < 0) return undefined;
  ranked[at]!.main = true;
  return at < 5 ? ranked.slice(0, 5) : [...ranked.slice(0, 4), ranked[at]!];
}

/** Noticia → portada de Hacker News con su historia resaltada. undefined si la noticia no está en la portada o la API falla (con aviso). */
export async function resolveHackerNews(
  title: string,
  body: string,
  o: HnOptions = {}
): Promise<HnRanking | undefined> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, "front-page.json") : undefined;
  try {
    let hits: Hit[] | undefined;
    let asOf = now.toISOString();
    if (cacheFile) {
      try {
        const st = await stat(cacheFile);
        if (now.getTime() - st.mtimeMs < 30 * 60_000) {
          const j = JSON.parse(await readFile(cacheFile, "utf8")) as { hits: Hit[]; asOf: string };
          hits = j.hits;
          asOf = j.asOf;
        }
      } catch {
        /* sin caché */
      }
    }
    if (!hits) {
      const res = await f("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30", {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(15_000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      hits = ((await res.json()) as { hits?: Hit[] }).hits ?? [];
      if (cacheFile)
        await mkdir(path.dirname(cacheFile), { recursive: true })
          .then(() => writeFile(cacheFile, JSON.stringify({ hits, asOf })))
          .catch(() => undefined);
    }
    const rows = pickRows(hits, `${title} ${title} ${body.slice(0, 600)}`);
    return rows ? { rows, asOf: asOf.slice(0, 10), source: "Hacker News" } : undefined;
  } catch (e) {
    o.log?.(`ranking de Hacker News omitido: ${(e as Error).message}`);
    return undefined;
  }
}
