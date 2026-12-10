import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ESPN_SOCCER, fetchEuroleagueTable } from "./espn.js";
import { retrying } from "./http.js";
import { isBasketball } from "./index.js";
import { mentionedClubs } from "./table.js";

/**
 * Resumen de partidos de la jornada con la cronología REAL de cada uno: fútbol (ESPN: goles con minuto y autor, penaltis, goles en propia y
 * rojas), NBA (ESPN: máximos anotadores) y Euroliga (API oficial: resultados). Las cifras y los nombres los pone la fuente, nunca un modelo.
 * NO hay eventos del VAR ni cuotas en estas fuentes: esos comentarios solo salen si los dice el texto.
 */
export interface RecapEvent {
  minute: string;
  kind: "goal" | "pen" | "own" | "red";
  team: "home" | "away";
  who: string;
}
export interface RecapMatch {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  date: string;
  homeBadge?: string;
  awayBadge?: string;
  homeBadgePath?: string;
  awayBadgePath?: string;
  events: RecapEvent[];
  /** Baloncesto: línea de máximos anotadores («T. Haliburton 33 pts»). */
  leaders?: string;
  main: boolean;
}
export interface RecapData {
  league: string;
  kind: "football" | "basketball";
  /** Primer y último día (AAAA-MM-DD) de los partidos incluidos. */
  from: string;
  to: string;
  matches: RecapMatch[];
  source: string;
}
export interface RecapOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  retryMs?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const INTENT =
  /(?<![a-z])(resumen|resumenes|resultados|repaso|balance de la jornada|asi han quedado|asi quedo|asi queda|todos los partidos)(?![a-z])/;
export const hasRecapIntent = (text: string) => INTENT.test(strip(text));
const OK_LOGO = /^https:\/\/a\.espncdn\.com\//;
const ESPN_SITE = "https://site.api.espn.com/apis/site/v2/sports";

interface EspnComp {
  competitors?: {
    homeAway?: string;
    score?: string;
    team?: { id?: string; displayName?: string; logo?: string };
    leaders?: {
      name?: string;
      leaders?: { athlete?: { shortName?: string; displayName?: string }; displayValue?: string }[];
    }[];
  }[];
  details?: {
    type?: { text?: string };
    clock?: { displayValue?: string };
    team?: { id?: string };
    scoringPlay?: boolean;
    ownGoal?: boolean;
    penaltyKick?: boolean;
    redCard?: boolean;
    athletesInvolved?: { displayName?: string }[];
  }[];
}
interface EspnEvent {
  date?: string;
  status?: { type?: { completed?: boolean } };
  competitions?: EspnComp[];
}

const minuteOk = /^\d{1,3}'(\+\d{1,2}')?$/; // ESPN: «23'» o «45'+2'»
const score = (v?: string) => (v && /^\d{1,3}$/.test(v) ? Number(v) : undefined);

