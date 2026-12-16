/** Registro de estrategias: tipo de escena → función que la dibuja. Una escena sin estrategia no dibuja nada (como el antiguo switch). */
import {
  sceneHero,
  sceneTravel,
  sceneDuo,
  sceneCrowd,
  scenePerson,
  sceneFact,
  scenePlace,
  sceneSteps,
  sceneQuote,
  sceneHeadline,
  sceneOrbit,
  sceneAlert,
  sceneDate,
  sceneSource,
  sceneMoney,
  sceneRisk,
  sceneComment
} from "./narrative/index.js";
import {
  sceneDeposit,
  sceneRise,
  sceneChart,
  sceneIndic,
  sceneChange,
  sceneStat,
  sceneCompare,
  scenePercent
} from "./figures/index.js";
import {
  sceneScore,
  sceneTable,
  sceneCrests,
  sceneVenue,
  sceneRecap,
  scenePreview,
  sceneMoves,
  sceneRound
} from "./sports/index.js";
import { sceneQuake, sceneMap, sceneLocal, sceneEmerging } from "./geo/index.js";
import { sceneConcept, sceneRank, sceneFlow, sceneCode } from "./tech/index.js";
import { sceneSummary, sceneDatabars, sceneCta } from "./closing/index.js";
import type { SceneLayout } from "./context.js";
export type { SceneCtx, SceneLayout } from "./context.js";

export const SCENE_LAYOUTS: Partial<Record<string, SceneLayout>> = {
  hero: sceneHero,
  travel: sceneTravel,
  duo: sceneDuo,
  crowd: sceneCrowd,
  person: scenePerson,
  fact: sceneFact,
  place: scenePlace,
  steps: sceneSteps,
  quote: sceneQuote,
  headline: sceneHeadline,
  orbit: sceneOrbit,
  alert: sceneAlert,
  date: sceneDate,
  source: sceneSource,
  money: sceneMoney,
  percent: scenePercent,
  deposit: sceneDeposit,
  risk: sceneRisk,
  comment: sceneComment,
  emerging: sceneEmerging,
  rise: sceneRise,
  fall: sceneRise,
  chart: sceneChart,
  indic: sceneIndic,
  change: sceneChange,
  stat: sceneStat,
  compare: sceneCompare,
  score: sceneScore,
  table: sceneTable,
  crests: sceneCrests,
  venue: sceneVenue,
  recap: sceneRecap,
  preview: scenePreview,
  moves: sceneMoves,
  round: sceneRound,
  quake: sceneQuake,
  map: sceneMap,
  local: sceneLocal,
  concept: sceneConcept,
  rank: sceneRank,
  flow: sceneFlow,
  code: sceneCode,
  summary: sceneSummary,
  databars: sceneDatabars,
  cta: sceneCta
};
