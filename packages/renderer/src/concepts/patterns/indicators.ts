/** Patrones de indicadores (medias, bandas, MACD, RSI, estocástico) y de gestión del riesgo (stop-loss, riesgo/beneficio). */
import { closesToCandles, empty, fromPath, r2 } from "../shapes.js";
import { bollinger, bullishCross, ema, macdSeries, rsiSeries, sma, stochSeries } from "../indicators.js";
import { last } from "./ctx.js";
import type { PatternBuilder } from "./ctx.js";

/** Media móvil simple de 6 velas. */
export const movingAverage: PatternBuilder = ({ n, walk }) => {
  const cs = walk(n, 1.0, 5.2);
  const s = empty(cs);
  s.series = [
    {
      pts: sma(
        cs.map((c) => c.c),
        6
      ),
      color: "a"
    }
  ];
  s.ma = true;
  return s;
};

/** Media exponencial frente a la simple (la exponencial reacciona antes). */
export const exponentialAverage: PatternBuilder = ({ n, walk }) => {
  const cs = walk(n, 1.1, 5.6);
  const closes = cs.map((c) => c.c);
  const s = empty(cs);
  s.series = [
    { pts: sma(closes, 10), color: "c", dashed: true },
    { pts: ema(closes, 10), color: "a" }
  ];
  return s;
};

/** Cruce de medias: la rápida (5) cruza al alza a la lenta (15); el anillo marca el primer cruce. */
export const averageCross: PatternBuilder = ({ n, rnd }) => {
  const cs = fromPath(
    [
      [0, 132],
      [15, 100],
      [39, 142]
    ],
    40,
    rnd,
    4.2,
    1.4
  );
  const closes = cs.map((c) => c.c);
  const fast = sma(closes, 5),
    slow = sma(closes, 15);
  let ci = -1;
  for (let i = 17; i < n; i++)
    if (fast[i - 1] !== undefined && slow[i - 1] !== undefined && fast[i - 1]! <= slow[i - 1]! && fast[i]! > slow[i]!) {
      ci = i;
      break;
    }
  const s = empty(cs);
  s.series = [
    { pts: slow, color: "c" },
    { pts: fast, color: "a" }
  ];
  if (ci >= 0) s.rings = [[ci, ci]];
  s.at = ci;
  return s;
};

/** Bandas de Bollinger: se estrechan en la calma y se abren con la expansión. */
export const bollingerBands: PatternBuilder = ({ n, rnd }) => {
  // movimiento moderado, luego calma (las bandas se estrechan) y por fin una expansión con tendencia (las bandas se abren)
  const closes: number[] = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    p += i < 12 ? (rnd() - 0.5) * 6 : i < 27 ? (rnd() - 0.5) * 1.1 : (rnd() - 0.38) * 9;
    closes.push(p);
  }
  const cs = closesToCandles(closes, rnd, 0.8);
  const b = bollinger(closes);
  const s = empty(cs);
  s.series = [
    { pts: b.upper, color: "a" },
    { pts: b.mid, color: "dim", dashed: true },
    { pts: b.lower, color: "a" }
  ];
  return s;
};

/** MACD: bajada y giro al alza; el panel marca el cruce de la línea con su señal. */
export const macd: PatternBuilder = ({ n, walk }) => {
  const cs = [...walk(14, -1.4, 3, 130)];
  cs.push(...walk(n - 14, 1.7, 3.2, last(cs)));
  const m = macdSeries(cs.map((c) => c.c));
  const s = empty(cs);
  s.panel = "macd";
  s.panelMark = bullishCross(m.line, m.signal);
  s.macd = true;
  return s;
};

/** RSI: subida fuerte hasta sobrecompra (> 70); el panel marca la primera vez. */
export const rsi: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 100],
      [7, 102],
      [21, 146],
      [26, 138],
      [36, 98],
      [39, 104]
    ],
    40,
    rnd,
    3.4,
    1.4
  );
  const r = rsiSeries(cs.map((c) => c.c));
  const s = empty(cs);
  s.panel = "rsi";
  s.panelMark = r.findIndex((v) => v !== undefined && v > 70);
  return s;
};

/** Estocástico: el cruce a la baja de %K bajo %D tras pasar de 80 marca el panel. */
export const stochastic: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 100],
      [18, 140],
      [24, 138],
      [38, 108]
    ],
    40,
    rnd,
    3.6,
    1.6
  );
  const st = stochSeries(cs);
  const s = empty(cs);
  s.panel = "stoch";
  let hi = false;
  for (let i = 1; i < cs.length && s.panelMark < 0; i++) {
    if (st.k[i]! > 80) hi = true;
    if (
      hi &&
      st.k[i - 1] !== undefined &&
      st.d[i - 1] !== undefined &&
      st.d[i] !== undefined &&
      st.k[i - 1]! >= st.d[i - 1]! &&
      st.k[i]! < st.d[i]!
    )
      s.panelMark = i;
  }
  return s;
};

/** Stop-loss y riesgo/beneficio: entrada con una zona de pérdida (abajo) y otra de beneficio (arriba, mayor). */
export const riskReward: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 96],
      [7, 100],
      [25, 130]
    ],
    26,
    rnd,
    1.2,
    0.8
  );
  const entry = cs[8]!.c;
  const s = empty(cs);
  s.hlines = [r2(entry)];
  s.zones = [
    { i0: 8, i1: 25, p0: r2(entry - 6), p1: r2(entry), color: "bad" },
    { i0: 8, i1: 25, p0: r2(entry), p1: r2(entry + 14), color: "good" }
  ];
  s.rings = [[8, 8]];
  s.at = 8;
  return s;
};
