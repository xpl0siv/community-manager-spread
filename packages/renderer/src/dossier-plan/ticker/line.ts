/** Marco, rejilla, línea de área y ejes del gráfico de un valor. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import { R, cur, numFmt, text, tw } from "../kit.js";
import { mdate } from "../dates.js";
import type { TickerGeo } from "./geometry.js";

/** Segundos que tarda en dibujarse la línea. */
export const DRAW = 1.6;

/** Marco, rejilla, área y línea de la serie (la línea y el área se dibujan con un barrido de izquierda a derecha). */
export function lineNodes(geo: TickerGeo, color: string, a: number): N[] {
  const { ax, ay, aw, ah, VW, VH, padTop, pad, t } = geo;
  const grid = [0, 1, 2, 3]
    .map((k) => {
      const yy = R(padTop + (k * (VH - padTop - pad)) / 3);
      return `<line x1="0" y1="${yy}" x2="${VW}" y2="${yy}" stroke="#ffffff" stroke-opacity=".09" stroke-width="2" stroke-dasharray="8 10"/>`;
    })
    .join("");
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const gridN: N = { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: geo.svg(grid) } };
  const pts = t.points.map((v, k) => `${geo.X(k)},${geo.Y(v)}`).join(" ");
  const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  const clipG = (inner: string, d?: string): N => ({
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: ah,
    st: { clip: true },
    kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: geo.svg(inner, d) } }]
  });
  const area = clipG(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs);
  tw(area, "clipR", 100, 0, a + 0.4, DRAW, "power2.inOut");
  const line = clipG(
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
  tw(line, "clipR", 100, 0, a + 0.4, DRAW, "power2.inOut");
  return [frame, gridN, area, line];
}

/** Y de la etiqueta del máximo del eje: sobre la franja de hechos si la hay. */
export const hiLabelY = (geo: TickerGeo) =>
  geo.hasEvents ? geo.ay + (geo.padTop / geo.VH) * geo.ah - 36 : geo.ay - 12;

/** Ejes: precio máximo/mínimo a la derecha y fechas extremas debajo. */
export function axisNodes(geo: TickerGeo, pal: Pal): N[] {
  const { ax, ay, aw, ah, hi, lo, t, n } = geo;
  const axis = (s: string, x: number, y: number, ha: "left" | "right" | "center") =>
    text(x, y, s, 24, 600, pal.dim, { ha });
  return [
    axis(`${numFmt(hi, hi >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, hiLabelY(geo), "right"),
    axis(`${numFmt(lo, lo >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, ay + ah - 30, "right"),
    axis(mdate(t.dates[0]!), ax, ay + ah + 32, "left"),
    axis(mdate(t.dates[n - 1]!), ax + aw, ay + ah + 32, "right")
  ];
}
