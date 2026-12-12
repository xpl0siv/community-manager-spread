/** Ejemplo real de un concepto: las mismas series que la ilustración, calculadas sobre velas diarias de verdad. */
import { bollinger, ema, macdSeries, rsiSeries, sma, stochSeries } from "../indicators.js";
import type { Candle } from "../indicators.js";
import { empty } from "../shapes.js";
import type { ConceptShape } from "../shapes.js";

/** Conceptos que se pueden enseñar con un EJEMPLO REAL (velas diarias de un valor): indicadores que se CALCULAN de los precios. Las figuras y
 * las velas sueltas no: un tramo real no tiene por qué mostrarlas, y fingirlo sería mentir. */
export const REAL_KINDS = new Set<string>([
  "ma",
  "ema",
  "ma_cross",
  "bollinger",
  "macd",
  "rsi",
  "stochastic",
  "volume"
]);

/** Velas reales de un valor para el «ejemplo real» de un tutorial (las pide el worker; ver @cms/market `fetchOhlc`). */
export interface RealCandles {
  ticker: string;
  name: string;
  source: string;
  /** Último día de la serie (AAAA-MM-DD). */
  asOf: string;
  candles: Candle[];
}

/** Lo que necesita cada concepto real: todo el histórico, el tramo mostrado y la forma vacía que se rellena. */
interface RealCtx {
  /** Histórico completo (los indicadores se calculan con él, como cualquier plataforma de gráficos). */
  all: Candle[];
  /** Las velas mostradas (las 40 últimas). */
  cs: Candle[];
  closesAll: number[];
  /** Recorta una serie calculada sobre todo el histórico al tramo mostrado. */
  cut: <T>(xs: T[]) => T[];
  s: ConceptShape;
}

/** Rellena `s` con las series del concepto; `undefined` si con estos datos no se puede enseñar. */
type RealBuilder = (c: RealCtx) => ConceptShape | undefined;

const realMa: RealBuilder = ({ s, cut, closesAll }) => {
  s.series = [{ pts: cut(sma(closesAll, 6)), color: "a" }];
  s.ma = true;
  return s;
};

const realEma: RealBuilder = ({ s, cut, closesAll }) => {
  s.series = [
    { pts: cut(sma(closesAll, 10)), color: "c", dashed: true },
    { pts: cut(ema(closesAll, 10)), color: "a" }
  ];
  return s;
};

const realMaCross: RealBuilder = ({ s, cs, cut, closesAll }) => {
  const fast = cut(sma(closesAll, 5)),
    slow = cut(sma(closesAll, 15));
  s.series = [
    { pts: slow, color: "c" },
    { pts: fast, color: "a" }
  ];
  // el último cruce (al alza o a la baja) del tramo
  for (let i = cs.length - 1; i > 0; i--) {
    const [f0, s0, f1, s1] = [fast[i - 1], slow[i - 1], fast[i], slow[i]];
    if ([f0, s0, f1, s1].every((x) => x !== undefined) && Math.sign(f0! - s0!) !== Math.sign(f1! - s1!)) {
      s.rings = [[i, i]];
      s.at = i;
      break;
    }
  }
  return s;
};

const realBollinger: RealBuilder = ({ s, cut, closesAll }) => {
  const b = bollinger(closesAll);
  s.series = [
    { pts: cut(b.upper), color: "a" },
    { pts: cut(b.mid), color: "dim", dashed: true },
    { pts: cut(b.lower), color: "a" }
  ];
  return s;
};

const realMacd: RealBuilder = ({ s, cs, cut, closesAll }) => {
  const m = macdSeries(closesAll);
  const pm = { line: cut(m.line), signal: cut(m.signal), hist: cut(m.hist) };
  s.panel = "macd";
  s.macd = true;
  s.pre = { macd: pm };
  for (let i = cs.length - 1; i > 0; i--)
    if (Math.sign(pm.line[i - 1]! - pm.signal[i - 1]!) !== Math.sign(pm.line[i]! - pm.signal[i]!)) {
      s.panelMark = i;
      break;
    }
  return s;
};

const realRsi: RealBuilder = ({ s, cut, closesAll }) => {
  const r = cut(rsiSeries(closesAll));
  s.panel = "rsi";
  s.pre = { rsi: r };
  s.panelMark = r.findIndex((v) => v !== undefined && (v > 70 || v < 30));
  return s;
};

const realStochastic: RealBuilder = ({ s, all, cut }) => {
  const st = stochSeries(all);
  const k = cut(st.k),
    d = cut(st.d);
  s.panel = "stoch";
  s.pre = { stoch: { k, d } };
  s.panelMark = k.findIndex((v) => v !== undefined && (v > 80 || v < 20));
  return s;
};

const realVolume: RealBuilder = ({ s, cs }) => {
  const vmax = Math.max(...cs.map((c) => c.v));
  if (!(vmax > 0)) return undefined;
  const at = cs.findIndex((c) => c.v === vmax);
  s.panel = "volume";
  s.rings = [[at, at]];
  s.panelMark = at;
  s.at = at;
  return s;
};

const REAL_BUILDERS: Record<string, RealBuilder> = {
  ma: realMa,
  ema: realEma,
  ma_cross: realMaCross,
  bollinger: realBollinger,
  macd: realMacd,
  rsi: realRsi,
  stochastic: realStochastic,
  volume: realVolume
};

/**
 * La forma de un concepto con velas REALES (las últimas 40): mismas series que la ilustración (medias, bandas, MACD, RSI, estocástico,
 * volumen) calculadas sobre los precios de verdad. La señal se marca solo si de verdad aparece en el tramo (si no, no hay anillo).
 * `undefined` si el concepto no admite ejemplo real o faltan datos.
 */
export function realShape(kind: string, all: Candle[]): ConceptShape | undefined {
  if (!REAL_KINDS.has(kind) || all.length < 30) return undefined;
  // los indicadores se calculan con TODO el histórico (como cualquier plataforma de gráficos) y luego se recorta a las 40 últimas velas
  const N = Math.min(40, all.length),
    off = all.length - N;
  const cut = <T>(xs: T[]) => xs.slice(off);
  const cs = cut(all);
  const s = empty(cs);
  s.real = true;
  return REAL_BUILDERS[kind]?.({ all, cs, closesAll: all.map((c) => c.c), cut, s });
}
