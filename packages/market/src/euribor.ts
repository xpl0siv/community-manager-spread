import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { tracked } from "@cms/netwatch";

/**
 * Euríbor REAL desde el Banco Central Europeo (portal de datos del BCE, API pública oficial y sin clave): medias mensuales publicadas por el
 * BCE a partir de los tipos del EMMI. Es la fuente primaria; no hay que fiarse de un agregador. Si el dato no llega, está desfasado o no cuadra,
 * no hay gráfico (nunca se rellena ni se inventa).
 */
export interface EuriborChart {
  ticker: string;
  name: string;
  currency: string;
  source: string;
  mark: { icon?: string; glyph?: string };
  points: number[];
  dates: string[];
  first: number;
  last: number;
  changePct: number;
  high: number;
  low: number;
  asOf: string;
  caption: string;
  /** Chip de variación en puntos porcentuales (un tipo no se compara en %). */
  changeLabel: string;
  decimals: number;
  unitLabel: string;
}
export interface EuriborOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  /** Meses máximos de antigüedad del último dato (por defecto 4: el BCE publica con ~1 mes de retraso). */
  maxAgeMonths?: number;
}

const TENORS = [
  { key: "1YD_", label: "12 meses", rx: /\b(?:12 meses|doce meses|a un ano|un ano|1 ano|anual)\b/ },
  { key: "6MD_", label: "6 meses", rx: /\b(?:6 meses|seis meses|semestral)\b/ },
  { key: "3MD_", label: "3 meses", rx: /\b(?:3 meses|tres meses|trimestral)\b/ },
  { key: "1MD_", label: "1 mes", rx: /\b(?:1 mes|un mes|mensual)\b/ }
] as const;

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** ¿La noticia trata del euríbor (en el título, o al menos dos veces en el texto)? Devuelve el plazo (12 meses por defecto, el de las hipotecas). */
export function detectEuribor(title: string, body: string): (typeof TENORS)[number] | undefined {
  const t = strip(title),
    b = strip(body);
  const rx = /(?<![a-z0-9])euribor(?![a-z0-9])/g;
  const n = (t.match(rx) ?? []).length * 3 + (b.match(rx) ?? []).length;
  if (n < 2 && !(t.match(rx) ?? []).length) return undefined;
  const all = `${t} ${b}`;
  return TENORS.find((x) => x.rx.test(all)) ?? TENORS[0];
}

const lastDay = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Parte el CSV del BCE (`format=csvdata`) en pares periodo/valor; descarta filas que no sean un mes y un número finito. */
export function parseEcbCsv(csv: string): { ym: string; v: number }[] {
  const lines = csv.trim().split(/\r?\n/);
  const head = lines.shift()?.split(",") ?? [];
  const ti = head.indexOf("TIME_PERIOD"),
    vi = head.indexOf("OBS_VALUE");
  if (ti < 0 || vi < 0) return [];
  const out: { ym: string; v: number }[] = [];
  for (const l of lines) {
    const c = l.split(",");
    const ym = c[ti] ?? "",
      v = Number(c[vi]);
    if (/^\d{4}-\d{2}$/.test(ym) && Number.isFinite(v) && v > -5 && v < 30 && (!out.length || ym > out.at(-1)!.ym))
      out.push({ ym, v });
  }
  return out;
}

export async function fetchEuribor(tenor: (typeof TENORS)[number], o: EuriborOptions = {}): Promise<EuriborChart> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const url = `https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.RT.MM.EURIBOR${tenor.key}.HSTA?lastNObservations=24&format=csvdata`;
  const cacheFile = o.cacheDir
    ? path.join(o.cacheDir, `euribor-${tenor.key}-${now.toISOString().slice(0, 10)}.csv`)
    : undefined;
  let csv: string | undefined;
  if (cacheFile) csv = await readFile(cacheFile, "utf8").catch(() => undefined);
  if (!csv) {
    const res = await tracked(url, () =>
      f(url, { headers: { accept: "text/csv" }, signal: AbortSignal.timeout(15_000) })
    );
    if (!res.ok) throw new Error(`BCE respondió HTTP ${res.status}`);
    csv = await res.text();
    if (cacheFile) {
      await mkdir(path.dirname(cacheFile), { recursive: true }).catch(() => undefined);
      await writeFile(cacheFile, csv).catch(() => undefined);
    }
  }
  const rows = parseEcbCsv(csv);
  if (rows.length < 6) throw new Error("datos del euríbor insuficientes");
  const last = rows.at(-1)!;
  const [ly, lm] = last.ym.split("-").map(Number) as [number, number];
  const age = (now.getUTCFullYear() - ly) * 12 + (now.getUTCMonth() + 1 - lm);
  if (age > (o.maxAgeMonths ?? 4)) throw new Error(`último dato del euríbor desfasado (${last.ym})`);
  const points = rows.map((r) => r.v),
    dates = rows.map((r) => lastDay(r.ym));
  const first = points[0]!;
  const asOf = dates.at(-1)!;
  const month = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${asOf}T00:00:00Z`)
  );
  return {
    ticker: "EURÍBOR",
    name: `A ${tenor.label}`,
    currency: "%",
    source: "Banco Central Europeo",
    mark: { glyph: "€" },
    points,
    dates,
    first,
    last: last.v,
    // variación del TIPO en puntos porcentuales relativos, como las demás series (cambio % del valor)
    changePct: first ? ((last.v - first) / Math.abs(first)) * 100 : 0,
    high: Math.max(...points),
    low: Math.min(...points),
    asOf,
    changeLabel: `${last.v >= first ? "▲ +" : "▼ −"}${Math.abs(last.v - first)
      .toFixed(2)
      .replace(".", ",")} pp`,
    caption: `Datos: Banco Central Europeo (tipos del EMMI) · media mensual · último dato ${month}`,
    decimals: 3,
    unitLabel: "%"
  };
}

export async function resolveEuribor(
  title: string,
  body: string,
  o: EuriborOptions = {}
): Promise<EuriborChart | undefined> {
  const t = detectEuribor(title, body);
  if (!t) return undefined;
  try {
    return await fetchEuribor(t, o);
  } catch (e) {
    o.log?.(`gráfico del euríbor omitido: ${(e as Error).message}`);
    return undefined;
  }
}
