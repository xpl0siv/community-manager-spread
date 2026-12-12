/** Patrones de tendencia y niveles: tendencia, lateral, canal, soporte/resistencia, cambio de rol, retroceso, rotura, volumen y volatilidad. */
import { cd, closesToCandles, empty, fromPath, mirrorShape, r2 } from "../shapes.js";
import type { ConceptShape } from "../shapes.js";
import type { Candle } from "../indicators.js";
import { last } from "./ctx.js";
import type { PatternBuilder } from "./ctx.js";

/** Escalera de máximos y mínimos crecientes: la recta de tendencia es `L(i)` y los mínimos de los toques `T` la tocan. */
function uptrendShape(n: number, rnd: () => number): ConceptShape {
  // escalera de máximos y mínimos crecientes cuyos MÍNIMOS tocan la recta en 4 puntos (la regla dice «al menos tres»: con dos no se
  // confirma nada); entre toque y toque el precio sube y retrocede sin cruzar la recta. La bajista es el reflejo exacto.
  const L = (i: number) => 100 + 1.45 * i;
  const T = [2, 10, 18, 25].filter((i) => i < n - 1);
  const wp: [number, number][] = [[0, L(0) + 5]];
  T.forEach((ti, k) => {
    wp.push([ti, L(ti) + 1.6]);
    const nx = T[k + 1] ?? n - 1;
    wp.push([Math.round((ti + nx) / 2), L((ti + nx) / 2) + 9]);
  });
  wp.push([n - 1, L(n - 1) + 6]);
  const cs = fromPath(wp, n, rnd, 1.4, 1.0).map((c, i) => {
    const floor = L(i) + 0.35; // nada perfora la recta
    const l = T.includes(i) ? r2(L(i)) : r2(Math.max(c.l, floor));
    const o = Math.max(c.o, l + 0.2),
      cl = Math.max(c.c, l + 0.2);
    return { ...c, o: r2(o), c: r2(cl), l, h: r2(Math.max(c.h, o, cl) + 0.1) };
  });
  const s = empty(cs);
  s.segs = [{ i0: T[0]!, p0: L(T[0]!), i1: n - 1, p1: L(n - 1) }];
  s.trend = [T[0]!, L(T[0]!), T[T.length - 1]!, L(T[T.length - 1]!)];
  s.touches = T.map((i) => ({ i, p: L(i) }));
  // escalera: mínimo (toque) → máximo del tramo → siguiente mínimo… (máximos y mínimos cada vez más altos)
  s.swings = T.flatMap((ti, k) => {
    const nx = T[k + 1];
    if (nx === undefined) return [{ i: ti, p: cs[ti]!.l }];
    let hi = ti;
    for (let j = ti; j <= nx; j++) if (cs[j]!.h > cs[hi]!.h) hi = j;
    return [
      { i: ti, p: cs[ti]!.l },
      { i: hi, p: cs[hi]!.h }
    ];
  });
  return s;
}

/** Tendencia alcista; la bajista es su reflejo exacto. */
export const trend: PatternBuilder = ({ kind, n, rnd }) => {
  const s = uptrendShape(n, rnd);
  return kind === "uptrend" ? s : mirrorShape(s);
};

/** Lateral: oscila entre un techo y un suelo. */
export const sideways: PatternBuilder = ({ n, rnd }) => {
  const closes = Array.from({ length: n }, (_, i) => 106 + 4.5 * Math.sin(i * 0.75) + (rnd() - 0.5) * 2);
  const cs = closesToCandles(closes, rnd, 1.0);
  const s = empty(cs);
  s.hlines = [r2(Math.max(...cs.map((c) => c.h)) - 0.4), r2(Math.min(...cs.map((c) => c.l)) + 0.4)];
  return s;
};

/** Canal: dos rectas paralelas que encierran el precio. */
export const channel: PatternBuilder = ({ n, rnd }) => {
  const base = (i: number) => 100 + 1.25 * i;
  const closes = Array.from({ length: n }, (_, i) => base(i) + 3.2 * Math.sin(i * 0.9) + (rnd() - 0.5) * 1.2);
  const s = empty(closesToCandles(closes, rnd, 0.8));
  s.segs = [
    { i0: 0, p0: base(0) - 5.5, i1: n - 1, p1: base(n - 1) - 5.5 },
    { i0: 0, p0: base(0) + 5.5, i1: n - 1, p1: base(n - 1) + 5.5 }
  ];
  return s;
};

