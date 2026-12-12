/** Geometría y escalas del gráfico de la escena de concepto. */
import type { Pal } from "../../design.js";
import type { Candle } from "../indicators.js";
import type { ConceptShape } from "../shapes.js";

/** Todo lo que necesitan las capas del gráfico para colocarse: zona, escalas de precio y de vela, y colores. */
export interface Chart {
  W: number;
  H: number;
  /** Unidad de escala respecto al lienzo de 1080 de ancho. */
  u: number;
  pal: Pal;
  shape: ConceptShape;
  candles: Candle[];
  /** Nº de velas. */
  count: number;
  /** Paso entre velas y ancho de cada una. */
  pitch: number;
  bw: number;
  /** Grosor de las mechas (en vídeo horizontal, proporcional al cuerpo de la vela). */
  wick: number;
  /** Hay lupa (zona plana con vela clave): el gráfico se desplaza `shift` px a la izquierda cuando sale la lupa. */
  lens: boolean;
  /** Con lupa: el gráfico se encoge `k` y se desplaza `dx` px para ocupar la mitad izquierda (sin deformarse). */
  k: number;
  dx: number;
  /** Zona del gráfico (x, y, ancho) y alto de las velas / del hueco / del panel / de todo el cuerpo. */
  ax: number;
  ay: number;
  aw: number;
  ah: number;
  gap: number;
  ph: number;
  bodyH: number;
  /** Inicio del panel inferior dentro del cuerpo. */
  py0: number;
  X: (i: number) => number;
  Y: (p: number) => number;
  col: (c: Candle) => string;
  sc: (k: "a" | "c" | "dim") => string;
}

/** Zona mucho más ancha que alta (escena de un vídeo horizontal). */
export const isWide = (W: number, H: number) => W > H * 2.2;

/** Proporciones de la zona: alto de velas y del panel según haya panel, sea el volumen protagonista y la zona sea casi cuadrada. */
function zoneHeights(H: number, W: number, hasPanel: boolean, bigVol: boolean) {
  // la zona ESCENA de un vídeo de noticias es casi cuadrada (≈ 936×870): ahí el gráfico ocupa más alto; en el lienzo entero (9:16) hay más aire
  const squat = H < W * 1.3;
  // vídeo horizontal (16:9): la zona es una franja muy plana; el título cabe arriba y el gráfico se recoge para no salirse
  if (isWide(W, H)) {
    const panelled = hasPanel || bigVol;
    return { ay: H * 0.24, ah: H * (panelled ? 0.38 : 0.48), ph: H * (panelled ? 0.2 : 0.1) };
  }
  return {
    ay: H * (squat ? 0.25 : 0.22),
    ah: H * (hasPanel ? (squat ? 0.4 : 0.27) : bigVol ? (squat ? 0.4 : 0.28) : squat ? 0.52 : 0.34),
    ph: H * (hasPanel ? (squat ? 0.19 : 0.17) : bigVol ? (squat ? 0.2 : 0.16) : squat ? 0.1 : 0.07)
  };
}

/** Rango de precios visible: velas, niveles, rectas, zonas y series, con un margen. */
function priceRange(shape: ConceptShape): { lo: number; hi: number } {
  const prices = [
    ...shape.candles.flatMap((c) => [c.h, c.l]),
    ...shape.hlines,
    ...shape.segs.flatMap((s) => [s.p0, s.p1]),
    ...shape.zones.flatMap((z) => [z.p0, z.p1]),
    ...shape.series.flatMap((s) => s.pts.filter((p): p is number => p !== undefined))
  ];
  // margen: 1,5 en las velas de ejemplo (≈ 100 de precio); con precios reales, proporcional al rango
  const pad = shape.real ? (Math.max(...prices) - Math.min(...prices)) * 0.05 || 1 : 1.5;
  return { lo: Math.min(...prices) - pad, hi: Math.max(...prices) + pad };
}

/** Calcula la geometría del gráfico para una zona `W`×`H`. `bigVol`: el volumen es el protagonista (su panel crece). */
export function makeChart(W: number, H: number, pal: Pal, shape: ConceptShape, bigVol: boolean): Chart {
  const { candles } = shape;
  const wide = isWide(W, H);
  const hasPanel = shape.panel !== "volume";
  const { ay, ah, ph } = zoneHeights(H, W, hasPanel, bigVol);
  // zona plana (16:9): el gráfico conserva proporciones de gráfico real (≤ 2,4:1) y todo (trazos, anillos) escala con él; con lupa va a la izquierda
  const lens = wide && shape.rings.length > 0;
  const aw = wide ? Math.min(W * 0.9, ah * 4.5) : W - (80 * W) / 1080;
  const u = wide ? Math.min(aw, ah * 2.4) / 920 : W / 1080;
  const ax = wide ? (W - aw) / 2 : 40 * u;
  const gap = 24 * u;
  const count = candles.length,
    pitch = aw / count;
  const { lo, hi } = priceRange(shape);
  return {
    W,
    H,
    u,
    pal,
    shape,
    candles,
    count,
    pitch,
    bw: wide ? Math.min(pitch * 0.62, ah * 0.05) : pitch * 0.62,
    wick: wide ? Math.max(2, Math.min(pitch * 0.62, ah * 0.05) * 0.14) : 4 * u,
    lens,
    k: lens ? Math.min(1, (W * 0.47) / aw) : 1,
    dx: lens ? W * 0.26 - W / 2 : 0,
    ax,
    ay,
    aw,
    ah,
    gap,
    ph,
    bodyH: ah + gap + ph,
    py0: ah + gap,
    X: (i) => pitch * (i + 0.5),
    Y: (p) => (1 - (p - lo) / (hi - lo)) * ah, // dentro del cuerpo (0 = arriba)
    col: (c) => (c.c >= c.o ? pal.good : pal.bad),
    sc: (k) => (k === "a" ? pal.a : k === "c" ? "#7dd3fc" : "rgba(255,255,255,.55)")
  };
}
