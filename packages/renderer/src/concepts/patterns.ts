/** Patrones de velas de cada concepto. */
import { cd, closesToCandles, defaultN, empty, fromPath, mirrorShape, r2, rng } from "./shapes.js";
import type { ConceptShape } from "./shapes.js";
import { bollinger, bullishCross, ema, macdSeries, rsiSeries, sma, stochSeries } from "./indicators.js";
import type { Candle } from "./indicators.js";

/** Velas ILUSTRATIVAS (no son datos de mercado) que cumplen la definición del concepto. Determinista por (concepto, semilla). */
export function patternCandles(kind: string, n = defaultN(kind), seed = 11): ConceptShape {
  const rnd = rng(seed);
  const walk = (count: number, drift: number, noise = 3.2, start = 100, wick = 1.6) => {
    const closes: number[] = [];
    let p = start;
    for (let i = 0; i < count; i++) {
      p += drift + (rnd() - 0.5) * noise;
      closes.push(p);
    }
    return closesToCandles(closes, rnd, wick, start);
  };
  const last = (cs: Candle[]) => cs[cs.length - 1]!.c;
  switch (kind) {
    case "hanging":
    case "hammer":
    case "shooting":
    case "doji": {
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
          cd(
            oo,
            c,
            Math.max(oo, c) + rnd() * 1.4,
            Math.min(oo, c) - rnd() * 1.4,
            (26 + rnd() * 22) * (k === 1 ? 1.6 : 1.1)
          )
        );
      }
      return { ...empty(cs), rings: [[at, at]], at };
    }
    case "uptrend":
    case "downtrend": {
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
      return kind === "uptrend" ? s : mirrorShape(s);
    }
    case "sideways": {
      const closes = Array.from({ length: n }, (_, i) => 106 + 4.5 * Math.sin(i * 0.75) + (rnd() - 0.5) * 2);
      const cs = closesToCandles(closes, rnd, 1.0);
      const s = empty(cs);
      s.hlines = [r2(Math.max(...cs.map((c) => c.h)) - 0.4), r2(Math.min(...cs.map((c) => c.l)) + 0.4)];
      return s;
    }
    case "channel": {
      const base = (i: number) => 100 + 1.25 * i;
      const closes = Array.from({ length: n }, (_, i) => base(i) + 3.2 * Math.sin(i * 0.9) + (rnd() - 0.5) * 1.2);
      const s = empty(closesToCandles(closes, rnd, 0.8));
      s.segs = [
        { i0: 0, p0: base(0) - 5.5, i1: n - 1, p1: base(n - 1) - 5.5 },
        { i0: 0, p0: base(0) + 5.5, i1: n - 1, p1: base(n - 1) + 5.5 }
      ];
      return s;
    }
    case "support":
    case "resistance": {
      let p = 106;
      const cs: Candle[] = [];
      for (let i = 0; i < n; i++) {
        const c = 106 + 7 * Math.sin(i * 0.85 + (kind === "support" ? 0 : 1.6)) + (rnd() - 0.5) * 2;
        cs.push(cd(p, c, Math.max(p, c) + rnd() * 1.1, Math.min(p, c) - rnd() * 1.1, 26 + rnd() * 22));
        p = c;
      }
      const s = empty(cs);
      s.hlines = [
        r2(kind === "support" ? Math.min(...cs.map((c) => c.l)) + 0.6 : Math.max(...cs.map((c) => c.h)) - 0.6)
      ];
      return s;
    }
    case "volume": {
      // movimiento con volumen alto frente a la calma: barras bajas en el rango y una barra enorme en la rotura, que además se rodea en el panel
      const b = patternCandles("breakout", n, seed);
      const at = b.at;
      const cs = b.candles.map((c, i) => ({
        ...c,
        v: r2(i === at ? 100 : i > at ? 38 + (i % 3) * 6 : 12 + (i % 5) * 3)
      }));
      return { ...b, candles: cs, rings: [[at, at]], panelMark: at };
    }
    case "breakout": {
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
    }
    case "role_reversal": {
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
    }
    case "retracement": {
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
    }
    case "gap": {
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
    }
    case "volatility": {
      let p = 110;
      const cs: Candle[] = [];
      for (let i = 0; i < n; i++) {
        const wild = i < n / 2;
        const c = p + (rnd() - 0.5) * (wild ? 15 : 2.2);
        const w = wild ? 5 : 0.8;
        cs.push(
          cd(p, c, Math.max(p, c) + rnd() * w, Math.min(p, c) - rnd() * w, wild ? 40 + rnd() * 30 : 18 + rnd() * 10)
        );
        p = c;
      }
      return empty(cs);
    }
    case "head_shoulders": {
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
    }
    case "inv_head_shoulders":
      return { ...mirrorShape(patternCandles("head_shoulders", n, seed)) };
    case "double_top": {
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
    }
    case "double_bottom":
      return mirrorShape(patternCandles("double_top", n, seed));
    case "triangle_sym": {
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
    }
    case "triangle_asc": {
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
    }
    case "triangle_desc":
      return mirrorShape(patternCandles("triangle_asc", n, seed));
    case "flag": {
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
    }
    case "engulfing_bull": {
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
    }
    case "engulfing_bear":
      return mirrorShape(patternCandles("engulfing_bull", n, seed));
    case "morning_star": {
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
    }
    case "evening_star":
      return mirrorShape(patternCandles("morning_star", n, seed));
    case "harami": {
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
    }
    case "three_soldiers": {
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
    }
    case "ma": {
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
    }
    case "ema": {
      const cs = walk(n, 1.1, 5.6);
      const closes = cs.map((c) => c.c);
      const s = empty(cs);
      s.series = [
        { pts: sma(closes, 10), color: "c", dashed: true },
        { pts: ema(closes, 10), color: "a" }
      ];
      return s;
    }
    case "ma_cross": {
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
        if (
          fast[i - 1] !== undefined &&
          slow[i - 1] !== undefined &&
          fast[i - 1]! <= slow[i - 1]! &&
          fast[i]! > slow[i]!
        ) {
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
    }
    case "bollinger": {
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
    }
    case "macd": {
      const cs = [...walk(14, -1.4, 3, 130)];
      cs.push(...walk(n - 14, 1.7, 3.2, last(cs)));
      const m = macdSeries(cs.map((c) => c.c));
      const s = empty(cs);
      s.panel = "macd";
      s.panelMark = bullishCross(m.line, m.signal);
      s.macd = true;
      return s;
    }
    case "rsi": {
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
    }
    case "stochastic": {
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
    }
    case "stop_loss":
    case "risk_reward": {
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
    }
    default:
      return patternCandles("uptrend", n, seed);
  }
}
