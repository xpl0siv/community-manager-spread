/**
 * Fachada del render nativo: re-exporta la API pública. El código vive por dominios en ./native/:
 *   domain/       modelo del plan y reglas puras (editorial, clips, formato, textos)
 *   composition/  cómo se dibuja (lienzo, pintura, efectos, portada, gráfico) y layouts/ (una estrategia por familia de escena)
 *   application/  casos de uso (scenesToNodes, buildNativePlan, dossier)
 */
export type { Tw, N, NativePlan } from "./native/domain/plan.js";
export { iconSvg } from "./native/composition/paint.js";
export {
  clauses,
  relayout,
  densifyScenes,
  withChart,
  iconShare,
  withScene,
  literalIn,
  hookPhrase,
  keyWords
} from "./native/domain/editorial.js";
export type { CoverKey } from "./native/domain/editorial.js";
export { landLayers } from "./native/composition/assets.js";
export { CLIP_ASPECT, CLIP_RECT, CLIPABLE, CLIP_OVERLAY, assignClips } from "./native/domain/clips.js";
export { scenesToNodes } from "./native/application/scenes.js";
export { transitionFx } from "./native/composition/effects.js";
export { buildNativePlan, writeNativePlan } from "./native/application/build/index.js";
export type { NativeBuildOut } from "./native/application/build/index.js";
export { OPENER_LEAD } from "./native/composition/opener.js";
export type { Layout } from "./scenes.js";
