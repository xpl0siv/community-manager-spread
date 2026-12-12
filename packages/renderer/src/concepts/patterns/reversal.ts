/** Patrones de velas de giro y continuación (una a tres velas tras un tramo previo). */
import { cd, empty } from "../shapes.js";
import { last } from "./ctx.js";
import type { PatternBuilder } from "./ctx.js";

/** Colgado, martillo, estrella fugaz y doji: UNA vela clave tras un tramo, y las que la confirman. */
export const singleCandle: PatternBuilder = ({ kind, n, rnd, walk }) => {
  const at = n - 6,
    up = kind !== "hammer";
  const cs = walk(at, up ? 1.1 : -1.1, 3.2, up ? 100 : 140);
  const o = last(cs),
    v = (26 + rnd() * 22) * 2.4;
  cs.push(
    kind === "doji"
      ? cd(o, o + (rnd() - 0.5) * 0.25, o + 3.4, o - 3.4, v)
      : kind === "shooting"
        ? cd(o, o + 0.35, o + 5.55, o - 0.2, v)
        : cd(o, o + (kind === "hammer" ? 0.5 : 0.35), o + 0.7, o - 5.4, v)
  );
  const dir = kind === "hammer" ? 1 : -1;
  for (let k = 1; k <= n - at - 1; k++) {
    const oo = last(cs),
      c = oo + dir * (k === 1 ? 2.6 : 1.5) + (rnd() - 0.5) * 2.2;
    cs.push(
      cd(oo, c, Math.max(oo, c) + rnd() * 1.4, Math.min(oo, c) - rnd() * 1.4, (26 + rnd() * 22) * (k === 1 ? 1.6 : 1.1))
    );
  }
  return { ...empty(cs), rings: [[at, at]], at };
};

/** Envolvente alcista: una pequeña bajista y una alcista grande que la cubre. */
export const engulfingBull: PatternBuilder = ({ n, rnd, walk }) => {
  const at = n - 6;
  const cs = walk(at, -1.4, 2.4, 130);
  const o = last(cs);
  cs.push(cd(o, o - 1.2, o + 0.4, o - 1.8, 30)); // pequeña bajista
  cs.push(cd(o - 1.8, o + 3.4, o + 3.9, o - 2.3, 78)); // alcista grande que la envuelve
  for (let k = 0; k < n - at - 2; k++) {
    const oo = last(cs),
      c = oo + 1.5 + (rnd() - 0.4) * 2;
    cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
  }
  return { ...empty(cs), rings: [[at, at + 1]], at: at + 1 };
};

/** Estrella de la mañana: bajista grande, pequeña con hueco a la baja y alcista grande. */
export const morningStar: PatternBuilder = ({ n, rnd, walk }) => {
  const at = n - 7;
  const cs = walk(at, -1.3, 2.2, 135);
  const o = last(cs);
  cs.push(cd(o, o - 7, o + 0.8, o - 7.6, 60)); // bajista grande
  cs.push(cd(o - 8.6, o - 8.1, o - 7.5, o - 9.3, 28)); // pequeña con hueco a la baja
  cs.push(cd(o - 7.8, o - 0.8, o - 0.2, o - 8.3, 82)); // alcista grande que sube de la mitad
  for (let k = 0; k < n - at - 3; k++) {
    const oo = last(cs),
      c = oo + 1.4 + (rnd() - 0.4) * 2;
    cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
  }
  return { ...empty(cs), rings: [[at, at + 2]], at: at + 2 };
};

/** Harami: una vela grande y otra pequeña contenida dentro de su cuerpo. */
export const harami: PatternBuilder = ({ n, rnd, walk }) => {
  const at = n - 6;
  const cs = walk(at, -1.4, 2.2, 135);
  const o = last(cs);
  cs.push(cd(o, o - 8, o + 0.6, o - 8.6, 70)); // bajista grande
  cs.push(cd(o - 5.2, o - 3.4, o - 2.8, o - 5.8, 30)); // pequeña dentro del cuerpo
  for (let k = 0; k < n - at - 2; k++) {
    const oo = last(cs),
      c = oo + 1.3 + (rnd() - 0.4) * 2;
    cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
  }
  return { ...empty(cs), rings: [[at, at + 1]], at: at + 1 };
};

/** Tres soldados blancos: tres alcistas seguidas, cada una abre dentro de la anterior. */
export const threeSoldiers: PatternBuilder = ({ n, rnd, walk }) => {
  const at = n - 8;
  const cs = walk(at, -1.3, 2.2, 135);
  let o = last(cs);
  for (let k = 0; k < 3; k++) {
    const c = o + 3.6;
    cs.push(cd(o + 0.4, c, c + 0.4, o + 0.1, 52 + k * 8));
    o = c - 0.8;
  }
  for (let k = 0; k < n - at - 3; k++) {
    const oo = last(cs),
      c = oo + 0.8 + (rnd() - 0.45) * 2.2;
    cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 20));
  }
  return { ...empty(cs), rings: [[at, at + 2]], at: at + 2 };
};

/** Hueco (gap) al alza entre dos velas. */
export const gap: PatternBuilder = ({ n, rnd, walk }) => {
  const at = n - 9;
  const cs = walk(at, 1.0, 3);
  const prev = cs[at - 1]!;
  const o = prev.h + 5;
  cs.push(cd(o, o + 2.2, o + 2.8, o - 0.2, (26 + rnd() * 22) * 2.2));
  for (let k = 0; k < n - at - 1; k++) {
    const oo = last(cs),
      c = oo + 1.0 + (rnd() - 0.45) * 2.4;
    cs.push(cd(oo, c, Math.max(oo, c) + rnd() * 1.2, Math.min(oo, c) - rnd() * 1.2, 26 + rnd() * 22));
  }
  return { ...empty(cs), rings: [[at - 1, at]], at };
};
