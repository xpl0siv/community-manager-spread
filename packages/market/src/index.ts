import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { tracked } from "@cms/netwatch";
import { INSTRUMENTS, type Instrument, type Mark } from "./catalog.js";
export { INSTRUMENTS, type Instrument, type Mark } from "./catalog.js";
import { companyMentions, lookupInstrument } from "./lookup.js";
export * from "./euribor.js";
export { crossCheckLast, relDiff, twelveSymbol, type CrossResult } from "./crosscheck.js";
import { crossCheckLast } from "./crosscheck.js";
export { companyMentions, lookupInstrument, matchQuote, normName, type YahooQuote } from "./lookup.js";

/** Serie de precios real lista para dibujar (la consume @cms/renderer; no depende de él). */
export interface MarketChart {
  id: string;
  ticker: string;
  name: string;
  kind: Instrument["kind"];
  currency: string;
  proxy?: string;
  /** Marca (icono o glifo) que se dibuja junto al ticker. */
  mark: Mark;
  source: string;
  points: number[];
  dates: string[];
  first: number;
  last: number;
  changePct: number;
  high: number;
  low: number;
  asOf: string;
  rangeDays: number;
  /** Contraste con una segunda fuente (solo Yahoo): `ok`, o `unavailable` = sin contrastar. Si no coincide, no hay gráfico. */
  crossCheck?: "ok" | "unavailable";
}
export interface MarketOptions {
  /** Buscar en Yahoo las empresas cotizadas que cite la noticia y no estén en el catálogo (por defecto sí). */
  lookupCompanies?: boolean;
  /** Contrastar las series de Yahoo con Twelve Data cuando hay clave (por defecto sí). Tolerancia relativa del último cierre (por defecto 1,5 %). */
  crossCheck?: boolean;
  crossTolerance?: number;
  fetch?: typeof fetch;
  twelveDataKey?: string;
  cacheDir?: string;
  now?: () => Date;
  log?: (msg: string) => void;
  /** minutos de validez de la caché en disco */ cacheMinutes?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Instrumento principal de la noticia: el que más aparece (el título pesa ×3). Hace falta una mención en el título o dos en el texto,
 * para no graficar menciones de pasada.
 */
export function detectInstrument(title: string, body: string): Instrument | undefined {
  const t = strip(title),
    b = strip(body);
  let best: { i: Instrument; score: number } | undefined;
  for (const i of INSTRUMENTS) {
    const re = new RegExp(`(?<![a-z0-9])(?:${i.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");
    const inT = (t.match(re) ?? []).length,
      inB = (b.match(re) ?? []).length;
    if (!(inT >= 1 || inB >= 2)) continue;
    const score = inT * 3 + inB;
    if (!best || score > best.score) best = { i, score };
  }
  return best?.i;
}

/** Periodo que se grafica según lo que diga el texto (por defecto, 30 días). */
export function inferRangeDays(text: string): number {
  const t = strip(text);
  if (/\b(ano|anual|12 meses|year|ytd)\b/.test(t)) return 250;
  if (/\b(trimestre|trimestral|3 meses|quarter)\b/.test(t)) return 65;
  if (/\b(semana|semanal|7 dias|week)\b/.test(t)) return 10;
  return 30;
}

const MAX_POINTS = 90;
const downsample = <T>(xs: T[]): T[] => {
  if (xs.length <= MAX_POINTS) return xs;
  const out: T[] = [];
  for (let k = 0; k < MAX_POINTS; k++) out.push(xs[Math.round((k * (xs.length - 1)) / (MAX_POINTS - 1))]!);
  return out;
};

interface Raw {
  dates: string[];
  closes: number[];
  /** Moneda que declara el proveedor (Yahoo la da en la serie); manda sobre la del catálogo. */
  currency?: string;
}
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function getJson(f: typeof fetch, url: string): Promise<unknown> {
  const res = await tracked(url, () =>
    f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) })
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Binance (datos públicos de mercado, sin clave): velas diarias; el cierre de la última vela es el precio actual. */
async function binance(i: Instrument, days: number, f: typeof fetch): Promise<Raw> {
  const j = await getJson(
    f,
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(i.symbol)}&interval=1d&limit=${Math.min(1000, days + 1)}`
  );
  if (!Array.isArray(j)) throw new Error("respuesta inesperada de Binance");
  return {
    dates: j.map((k) => isoDay(Number((k as unknown[])[0]))),
    closes: j.map((k) => Number((k as unknown[])[4]))
  };
}

/** Twelve Data (clave gratuita en twelvedata.com): cierres diarios, del más reciente al más antiguo. */
async function twelveData(i: Instrument, days: number, f: typeof fetch, key: string): Promise<Raw> {
  const j = (await getJson(
    f,
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(i.symbol)}&interval=1day&outputsize=${Math.min(days > 400 ? 1500 : 400, days)}&apikey=${encodeURIComponent(key)}`
  )) as { status?: string; message?: string; values?: { datetime: string; close: string }[] };
  if (j.status === "error" || !Array.isArray(j.values))
    throw new Error(`Twelve Data: ${String(j.message ?? "sin datos").slice(0, 120)}`);
  const v = [...j.values].reverse();
  return { dates: v.map((x) => x.datetime.slice(0, 10)), closes: v.map((x) => Number(x.close)) };
}

/**
 * Yahoo Finance (SIN clave; endpoint público no oficial, puede limitar o bloquear peticiones automáticas): cierres diarios ordenados por fecha.
 * Se piden «3mo / 1y / 2y» según el periodo; los cierres nulos (días sin sesión) se descartan.
 */
async function yahoo(i: Instrument, days: number, f: typeof fetch): Promise<Raw> {
  const range = days <= 60 ? "3mo" : days <= 250 ? "1y" : days <= 700 ? "2y" : days <= 1800 ? "5y" : "10y";
  const yurl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(i.symbol)}?range=${range}&interval=1d&includePrePost=false`;
  const res = await tracked(yurl, () =>
    f(yurl, {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
      signal: AbortSignal.timeout(15_000)
    })
  );
  if (!res.ok) throw new Error(`Yahoo Finance respondió HTTP ${res.status}`);
  const j = (await res.json()) as {
    chart?: {
      result?: {
        meta?: { currency?: string };
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }[];
      error?: { description?: string } | null;
    };
  };
  const r = j.chart?.result?.[0];
  const ts = r?.timestamp,
    close = r?.indicators?.quote?.[0]?.close;
  if (!ts || !close || ts.length !== close.length)
    throw new Error(`Yahoo Finance: ${String(j.chart?.error?.description ?? "sin datos").slice(0, 120)}`);
  const dates: string[] = [],
    closes: number[] = [];
  ts.forEach((t, k) => {
    const c = close[k];
    if (c == null || !Number.isFinite(c) || c <= 0) return;
    const d = isoDay(t * 1000);
    if (dates.length && d <= dates[dates.length - 1]!) return; // por si Yahoo repite el último día
    dates.push(d);
    closes.push(c);
  });
  const cur = r?.meta?.currency;
  if (typeof cur === "string" && !/^[A-Z]{3}$/.test(cur)) throw new Error(`moneda no soportada (${cur.slice(0, 6)})`); // p. ej. GBp = peniques
  return { dates, closes, currency: typeof cur === "string" ? cur : undefined };
}

/** Valida y resume una serie. Devuelve undefined si no es fiable (pocos puntos, valores no numéricos o fechas desordenadas). */
export function summarize(i: Instrument, raw: Raw, source: string, rangeDays: number): MarketChart | undefined {
  const n = raw.closes.length;
  if (n < 8 || raw.dates.length !== n || raw.closes.some((c) => !Number.isFinite(c) || c <= 0)) return undefined;
  if (raw.dates.some((d, k) => k > 0 && d <= raw.dates[k - 1]!)) return undefined;
  const closes = raw.closes.slice(-Math.max(8, rangeDays + 1)),
    dates = raw.dates.slice(-closes.length);
  const first = closes[0]!,
    last = closes[closes.length - 1]!;
  return {
    id: i.id,
    ticker: i.ticker,
    name: i.name,
    kind: i.kind,
    currency: i.currency,
    proxy: i.proxy,
    mark: i.mark,
    source,
    points: downsample(closes).map((c) => +c.toFixed(4)),
    dates: downsample(dates),
    first,
    last,
    changePct: +(((last - first) / first) * 100).toFixed(2),
    high: Math.max(...closes),
    low: Math.min(...closes),
    asOf: dates[dates.length - 1]!,
    rangeDays: closes.length - 1
  };
}

/** Descarga (con caché en disco) la serie del instrumento. Lanza si el proveedor falla o los datos no son fiables. */
export async function fetchChart(i: Instrument, rangeDays: number, o: MarketOptions = {}): Promise<MarketChart> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir
    ? path.join(o.cacheDir, `${i.id}-${rangeDays}-${now.toISOString().slice(0, 10)}.json`)
    : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < (o.cacheMinutes ?? 180) * 60_000)
        return JSON.parse(await readFile(cacheFile, "utf8")) as MarketChart;
    } catch {
      /* sin caché */
    }
  }
  let raw: Raw, source: string;
  if (i.provider === "binance") {
    raw = await binance(i, rangeDays, f);
    source = "Binance";
  } else if (i.provider === "yahoo") {
    raw = await yahoo(i, rangeDays, f);
    source = "Yahoo Finance";
  } else {
    if (!o.twelveDataKey) throw new Error("falta TWELVEDATA_API_KEY (clave gratuita de twelvedata.com)");
    raw = await twelveData(i, rangeDays, f, o.twelveDataKey);
    source = "Twelve Data";
  }
  const c = summarize(i, raw, source, rangeDays);
  if (!c) throw new Error(`datos de ${i.ticker} no fiables o insuficientes`);
  if (cacheFile) {
    try {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, JSON.stringify(c));
    } catch {
      /* caché opcional */
    }
  }
  return c;
}

