/** Ayudantes de nodos y SVG de la escena de concepto. */
import type { N } from "../../native.js";

/** Redondeo a 1 decimal (coordenadas SVG). */
export const r1 = (n: number) => +n.toFixed(1);

/** Texto centrado de la escena de concepto. */
export const text = (
  x: number,
  y: number,
  t: string,
  fs: number,
  fw: number,
  color: string,
  o: Record<string, unknown> = {}
): N => ({
  k: "text",
  x,
  y,
  w: 0,
  st: { text: t, fs: Math.round(fs), fw, lh: 1.12, color, ha: "center", align: "center", tw: 960, ...o }
});

/** Documento SVG que se estira al nodo (`preserveAspectRatio="none"`: las coordenadas ya vienen escaladas al tamaño del nodo). */
export const svgDoc = (w: number, h: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(w)} ${r1(h)}" preserveAspectRatio="none">${inner}</svg>`;

/** Línea discontinua horizontal de nivel (entre 0 y `aw`), con el color y el grosor dados. */
export const dashedLine = (y: number, aw: number, stroke: string, opacity: string, width: number, dash: string) =>
  `<line x1="0" y1="${r1(y)}" x2="${r1(aw)}" y2="${r1(y)}" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${r1(width)}" stroke-dasharray="${dash}"/>`;
