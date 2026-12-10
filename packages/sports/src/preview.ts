import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ESPN_SOCCER } from "./espn.js";
import { retrying } from "./http.js";
import { isBasketball } from "./index.js";
import { mentionedClubs } from "./table.js";

/**
 * ESTIMACIÓN PROPIA de probabilidades de los próximos partidos. NO son cuotas ni un dato de ninguna fuente: se calcula en nuestro código con
 * un modelo simple y público a partir de la clasificación real de ESPN, y así se rotula en el vídeo.
 *  - Fútbol: Poisson independiente. Fuerza de ataque/defensa = goles a favor/en contra por partido relativa a la media de la liga, encogida
 *    hacia 1 con peso PJ/(PJ+10); ventaja de campo ×1,15 al local y ×0,87 al visitante (constantes habituales, no ajustadas por liga).
 *  - NBA: diferencia media de puntos por partido de cada equipo + 2,5 de ventaja de campo; P(local) = Φ(margen / 12).
 * No tiene en cuenta lesiones, alineaciones ni forma reciente: es una previa orientativa, no una predicción fiable.
 */
export interface PreviewMatch {
  home: string;
  away: string;
  date: string;
  homeBadge?: string;
  awayBadge?: string;
  /** Porcentajes enteros que suman 100 (empate solo en fútbol). */
  pHome: number;
  pDraw?: number;
  pAway: number;
  /** Fútbol: goles esperados de cada equipo según el modelo. */
  xgHome?: number;
  xgAway?: number;
  main: boolean;
}
export interface PreviewData {
  league: string;
  kind: "football" | "basketball";
  matches: PreviewMatch[];
  method: string;
  source: string;
}
export interface PreviewOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  retryMs?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const INTENT =
  /(?<![a-z])(previa|pronostico|pronosticos|probabilidad|probabilidades|quien ganara|favorito|favoritos|estimacion|que pasara)(?![a-z])/;
export const hasPreviewIntent = (text: string) => INTENT.test(strip(text));
const OK_LOGO = /^https:\/\/a\.espncdn\.com\//;

