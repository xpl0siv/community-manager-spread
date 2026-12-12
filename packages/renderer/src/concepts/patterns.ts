/** Patrones de velas de cada concepto: registro id → constructor (el código de cada patrón vive en ./patterns/). */
import { defaultN, rng } from "./shapes.js";
import type { ConceptShape } from "./shapes.js";
import { makeWalk, mirrorOf } from "./patterns/ctx.js";
import type { PatternBuilder } from "./patterns/ctx.js";
import { doubleTop, flag, headShoulders, triangleAsc, triangleSym } from "./patterns/figures.js";
import {
  averageCross,
  bollingerBands,
  exponentialAverage,
  macd,
  movingAverage,
  riskReward,
  rsi,
  stochastic
} from "./patterns/indicators.js";
import { engulfingBull, gap, harami, morningStar, singleCandle, threeSoldiers } from "./patterns/reversal.js";
import {
  breakout,
  channel,
  retracement,
  roleReversal,
  sideways,
  supportResistance,
  trend,
  volatility,
  volume
} from "./patterns/trends.js";

/** Un constructor por concepto (polimorfismo: añadir un patrón = escribir su función y registrarla aquí). */
const BUILDERS: Record<string, PatternBuilder> = {
  hanging: singleCandle,
  hammer: singleCandle,
  shooting: singleCandle,
  doji: singleCandle,
  uptrend: trend,
  downtrend: trend,
  sideways,
  channel,
  support: supportResistance,
  resistance: supportResistance,
  volume,
  breakout,
  role_reversal: roleReversal,
  retracement,
  gap,
  volatility,
  head_shoulders: headShoulders,
  inv_head_shoulders: mirrorOf("head_shoulders"),
  double_top: doubleTop,
  double_bottom: mirrorOf("double_top"),
  triangle_sym: triangleSym,
  triangle_asc: triangleAsc,
  triangle_desc: mirrorOf("triangle_asc"),
  flag,
  engulfing_bull: engulfingBull,
  engulfing_bear: mirrorOf("engulfing_bull"),
  morning_star: morningStar,
  evening_star: mirrorOf("morning_star"),
  harami,
  three_soldiers: threeSoldiers,
  ma: movingAverage,
  ema: exponentialAverage,
  ma_cross: averageCross,
  bollinger: bollingerBands,
  macd,
  rsi,
  stochastic,
  stop_loss: riskReward,
  risk_reward: riskReward
};

/** Velas ILUSTRATIVAS (no son datos de mercado) que cumplen la definición del concepto. Determinista por (concepto, semilla). */
export function patternCandles(kind: string, n = defaultN(kind), seed = 11): ConceptShape {
  const rnd = rng(seed);
  const build = Object.hasOwn(BUILDERS, kind) ? BUILDERS[kind]! : trend; // concepto desconocido: tendencia alcista
  return build({
    kind: Object.hasOwn(BUILDERS, kind) ? kind : "uptrend",
    n,
    seed,
    rnd,
    walk: makeWalk(rnd),
    again: (k) => patternCandles(k, n, seed)
  });
}
