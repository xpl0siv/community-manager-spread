/** Escena de concepto (un solo SVG animado): ensambla las capas de ./scene/ en el orden en que se apilan. */
import type { Pal } from "../design.js";
import type { N } from "../native.js";
import { tw } from "../tween.js";
import { round3 as r3 } from "@cms/domain/num";
import type { ConceptId } from "./catalog.js";
import { patternCandles } from "./patterns.js";
import type { ConceptSteps } from "./steps.js";
import { makeChart } from "./scene/chart.js";
import { lensNodes } from "./scene/lens.js";
import { frameNode, sourceCaption, titleNodes } from "./scene/header.js";
import { bodyNode, overlayNode } from "./scene/layers.js";
import { candleRings, confirmNodes, levelNodes, panelMarkNodes, swingNodes, touchNodes } from "./scene/marks.js";
import { drawPanel } from "./scene/panel.js";
import { realShape } from "./scene/real.js";
import type { RealCandles } from "./scene/real.js";
import { sceneTiming } from "./scene/timing.js";

export { text } from "./scene/svg.js";
export { REAL_KINDS, realShape } from "./scene/real.js";
export type { RealCandles } from "./scene/real.js";

export interface ConceptSceneOpts {
  /** Ancho y alto de la zona donde se dibuja (la zona ESCENA o el lienzo entero). */
  W: number;
  H: number;
  pal: Pal;
  /** Fondo oscuro tras el gráfico para que resalte (por defecto sí). */
  frame?: boolean;
}

/** Lo que se enseña en la escena: el concepto, su rótulo literal, y los tiempos de la voz si los hay. */
export interface ConceptSceneSpec {
  kind: ConceptId;
  label: string;
  beats?: { lines: number; ring: number };
  real?: RealCandles;
  /** Guion visual con tiempos absolutos de la voz (manda sobre `beats`). */
  steps?: ConceptSteps;
}

/** Escena de velas (estilo de gráfica de trading, con nuestros colores) que explica un concepto. `a`..`b` son tiempos absolutos. */
export function conceptScene(o: ConceptSceneOpts, a: number, b: number, pat: ConceptSceneSpec): N {
  const { W, H, pal } = o;
  const g: N = { k: "group", x: 0, y: 0, w: W, h: H, vis: [r3(a), r3(b)], kids: [] };
  const realS = pat.real ? realShape(pat.kind, pat.real.candles) : undefined;
  const shape = realS ?? patternCandles(pat.kind);
  const c = makeChart(W, H, pal, shape, pat.kind === "volume"); // el volumen es el protagonista: su panel crece
  const real = realS ? pat.real : undefined;
  g.kids!.push(...titleNodes(c, pat.label, a, real));
  // con lupa, el gráfico completo va en su propio grupo: se aparta hacia un lado (misma proporción) cuando sale la lupa
  const cg: N = c.lens ? { k: "group", x: 0, y: 0, w: W, h: H, ox: 0.5, oy: 0.5, kids: [] } : g;
  if (c.lens) g.kids!.push(cg);
  if (o.frame ?? true) cg.kids!.push(frameNode(c, a));
  if (real) cg.kids!.push(sourceCaption(c, real, a));

  // cuerpo (velas y panel): se revela con un barrido de izquierda a derecha
  const panel = drawPanel(c);
  const body = bodyNode(c, panel);
  const timing = sceneTiming(shape, a, b, pat.beats, pat.steps);
  tw(body, "op", 0, 1, a + 0.2, 0.3);
  tw(body, "clipR", 100, 0, a + 0.45, timing.reveal, "none");
  cg.kids!.push(body);
  // capa de líneas (niveles, rectas, medias, bandas, panel): aparece cuando ya están las velas
  const overlay = overlayNode(c, panel.lines);
  tw(overlay, "op", 0, 1, timing.tdone, 0.6);
  cg.kids!.push(overlay);

  // marcas, en el orden en que entran con la voz
  cg.kids!.push(
    ...panelMarkNodes(c, panel, timing.tring, b),
    ...candleRings(c, timing.tring, b),
    ...swingNodes(c, timing),
    ...touchNodes(c, timing),
    ...confirmNodes(c, timing),
    ...levelNodes(c, timing, pat.steps)
  );
  if (c.lens) {
    // primero se ve el gráfico entero con su anillo; ~1,2 s después se aparta y sale la lupa
    const tl = Math.max(timing.tring, Math.min(timing.tring + 1.2, b - 3));
    tw(cg, "x", 0, c.dx, tl, 0.8, "power2.inOut");
    tw(cg, "s", 1, c.k, tl, 0.8, "power2.inOut");
    g.kids!.push(...lensNodes(c, panel, tl - 0.1));
  }
  return g;
}
