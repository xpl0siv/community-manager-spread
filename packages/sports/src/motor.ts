import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Standings, TableRow } from "./table.js";

/**
 * Clasificaciones de Fórmula 1 (Jolpica-F1, sucesor comunitario de Ergast, sin clave) y rankings de tenis ATP/WTA (ESPN, JSON público NO
 * oficial). Las cifras las pone la fuente, nunca un modelo. Reutilizan la escena `table`:
 *  - F1: columna 1 = victorias (VIC), 2 = equipo (pilotos) o país (constructores), 3 = puntos.
 *  - Tenis: columna 1 = puesto anterior (ANT), 2 = movimiento, 3 = puntos.
 */
const JOLPICA = "https://api.jolpi.ca/ergast/f1/current";
const ESPN_RANK = "https://site.api.espn.com/apis/site/v2/sports/tennis";
const OK_FLAG = /^https:\/\/a\.espncdn\.com\//;

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const F1 =
  /(?<![a-z0-9])(formula 1|formula uno|f1|gran premio|mundial de pilotos|mundial de constructores|escuderia)(?![a-z0-9])/;
const TENNIS = /(?<![a-z0-9])(tenis|atp|wta|tenista|grand slam)(?![a-z0-9])/;
const WTA = /(?<![a-z0-9])(wta|tenista femenina|femenino|femenina)(?![a-z0-9])/;
const TEAMS = /(?<![a-z0-9])(constructores|escuderias|escuderia|equipos)(?![a-z0-9])/;
const INTENT =
  /(?<![a-z0-9])(clasificacion|ranking|ranquin|tabla|lider|lidera|liderato|puntos|numero uno|numero 1|mundial|puesto)(?![a-z0-9])/;

export type MotorKind = "f1" | "atp" | "wta";
/** ¿La noticia es de F1 o tenis y habla de clasificación/ranking? */
export function detectMotor(text: string): MotorKind | undefined {
  const t = strip(text);
  if (!INTENT.test(t)) return undefined;
  if (F1.test(t)) return "f1";
  if (TENNIS.test(t)) return WTA.test(t) ? "wta" : "atp";
  return undefined;
}

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const r = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function cached<T>(dir: string | undefined, key: string, now: Date, make: () => Promise<T>): Promise<T> {
  const file = dir ? path.join(dir, `${key}-${now.toISOString().slice(0, 10)}.json`) : undefined;
  if (file) {
    try {
      if (now.getTime() - (await stat(file)).mtimeMs < 3 * 3_600_000)
        return JSON.parse(await readFile(file, "utf8")) as T;
    } catch {
      /* sin caché */
    }
  }
  const v = await make();
  if (file)
    await mkdir(path.dirname(file), { recursive: true })
      .then(() => writeFile(file, JSON.stringify(v)))
      .catch(() => undefined);
  return v;
}
/** Cabe en la columna central: nombres de más de 9 letras, solo su primera palabra («Aston Martin» → «Aston»). */
const short = (s: string) => (s.length <= 9 ? s : (s.split(" ")[0] ?? s).slice(0, 9));
const int = (v: unknown) => (typeof v === "string" && /^\d{1,6}$/.test(v) ? Number(v) : undefined);

interface JolpicaList {
  MRData?: {
    StandingsTable?: {
      season?: string;
      round?: string;
      StandingsLists?: {
        DriverStandings?: {
          position?: string;
          points?: string;
          wins?: string;
          Driver?: { givenName?: string; familyName?: string };
          Constructors?: { name?: string }[];
        }[];
        ConstructorStandings?: {
          position?: string;
          points?: string;
          wins?: string;
          Constructor?: { name?: string; nationality?: string };
        }[];
      }[];
    };
  };
}

