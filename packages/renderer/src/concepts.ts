/** Conceptos de bolsa: fachada (el código vive en ./concepts/). */
export { FAMILY_LABEL, CONCEPTS, CONCEPT_BY_ID } from "./concepts/catalog.js";
export type { ConceptFamily, ConceptDef, ConceptId } from "./concepts/catalog.js";
export {
  detectMacroMoves,
  detectConcepts,
  detectCandleConcepts,
  detectCandlePattern,
  selectConcepts
} from "./concepts/detect.js";
export {
  conceptBrief,
  conceptBriefFull,
  TUTORIAL_MARK,
  tutorialTitle,
  tutorialContent,
  parseTutorial,
  missingPrereqs,
  coursePlan
} from "./concepts/tutorial.js";
export { ema, sma, macdSeries, bullishCross, rsiSeries, stochSeries, bollinger } from "./concepts/indicators.js";
export type { Candle } from "./concepts/indicators.js";
export { mirrorShape } from "./concepts/shapes.js";
export type { Seg, Series, Zone, PanelKind, ConceptShape } from "./concepts/shapes.js";
export { patternCandles } from "./concepts/patterns.js";
export { REAL_KINDS, realShape, conceptScene } from "./concepts/scene.js";
export type { ConceptSceneOpts, RealCandles } from "./concepts/scene.js";
export {
  splitSentences,
  conceptSentence,
  sentenceAnchor,
  conceptBeats,
  lessonMatchesScript,
  lessonBeats,
  lessonConcept
} from "./concepts/narration.js";
export type { LessonIn } from "./concepts/narration.js";
export {
  conceptSteps,
  revealSec,
  firstStepAt,
  scheduleSteps,
  conceptScreen,
  lintVisualScript
} from "./concepts/steps.js";
export type { ConceptSteps } from "./concepts/steps.js";
