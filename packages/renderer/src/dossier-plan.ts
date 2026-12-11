/** Plan del formato dossier: fachada (el código vive en ./dossier-plan/). */
export type { DossierEventIn, DossierTickerIn, DossierIn, DossierSceneOpts } from "./dossier-plan/types.js";
export { spokenDates } from "./dossier-plan/dates.js";
export { allocate, spanLabel } from "./dossier-plan/layout.js";
export { splitHookValue, hookLines } from "./dossier-plan/hook.js";
export { zoomTicker } from "./dossier-plan/ticker.js";
export { directDossier, dossierScenes } from "./dossier-plan/direct.js";
export {
  bullishCross,
  detectCandleConcepts,
  detectCandlePattern,
  ema,
  macdSeries,
  patternCandles,
  type Candle
} from "./concepts.js";
