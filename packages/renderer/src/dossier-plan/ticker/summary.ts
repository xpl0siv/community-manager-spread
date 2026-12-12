/** Punto vivo en el último precio y cifras de precio actual y cambio. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import { cur, enter, numFmt, pulse, sgn, text, tw } from "../kit.js";
import { DRAW } from "./line.js";
import type { TickerGeo } from "./geometry.js";

/** Punto vivo en el último precio: la serie sigue «en directo» hasta el final de la escena. */
export function liveDot(geo: TickerGeo, color: string, a: number, b: number): N {
  const lx = geo.ax + geo.aw,
    ly = geo.py(geo.n - 1);
  const live: N = {
    k: "rect",
    x: lx - 13,
    y: ly - 13,
    w: 26,
    h: 26,
    st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
  };
  tw(live, "op", 0, 1, a + 0.4 + DRAW, 0.3);
  pulse(live, a + 0.4 + DRAW + 0.3, b - 0.3, 1.6, 0.8);
  return live;
}

/**
 * Precio actual y cambio: desde el máximo de la serie mostrada si cae ≥5 % desde él y eso pesa más que el cambio desde el primer punto (lo
 * que se narra en una caída); si no, desde el primer punto.
 */
export function priceNodes(geo: TickerGeo, pal: Pal, color: string, W: number, a: number): N[] {
  const { t, ay, ah } = geo;
  const peak = Math.max(...t.points),
    fromPeak = (t.last / peak - 1) * 100,
    usePeak = t.basis !== "start" && fromPeak <= -5 && Math.abs(fromPeak) > Math.abs(t.sincePct),
    pct = usePeak ? fromPeak : t.sincePct,
    col = pct >= 0 ? pal.good : pal.bad;
  const price = text(
    W * 0.28,
    ay + ah + 100,
    `${numFmt(t.last, t.last >= 100 ? 0 : 2)} ${cur(t.currency)}`,
    76,
    900,
    "#ffffff",
    { tsh: { dx: 0, dy: 0, b: 30, c: `${color}66` } }
  );
  const pl = text(W * 0.28, ay + ah + 192, "precio actual", 26, 600, pal.dim);
  const chg = text(W * 0.72, ay + ah + 100, sgn(pct), 76, 900, col, {
    tsh: { dx: 0, dy: 0, b: 30, c: `${col}66` }
  });
  const cl = text(W * 0.72, ay + ah + 192, usePeak ? "desde el máximo" : "desde el primer hecho", 26, 600, pal.dim);
  const nodes = [price, pl, chg, cl];
  for (const nn of nodes) enter(nn, a + 0.4 + DRAW * 0.6, 0.5, 20);
  return nodes;
}
