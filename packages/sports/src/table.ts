import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { clubsOf, type Club, type Sport } from "./catalog.js";
import { retrying } from "./http.js";
import { isOtherSport } from "./index.js";

/**
 * Clasificación REAL de una liga (TheSportsDB) para las noticias deportivas que hablan de la tabla, el liderato o los puntos.
 * Las cifras las pone la API, nunca un modelo. Con la clave gratuita («123») la API devuelve solo las 5 primeras filas.
 */
export interface TableRow {
  pos: number;
  team: string;
  played: number;
  gd: number;
  pts: number;
  badge?: string;
  badgePath?: string;
  /** El club del que habla la noticia. */
  main: boolean;
}
export interface Standings {
  league: string;
  season: string;
  /** Fecha de la última actualización de la tabla (AAAA-MM-DD). */
  asOf: string;
  rows: TableRow[];
  source: string;
}
export interface TableOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  /** Espera base (ms) entre reintentos tras un 429; solo los tests la acortan. */
  retryMs?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const LEAGUES = [
  { id: "4335", name: "La Liga", aliases: ["la liga", "laliga", "liga espanola", "primera division"] },
  { id: "4328", name: "Premier League", aliases: ["premier league", "premier"] },
  { id: "4332", name: "Serie A", aliases: ["serie a", "calcio"] },
  { id: "4331", name: "Bundesliga", aliases: ["bundesliga"] },
  { id: "4334", name: "Ligue 1", aliases: ["ligue 1", "ligue one"] }
] as const;

const INTENT =
  /(?<![a-z])(clasificacion|tabla|liderato|lidera|lider|puntos|jornada|puesto|posicion|zona de descenso|descenso|champions)(?![a-z])/;
/** ¿La noticia habla de la clasificación (liderato, puntos, puesto…)? */
export const hasStandingsIntent = (text: string) => INTENT.test(strip(text));

const wordRe = (aliases: readonly string[]) =>
  new RegExp(`(?<![a-z0-9])(?:${aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`);
/** Todos los clubes del catálogo que aparecen en el texto. */
export const mentionedClubs = (text: string, sport: Sport = "Soccer"): Club[] => {
  const t = strip(text);
  return clubsOf(sport).filter((c) => wordRe(c.aliases).test(t));
};
const mentionedLeagues = (text: string) => {
  const t = strip(text);
  return LEAGUES.filter((l) => wordRe(l.aliases).test(t));
};

const flat = (s: string) =>
  strip(s)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const same = (a: string, b: string) => {
  const x = flat(a),
    y = flat(b);
  return x === y || x.includes(y) || y.includes(x);
};

/** Temporada europea en curso (de julio a junio): «2026-2027». */
export function seasonOf(now: Date, back = 0): string {
  const y = now.getUTCFullYear() - (now.getUTCMonth() < 6 ? 1 : 0) - back;
  return `${y}-${y + 1}`;
}

interface Row {
  intRank?: string;
  strTeam?: string;
  strBadge?: string;
  intPlayed?: string;
  intGoalDifference?: string;
  intPoints?: string;
  strLeague?: string;
  dateUpdated?: string;
}
const int = (v?: string) => (v !== undefined && /^-?\d{1,4}$/.test(v) ? Number(v) : undefined);

/** Convierte las filas de la API en una tabla válida (puesto, partidos, diferencia de goles y puntos enteros) o undefined. */
export function toStandings(rows: Row[], season: string, leagueName: string): Standings | undefined {
  const out: TableRow[] = [];
  for (const r of rows) {
    const pos = int(r.intRank),
      played = int(r.intPlayed),
      gd = int(r.intGoalDifference),
      pts = int(r.intPoints);
    if (!r.strTeam || pos === undefined || played === undefined || gd === undefined || pts === undefined) continue;
    const badge = r.strBadge && /^https:\/\//.test(r.strBadge) ? r.strBadge.replace(/\/tiny$/, "") : undefined;
    out.push({ pos, team: r.strTeam, played, gd, pts, badge, main: false });
  }
  if (out.length < 3) return undefined;
  out.sort((a, b) => a.pos - b.pos);
  return {
    league: leagueName,
    season,
    asOf: (rows.find((r) => r.dateUpdated)?.dateUpdated ?? "").slice(0, 10),
    rows: out,
    source: "TheSportsDB"
  };
}

async function fetchLeague(
  l: (typeof LEAGUES)[number],
  f: typeof fetch,
  key: string,
  now: Date,
  cacheDir?: string
): Promise<Standings | undefined> {
  const cacheFile = cacheDir ? path.join(cacheDir, `${l.id}-${now.toISOString().slice(0, 10)}.json`) : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 3 * 3_600_000)
        return (JSON.parse(await readFile(cacheFile, "utf8")) as Standings | null) ?? undefined;
    } catch {
      /* sin caché */
    }
  }
  let found: Standings | undefined;
  for (const back of [0, 1]) {
    const season = seasonOf(now, back);
    const res = await f(`https://www.thesportsdb.com/api/v1/json/${key}/lookuptable.php?l=${l.id}&s=${season}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    found = toStandings((j as { table?: Row[] | null }).table ?? [], season, l.name);
    if (found) break; // al empezar la temporada la nueva aún puede estar vacía: se prueba la anterior
  }
  if (cacheFile) {
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile, JSON.stringify(found ?? null)))
      .catch(() => undefined);
  }
  return found;
}

/** Contrasta «líder» del texto con la tabla real: si una frase da por líder a un club que no va primero. */
export function contrastLeader(text: string, s: Standings): { ok: boolean; club: string; real: number } | undefined {
  for (const sentence of strip(text).split(/[.!?\n]+/)) {
    if (!/(?<![a-z])(lidera|lider|liderato|primer puesto|primera posicion)(?![a-z])/.test(sentence)) continue;
    if (/(?<![a-z])(no|pierde|perdio|deja)(?![a-z])/.test(sentence)) continue; // «pierde el liderato», «no es líder»: no se afirma
    for (const club of mentionedClubs(sentence)) {
      const row = s.rows.find((r) => same(club.name, r.team));
      if (row) return { ok: row.pos === 1, club: row.team, real: row.pos };
    }
  }
  return undefined;
}

/**
 * Noticia → clasificación real. Solo si el texto habla de la tabla. La liga sale de su nombre en el texto o de los clubes
 * mencionados (se buscan en las 5 grandes ligas). Los clubes mencionados quedan marcados. Lanza si la API falla.
 */
export async function resolveStandings(
  title: string,
  body: string,
  o: TableOptions = {}
): Promise<Standings | undefined> {
  const text = `${title} ${title} ${body}`;
  if (!hasStandingsIntent(text) || isOtherSport(text)) return undefined;
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123"),
    now = (o.now ?? (() => new Date()))();
  const clubs = mentionedClubs(text);
  const named = mentionedLeagues(text);
  const candidates = named.length ? named : clubs.length ? LEAGUES : [];
  for (const l of candidates) {
    let s: Standings | undefined;
    try {
      s = await fetchLeague(l, f, key, now, o.cacheDir);
    } catch (e) {
      o.log?.(`clasificación omitida (${l.name}): ${(e as Error).message}`);
      if (named.length) return undefined;
      continue;
    }
    if (!s) continue;
    const hit = s.rows.filter((r) => clubs.some((c) => same(c.name, r.team)));
    if (!hit.length && !named.length) continue; // la liga no se dijo y el club no está en estas filas
    for (const r of hit) r.main = true;
    return { ...s, rows: s.rows.slice(0, 6) };
  }
  return undefined;
}
