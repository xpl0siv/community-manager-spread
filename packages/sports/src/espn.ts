import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { retrying } from "./http.js";
import type { Standings, TableRow } from "./table.js";

/**
 * Clasificaciones COMPLETAS (todas las filas, no solo 5) de fuentes públicas sin clave:
 *  - ESPN (endpoints JSON públicos, NO oficiales ni documentados): fútbol de cualquier liga (La Liga, Segunda, Premier, Serie A…, Champions) y NBA.
 *  - Euroliga (API oficial `api-live.euroleague.net`): clasificación y escudos.
 * Las cifras las pone la fuente, nunca un modelo. Si la fuente falla, quien llama recurre a TheSportsDB (5 filas). Las URL de escudos se
 * limitan a hosts conocidos (ESPN y el CDN de la Euroliga) y se descargan con las protecciones SSRF de media-search.
 */
export interface EspnLeague {
  slug: string;
  name: string;
  aliases: string[];
}
/** Ligas de fútbol con clasificación en ESPN. `aliases` en minúsculas sin tildes. */
export const ESPN_SOCCER: EspnLeague[] = [
  {
    slug: "esp.2",
    name: "Segunda División",
    aliases: ["segunda division", "la liga 2", "laliga 2", "liga hypermotion", "hypermotion", "segunda"]
  },
  {
    slug: "esp.1",
    name: "La Liga",
    aliases: ["la liga", "laliga", "liga espanola", "primera division", "liga ea sports"]
  },
  { slug: "eng.1", name: "Premier League", aliases: ["premier league", "premier"] },
  { slug: "ita.1", name: "Serie A", aliases: ["serie a", "calcio"] },
  { slug: "ger.1", name: "Bundesliga", aliases: ["bundesliga"] },
  { slug: "fra.1", name: "Ligue 1", aliases: ["ligue 1", "ligue one"] },
  { slug: "por.1", name: "Liga portuguesa", aliases: ["liga portuguesa", "primeira liga", "liga portugal"] },
  { slug: "ned.1", name: "Eredivisie", aliases: ["eredivisie"] },
  { slug: "uefa.champions", name: "Champions League", aliases: ["champions league", "champions", "liga de campeones"] },
  { slug: "uefa.europa", name: "Europa League", aliases: ["europa league", "liga europa"] }
];

const ESPN = "https://site.api.espn.com/apis/v2/sports";
const OK_LOGO = /^https:\/\/a\.espncdn\.com\//;
const num = (v: unknown) =>
  typeof v === "string" && /^-?(\d{1,5}(\.\d+)?|\.\d+)$/.test(v.replace("+", ""))
    ? Number(v.replace("+", ""))
    : undefined;

interface EspnEntry {
  team?: { displayName?: string; logos?: { href?: string }[] };
  stats?: { name?: string; displayValue?: string; value?: number }[];
}
const stat_ = (e: EspnEntry, name: string) => e.stats?.find((s) => s.name === name)?.displayValue;

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Filas de fútbol de una respuesta de ESPN (todas las que traiga). */
export function espnSoccerRows(entries: EspnEntry[]): TableRow[] {
  const rows: TableRow[] = [];
  for (const e of entries) {
    const team = e.team?.displayName,
      pos = num(stat_(e, "rank")),
      played = num(stat_(e, "gamesPlayed")),
      gd = num(stat_(e, "pointDifferential")),
      pts = num(stat_(e, "points"));
    if (!team || pos === undefined || played === undefined || gd === undefined || pts === undefined) continue;
    const logo = e.team?.logos?.[0]?.href;
    rows.push({ pos, team, played, gd, pts, badge: logo && OK_LOGO.test(logo) ? logo : undefined, main: false });
  }
  return rows.sort((a, b) => a.pos - b.pos);
}

/** Clasificación completa de una liga de fútbol en ESPN. undefined si la respuesta no trae al menos 6 filas válidas. */
export async function fetchEspnTable(
  l: EspnLeague,
  f: typeof fetch,
  now: Date,
  cacheDir?: string
): Promise<Standings | undefined> {
  const cacheFile = cacheDir ? path.join(cacheDir, `espn-${l.slug}-${now.toISOString().slice(0, 10)}.json`) : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 3 * 3_600_000)
        return (JSON.parse(await readFile(cacheFile, "utf8")) as Standings | null) ?? undefined;
    } catch {
      /* sin caché */
    }
  }
  const j = (await getJson(f, `${ESPN}/soccer/${l.slug}/standings`)) as {
    children?: { name?: string; standings?: { entries?: EspnEntry[] } }[];
  };
  const grp = j.children?.[0];
  const rows = espnSoccerRows(grp?.standings?.entries ?? []);
  const out: Standings | undefined =
    rows.length >= 6
      ? {
          league: l.name,
          season: (grp?.name ?? "").match(/\d{4}-\d{2,4}/)?.[0] ?? "",
          asOf: now.toISOString().slice(0, 10),
          rows,
          source: "ESPN"
        }
      : undefined;
  if (cacheFile) {
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile, JSON.stringify(out ?? null)))
      .catch(() => undefined);
  }
  return out;
}