/** Un partido terminado de ESPN → resumen con cronología (solo goles y rojas; las amarillas no entran). */
export function espnRecapMatch(
  e: EspnEvent,
  basket: boolean,
  mentioned: (n: string) => boolean
): RecapMatch | undefined {
  const c = e.competitions?.[0];
  if (!e.status?.type?.completed || !c?.competitors) return undefined;
  const h = c.competitors.find((x) => x.homeAway === "home"),
    a = c.competitors.find((x) => x.homeAway === "away");
  const hs = score(h?.score),
    as = score(a?.score);
  const date = e.date?.slice(0, 10);
  if (!h?.team?.displayName || !a?.team?.displayName || hs === undefined || as === undefined || !date) return undefined;
  const events: RecapEvent[] = [];
  if (!basket)
    for (const d of c.details ?? []) {
      const min = d.clock?.displayValue ?? "",
        who = d.athletesInvolved?.[0]?.displayName;
      const side = d.team?.id === h.team.id ? "home" : d.team?.id === a.team.id ? "away" : undefined;
      if (!side || !who || !minuteOk.test(min)) continue;
      const kind = d.redCard
        ? "red"
        : d.ownGoal
          ? "own"
          : d.scoringPlay && d.penaltyKick
            ? "pen"
            : d.scoringPlay
              ? "goal"
              : undefined;
      if (kind) events.push({ minute: min, kind, team: side, who });
    }
  let leaders: string | undefined;
  if (basket) {
    const top = c.competitors
      .map((x) => x.leaders?.find((l) => l.name === "points")?.leaders?.[0])
      .filter((x) => x?.athlete?.shortName && /^\d{1,3}$/.test(x.displayValue ?? ""))
      .sort((x, y) => Number(y!.displayValue) - Number(x!.displayValue))[0];
    if (top) leaders = `${top.athlete!.shortName} ${top.displayValue} pts`;
  }
  const logo = (l?: string) => (l && OK_LOGO.test(l) ? l : undefined);
  return {
    home: h.team.displayName,
    away: a.team.displayName,
    homeScore: hs,
    awayScore: as,
    date,
    homeBadge: logo(h.team.logo),
    awayBadge: logo(a.team.logo),
    events,
    leaders,
    main: mentioned(h.team.displayName) || mentioned(a.team.displayName)
  };
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const r = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function cached<T>(
  dir: string | undefined,
  key: string,
  now: Date,
  ttlH: number,
  make: () => Promise<T>
): Promise<T> {
  const file = dir ? path.join(dir, `${key}-${now.toISOString().slice(0, 13)}.json`) : undefined;
  if (file) {
    try {
      if (now.getTime() - (await stat(file)).mtimeMs < ttlH * 3_600_000)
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

/** Fútbol: los partidos terminados de los últimos días de la liga que forman un bloque contiguo (la jornada). Baloncesto NBA: el último día con partidos. */
async function espnRecap(
  sport: "soccer" | "nba",
  slug: string,
  name: string,
  f: typeof fetch,
  now: Date,
  mentioned: (n: string) => boolean,
  cacheDir?: string
): Promise<RecapData | undefined> {
  const days = sport === "soccer" ? 8 : 4;
  // un bloque = días seguidos con partidos (una jornada de fin de semana); un entre semana suelto es otro bloque
  const blocks: RecapMatch[][] = [];
  let open = false;
  for (let k = 1; k <= days; k++) {
    const day = new Date(now.getTime() - k * 86_400_000);
    const url =
      sport === "soccer"
        ? `${ESPN_SITE}/soccer/${slug}/scoreboard?dates=${ymd(day)}`
        : `${ESPN_SITE}/basketball/nba/scoreboard?dates=${ymd(day)}`;
    const j = (await cached(cacheDir, `rc-${slug}-${ymd(day)}`, now, 2, () => getJson(f, url))) as {
      events?: EspnEvent[];
    };
    const got = (j.events ?? [])
      .map((e) => espnRecapMatch(e, sport === "nba", mentioned))
      .filter((m): m is RecapMatch => !!m);
    if (!got.length) {
      open = false;
      continue;
    }
    if (open) blocks[blocks.length - 1]!.push(...got);
    else blocks.push([...got]);
    open = true;
    if (sport === "nba") break;
  }
  const need = sport === "nba" ? 1 : 4;
  const matches = (blocks.find((b) => b.length >= need) ?? blocks.sort((x, y) => y.length - x.length)[0] ?? []).slice();
  if (matches.length < (sport === "nba" ? 1 : 3)) return undefined;
  matches.sort((a, b) => a.date.localeCompare(b.date));
  return {
    league: name,
    kind: sport === "nba" ? "basketball" : "football",
    from: matches[0]!.date,
    to: matches[matches.length - 1]!.date,
    matches: matches.slice(0, 12),
    source: "ESPN"
  };
}

const title = (s: string) =>
  s.toLowerCase().replace(/(^|[\s.-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
/** Euroliga: la última jornada jugada de la temporada actual (API oficial; un solo fichero XML con todos los partidos). */
export async function euroleagueRecap(
  f: typeof fetch,
  now: Date,
  mentioned: (n: string) => boolean
): Promise<RecapData | undefined> {
  const y = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const r = await f(`https://api-live.euroleague.net/v1/results?seasonCode=E${y}`, {
    signal: AbortSignal.timeout(15_000)
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const xml = await r.text();
  const games = [...xml.matchAll(/<game>(.*?)<\/game>/gs)].map((m) => {
    const g = (t: string) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(m[1]!)?.[1];
    return {
      day: Number(g("gameday")),
      date: g("date"),
      home: g("hometeam"),
      away: g("awayteam"),
      hs: score(g("homescore")),
      as: score(g("awayscore")),
      played: g("played") === "true"
    };
  });
  const last = Math.max(0, ...games.filter((g) => g.played && Number.isFinite(g.day)).map((g) => g.day));
  const crest = await fetchEuroleagueTable(f, now).catch(() => undefined);
  const nk = (s: string) => strip(s).replace(/[^a-z0-9]/g, "");
  const badge = (n: string) => crest?.rows.find((x) => x.team === n)?.badge;
  const matches: RecapMatch[] = [];
  for (const g of games) {
    if (g.day !== last || !g.played || !g.home || !g.away || g.hs === undefined || g.as === undefined) continue;
    const d = g.date ? new Date(`${g.date} UTC`) : undefined;
    if (!d || Number.isNaN(d.getTime())) continue;
    const row = (n: string) => crest?.rows.find((x) => nk(x.team) === nk(n));
    const home = row(g.home)?.team ?? title(g.home),
      away = row(g.away)?.team ?? title(g.away);
    matches.push({
      home,
      away,
      homeScore: g.hs,
      awayScore: g.as,
      date: d.toISOString().slice(0, 10),
      homeBadge: badge(home),
      awayBadge: badge(away),
      events: [],
      main: mentioned(home) || mentioned(away)
    });
  }
  if (!matches.length) return undefined;
  matches.sort((a, b) => a.date.localeCompare(b.date));
  return {
    league: `Euroliga · jornada ${last}`,
    kind: "basketball",
    from: matches[0]!.date,
    to: matches[matches.length - 1]!.date,
    matches,
    source: "Euroleague"
  };
}

/** Noticia → resumen de la jornada. Solo con intención de resumen/jornada y una liga nombrada (fútbol de ESPN, NBA o Euroliga). */
export async function resolveRecap(title_: string, body: string, o: RecapOptions = {}): Promise<RecapData | undefined> {
  const text = `${title_} ${title_} ${body}`;
  if (!hasRecapIntent(text)) return undefined;
  const t = strip(text);
  const has = (as: string[]) => new RegExp(`(?<![a-z0-9])(?:${as.join("|")})(?![a-z0-9])`).test(t);
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    now = (o.now ?? (() => new Date()))();
  const bk = isBasketball(text);
  const clubs = mentionedClubs(text, bk ? "Basketball" : "Soccer");
  const mentioned = (n: string) =>
    clubs.some((c) => {
      const x = strip(n),
        y = strip(c.name);
      return x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x)));
    });
  try {
    if (has(["euroliga", "euroleague"])) return await euroleagueRecap(f, now, mentioned);
    if (has(["nba"])) return await espnRecap("nba", "nba", "NBA", f, now, mentioned, o.cacheDir);
    if (bk) return undefined; // ACB y otras: sin fuente
    const lg = [...ESPN_SOCCER]
      .filter((l) => has(l.aliases.map((a) => strip(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))))
      .sort((a, b) => Math.max(...b.aliases.map((x) => x.length)) - Math.max(...a.aliases.map((x) => x.length)))[0];
    if (!lg) return undefined;
    return await espnRecap("soccer", lg.slug, lg.name, f, now, mentioned, o.cacheDir);
  } catch (e) {
    o.log?.(`resumen de jornada omitido: ${(e as Error).message}`);
    return undefined;
  }
}