/** Soporte (suelo) o resistencia (techo): una línea horizontal que el precio respeta. */
export const supportResistance: PatternBuilder = ({ kind, n, rnd }) => {
  let p = 106;
  const cs: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const c = 106 + 7 * Math.sin(i * 0.85 + (kind === "support" ? 0 : 1.6)) + (rnd() - 0.5) * 2;
    cs.push(cd(p, c, Math.max(p, c) + rnd() * 1.1, Math.min(p, c) - rnd() * 1.1, 26 + rnd() * 22));
    p = c;
  }
  const s = empty(cs);
  s.hlines = [r2(kind === "support" ? Math.min(...cs.map((c) => c.l)) + 0.6 : Math.max(...cs.map((c) => c.h)) - 0.6)];
  return s;
};

/** Volumen: la rotura con volumen alto frente a la calma; la barra enorme se rodea también en el panel. */
export const volume: PatternBuilder = ({ again }) => {
  // movimiento con volumen alto frente a la calma: barras bajas en el rango y una barra enorme en la rotura, que además se rodea en el panel
  const b = again("breakout");
  const at = b.at;
  const cs = b.candles.map((c, i) => ({
    ...c,
    v: r2(i === at ? 100 : i > at ? 38 + (i % 3) * 6 : 12 + (i % 5) * 3)
  }));
  return { ...b, candles: cs, rings: [[at, at]], panelMark: at };
};

/** Rotura de una resistencia con una vela grande y volumen, y continuación. */
export const breakout: PatternBuilder = ({ n, rnd }) => {
  const at = n - 7;
  const cs: Candle[] = [];
  let p = 104;
  for (let i = 0; i < at; i++) {
    const c = Math.min(104 + 5 * Math.sin(i * 0.8) + (rnd() - 0.5) * 1.6, 109.2);
    cs.push(cd(p, c, Math.max(p, c) + rnd(), Math.min(p, c) - rnd(), 26 + rnd() * 22));
    p = c;
  }
  const res = Math.max(...cs.map((c) => c.h)) + 0.4;
  cs.push(cd(p, res + 6.5, res + 7.1, p - 0.6, (26 + rnd() * 22) * 3));
  for (let k = 0; k < n - at - 1; k++) {
    const o = last(cs),
      c = o + 1.3 + (rnd() - 0.4) * 2;
    cs.push(cd(o, c, Math.max(o, c) + rnd() * 1.2, Math.min(o, c) - rnd() * 1.2, (26 + rnd() * 22) * 1.4));
  }
  return { ...empty(cs), hlines: [r2(res)], rings: [[at, at]], at };
};

/** Cambio de rol: la resistencia rota se convierte en soporte (el precio vuelve a ella y rebota). */
export const roleReversal: PatternBuilder = ({ rnd }) => {
  const R = 110;
  const cs = fromPath(
    [
      [0, 100],
      [4, 109],
      [8, 101],
      [12, 109.4],
      [16, 102],
      [19, 118],
      [23, 110.6],
      [27, 123]
    ],
    28,
    rnd,
    1.4,
    1.0
  );
  return { ...empty(cs), hlines: [R], rings: [[23, 23]], at: 23 };
};

/** Retroceso de Fibonacci: subida y vuelta a la zona del 38,2–61,8 %. */
export const retracement: PatternBuilder = ({ rnd }) => {
  const hi = 130,
    lo = 100,
    d = hi - lo;
  const cs = fromPath(
    [
      [0, lo],
      [12, hi],
      [19, hi - 0.5 * d],
      [27, hi + 3]
    ],
    28,
    rnd,
    1.6,
    1.2
  );
  const s = empty(cs);
  s.hlines = [hi - 0.382 * d, hi - 0.5 * d, hi - 0.618 * d].map(r2);
  s.zones = [{ i0: 12, i1: 27, p0: r2(hi - 0.618 * d), p1: r2(hi - 0.382 * d), color: "a" }];
  s.rings = [[19, 19]];
  s.at = 19;
  return s;
};

/** Volatilidad: primero velas muy amplias y luego calma. */
export const volatility: PatternBuilder = ({ n, rnd }) => {
  let p = 110;
  const cs: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const wild = i < n / 2;
    const c = p + (rnd() - 0.5) * (wild ? 15 : 2.2);
    const w = wild ? 5 : 0.8;
    cs.push(cd(p, c, Math.max(p, c) + rnd() * w, Math.min(p, c) - rnd() * w, wild ? 40 + rnd() * 30 : 18 + rnd() * 10));
    p = c;
  }
  return empty(cs);
};
