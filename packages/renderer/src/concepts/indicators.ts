/** Indicadores técnicos (medias, MACD, RSI, estocástico, Bollinger). */

// ───────────────────────── matemática de indicadores (sobre las velas ilustrativas) ─────────────────────────
export interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** Media móvil exponencial (semilla: el primer valor). */
export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1]! * (1 - k)));
  return out;
}

/** Media móvil simple; undefined hasta tener `period` valores. */
export function sma(values: number[], period: number): (number | undefined)[] {
  return values.map((_, i) =>
    i + 1 < period ? undefined : values.slice(i + 1 - period, i + 1).reduce((a, b) => a + b, 0) / period
  );
}

/** MACD estándar: línea = EMA(12) − EMA(26); señal = EMA(9) de la línea; histograma = línea − señal. */
export function macdSeries(closes: number[], fast = 12, slow = 26, sig = 9) {
  const f = ema(closes, fast),
    sl = ema(closes, slow);
  const line = f.map((v, i) => v - sl[i]!);
  const signal = ema(line, sig);
  return { line, signal, hist: line.map((v, i) => v - signal[i]!) };
}

/** Primer cruce alcista de la línea sobre la señal (tras la fase de calentamiento), o -1. */
export function bullishCross(line: number[], signal: number[], from = 15): number {
  for (let i = Math.max(1, from); i < line.length; i++)
    if (line[i - 1]! <= signal[i - 1]! && line[i]! > signal[i]!) return i;
  return -1;
}

/** RSI de Wilder (período 14 por defecto); undefined hasta tener datos. */
export function rsiSeries(closes: number[], period = 14): (number | undefined)[] {
  const out: (number | undefined)[] = closes.map(() => undefined);
  if (closes.length <= period) return out;
  let g = 0,
    l = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) g += d;
    else l -= d;
  }
  g /= period;
  l /= period;
  const val = () => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[period] = val();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    g = (g * (period - 1) + Math.max(d, 0)) / period;
    l = (l * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = val();
  }
  return out;
}

/** Estocástico: %K sobre `period` velas y %D = media simple de 3 de %K. */
export function stochSeries(cs: Candle[], period = 14) {
  const k = cs.map((c, i) => {
    if (i + 1 < period) return undefined;
    const w = cs.slice(i + 1 - period, i + 1);
    const hi = Math.max(...w.map((x) => x.h)),
      lo = Math.min(...w.map((x) => x.l));
    return hi === lo ? 50 : ((c.c - lo) / (hi - lo)) * 100;
  });
  const d = k.map((_, i) => {
    const w = k.slice(Math.max(0, i - 2), i + 1);
    return w.length === 3 && w.every((x) => x !== undefined)
      ? (w as number[]).reduce((a, b) => a + b, 0) / 3
      : undefined;
  });
  return { k, d };
}

/** Bandas de Bollinger: media de `period` ± `mult` desviaciones típicas (poblacionales). */
export function bollinger(closes: number[], period = 20, mult = 2) {
  const mid = sma(closes, period);
  const sd = closes.map((_, i) => {
    if (i + 1 < period) return undefined;
    const w = closes.slice(i + 1 - period, i + 1),
      m = mid[i]!;
    return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / period);
  });
  return {
    mid,
    upper: mid.map((m, i) => (m === undefined ? undefined : m + mult * sd[i]!)),
    lower: mid.map((m, i) => (m === undefined ? undefined : m - mult * sd[i]!))
  };
}
