import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { hasStandingsIntent, mentionedClubs, LEAGUES, seasonOf } from "./table.js";
import { retrying } from "./http.js";
import { BASKET_LEAGUES } from "./catalog.js";
import { isBasketball, isOtherSport, leagueName } from "./index.js";

/**
 * Jornada REAL de una liga (resultados de la última jornada jugada y, si la hay, la siguiente) con TheSportsDB (`eventsround`, que con la
 * clave gratuita trae la jornada entera). Las cifras las pone la API, nunca un modelo.
 */
export interface RoundMatch {
  home: string;
  away: string;
  homeScore?: number;
  awayScore?: number;
  date: string;
  homeBadge?: string;
  awayBadge?: string;
  homeBadgePath?: string;
  awayBadgePath?: string;
  /** El partido incluye a un club que nombra la noticia. */
  main: boolean;
}
export interface RoundData {
  league: string;
  season: string;
  round: number;
  /** «results» = jornada ya jugada (con marcadores); «fixtures» = jornada por jugar (solo emparejamientos y fecha). */
  kind: "results" | "fixtures";
  matches: RoundMatch[];
  source: string;
}
export interface RoundOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  retryMs?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const INTENT =
  /(?<![a-z])(jornada|resultados|resultado de la jornada|asi queda|asi han quedado|asi quedo|resumen de la jornada|proxima jornada|calendario)(?![a-z])/;
export const hasRoundIntent = (text: string) => INTENT.test(strip(text));
const NEXT = /(?<![a-z])(proxima jornada|proximos partidos|se juega|se jugara|calendario)(?![a-z])/;

interface Ev {
  strHomeTeam?: string;
  strAwayTeam?: string;
  intHomeScore?: string | null;
  intAwayScore?: string | null;
  strStatus?: string | null;
  dateEvent?: string;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
}
const https = (u?: string) => (u && u.startsWith("https://") ? u.replace(/\/tiny$/, "") : undefined);
const score = (v?: string | null) => (v != null && /^\d{1,2}$/.test(v) ? Number(v) : undefined);

/** Partidos de una jornada con resultado (terminados) o, en `fixtures`, sin jugar con fecha válida. */
export function toRound(evs: Ev[], kind: "results" | "fixtures", mentioned: (name: string) => boolean): RoundMatch[] {
  const out: RoundMatch[] = [];
  for (const e of evs) {
    if (!e.strHomeTeam || !e.strAwayTeam || !e.dateEvent || !/^\d{4}-\d{2}-\d{2}$/.test(e.dateEvent)) continue;
    const hs = score(e.intHomeScore),
      as = score(e.intAwayScore);
    const done = /^(FT|AET|PEN|Match Finished|Finished)/i.test(e.strStatus ?? "");
    if (kind === "results" && !(done && hs !== undefined && as !== undefined)) continue;
    if (kind === "fixtures" && done) continue;
    out.push({
      home: e.strHomeTeam,
      away: e.strAwayTeam,
      homeScore: kind === "results" ? hs : undefined,
      awayScore: kind === "results" ? as : undefined,
      date: e.dateEvent,
      homeBadge: https(e.strHomeTeamBadge),
      awayBadge: https(e.strAwayTeamBadge),
      main: mentioned(e.strHomeTeam) || mentioned(e.strAwayTeam)
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Noticia → jornada real. Solo si el texto habla de la jornada/resultados y nombra una liga (o clubes de una). Por defecto, la última
 * jornada jugada (≥ 4 partidos terminados); si el texto habla de la próxima, sus emparejamientos. Lanza si la API falla.
 */
export async function resolveRound(title: string, body: string, o: RoundOptions = {}): Promise<RoundData | undefined> {
  const text = `${title} ${title} ${body}`;
  const bk = isBasketball(text);
  if (!hasRoundIntent(text) || (!bk && isOtherSport(text))) return undefined;
  const t = strip(text);
  // «tras la jornada 15, el Barça lidera con 45 puntos» habla de la tabla, no de los resultados: manda la clasificación
  if (!bk && hasStandingsIntent(text) && !/(?<![a-z])(resultados|asi queda|asi han quedado|asi quedo)(?![a-z])/.test(t))
    return undefined;
  const clubs = mentionedClubs(text, bk ? "Basketball" : "Soccer");
  const named = (bk ? BASKET_LEAGUES : LEAGUES).filter((l) =>
    l.aliases.some((a) => new RegExp(`(?<![a-z0-9])${strip(a)}(?![a-z0-9])`).test(t))
  );
  const lg = named[0];
  if (!lg) return undefined; // sin liga nombrada no se adivina (los clubes de una misma liga no bastan: pueden jugar copa)
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123"),
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, `${lg.id}-${now.toISOString().slice(0, 10)}.json`) : undefined;
  const wantNext = NEXT.test(t);
  const cacheKey = `${wantNext ? "n" : "r"}`;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile + cacheKey);
      if (now.getTime() - st.mtimeMs < 3 * 3_600_000)
        return (JSON.parse(await readFile(cacheFile + cacheKey, "utf8")) as RoundData | null) ?? undefined;
    } catch {
      /* sin caché */
    }
  }
  const base = `https://www.thesportsdb.com/api/v1/json/${key}`;
  const next = (
    (await getJson(f, `${base}/eventsnextleague.php?id=${lg.id}`)) as { events?: { intRound?: string | null }[] | null }
  ).events?.[0]?.intRound;
  const nr = next && /^\d{1,2}$/.test(next) ? Number(next) : undefined;
  const mentioned = (name: string) =>
    clubs.some((c) => {
      const x = strip(name),
        y = strip(c.name);
      return x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x)));
    });
  let out: RoundData | undefined;
  if (nr) {
    const season = seasonOf(now);
    const tries: [number, "results" | "fixtures"][] = wantNext
      ? [
          [nr, "fixtures"],
          [nr - 1, "results"]
        ]
      : [
          [nr - 1, "results"],
          [nr - 2, "results"]
        ];
    for (const [r, kind] of tries) {
      if (r < 1) continue;
      const evs =
        ((await getJson(f, `${base}/eventsround.php?id=${lg.id}&r=${r}&s=${season}`)) as { events?: Ev[] | null })
          .events ?? [];
      const matches = toRound(evs, kind, mentioned);
      // una jornada a medias (solo se han jugado unos partidos) no es «los resultados de la jornada»
      if (matches.length >= 4 && matches.length >= evs.length * 0.7) {
        out = { league: leagueName(lg.name), season, round: r, kind, matches, source: "TheSportsDB" };
        break;
      }
    }
  }
  if (cacheFile) {
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile + cacheKey, JSON.stringify(out ?? null)))
      .catch(() => undefined);
  }
  return out;
}
