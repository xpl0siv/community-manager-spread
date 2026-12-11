import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { COUNTRIES, INDICATORS, type Country, type IndicatorDef } from "./catalog.js";
export { COUNTRIES, INDICATORS, type Country, type IndicatorDef, type IndicatorId } from "./catalog.js";

/** Comparación real lista para dibujar: el país de la noticia frente a la media UE/mundial y dos países de referencia. */
export interface IndicatorData {
  id: string;
  label: string;
  unit: string;
  country: string;
  period: string;
  source: string;
  note?: string;
  rows: { label: string; value: number; main: boolean }[];
}
export interface IndicatorOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (aliases: string[]) =>
  new RegExp(`(?<![a-z0-9])(?:${aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");

/** Indicador y país de la noticia (título ×3). Hacen falta las dos cosas: un indicador por palabra clave y un país del catálogo. */
export function detectIndicator(
  title: string,
  body: string
): { ind: IndicatorDef; country: Country; keyword: RegExp } | undefined {
  const t = strip(title),
    b = strip(body);
  const best = <T>(items: T[], re: (x: T) => RegExp): { x: T; score: number } | undefined => {
    let top: { x: T; score: number } | undefined;
    for (const x of items) {
      const r = re(x);
      const s = (t.match(r) ?? []).length * 3 + (b.match(r) ?? []).length;
      if (s > 0 && (!top || s > top.score)) top = { x, score: s };
    }
    return top;
  };
  const ind = best(INDICATORS, (i) => words(i.keywords)),
    country = best(COUNTRIES, (c) => words(c.aliases));
  return ind && country ? { ind: ind.x, country: country.x, keyword: words(ind.x.keywords) } : undefined;
}

/** Lector mínimo de JSON-stat 2 (Eurostat): devuelve valor por (geo, periodo). */
export function readJsonStat(j: {
  id: string[];
  size: number[];
  value: Record<string, number>;
  dimension: Record<string, { category: { index: Record<string, number> } }>;
}): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  const strides: number[] = [];
  let acc = 1;
  for (let k = j.id.length - 1; k >= 0; k--) {
    strides[k] = acc;
    acc *= j.size[k]!;
  }
  const gi = j.id.indexOf("geo"),
    ti = j.id.indexOf("time");
  if (gi < 0 || ti < 0) throw new Error("respuesta de Eurostat sin geo/time");
  const geos = Object.entries(j.dimension.geo!.category.index),
    times = Object.entries(j.dimension.time!.category.index);
  for (const [g, gp] of geos) {
    const m = new Map<string, number>();
    for (const [tm, tp] of times) {
      const v = j.value[String(gp * strides[gi]! + tp * strides[ti]!)];
      if (typeof v === "number" && Number.isFinite(v)) m.set(tm, v);
    }
    out.set(g, m);
  }
  return out;
}

const EU_PEERS = ["DE", "FR", "IT", "ES", "PT"],
  WB_PEERS = ["US", "CN", "DE", "BR", "IN"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const periodLabel = (p: string) =>
  /^\d{4}-\d{2}$/.test(p)
    ? `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`
    : /^(\d{4})-Q(\d)$/.test(p)
      ? p.replace(/^(\d{4})-Q(\d)$/, "T$2 $1")
      : p;
async function getJson(f: typeof fetch, url: string): Promise<any> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const valid = (r: IndicatorData["rows"]) =>
  r.length >= 3 && r.every((x) => Number.isFinite(x.value) && Math.abs(x.value) < 1000);

/** Eurostat (UE): último periodo con dato para el país y la media UE; las referencias entran si tienen dato de ese periodo. */
async function eurostat(ind: IndicatorDef, c: Country, f: typeof fetch): Promise<IndicatorData | undefined> {
  const peers = EU_PEERS.filter((p) => p !== c.iso).slice(0, 2),
    geos = [c.iso, "EU27_2020", ...peers];
  const since = ind.eurostat.quarterly
    ? `${new Date().getUTCFullYear() - 1}-Q1`
    : new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 7);
  const q = new URLSearchParams({ ...ind.eurostat.filters, sinceTimePeriod: since, format: "JSON", lang: "EN" });
  for (const g of geos) q.append("geo", g);
  const j = await getJson(
    f,
    `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${ind.eurostat.dataset}?${q}`
  );
  const data = readJsonStat(j);
  const required = [c.iso, "EU27_2020"]; // las referencias son opcionales: si a un país le falta el dato de ese periodo, se omite
  const common = [...(data.get(c.iso)?.keys() ?? [])].filter((p) => required.every((g) => data.get(g)?.has(p))).sort();
  const period = common.at(-1);
  if (!period) return undefined;
  const name = (g: string) => (g === "EU27_2020" ? "Media UE" : (COUNTRIES.find((x) => x.iso === g)?.name ?? g));
  const rows = geos
    .filter((g) => data.get(g)?.has(period))
    .map((g) => ({ label: name(g), value: data.get(g)!.get(period)!, main: g === c.iso }));
  const out: IndicatorData = {
    id: ind.id,
    label: ind.label,
    unit: "%",
    country: c.name,
    period: periodLabel(period),
    source: "Eurostat",
    note: ind.id === "inflation" ? "IPC armonizado" : undefined,
    rows
  };
  return valid(rows) ? out : undefined;
}

/** Banco Mundial (resto de países): último dato anual no vacío de cada territorio. */
async function worldBank(ind: IndicatorDef, c: Country, f: typeof fetch): Promise<IndicatorData | undefined> {
  const peers = WB_PEERS.filter((p) => p !== c.iso).slice(0, 2),
    codes = [c.iso, "WLD", ...peers];
  const j = await getJson(
    f,
    `https://api.worldbank.org/v2/country/${codes.join(";")}/indicator/${ind.wb}?format=json&mrnev=1&per_page=20`
  );
  const items = (Array.isArray(j) ? j[1] : undefined) as
    | { country: { id: string }; countryiso3code: string; date: string; value: number | null }[]
    | undefined;
  if (!items) return undefined;
  const by = (code: string) =>
    items.find((x) => x.country.id === code || (code === "WLD" && x.countryiso3code === "WLD"));
  const main = by(c.iso);
  if (!main || main.value == null) return undefined;
  const rows = codes.flatMap((code) => {
    const it = by(code);
    return it && it.value != null && it.date === main.date
      ? [
          {
            label: code === "WLD" ? "Mundo" : (COUNTRIES.find((x) => x.iso === code)?.name ?? code),
            value: +it.value.toFixed(1),
            main: code === c.iso
          }
        ]
      : [];
  });
  return valid(rows)
    ? {
        id: ind.id,
        label: ind.label,
        unit: "%",
        country: c.name,
        period: main.date,
        source: "Banco Mundial",
        note: ind.wbNote,
        rows
      }
    : undefined;
}