/** Porcentajes enteros que suman exactamente 100 (método del mayor resto). */
export function toPercents(p: number[]): number[] {
  const s = p.reduce((a, b) => a + b, 0);
  const raw = p.map((x) => (x / s) * 100);
  const out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  raw
    .map((x, i) => [x - Math.floor(x), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (rest-- > 0) out[i]!++;
    });
  return out;
}
const pois = (l: number, k: number) => {
  let v = Math.exp(-l);
  for (let i = 1; i <= k; i++) v *= l / i;
  return v;
};
/** Probabilidades 1X2 de dos Poisson independientes (marcadores hasta 12 goles). */
export function poisson1x2(lh: number, la: number): [number, number, number] {
  let h = 0,
    d = 0,
    a = 0;
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      const p = pois(lh, i) * pois(la, j);
      if (i > j) h += p;
      else if (i === j) d += p;
      else a += p;
    }
  return [h, d, a];
}
/** Función de distribución normal estándar (Abramowitz–Stegun 7.1.26). */
export function normCdf(x: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(x)) / Math.SQRT2);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp((-x * x) / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

interface Strength {
  gp: number;
  gf: number;
  ga: number;
}
interface StandEntry {
  team?: { id?: string };
  stats?: { name?: string; value?: number; displayValue?: string }[];
}
const statV = (e: StandEntry, n: string) => {
  const s = e.stats?.find((x) => x.name === n);
  const v = s?.value ?? Number((s?.displayValue ?? "").replace("+", ""));
  return Number.isFinite(v) ? v : undefined;
};

/** Goles esperados (local, visitante) según fuerzas de ataque/defensa encogidas hacia la media de la liga. */
export function expectedGoals(h: Strength, a: Strength, all: Strength[]): [number, number] | undefined {
  const gp = all.reduce((s, x) => s + x.gp, 0);
  if (gp < 20) return undefined;
  const mu = all.reduce((s, x) => s + x.gf, 0) / gp;
  if (!(mu > 0)) return undefined;
  const shrink = (x: Strength, v: number) => {
    const w = x.gp / (x.gp + 10);
    return 1 + w * (v / x.gp / mu - 1);
  };
  const atk = (x: Strength) => shrink(x, x.gf),
    def = (x: Strength) => shrink(x, x.ga);
  const lh = mu * 1.15 * atk(h) * def(a),
    la = mu * 0.87 * atk(a) * def(h);
  return [Math.min(5, Math.max(0.1, lh)), Math.min(5, Math.max(0.1, la))];
}

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const r = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function cached<T>(dir: string | undefined, key: string, now: Date, make: () => Promise<T>): Promise<T> {
  const file = dir ? path.join(dir, `${key}-${now.toISOString().slice(0, 13)}.json`) : undefined;
  if (file) {
    try {
      if (now.getTime() - (await stat(file)).mtimeMs < 2 * 3_600_000)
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

interface SbEvent {
  date?: string;
  status?: { type?: { name?: string } };
  competitions?: {
    competitors?: { homeAway?: string; team?: { id?: string; displayName?: string; logo?: string } }[];
  }[];
}
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const SITE = "https://site.api.espn.com/apis/site/v2/sports";

export async function resolvePreview(
  title: string,
  body: string,
  o: PreviewOptions = {}
): Promise<PreviewData | undefined> {
  const text = `${title} ${title} ${body}`;
  if (!hasPreviewIntent(text)) return undefined;
  const t = strip(text);
  const has = (as: string[]) =>
    new RegExp(
      `(?<![a-z0-9])(?:${as.map((a) => strip(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![a-z0-9])`
    ).test(t);
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    now = (o.now ?? (() => new Date()))();
  const nba = has(["nba"]);
  if (!nba && isBasketball(text)) return undefined; // ACB y Euroliga: sin clasificación con puntos a favor/en contra
  const lg = nba
    ? { slug: "nba", name: "NBA" }
    : [...ESPN_SOCCER]
        .filter((l) => has(l.aliases))
        .sort((a, b) => Math.max(...b.aliases.map((x) => x.length)) - Math.max(...a.aliases.map((x) => x.length)))[0];
  if (!lg) return undefined;
  const clubs = mentionedClubs(text, nba ? "Basketball" : "Soccer");
  const mentioned = (n: string) =>
    clubs.some((c) => {
      const x = strip(n),
        y = strip(c.name);
      return x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x)));
    });
  try {
    const sport = nba ? "basketball/nba" : `soccer/${lg.slug}`;
    const st = (await cached(o.cacheDir, `pv-st-${lg.slug}`, now, () =>
      getJson(f, `https://site.api.espn.com/apis/v2/sports/${sport}/standings`)
    )) as { children?: { standings?: { entries?: StandEntry[] } }[] };
    const entries = (st.children ?? []).flatMap((c) => c.standings?.entries ?? []);
    const str = new Map<string, Strength>();
    for (const e of entries) {
      const gp = nba ? (statV(e, "wins") ?? 0) + (statV(e, "losses") ?? 0) : statV(e, "gamesPlayed");
      const gf = nba ? statV(e, "avgPointsFor") : statV(e, "pointsFor"),
        ga = nba ? statV(e, "avgPointsAgainst") : statV(e, "pointsAgainst");
      if (e.team?.id && gp && gf !== undefined && ga !== undefined) str.set(e.team.id, { gp, gf, ga });
    }
    const all = [...str.values()];
    const blocks: SbEvent[][] = [];
    let open = false;
    for (let k = 0; k <= 7; k++) {
      const day = new Date(now.getTime() + k * 86_400_000);
      const j = (await cached(o.cacheDir, `pv-sb-${lg.slug}-${ymd(day)}`, now, () =>
        getJson(f, `${SITE}/${sport}/scoreboard?dates=${ymd(day)}`)
      )) as { events?: SbEvent[] };
      const got = (j.events ?? []).filter((e) => e.status?.type?.name === "STATUS_SCHEDULED");
      if (!got.length) {
        if (open && blocks[blocks.length - 1]!.length >= (nba ? 1 : 4)) break;
        open = false;
        continue;
      }
      if (open) blocks[blocks.length - 1]!.push(...got);
      else blocks.push([...got]);
      open = true;
      if (nba) break;
    }
    const evs = blocks.find((b) => b.length >= (nba ? 1 : 4)) ?? blocks.sort((x, y) => y.length - x.length)[0] ?? [];
    const matches: PreviewMatch[] = [];
    for (const e of evs) {
      const c = e.competitions?.[0]?.competitors;
      const h = c?.find((x) => x.homeAway === "home")?.team,
        a = c?.find((x) => x.homeAway === "away")?.team;
      const sh = h?.id ? str.get(h.id) : undefined,
        sa = a?.id ? str.get(a.id) : undefined;
      if (!h?.displayName || !a?.displayName || !sh || !sa || !e.date) continue;
      const logo = (l?: string) => (l && OK_LOGO.test(l) ? l : undefined);
      const base = {
        home: h.displayName,
        away: a.displayName,
        date: e.date.slice(0, 10),
        homeBadge: logo(h.logo),
        awayBadge: logo(a.logo),
        main: mentioned(h.displayName) || mentioned(a.displayName)
      };
      if (nba) {
        const margin = sh.gf - sh.ga - (sa.gf - sa.ga) + 2.5;
        const ph = Math.min(0.96, Math.max(0.04, normCdf(margin / 12))); // nunca más certeza que 96 %
        const [x, y] = toPercents([ph, 1 - ph]);
        matches.push({ ...base, pHome: x!, pAway: y! });
      } else {
        const xg = expectedGoals(sh, sa, all);
        if (!xg) continue;
        const [x, d, y] = toPercents(poisson1x2(xg[0], xg[1]));
        matches.push({
          ...base,
          pHome: x!,
          pDraw: d!,
          pAway: y!,
          xgHome: Math.round(xg[0] * 10) / 10,
          xgAway: Math.round(xg[1] * 10) / 10
        });
      }
    }
    if (!matches.length) return undefined;
    matches.sort((a, b) => a.date.localeCompare(b.date));
    return {
      league: lg.name,
      kind: nba ? "basketball" : "football",
      matches: matches.slice(0, 12),
      method: nba
        ? "Estimación propia: diferencia media de puntos + 2,5 de ventaja de campo. No son cuotas."
        : "Estimación propia: goles a favor y en contra (Poisson) + ventaja de campo. No son cuotas.",
      source: "ESPN (clasificación y calendario)"
    };
  } catch (e) {
    o.log?.(`previa omitida: ${(e as Error).message}`);
    return undefined;
  }
}
