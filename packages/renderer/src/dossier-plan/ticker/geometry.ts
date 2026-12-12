/** Geometría del gráfico de línea de un valor: zona, escalas y SVG. */
import type { DossierTickerIn } from "../types.js";
import { R } from "../kit.js";

/** Zona del gráfico, escalas de la serie y conversión a píxeles de la escena. */
export interface TickerGeo {
  t: DossierTickerIn;
  /** Nº de puntos de la serie. */
  n: number;
  /** Zona del gráfico en la escena. */
  ax: number;
  aw: number;
  ay: number;
  ah: number;
  /** Viewbox del SVG (misma proporción que la zona) y márgenes vertical superior/inferior dentro de él. */
  VW: number;
  VH: number;
  pad: number;
  padTop: number;
  lo: number;
  hi: number;
  /** Hay hechos con fecha en la serie: reservan una franja arriba para sus etiquetas. */
  hasEvents: boolean;
  X: (k: number) => number;
  Y: (v: number) => number;
  /** Posición en píxeles de la escena del punto `k` de la serie. */
  px: (k: number) => number;
  py: (k: number) => number;
  /** Envuelve `inner` en un SVG del viewBox del gráfico. */
  svg: (inner: string, defs?: string) => string;
}

/** Geometría del gráfico de `t` en una escena `W`×`H`. */
export function tickerGeo(t: DossierTickerIn, W: number, H: number): TickerGeo {
  const ax = 50,
    aw = W - 100,
    ay = H * 0.2,
    ah = H * 0.31;
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const n = t.points.length;
  const lo = Math.min(...t.points),
    hi = Math.max(...t.points),
    span = hi - lo || 1;
  // franja libre arriba para las etiquetas de los hechos (una fila de 42 px por hecho), así no pisan la serie
  const nEv = t.events.filter((e) => t.dates.includes(e.date)).length;
  const padTop = nEv ? R(((44 + (Math.min(nEv, 4) + 1) * 42) * VH) / ah) : pad;
  const X = (k: number) => R((k / (n - 1)) * VW);
  const Y = (v: number) => R(padTop + (1 - (v - lo) / span) * (VH - padTop - pad));
  return {
    t,
    n,
    ax,
    aw,
    ay,
    ah,
    VW,
    VH,
    pad,
    padTop,
    lo,
    hi,
    hasEvents: nEv > 0,
    X,
    Y,
    px: (k) => ax + (X(k) / VW) * aw,
    py: (k) => ay + (Y(t.points[k]!) / VH) * ah,
    svg: (inner, defs = "") =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`
  };
}
