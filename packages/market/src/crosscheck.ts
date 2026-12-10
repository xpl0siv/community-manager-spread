import { tracked } from "@cms/netwatch";
import type { Instrument } from "./catalog.js";

/**
 * Contraste de una serie con una SEGUNDA fuente independiente. Yahoo no es oficial, así que cuando hay una clave de Twelve Data (plan que cubra el
 * mercado) se compara el último cierre de ambas fuentes en la MISMA fecha: si difieren más de la tolerancia, no se grafica (nunca se enseña un dato
 * dudoso); si la segunda fuente no responde o no cubre el valor, el gráfico se mantiene pero queda marcado «sin contrastar».
 */
export type CrossStatus = "ok" | "mismatch" | "unavailable";
export interface CrossResult {
  status: CrossStatus;
  other?: { source: string; date: string; close: number };
  /** Diferencia relativa entre ambos cierres (0,01 = 1 %). */
  diff?: number;
}

/** Diferencia relativa de dos cierres respecto al mayor; infinito si alguno no es un precio válido. */
export function relDiff(a: number, b: number): number {
  if (!(a > 0) || !(b > 0) || !Number.isFinite(a) || !Number.isFinite(b)) return Infinity;
  return Math.abs(a - b) / Math.max(a, b);
}

/** Símbolo y bolsa de Twelve Data a partir del de Yahoo («TEF.MC» → TEF en BME). Solo Madrid y valores sin sufijo (EE. UU.). */
export function twelveSymbol(yahooSymbol: string): { symbol: string; exchange?: string } | undefined {
  if (/^[A-Z0-9-]{1,10}$/.test(yahooSymbol)) return { symbol: yahooSymbol };
  const m = /^([A-Z0-9-]{1,10})\.MC$/.exec(yahooSymbol);
  return m ? { symbol: m[1]!, exchange: "BME" } : undefined;
}

export async function crossCheckLast(
  i: Pick<Instrument, "symbol">,
  last: { date: string; close: number },
  o: { key?: string; fetch?: typeof fetch; tolerance?: number; log?: (m: string) => void }
): Promise<CrossResult> {
  const unavailable: CrossResult = { status: "unavailable" };
  const ts = twelveSymbol(i.symbol);
  if (!o.key || !ts) return unavailable;
  const f = o.fetch ?? fetch;
  try {
    const q = new URLSearchParams({ symbol: ts.symbol, interval: "1day", outputsize: "5", apikey: o.key });
    if (ts.exchange) q.set("exchange", ts.exchange);
    const url = `https://api.twelvedata.com/time_series?${q}`;
    const res = await tracked(url, () => f(url, { signal: AbortSignal.timeout(12_000) }));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as {
      status?: string;
      message?: string;
      values?: { datetime: string; close: string }[];
    };
    if (j.status === "error" || !Array.isArray(j.values))
      throw new Error(String(j.message ?? "sin datos").slice(0, 100));
    // misma fecha que el último cierre de Yahoo; si no hay esa fecha, no se puede contrastar
    const row = j.values.find((v) => v.datetime.slice(0, 10) === last.date);
    if (!row) return unavailable;
    const close = Number(row.close);
    const diff = relDiff(last.close, close);
    const other = { source: "Twelve Data", date: last.date, close };
    return { status: diff <= (o.tolerance ?? 0.015) ? "ok" : "mismatch", other, diff };
  } catch (e) {
    o.log?.(`contraste con Twelve Data omitido: ${(e as Error).message}`);
    return unavailable;
  }
}
