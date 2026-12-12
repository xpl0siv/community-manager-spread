/** Registro de layouts del motor HyperFrames: un dibujo por layout (los demás layouts son del motor nativo y aquí no pintan nada). */
import type { Layout } from "../types.js";
import { layoutArt } from "./art.js";
import { layoutCrowd, layoutDuo, layoutHero, layoutOrbit } from "./basic.js";
import { layoutCompare, layoutStat, layoutSteps } from "./data.js";
import type { LayoutFn } from "./env.js";
import { layoutAlert, layoutPlace, layoutRiseFall, layoutTravel } from "./motion.js";
import { layoutHeadline, layoutQuote } from "./text.js";

export const HTML_LAYOUTS: Partial<Record<Layout, LayoutFn>> = {
  hero: layoutHero,
  travel: layoutTravel,
  duo: layoutDuo,
  crowd: layoutCrowd,
  rise: layoutRiseFall,
  fall: layoutRiseFall,
  place: layoutPlace,
  stat: layoutStat,
  compare: layoutCompare,
  steps: layoutSteps,
  quote: layoutQuote,
  headline: layoutHeadline,
  art: layoutArt,
  orbit: layoutOrbit,
  alert: layoutAlert
};

/** Layouts cuyo `keyword` ya va dentro de su dibujo (no lleva la etiqueta suelta). */
export const SELF_LABELLED = new Set<Layout>(["quote", "headline", "stat", "compare", "steps"]);
