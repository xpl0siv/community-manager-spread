/** Capas del gráfico: cuerpo (rejilla, zonas, velas y panel) y líneas encima (niveles, rectas, medias, bandas). */
import type { N } from "../../native.js";
import type { Candle } from "../indicators.js";
import type { Chart } from "./chart.js";
import type { Panel } from "./panel.js";
import { dashedLine, r1, svgDoc } from "./svg.js";

/** Rejilla horizontal (5 líneas). */
const gridSvg = (c: Chart) => [0, 1, 2, 3, 4].map((k) => dashedLine((k * c.ah) / 4, c.aw, ".17", 2 * c.u)).join("");

/** Zonas sombreadas (precio entre `p0` y `p1`, velas `i0`..`i1`). */
const zonesSvg = (c: Chart) =>
  c.shape.zones
    .map(
      (z) =>
        `<rect x="${r1(c.X(z.i0) - c.pitch / 2)}" y="${r1(c.Y(z.p1))}" width="${r1((z.i1 - z.i0 + 1) * c.pitch)}" height="${r1(Math.max(2, c.Y(z.p0) - c.Y(z.p1)))}" fill="${z.color === "a" ? c.pal.a : z.color === "good" ? c.pal.good : c.pal.bad}" fill-opacity=".18"/>`
    )
    .join("");

/** Mecha y cuerpo de cada vela. */
const candlesSvg = (c: Chart) =>
  c.candles
    .map((x: Candle, i) => {
      const cl = c.col(x),
        top = c.Y(Math.max(x.o, x.c)),
        bot = c.Y(Math.min(x.o, x.c));
      return `<line x1="${r1(c.X(i))}" y1="${r1(c.Y(x.h))}" x2="${r1(c.X(i))}" y2="${r1(c.Y(x.l))}" stroke="${cl}" stroke-width="${r1(c.wick)}"/><rect x="${r1(c.X(i) - c.bw / 2)}" y="${r1(top)}" width="${r1(c.bw)}" height="${r1(Math.max(4 * c.u, bot - top))}" rx="${r1(2 * c.u)}" fill="${cl}"/>`;
    })
    .join("");

/** SVG del cuerpo (rejilla, zonas, panel y velas) en coordenadas del gráfico. */
export const bodySvg = (c: Chart, panel: Panel) => gridSvg(c) + zonesSvg(c) + panel.ref + panel.bars + candlesSvg(c);

/** Cuerpo: rejilla, zonas, velas y barras del panel (se revela con un barrido de izquierda a derecha: un solo nodo). */
export function bodyNode(c: Chart, panel: Panel): N {
  return {
    k: "group",
    x: c.ax,
    y: c.ay,
    w: c.aw,
    h: c.bodyH,
    st: { clip: true },
    kids: [
      {
        k: "svg",
        x: 0,
        y: 0,
        w: c.aw,
        h: c.bodyH,
        st: { svg: svgDoc(c.aw, c.bodyH, bodySvg(c, panel)) }
      }
    ]
  };
}

/** Trazo discontinuo de los niveles y rectas. */
export const dashOf = (u: number) => `stroke-dasharray="${r1(18 * u)} ${r1(12 * u)}"`;

/** SVG de la capa de líneas (niveles, rectas, medias, bandas, panel) en coordenadas del gráfico. */
export function overlaySvg(c: Chart, panelLines: string): string {
  const { shape, pal, u } = c;
  const parts: string[] = [];
  const dash = dashOf(u);
  for (const p of shape.hlines)
    parts.push(
      `<line x1="0" y1="${r1(c.Y(p))}" x2="${r1(c.aw)}" y2="${r1(c.Y(p))}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dash}/>`
    );
  for (const s of shape.segs) {
    const x0 = c.X(s.i0),
      y0 = c.Y(s.p0),
      x1 = c.X(s.i1),
      y1 = c.Y(s.p1);
    parts.push(
      `<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x1)}" y2="${r1(y1)}" stroke="${pal.a}" stroke-width="${r1(6 * u)}" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
    );
  }
  for (const s of shape.series) {
    const pts = s.pts
      .map((p, i) => (p === undefined ? "" : `${r1(c.X(i))},${r1(c.Y(p))}`))
      .filter(Boolean)
      .join(" ");
    if (pts)
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="${c.sc(s.color)}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
      );
  }
  parts.push(panelLines);
  return parts.join("");
}

/** Capa de líneas (niveles, rectas, medias, bandas, panel): aparece cuando ya están las velas. */
export const overlayNode = (c: Chart, panelLines: string): N => ({
  k: "svg",
  x: c.ax,
  y: c.ay,
  w: c.aw,
  h: c.bodyH,
  st: { svg: svgDoc(c.aw, c.bodyH, overlaySvg(c, panelLines)) }
});
