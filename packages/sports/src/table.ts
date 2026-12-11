import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { clubsOf, type Club, type Sport } from "./catalog.js";
import { retrying } from "./http.js";
import { ESPN_SOCCER, fetchEspnTable, fetchEuroleagueTable, fetchNbaTable } from "./espn.js";
import { isBasketball, isOtherSport } from "./index.js";
import { resolveMotor } from "./motor.js";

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
  /** Texto de la columna central si no es la diferencia de goles (baloncesto: derrotas). */
  mid?: string;
}
export interface Standings {
  league: string;
  season: string;
  /** Fecha de la última actualización de la tabla (AAAA-MM-DD). */
  asOf: string;
  rows: TableRow[];
  source: string;
  /** Cabeceras de las tres columnas si no son PJ / DG / PTS (baloncesto: PJ / D / V). */
  heads?: [string, string, string];
}
export interface TableOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  /** Espera base (ms) entre reintentos tras un 429; solo los tests la acortan. */
  retryMs?: number;
  /** Usar ESPN / Euroliga (tablas completas) antes que TheSportsDB (5 filas). Por defecto sí. */
  full?: boolean;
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
    const badge = r.strBadge && r.strBadge.startsWith("https://") ? r.strBadge.replace(/\/tiny$/, "") : undefined;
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
/** Filas que se muestran de una tabla completa: los primeros, los clubes de la noticia y, si habla de descenso, los últimos (máx. 8). */
export function pickRows(rows: TableRow[], mentioned: (team: string) => boolean, bottom: boolean): TableRow[] {
  const keep = new Set<number>();
  rows.slice(0, 4).forEach((r) => keep.add(r.pos));
  for (const r of rows) if (mentioned(r.team)) keep.add(r.pos);
  if (bottom) rows.slice(-3).forEach((r) => keep.add(r.pos));
  const out = rows.filter((r) => keep.has(r.pos));
  // más de 8: se quitan primero los de mitad de tabla que no nombra la noticia
  while (out.length > 8) {
    const i = out.findIndex((r, k) => k >= 4 && !mentioned(r.team) && !(bottom && rows.slice(-3).includes(r)));
    if (i < 0) break;
    out.splice(i, 1);
  }
  return out.map((r) => ({ ...r, main: mentioned(r.team) }));
}
/** ¿Nombra el texto a este equipo de la tabla? Nombre entero o su palabra más distintiva (≥ 5 letras y única entre las filas): sirve para clubes fuera del catálogo. */
export function teamNamed(text: string, team: string, rows: { team: string }[]): boolean {
  const norm = (s: string) =>
    strip(s)
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const t = ` ${norm(text)} `,
    n = norm(team);
  if (t.includes(` ${n} `)) return true;
  const words = n.split(" ").filter((w) => w.length >= 5 && !["real", "club", "futbol", "athletic"].includes(w));
  return words.some(
    (w) => t.includes(` ${w} `) && rows.filter((r) => ` ${norm(r.team)} `.includes(` ${w} `)).length === 1
  );
}
const BOTTOM = /(?<![a-z])(descenso|descender|descienden|colista|permanencia|salvacion|zona roja|cola)(?![a-z])/;

async function basketStandings(
  text: string,
  f: typeof fetch,
  now: Date,
  o: TableOptions
): Promise<Standings | undefined> {
  const t = strip(text);
  const clubs = mentionedClubs(text, "Basketball");
  const hit = (team: string) => clubs.some((c) => same(c.name, team));
  const heads: [string, string, string] = ["PJ", "D", "V"];
  const fix = (s: Standings, bottom: boolean): Standings => ({
    ...s,
    heads,
    rows: pickRows(s.rows, hit, bottom).map((r) => ({ ...r, mid: String(r.gd) }))
  });
  try {
    if (/(?<![a-z0-9])(euroliga|euroleague)(?![a-z0-9])/.test(t)) {
      const s = await fetchEuroleagueTable(f, now);
      return s && fix(s, BOTTOM.test(t));
    }
    if (/(?<![a-z0-9])nba(?![a-z0-9])/.test(t)) {
      const [east, west] = [await fetchNbaTable("east", f, now), await fetchNbaTable("west", f, now)];
      const inWest = west?.rows.some((r) => hit(r.team)) && !east?.rows.some((r) => hit(r.team));
      const s = inWest ? west : east;
      return s && fix(s, false);
    }
  } catch (e) {
    o.log?.(`clasificación de baloncesto omitida: ${(e as Error).message}`);
  }
  return undefined; // ACB y otras: no hay tabla en una fuente gratuita fiable
}

export async function resolveStandings(
  title: string,
  body: string,
  o: TableOptions = {}
): Promise<Standings | undefined> {
  const text = `${title} ${title} ${body}`;
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123"),
    now = (o.now ?? (() => new Date()))();
  if (o.full !== false) {
    // Fórmula 1 y tenis: su propio ranking (antes de la guarda de «otro deporte»)
    const m = await resolveMotor(text, f, now, o.cacheDir).catch((e) => {
      o.log?.(`ranking de F1/tenis omitido: ${(e as Error).message}`);
      return undefined;
    });
    if (m) return m;
  }
  if (!hasStandingsIntent(text)) return undefined;
  if (isBasketball(text)) return o.full === false ? undefined : basketStandings(text, f, now, o);
  if (isOtherSport(text)) return undefined;
  const clubs = mentionedClubs(text);
  // 1) tabla COMPLETA de ESPN (cualquier liga de fútbol, también Segunda y Champions); si falla o no hay, TheSportsDB (5 filas)
  if (o.full !== false) {
    const ts = strip(text);
    const aliasRe = (as: string[]) =>
      new RegExp(`(?<![a-z0-9])(?:${as.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`);
    const namedE = ESPN_SOCCER.filter((l) => aliasRe(l.aliases).test(ts));
    // «la liga» no debe disparar la Segunda por «la liga 2»: se prefiere la liga de alias más largo que aparece
    const best = namedE.sort(
      (a, b) =>
        Math.max(...b.aliases.map((x) => (aliasRe([x]).test(ts) ? x.length : 0))) -
        Math.max(...a.aliases.map((x) => (aliasRe([x]).test(ts) ? x.length : 0)))
    );
    const cands = best.length ? best.slice(0, 1) : clubs.length ? ESPN_SOCCER.slice(1, 6) : [];
    for (const l of cands) {
      try {
        const s = await fetchEspnTable(l, f, now, o.cacheDir);
        if (!s) continue;
        const hit = (team: string) => clubs.some((c) => same(c.name, team)) || teamNamed(text, team, s.rows);
        if (!best.length && !s.rows.some((r) => hit(r.team))) continue;
        return { ...s, rows: pickRows(s.rows, hit, BOTTOM.test(ts)) };
      } catch (e) {
        o.log?.(`tabla completa omitida (${l.name}): ${(e as Error).message}`);
      }
    }
  }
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
