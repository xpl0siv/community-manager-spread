/** Todo lo que una estrategia de escena puede usar (antes eran variables del bucle de scenesToNodes). */
import type { Mood, Pal, TransitionName } from "../../../design.js";
import type { PlannedScene } from "../../../scenes.js";
import type { Shot, TransitionFx } from "../../../camera.js";
import type { N } from "../../domain/plan.js";
import type { C } from "../canvas.js";

export interface SceneCtx {
  scenes: PlannedScene[];
  stage: { w: number; h: number };
  pal: Pal;
  mood: Mood;
  tr: TransitionName;
  lang: string;
  captionFs: number;
  shots?: Shot[];
  fxs?: (TransitionFx | undefined)[];
  clipLayer?: { rect: { x: number; y: number; w: number; h: number }; nodes: N[] };
  W: number;
  H: number;
  wide: boolean;
  S: number;
  out: N[];
  sc: PlannedScene;
  n: number;
  t0: number;
  d: number;
  last: boolean;
  c: C;
  K: PlannedScene["icons"][number] | undefined;
  K2: PlannedScene["icons"][number] | undefined;
  cx: number;
}
/** Estrategia que dibuja un tipo de escena sobre su lienzo. */
export type SceneLayout = (x: SceneCtx) => void;
