/** Reparto de tiempos y grupos de escena. */
import type { N } from "../native.js";
import { r3 } from "./kit.js";
import type { DossierIn } from "./types.js";

/** Reparto del tiempo entre escenas: pesos relativos, mínimo 3 s por escena si cabe. */
export function allocate(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const min = Math.min(3, total / weights.length);
  let raw = weights.map((w) => Math.max(min, (w / sum) * total));
  const k = total / raw.reduce((a, b) => a + b, 0);
  raw = raw.map((x) => x * k);
  return raw.map(r3);
}

export const sceneGroup = (W: number, H: number, start: number, end: number): N => ({
  k: "group",
  x: 0,
  y: 0,
  w: W,
  h: H,
  vis: [r3(start), r3(end)],
  kids: []
});

/** Días en común entre las series (para decidir si la comparación tiene sentido). */
export function commonDays(d: DossierIn): number {
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  return new Set(ts.flatMap((t) => t.dates).filter((x) => x >= start && x <= end)).size;
}

/** «últimas 30 sesiones», «últimas 30 semanas» o «últimos 30 meses» según el espaciado real de las fechas (la mediana entre puntos). */
export function spanLabel(dates: string[], k: number): string {
  const gaps = dates
    .slice(1)
    .map((d, i) => (Date.parse(d) - Date.parse(dates[i]!)) / 86_400_000)
    .filter((g) => Number.isFinite(g))
    .sort((a, b) => a - b);
  const med = gaps.length ? gaps[Math.floor(gaps.length / 2)]! : 1;
  return med >= 25 ? `últimos ${k} meses` : med >= 6 ? `últimas ${k} semanas` : `últimas ${k} sesiones`;
}
