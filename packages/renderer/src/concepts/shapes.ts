/** Formas de los gráficos de conceptos (velas, series, zonas). */
import type { Candle } from "./indicators.js";

// ───────────────────────── formas ─────────────────────────
export interface Seg {
  i0: number;
  p0: number;
  i1: number;
  p1: number;
  dashed?: boolean;
}

export interface Series {
  pts: (number | undefined)[];
  color: "a" | "c" | "dim";
  dashed?: boolean;
}

export interface Zone {
  i0: number;
  i1: number;
  p0: number;
  p1: number;
  color: "good" | "bad" | "a";
}

export type PanelKind = "volume" | "macd" | "rsi" | "stoch";

export interface ConceptShape {
  candles: Candle[];
  /** Rangos de velas [desde, hasta] que se rodean con un anillo (la vela o las velas clave). */
  rings: [number, number][];
  hlines: number[];
  segs: Seg[];
  series: Series[];
  zones: Zone[];
  panel: PanelKind;
  /** Vela del panel inferior donde se marca el cruce o el extremo (−1 = ninguna). */
  panelMark: number;
  /** Compatibilidad con las pruebas anteriores. */
  at: number;
  trend?: [number, number, number, number];
  ma?: boolean;
  macd?: boolean;
  /** Velas reales (ejemplo real): el margen de precios es proporcional y el rótulo dice de dónde salen. */
  real?: boolean;
  /** Puntos donde el precio toca la recta (tendencias/canales): se marcan cuando la voz habla de «toques» o «mínimos». */
  touches?: { i: number; p: number }[];
  /** Máximos y mínimos alternos (la «escalera» de una tendencia): se unen cuando la voz los define. */
  swings?: { i: number; p: number }[];
  /** Series del panel ya calculadas con el histórico completo (ejemplo real); si faltan, se calculan de las velas dibujadas. */
  pre?: {
    macd?: { line: number[]; signal: number[]; hist: number[] };
    rsi?: (number | undefined)[];
    stoch?: { k: (number | undefined)[]; d: (number | undefined)[] };
  };
}

export const rng = (seed: number) => {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
};

export const r2 = (x: number) => +x.toFixed(2);

export const empty = (candles: Candle[]): ConceptShape => ({
  candles,
  rings: [],
  hlines: [],
  segs: [],
  series: [],
  zones: [],
  panel: "volume",
  panelMark: -1,
  at: -1
});

/** Velas que siguen una poligonal de cierres (waypoints [índice, precio]) con ruido; cada vela abre donde cerró la anterior. */
export function fromPath(wp: [number, number][], n: number, rnd: () => number, noise = 1.6, wick = 1.2): Candle[] {
  const closes: number[] = [];
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < wp.length - 2 && wp[k + 1]![0] < i) k++;
    const [i0, p0] = wp[k]!,
      [i1, p1] = wp[k + 1]!;
    const t = i1 === i0 ? 1 : Math.min(1, Math.max(0, (i - i0) / (i1 - i0)));
    closes.push(p0 + (p1 - p0) * t + (rnd() - 0.5) * noise);
  }
  return closesToCandles(closes, rnd, wick);
}

export function closesToCandles(closes: number[], rnd: () => number, wick = 1.2, first = closes[0]!): Candle[] {
  return closes.map((c, i) => {
    const o = i === 0 ? first : closes[i - 1]!;
    return {
      o: r2(o),
      c: r2(c),
      h: r2(Math.max(o, c) + rnd() * wick),
      l: r2(Math.min(o, c) - rnd() * wick),
      v: r2(26 + rnd() * 22)
    };
  });
}

export const cd = (o: number, c: number, h: number, l: number, v: number): Candle => ({
  o: r2(o),
  c: r2(c),
  h: r2(h),
  l: r2(l),
  v: r2(v)
});

/** Refleja una forma sobre el precio medio (alcista ↔ bajista): una sola definición sirve para las dos direcciones. */
export function mirrorShape(s: ConceptShape): ConceptShape {
  const all = s.candles.flatMap((c) => [c.h, c.l]);
  const mid = (Math.max(...all) + Math.min(...all)) / 2;
  const m = (p: number) => r2(2 * mid - p);
  return {
    ...s,
    candles: s.candles.map((c) => ({ ...c, o: m(c.o), c: m(c.c), h: m(c.l), l: m(c.h) })),
    hlines: s.hlines.map(m),
    segs: s.segs.map((g) => ({ ...g, p0: m(g.p0), p1: m(g.p1) })),
    zones: s.zones.map((z) => ({
      ...z,
      p0: m(z.p1),
      p1: m(z.p0),
      color: z.color === "good" ? "bad" : z.color === "bad" ? "good" : z.color
    })),
    series: s.series.map((x) => ({ ...x, pts: x.pts.map((p) => (p === undefined ? undefined : m(p))) })),
    trend: s.trend ? [s.trend[0], m(s.trend[1]), s.trend[2], m(s.trend[3])] : undefined,
    touches: s.touches?.map((x) => ({ i: x.i, p: m(x.p) })),
    swings: s.swings?.map((x) => ({ i: x.i, p: m(x.p) }))
  };
}

export function defaultN(kind: string): number {
  return kind === "macd"
    ? 46
    : kind === "rsi" || kind === "stochastic" || kind === "ma_cross"
      ? 40
      : kind === "bollinger"
        ? 44
        : kind === "head_shoulders" || kind === "inv_head_shoulders"
          ? 34
          : kind.startsWith("triangle")
            ? 32
            : kind === "double_top" || kind === "double_bottom" || kind === "flag"
              ? 30
              : 28;
}
