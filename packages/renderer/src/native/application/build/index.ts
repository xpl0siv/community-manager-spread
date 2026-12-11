/**
 * Casos de uso del plan nativo. buildNativePlan es una tubería de etapas, cada una con una responsabilidad y con sus entradas y salidas
 * explícitas (ver cada fichero de esta carpeta); el orden importa: cada etapa añade sus capas encima de las anteriores.
 */
import { goldenTap } from "../../../golden.js";
import type { BuildProjectInput, BuildResult } from "../../../project.js";
import type { NativePlan } from "../../domain/plan.js";
import { buildDossierNativePlan } from "./dossier.js";
import { resolveContext } from "./context.js";
import { artDirection } from "./direction.js";
import { paintBackdrop } from "./backdrop.js";
import { alignVoice } from "./captions.js";
import { chooseScenes } from "./scene-specs.js";
import { planTimeline } from "./timeline.js";
import { planSound } from "./sound.js";
import { frameScenes } from "./camera.js";
import { placeDataChart } from "./data-chart.js";
import { paintBadge } from "./badge.js";
import { paintNarrator } from "./narrator.js";
import { paintTextLayers } from "./text-layers.js";
import { paintFooter } from "./footer.js";
import { assemble } from "./assemble.js";

export { buildDossierNativePlan } from "./dossier.js";
export { writeNativePlan } from "./write.js";

export interface NativeBuildOut {
  plan: NativePlan;
  result: BuildResult;
}

export function buildNativePlan(i: BuildProjectInput): NativeBuildOut {
  return goldenTap("buildNativePlan", buildNativePlanImpl(i));
}

export function buildNativePlanImpl(i: BuildProjectInput): NativeBuildOut {
  // tutorial de conceptos (tema libre): los números del texto son parámetros, no datos, y no hay lugar que localizar
  if (i.tutorial) i = { ...i, dataPoints: [], location: undefined, sourceText: undefined };
  const c0 = resolveContext(i, {});
  if (i.dossier && c0.width < c0.height)
    return buildDossierNativePlan(i, { width: c0.width, height: c0.height, lang: c0.lang });
  const c1 = { ...c0, ...artDirection(i, c0) };
  const c2 = { ...c1, ...paintBackdrop(i, c1) };
  const c3 = { ...c2, ...alignVoice(i, c2) };
  const c4 = { ...c3, ...chooseScenes(i, c3) };
  const c5 = { ...c4, ...planTimeline(i, c4) };
  const c6 = { ...c5, ...planSound(i, c5) };
  const c7 = { ...c6, ...frameScenes(i, c6) };
  const c8 = { ...c7, ...placeDataChart(i, c7) };
  const c9 = { ...c8, ...paintBadge(i, c8) };
  const c10 = { ...c9, ...paintNarrator(i, c9) };
  const c11 = { ...c10, ...paintTextLayers(i, c10) };
  const c12 = { ...c11, ...paintFooter(i, c11) };
  return assemble(i, c12);
}
