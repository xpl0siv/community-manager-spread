/** Proyecto de vídeo: fachada (el código vive en ./project/). */
export { TEMPLATE_VERSION, TEMPLATE_VARIANTS, LABELS, LAYOUT } from "./project/templates.js";
export type { TemplateId, Layout_ } from "./project/templates.js";
export type {
  ChartPoint,
  VisualInput,
  SceneInput,
  DirectionInput,
  BuildProjectInput,
  BuildResult
} from "./project/types.js";
export { buildProject } from "./project/hyperframes.js";
export { normalizeScene, planScenes } from "./project/scenes.js";
export type { SceneBase } from "./project/scenes.js";
export { esc } from "./util.js";