/** Mundial de pilotos o de constructores de la temporada actual. */
export async function fetchF1Table(
  teams: boolean,
  f: typeof fetch,
  now: Date,
  cacheDir?: string
): Promise<Standings | undefined> {
  const j = await cached(cacheDir, `f1-${teams ? "con" : "pil"}`, now, () =>
    getJson(f, `${JOLPICA}/${teams ? "constructorStandings" : "driverStandings"}.json`)
  );
  const st = (j as JolpicaList).MRData?.StandingsTable;
  const l = st?.StandingsLists?.[0];
  const rows: TableRow[] = [];
  for (const e of teams ? (l?.ConstructorStandings ?? []) : (l?.DriverStandings ?? [])) {
    const d = e as {
      position?: string;
      points?: string;
      wins?: string;
      Driver?: { givenName?: string; familyName?: string };
      Constructors?: { name?: string }[];
      Constructor?: { name?: string; nationality?: string };
    };
    const pos = int(d.position),
      pts = int(d.points),
      wins = int(d.wins);
    const given = d.Driver?.givenName ?? "",
      fam = d.Driver?.familyName ?? "";
    // «Andrea Kimi Antonelli» ocupa tres líneas: con dos nombres de pila se abrevia a «A. Antonelli»
    const name = teams ? d.Constructor?.name : (given.includes(" ") ? `${given[0]}. ${fam}` : `${given} ${fam}`).trim();
    if (!name || pos === undefined || pts === undefined || wins === undefined) continue;
    rows.push({
      pos,
      team: name,
      played: wins,
      gd: 0,
      pts,
      main: false,
      mid: short((teams ? d.Constructor?.nationality : d.Constructors?.[0]?.name) ?? "")
    });
  }
  if (rows.length < 5) return undefined;
  rows.sort((a, b) => a.pos - b.pos);
  return {
    league: teams ? "Fórmula 1 · Constructores" : "Fórmula 1 · Pilotos",
    season: `${st?.season ?? ""}${st?.round ? ` · tras ${st.round} carreras` : ""}`,
    asOf: now.toISOString().slice(0, 10),
    rows,
    source: "Jolpica-F1",
    heads: ["VIC", teams ? "PAÍS" : "EQUIPO", "PTS"]
  };
}

interface EspnRank {
  current?: number;
  previous?: number;
  points?: number;
  athlete?: { displayName?: string; flag?: string };
}
/** Ranking ATP o WTA (150 jugadores en la fuente; aquí se devuelven los 40 primeros). */
export async function fetchTennisRanking(
  tour: "atp" | "wta",
  f: typeof fetch,
  now: Date,
  cacheDir?: string
): Promise<Standings | undefined> {
  const j = (await cached(cacheDir, `rank-${tour}`, now, () => getJson(f, `${ESPN_RANK}/${tour}/rankings`))) as {
    rankings?: { update?: string; ranks?: EspnRank[] }[];
  };
  const r = j.rankings?.[0];
  const rows: TableRow[] = [];
  for (const k of (r?.ranks ?? []).slice(0, 40)) {
    const name = k.athlete?.displayName;
    if (!name || !Number.isInteger(k.current) || !Number.isFinite(k.points)) continue;
    const prev = Number.isInteger(k.previous) ? (k.previous as number) : (k.current as number);
    const d = prev - (k.current as number);
    rows.push({
      pos: k.current as number,
      team: name,
      played: prev,
      gd: d,
      pts: Math.round(k.points as number),
      badge: k.athlete?.flag && OK_FLAG.test(k.athlete.flag) ? k.athlete.flag : undefined,
      main: false,
      mid: d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : "="
    });
  }
  if (rows.length < 5) return undefined;
  rows.sort((a, b) => a.pos - b.pos);
  const up = r?.update?.slice(0, 10);
  return {
    league: tour === "atp" ? "ATP" : "WTA",
    season: up ? `actualizado el ${up}` : "",
    asOf: now.toISOString().slice(0, 10),
    rows,
    source: "ESPN",
    heads: ["ANT", "MOV", "PTS"]
  };
}

/** ¿Se nombra a este piloto/tenista/equipo en el texto? (apellido o nombre del equipo, ≥4 letras, palabra completa) */
export function motorNamed(text: string, name: string): boolean {
  const t = strip(text);
  const words = strip(name)
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const last = words[words.length - 1];
  return [last, strip(name)].some((w) => w && new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`).test(t));
}

export async function resolveMotor(
  text: string,
  f: typeof fetch,
  now: Date,
  cacheDir?: string
): Promise<Standings | undefined> {
  const kind = detectMotor(text);
  if (!kind) return undefined;
  const s =
    kind === "f1"
      ? await fetchF1Table(TEAMS.test(strip(text)), f, now, cacheDir)
      : await fetchTennisRanking(kind, f, now, cacheDir);
  if (!s) return undefined;
  const keep = new Set<number>();
  s.rows.forEach((r, i) => {
    if (i < 4 || motorNamed(text, r.team)) keep.add(i);
  });
  const rows = s.rows
    .filter((_, i) => keep.has(i))
    .slice(0, 8)
    .map((r) => ({ ...r, main: motorNamed(text, r.team) }));
  return { ...s, rows };
}
