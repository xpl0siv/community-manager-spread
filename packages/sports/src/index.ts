import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { downloadImage } from "@cms/media-search";
import { CLUBS, type Club } from "./catalog.js";
export { CLUBS, type Club } from "./catalog.js";

/** Un partido terminado, tal como lo devuelve la API (nunca lo escribe un modelo). */
export interface MatchResult {
  league: string;
  date: string;
  status: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  homeBadge?: string;
  /** Color principal del club (TheSportsDB), para el fondo del escudo cuando no se pudo descargar. */
  homeColor?: string;
  awayColor?: string;
  awayBadge?: string;
  source: string;
  /** Rutas locales de los escudos (descargados con protecciones SSRF); opcionales: sin ellos se dibujan las iniciales. */
  homeBadgePath?: string;
  awayBadgePath?: string;
}
export interface SportsOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  maxAgeDays?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Los dos clubes más mencionados (título ×3). Hacen falta dos distintos: una noticia con un solo club no es un marcador. */
export function detectClubs(title: string, body: string): [Club, Club] | undefined {
  const t = strip(title),
    b = strip(body),
    found: { c: Club; score: number; first: number }[] = [];
  const text = `${t} ${b}`;
  for (const c of CLUBS) {
    const re = new RegExp(`(?<![a-z0-9])(?:${c.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");
    const inT = (t.match(re) ?? []).length,
      inB = (b.match(re) ?? []).length;
    if (!(inT >= 1 || inB >= 1)) continue;
    const m = re.exec(text);
    found.push({ c, score: inT * 3 + inB, first: m?.index ?? 0 });
  }
  if (found.length < 2) return undefined;
  const top = found
    .sort((x, y) => y.score - x.score)
    .slice(0, 2)
    .sort((x, y) => x.first - y.first);
  return [top[0]!.c, top[1]!.c];
}

const same = (a: string, b: string) => {
  const x = strip(a),
    y = strip(b);
  return x === y || x.includes(y) || y.includes(x);
};
interface Ev {
  dateEvent?: string;
  strLeague?: string;
  strHomeTeam?: string;
  strAwayTeam?: string;
  intHomeScore?: string | null;
  intAwayScore?: string | null;
  strStatus?: string | null;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
}

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Convierte un evento de la API en un resultado válido (terminado, con marcador entero y fecha reciente) o undefined. */
export function toMatch(e: Ev, now: Date, maxAgeDays: number): MatchResult | undefined {
  const hs = e.intHomeScore,
    as = e.intAwayScore;
  if (
    !e.strHomeTeam ||
    !e.strAwayTeam ||
    hs == null ||
    as == null ||
    hs === "" ||
    as === "" ||
    !/^\d{1,3}$/.test(hs) ||
    !/^\d{1,3}$/.test(as)
  )
    return undefined;
  if (!/^(FT|AET|PEN|Match Finished|Finished)/i.test(e.strStatus ?? "FT")) return undefined; // solo partidos terminados
  const d = new Date(`${e.dateEvent}T12:00:00Z`);
  if (
    !e.dateEvent ||
    Number.isNaN(d.getTime()) ||
    now.getTime() - d.getTime() > maxAgeDays * 86_400_000 ||
    d.getTime() - now.getTime() > 86_400_000
  )
    return undefined;
  const https = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);
  return {
    league: e.strLeague ?? "",
    date: e.dateEvent,
    status: e.strStatus ?? "FT",
    home: e.strHomeTeam,
    away: e.strAwayTeam,
    homeScore: Number(hs),
    awayScore: Number(as),
    homeBadge: https(e.strHomeTeamBadge),
    awayBadge: https(e.strAwayTeamBadge),
    source: "TheSportsDB"
  };
}

/** Último partido jugado entre los dos clubes (se mira el último de cada uno). Lanza si la API falla; undefined si no hay partido entre ellos. */
export async function fetchMatch(clubs: [Club, Club], o: SportsOptions = {}): Promise<MatchResult | undefined> {
  const f = o.fetch ?? fetch,
    key = encodeURIComponent(o.apiKey || "123"),
    now = (o.now ?? (() => new Date()))(),
    age = o.maxAgeDays ?? 10;
  const base = `https://www.thesportsdb.com/api/v1/json/${key}`;
  const cacheFile = o.cacheDir
    ? path.join(
        o.cacheDir,
        `${strip(clubs[0].name).replace(/\W+/g, "-")}__${strip(clubs[1].name).replace(/\W+/g, "-")}-${now.toISOString().slice(0, 10)}.json`
      )
    : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 3 * 3_600_000) {
        const j = JSON.parse(await readFile(cacheFile, "utf8")) as MatchResult | null;
        return j ?? undefined;
      }
    } catch {
      /* sin caché */
    }
  }
  let found: MatchResult | undefined;
  const teamInfo = new Map<string, { idTeam: string; strBadge?: string; strColour1?: string }>();
  for (const [a, b] of [
    [clubs[0], clubs[1]],
    [clubs[1], clubs[0]]
  ] as const) {
    const teams =
      (
        (await getJson(f, `${base}/searchteams.php?t=${encodeURIComponent(a.name)}`)) as {
          teams?:
            { idTeam: string; strTeam: string; strSport?: string; strBadge?: string; strColour1?: string }[] | null;
        }
      ).teams ?? [];
    const team = teams.find((x) => x.strSport === "Soccer" && same(x.strTeam, a.name)); // nunca «el primero que salga»: podría ser otro club
    if (!team) continue;
    teamInfo.set(strip(a.name), team);
    const evs =
      ((await getJson(f, `${base}/eventslast.php?id=${encodeURIComponent(team.idTeam)}`)) as { results?: Ev[] | null })
        .results ?? [];
    for (const e of evs) {
      const rival = same(e.strHomeTeam ?? "", a.name) ? e.strAwayTeam : e.strHomeTeam;
      if (rival && same(rival, b.name)) {
        found = toMatch(e, now, age);
        if (found) break;
      }
    }
    if (found) break;
  }
  if (found) found = await completeTeamInfo(found, teamInfo, base, f);
  if (cacheFile) {
    try {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, JSON.stringify(found ?? null));
    } catch {
      /* caché opcional */
    }
  }
  return found;
}