/** NBA: clasificación de una conferencia («Este»/«Oeste»), ordenada por porcentaje de victorias. `pts` = victorias y `gd` = derrotas. */
export async function fetchNbaTable(conf: "east" | "west", f: typeof fetch, now: Date): Promise<Standings | undefined> {
  const j = (await getJson(f, `${ESPN}/basketball/nba/standings`)) as {
    children?: { name?: string; standings?: { entries?: EspnEntry[] } }[];
  };
  const c = j.children?.find((x) => (x.name ?? "").toLowerCase().startsWith(conf));
  const rows: TableRow[] = [];
  for (const e of c?.standings?.entries ?? []) {
    const team = e.team?.displayName,
      w = num(stat_(e, "wins")),
      lo = num(stat_(e, "losses")),
      pct = num(stat_(e, "winPercent"));
    if (!team || w === undefined || lo === undefined || pct === undefined) continue;
    const logo = e.team?.logos?.[0]?.href;
    rows.push({
      pos: 0,
      team,
      played: w + lo,
      gd: lo,
      pts: w,
      badge: logo && OK_LOGO.test(logo) ? logo : undefined,
      main: false,
      _pct: pct
    } as TableRow);
  }
  if (rows.length < 6) return undefined;
  rows.sort(
    (a, b) => (b as unknown as { _pct: number })._pct - (a as unknown as { _pct: number })._pct || b.pts - a.pts
  );
  rows.forEach((r, i) => {
    r.pos = i + 1;
    delete (r as unknown as { _pct?: number })._pct;
  });
  return {
    league: conf === "east" ? "NBA · Este" : "NBA · Oeste",
    season: "",
    asOf: now.toISOString().slice(0, 10),
    rows,
    source: "ESPN"
  };
}

const EL = "https://api-live.euroleague.net";
const OK_EL_CREST = /^https:\/\/media-cdn\.(cortextech|incrowdsports)\.(io|com)\//;
/** Euroliga: parsea el XML de clasificación (estructura fija y numérica; sin librería XML) y asigna el escudo por código de club. */
export function parseEuroleagueXml(
  xml: string
): { name: string; code: string; pos: number; played: number; wins: number; losses: number }[] {
  const out: { name: string; code: string; pos: number; played: number; wins: number; losses: number }[] = [];
  const re =
    /<team><name>([^<]{1,80})<\/name><code>([A-Z0-9]{2,4})<\/code><ranking>(\d{1,2})<\/ranking><totalgames>(\d{1,2})<\/totalgames><wins>(\d{1,2})<\/wins><losses>(\d{1,2})<\/losses>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)))
    out.push({ name: m[1]!, code: m[2]!, pos: +m[3]!, played: +m[4]!, wins: +m[5]!, losses: +m[6]! });
  return out.sort((a, b) => a.pos - b.pos);
}
export async function fetchEuroleagueTable(f: typeof fetch, now: Date): Promise<Standings | undefined> {
  const year = now.getUTCMonth() < 6 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  const code = `E${year}`;
  const res = await f(`${EL}/v1/standings?seasonCode=${code}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = parseEuroleagueXml(await res.text());
  if (rows.length < 6) return undefined;
  const crest = new Map<string, string>();
  const byName: (n: string) => string | undefined = () => undefined;
  try {
    const cj = (await getJson(f, `${EL}/v2/competitions/E/seasons/${code}/clubs`)) as {
      data?: { code?: string; images?: { crest?: string } }[];
    };
    for (const c of cj.data ?? [])
      if (c.code && c.images?.crest && OK_EL_CREST.test(c.images.crest)) crest.set(c.code, c.images.crest);
  } catch {
    /* sin escudos: se dibujan iniciales */
  }
  return {
    league: "Euroliga",
    season: `${year}-${year + 1}`,
    asOf: now.toISOString().slice(0, 10),
    rows: rows.map((r) => ({
      pos: r.pos,
      team: r.name,
      played: r.played,
      gd: r.losses,
      pts: r.wins,
      badge: crest.get(r.code) ?? byName(r.name),
      main: false
    })),
    source: "Euroliga (api-live.euroleague.net)"
  };
}

export { retrying };
