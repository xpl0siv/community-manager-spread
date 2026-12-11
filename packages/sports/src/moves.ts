import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { retrying } from "./http.js";
import { isOtherSport, leagueName } from "./index.js";
import { LEAGUES, seasonOf } from "./table.js";

/**
 * Ascensos y descensos REALES de una liga: se comparan los equipos de la temporada en curso con los de la anterior (los emparejamientos de
 * las dos primeras jornadas, `eventsround`, nombran a los 20 equipos también con la clave gratuita). Las cifras las pone la API.
 */
export interface MoveTeam {
  name: string;
  badge?: string;
  badgePath?: string;
}
export interface MovesData {
  league: string;
  season: string;
  prevSeason: string;
  /** Equipos que están esta temporada y no estaban en la anterior. */
  promoted: MoveTeam[];
  /** Equipos de la temporada anterior que ya no están. */
  relegated: MoveTeam[];
  stay: number;
  source: string;
}
export interface MovesOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  retryMs?: number;
}
const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const INTENT =
  /(?<![a-z])(ascenso|ascensos|ascendido|ascendidos|ascienden|suben|subio|subieron|descenso|descensos|descendido|descendidos|descienden|bajan|bajaron|quedo fuera|quedan fuera|equipos de la liga|nuevos equipos)(?![a-z])/;
export const hasMovesIntent = (text: string) => INTENT.test(strip(text));

interface Ev {
  strHomeTeam?: string;
  strAwayTeam?: string;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
}
async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const https = (u?: string) => (u && u.startsWith("https://") ? u.replace(/\/tiny$/, "") : undefined);

/** Equipos nombrados en unas jornadas (nombre → escudo). */
export function teamsOf(rounds: Ev[][]): Map<string, MoveTeam> {
  const out = new Map<string, MoveTeam>();
  for (const evs of rounds)
    for (const e of evs) {
      for (const [n, b] of [
        [e.strHomeTeam, e.strHomeTeamBadge],
        [e.strAwayTeam, e.strAwayTeamBadge]
      ] as const)
        if (n && !out.has(n)) out.set(n, { name: n, badge: https(b) });
    }
  return out;
}

/** Diferencia entre dos temporadas. Solo vale si ambas traen entre 16 y 24 equipos (una liga completa) y cambian < 8. */
export function diffTeams(prev: Map<string, MoveTeam>, cur: Map<string, MoveTeam>) {
  const ok = (m: Map<string, MoveTeam>) => m.size >= 16 && m.size <= 24;
  if (!ok(prev) || !ok(cur)) return undefined;
  const promoted = [...cur.values()].filter((t) => !prev.has(t.name));
  const relegated = [...prev.values()].filter((t) => !cur.has(t.name));
  if (promoted.length > 8 || relegated.length > 8) return undefined;
  return { promoted, relegated, stay: cur.size - promoted.length };
}

/** Noticia → ascensos y descensos reales. Solo si el texto los pide y nombra una liga. Lanza si la API falla. */
export async function resolveMoves(title: string, body: string, o: MovesOptions = {}): Promise<MovesData | undefined> {
  const text = `${title} ${title} ${body}`;
  if (!hasMovesIntent(text) || isOtherSport(text)) return undefined;
  const t = strip(text);
  const lg = LEAGUES.find((l) => l.aliases.some((a) => new RegExp(`(?<![a-z0-9])${strip(a)}(?![a-z0-9])`).test(t)));
  if (!lg) return undefined;
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123"),
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, `${lg.id}-${seasonOf(now)}.json`) : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 24 * 3_600_000)
        return (JSON.parse(await readFile(cacheFile, "utf8")) as MovesData | null) ?? undefined;
    } catch {
      /* sin caché */
    }
  }
  const base = `https://www.thesportsdb.com/api/v1/json/${key}`;
  const season = seasonOf(now),
    prevSeason = seasonOf(now, 1);
  const rounds = async (s: string) => {
    const out: Ev[][] = [];
    for (const r of [1, 2])
      out.push(
        ((await getJson(f, `${base}/eventsround.php?id=${lg.id}&r=${r}&s=${s}`)) as { events?: Ev[] | null }).events ??
          []
      );
    return teamsOf(out);
  };
  const d = diffTeams(await rounds(prevSeason), await rounds(season));
  const out: MovesData | undefined =
    d && (d.promoted.length || d.relegated.length)
      ? { league: leagueName(lg.name), season, prevSeason, ...d, source: "TheSportsDB" }
      : undefined;
  if (cacheFile) {
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile, JSON.stringify(out ?? null)))
      .catch(() => undefined);
  }
  return out;
}