/** Rellena escudo y color de cada club con los de la búsqueda de equipos (por si el evento no los trae); busca el otro club solo si falta. */
async function completeTeamInfo(
  m: MatchResult,
  info: Map<string, { idTeam: string; strBadge?: string; strColour1?: string }>,
  base: string,
  f: typeof fetch
): Promise<MatchResult> {
  const look = async (name: string) => {
    const known = [...info.entries()].find(
      ([k]) => k === strip(name) || strip(name).includes(k) || k.includes(strip(name))
    );
    if (known) return known[1];
    try {
      const teams =
        (
          (await getJson(f, `${base}/searchteams.php?t=${encodeURIComponent(name)}`)) as {
            teams?:
              { strTeam: string; strSport?: string; idTeam: string; strBadge?: string; strColour1?: string }[] | null;
          }
        ).teams ?? [];
      return teams.find((x) => x.strSport === "Soccer" && same(x.strTeam, name));
    } catch {
      return undefined;
    }
  };
  const https = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);
  const color = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : undefined);
  const home = await look(m.home);
  const away = await look(m.away);
  return {
    ...m,
    homeBadge: m.homeBadge ?? https(home?.strBadge),
    awayBadge: m.awayBadge ?? https(away?.strBadge),
    homeColor: color(home?.strColour1),
    awayColor: color(away?.strColour1)
  };
}

/** Descarga un escudo (best-effort, con protecciones SSRF de media-search) o reutiliza el ya descargado. undefined si no se pudo. */
export async function fetchBadge(
  url: string | undefined,
  team: string,
  dir: string,
  o: { fetch?: typeof fetch; log?: (m: string) => void } = {}
): Promise<string | undefined> {
  await mkdir(dir, { recursive: true });
  const slug =
    strip(team)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "club";
  // un escudo ya descargado se reutiliza: así sigue saliendo aunque luego falle la red
  for (const ext of ["png", "webp", "jpg"]) {
    const hit = path.join(dir, `${slug}.${ext}`);
    try {
      if ((await stat(hit)).size > 0) return hit;
    } catch {
      /* no está en caché */
    }
  }
  if (!url) return undefined;
  try {
    const { data, contentType } = await downloadImage(url, { fetch: o.fetch, maxBytes: 2 * 1024 * 1024 });
    const file = path.join(
      dir,
      `${slug}.${contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg"}`
    );
    await writeFile(file, data);
    return file;
  } catch (e) {
    o.log?.(`escudo omitido (${team}): ${(e as Error).message}`);
    return undefined;
  }
}

/** Descarga los escudos del partido. Sin ellos la escena dibuja las iniciales. */
export async function withBadges(
  m: MatchResult,
  dir: string,
  o: { fetch?: typeof fetch; log?: (m: string) => void } = {}
): Promise<MatchResult> {
  return {
    ...m,
    homeBadgePath: await fetchBadge(m.homeBadge, m.home, dir, o),
    awayBadgePath: await fetchBadge(m.awayBadge, m.away, dir, o)
  };
}

/** Contrasta el marcador que dice el texto con el de la API. `undefined` si el texto no da un marcador reconocible. */
export function contrastScore(text: string, m: MatchResult): { ok: boolean; said: string } | undefined {
  // «2-1», «2 – 1» o «2 a 1». No cuentan las horas («a las 21:00»: los dos puntos ya no separan marcadores) ni los rangos («de 3 a 5
  // jugadores», «entre 2 y 4»)
  const re = /(?<![\d,.:])(\d{1,2})\s?(-|–|—|a)\s?(\d{1,2})(?![\d,.:])/g;
  const t = strip(text);
  let hit: RegExpExecArray | null;
  const wanted = [`${m.homeScore}-${m.awayScore}`, `${m.awayScore}-${m.homeScore}`];
  let first: string | undefined;
  while ((hit = re.exec(t))) {
    const before = t.slice(Math.max(0, hit.index - 8), hit.index);
    if (hit[2] === "a" && /\b(de|desde|entre|las|los|del)\s*$/.test(before)) continue;
    if (/\b(las|minuto|min\.?)\s*$/.test(before)) continue;
    const s = `${hit[1]}-${hit[3]}`;
    first ??= s;
    if (wanted.includes(s)) return { ok: true, said: s };
  }
  return first ? { ok: false, said: first } : undefined;
}

/** Inferencia completa: noticia → clubes → partido real. Si algo falla, undefined (con aviso) y el vídeo sale sin marcador. */
export async function resolveMatch(
  title: string,
  body: string,
  o: SportsOptions = {}
): Promise<MatchResult | undefined> {
  const clubs = detectClubs(title, body);
  if (!clubs) return undefined;
  try {
    return await fetchMatch(clubs, o);
  } catch (e) {
    o.log?.(`marcador omitido (${clubs[0].name} – ${clubs[1].name}): ${(e as Error).message}`);
    return undefined;
  }
}
export * from "./table.js";
