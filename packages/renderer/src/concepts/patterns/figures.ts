/** Figuras chartistas: hombro-cabeza-hombro, doble techo, triángulos y banderín. */
import { closesToCandles, empty, fromPath } from "../shapes.js";
import type { PatternBuilder } from "./ctx.js";

/** Hombro-cabeza-hombro (el invertido es su reflejo). */
export const headShoulders: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 100],
      [5, 115],
      [9, 106],
      [14, 126],
      [19, 107],
      [23, 116],
      [27, 106],
      [33, 92]
    ],
    34,
    rnd,
    1.2,
    1.1
  );
  const s = empty(cs);
  s.segs = [{ i0: 9, p0: 106, i1: 31, p1: 107.4 }];
  s.rings = [
    [5, 5],
    [14, 14],
    [23, 23]
  ];
  return s;
};

/** Doble techo (el doble suelo es su reflejo). */
export const doubleTop: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 100],
      [6, 120],
      [11, 108],
      [16, 120.5],
      [20, 107],
      [29, 95]
    ],
    30,
    rnd,
    1.2,
    1.0
  );
  const s = empty(cs);
  s.hlines = [108];
  s.rings = [
    [6, 6],
    [16, 16]
  ];
  return s;
};

/** Triángulo simétrico: máximos que bajan, mínimos que suben y rotura. */
export const triangleSym: PatternBuilder = ({ n, rnd }) => {
  const closes = Array.from({ length: n }, (_, i) => {
    const prog = Math.min(1, i / 27);
    const mid = 110 - prog * 1,
      amp = 15 * (1 - prog) + 1.5;
    return i >= 28 ? 110 + (i - 27) * 3.4 : mid + amp * Math.sin(i * 0.95) * 0.85;
  });
  const s = empty(closesToCandles(closes, rnd, 1.0));
  s.segs = [
    { i0: 0, p0: 126, i1: 27, p1: 111 },
    { i0: 0, p0: 94, i1: 27, p1: 108.5 }
  ];
  s.rings = [[28, 29]];
  return s;
};

/** Triángulo ascendente: techo plano, mínimos que suben (el descendente es su reflejo). */
export const triangleAsc: PatternBuilder = ({ n, rnd }) => {
  const top = 120;
  const low = (i: number) => 100 + (i / 26) * 17;
  const closes = Array.from({ length: n }, (_, i) =>
    i >= 27 ? top + (i - 26) * 3.2 : low(i) + (top - 0.6 - low(i)) * (0.5 + 0.5 * Math.sin(i * 0.95))
  );
  const s = empty(closesToCandles(closes, rnd, 0.9));
  s.hlines = [top];
  s.segs = [{ i0: 0, p0: 99, i1: 26, p1: 116.4 }];
  s.rings = [[27, 28]];
  return s;
};

/** Banderín: impulso, pequeño canal descendente y continuación. */
export const flag: PatternBuilder = ({ rnd }) => {
  const cs = fromPath(
    [
      [0, 100],
      [9, 136],
      [20, 128],
      [29, 156]
    ],
    30,
    rnd,
    1.6,
    1.2
  );
  const s = empty(cs);
  s.segs = [
    { i0: 10, p0: 139, i1: 21, p1: 132 },
    { i0: 10, p0: 131, i1: 21, p1: 124 }
  ];
  s.rings = [[22, 23]];
  return s;
};