/** Serie diaria completa (sin reducir puntos): para fechar hechos y calcular movimientos reales. Cierres ordenados por fecha. */
export interface SeriesFull {
  id: string;
  ticker: string;
  name: string;
  kind: Instrument["kind"];
  currency: string;
  proxy?: string;
  mark: Mark;
  /** Cómo volver a pedirla el día del render (instrumentos que no están en el catálogo). */
  symbol?: string;
  provider?: Instrument["provider"];
  source: string;
  dates: string[];
  closes: number[];
  asOf: string;
}
export async function fetchSeries(i: Instrument, days: number, o: MarketOptions = {}): Promise<SeriesFull> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir
    ? path.join(
        o.cacheDir,
        `${i.id.replace(/[^A-Za-z0-9_-]/g, "_")}-series-${days}-${now.toISOString().slice(0, 10)}.json`
      )
    : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < (o.cacheMinutes ?? 180) * 60_000)
        return JSON.parse(await readFile(cacheFile, "utf8")) as SeriesFull;
    } catch {
      /* sin caché */
    }
  }
  let raw: Raw, source: string;
  if (i.provider === "binance") {
    raw = await binance(i, days, f);
    source = "Binance";
  } else if (i.provider === "yahoo") {
    raw = await yahoo(i, days, f);
    source = "Yahoo Finance";
  } else {
    if (!o.twelveDataKey) throw new Error("falta TWELVEDATA_API_KEY (clave gratuita de twelvedata.com)");
    raw = await twelveData(i, days, f, o.twelveDataKey);
    source = "Twelve Data";
  }
  const n = raw.closes.length;
  if (n < 8 || raw.dates.length !== n || raw.closes.some((c) => !Number.isFinite(c) || c <= 0))
    throw new Error(`datos de ${i.ticker} no fiables o insuficientes`);
  if (raw.dates.some((d, k) => k > 0 && d <= raw.dates[k - 1]!)) throw new Error(`fechas de ${i.ticker} desordenadas`);
  const out: SeriesFull = {
    id: i.id,
    ticker: i.ticker,
    name: i.name,
    kind: i.kind,
    currency: raw.currency ?? i.currency,
    proxy: i.proxy,
    mark: i.mark,
    symbol: i.symbol,
    provider: i.provider,
    source,
    dates: raw.dates,
    closes: raw.closes,
    asOf: raw.dates[n - 1]!
  };
  if (cacheFile) {
    try {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, JSON.stringify(out));
    } catch {
      /* caché opcional */
    }
  }
  return out;
}