/** Contrasta la cifra «X %» que dice el texto junto a la palabra clave con el dato real. undefined si el texto no da cifra cercana. */
export function contrastIndicator(
  text: string,
  keyword: RegExp,
  value: number
): { ok: boolean; said: number } | undefined {
  const t = strip(text);
  keyword.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = keyword.exec(t))) {
    const win = t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 70);
    const n = /(-?\d{1,3}(?:[.,]\d{1,2})?)\s?(?:%|por ciento)/.exec(win);
    if (n) {
      const said = Number(n[1]!.replace(",", "."));
      return { ok: Math.abs(said - value) <= 0.15, said };
    }
  }
  return undefined;
}

/** Noticia → indicador y país → datos reales (con caché de 6 h). Lanza si la API falla; undefined si no hay dato fiable. */
export async function fetchIndicator(
  ind: IndicatorDef,
  c: Country,
  o: IndicatorOptions = {}
): Promise<IndicatorData | undefined> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir
    ? path.join(o.cacheDir, `${ind.id}-${c.iso}-${now.toISOString().slice(0, 10)}.json`)
    : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 6 * 3_600_000)
        return (JSON.parse(await readFile(cacheFile, "utf8")) as IndicatorData | null) ?? undefined;
    } catch {
      /* sin caché */
    }
  }
  const data = c.eu ? await eurostat(ind, c, f) : await worldBank(ind, c, f);
  if (cacheFile) {
    try {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, JSON.stringify(data ?? null));
    } catch {
      /* caché opcional */
    }
  }
  return data;
}

export async function resolveIndicator(
  title: string,
  body: string,
  o: IndicatorOptions = {}
): Promise<{ data: IndicatorData; contrast?: { ok: boolean; said: number } } | undefined> {
  const hit = detectIndicator(title, body);
  if (!hit) return undefined;
  try {
    const data = await fetchIndicator(hit.ind, hit.country, o);
    if (!data) {
      o.log?.(`indicador omitido (${hit.ind.id} · ${hit.country.name}): sin dato fiable`);
      return undefined;
    }
    const main = data.rows.find((r) => r.main)!;
    return { data, contrast: contrastIndicator(`${title} ${body}`, hit.keyword, main.value) };
  } catch (e) {
    o.log?.(`indicador omitido (${hit.ind.id} · ${hit.country.name}): ${(e as Error).message}`);
    return undefined;
  }
}