/** Inferencia completa: noticia → instrumento → periodo → serie real. `undefined` (con aviso) si no procede o falla: el vídeo sale igual sin gráfico. */
export async function resolveMarketChart(
  title: string,
  body: string,
  o: MarketOptions = {}
): Promise<MarketChart | undefined> {
  // catálogo; si no está, la empresa que cita la noticia SE BUSCA en Yahoo (estricto: el nombre debe coincidir con el inicio del de la acción)
  let i = detectInstrument(title, body);
  if (!i && o.lookupCompanies !== false) {
    for (const name of companyMentions(title, body)) {
      i = await lookupInstrument(name, { fetch: o.fetch, log: o.log });
      if (i) break;
    }
  }
  if (!i) return undefined;
  try {
    const c = await fetchChart(i, inferRangeDays(`${title} ${body}`), o);
    if (i.provider === "yahoo" && o.crossCheck !== false) {
      const r = await crossCheckLast(
        i,
        { date: c.dates[c.dates.length - 1]!, close: c.last },
        { key: o.twelveDataKey, fetch: o.fetch, tolerance: o.crossTolerance, log: o.log }
      );
      if (r.status === "mismatch") {
        o.log?.(
          `gráfico de ${i.ticker} descartado: Yahoo ${c.last} y ${r.other!.source} ${r.other!.close} difieren un ${((r.diff ?? 0) * 100).toFixed(1)} %`
        );
        return undefined;
      }
      c.crossCheck = r.status === "ok" ? "ok" : "unavailable";
    }
    return c;
  } catch (e) {
    o.log?.(`gráfico de mercado omitido (${i.ticker}): ${(e as Error).message}`);
    return undefined;
  }
}

/** Vela diaria real (apertura, máximo, mínimo, cierre y volumen). */
export interface Ohlc {
  date: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
export interface OhlcSeries {
  id: string;
  ticker: string;
  name: string;
  source: string;
  currency: string;
  asOf: string;
  candles: Ohlc[];
}

/** Valida velas: números positivos, máximo ≥ apertura/cierre ≥ mínimo y fechas en orden. Se descartan las que no cuadran. */
export function cleanOhlc(rows: Ohlc[]): Ohlc[] {
  const out: Ohlc[] = [];
  for (const r of rows) {
    const ok =
      [r.o, r.h, r.l, r.c].every((x) => Number.isFinite(x) && x > 0) &&
      r.h >= Math.max(r.o, r.c) - 1e-9 &&
      r.l <= Math.min(r.o, r.c) + 1e-9 &&
      (!out.length || r.date > out[out.length - 1]!.date);
    if (ok) out.push({ ...r, v: Number.isFinite(r.v) && r.v > 0 ? r.v : 0 });
  }
  return out;
}

/**
 * Velas diarias REALES (para el «ejemplo real» de los tutoriales). Yahoo Finance (sin clave) para acciones e índices del catálogo y Binance
 * para cripto. Caché en disco por día. Lanza un error si no hay al menos 30 velas válidas.
 */
export async function fetchOhlc(i: Instrument, days: number, o: MarketOptions = {}): Promise<OhlcSeries> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const cacheFile = o.cacheDir
    ? path.join(
        o.cacheDir,
        `${i.id.replace(/[^A-Za-z0-9_-]/g, "_")}-ohlc-${days}-${now.toISOString().slice(0, 10)}.json`
      )
    : undefined;
  if (cacheFile) {
    try {
      return JSON.parse(await readFile(cacheFile, "utf8")) as OhlcSeries;
    } catch {
      /* sin caché */
    }
  }
  let rows: Ohlc[], source: string, currency: string | undefined;
  if (i.provider === "binance") {
    const j = await getJson(
      f,
      `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(i.symbol)}&interval=1d&limit=${Math.min(1000, days + 1)}`
    );
    if (!Array.isArray(j)) throw new Error("respuesta inesperada de Binance");
    rows = j.map((k) => {
      const a = k as unknown[];
      return { date: isoDay(Number(a[0])), o: +a[1]!, h: +a[2]!, l: +a[3]!, c: +a[4]!, v: +a[5]! };
    });
    source = "Binance";
  } else {
    // acciones e índices: Yahoo (aunque el catálogo use Twelve Data para los cierres, Yahoo da las velas completas sin clave)
    const sym = i.provider === "yahoo" ? i.symbol : i.ticker;
    const range = days <= 60 ? "3mo" : days <= 250 ? "1y" : "2y";
    const yurl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d&includePrePost=false`;
    const res = await tracked(yurl, () =>
      f(yurl, {
        headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
        signal: AbortSignal.timeout(15_000)
      })
    );
    if (!res.ok) throw new Error(`Yahoo Finance respondió HTTP ${res.status}`);
    const j = (await res.json()) as {
      chart?: {
        result?: {
          meta?: { currency?: string };
          timestamp?: number[];
          indicators?: { quote?: Partial<Record<"open" | "high" | "low" | "close" | "volume", (number | null)[]>>[] };
        }[];
      };
    };
    const r = j.chart?.result?.[0];
    const q = r?.indicators?.quote?.[0];
    if (!r?.timestamp || !q?.close) throw new Error("Yahoo Finance: sin velas");
    rows = r.timestamp.map((t, k) => ({
      date: isoDay(t * 1000),
      o: q.open?.[k] ?? NaN,
      h: q.high?.[k] ?? NaN,
      l: q.low?.[k] ?? NaN,
      c: q.close?.[k] ?? NaN,
      v: q.volume?.[k] ?? 0
    }));
    currency = r.meta?.currency;
    source = "Yahoo Finance";
  }
  const candles = cleanOhlc(rows).slice(-Math.max(30, days));
  if (candles.length < 30) throw new Error(`velas de ${i.ticker} insuficientes (${candles.length})`);
  const out: OhlcSeries = {
    id: i.id,
    ticker: i.ticker,
    name: i.name,
    source,
    currency: typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : i.currency,
    asOf: candles[candles.length - 1]!.date,
    candles
  };
  if (cacheFile)
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile, JSON.stringify(out)))
      .catch(() => undefined);
  return out;
}

/** Valores que admiten «ejemplo real» en un tutorial: índices y acciones con velas en Yahoo, acciones de EE. UU. y cripto de Binance. */
export function exampleInstruments(): Instrument[] {
  return INSTRUMENTS.filter(
    (i) =>
      (i.provider === "yahoo" && (i.kind === "stock" || i.kind === "index")) ||
      (i.provider === "twelvedata" && i.kind === "stock") ||
      i.provider === "binance"
  );
}
