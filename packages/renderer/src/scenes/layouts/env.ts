/** Entorno que recibe cada layout del motor HyperFrames. */
import type { Ctx } from "../ctx.js";
import type { PlannedScene, SceneBuildInput } from "../types.js";

/** Lo que un layout necesita de la escena en construcción (cada uno toma solo lo que usa). */
export interface LayoutEnv {
  /** Escena en construcción (HTML, animaciones y medidas del escenario). */
  c: Ctx;
  /** Escena planificada que se dibuja. */
  sc: PlannedScene;
  /** Entrada completa (paleta e idioma). */
  i: SceneBuildInput;
  /** Posición de la escena en el vídeo. */
  n: number;
  /** Primer y segundo icono de la escena. */
  K: string | undefined;
  K2: string | undefined;
  /** Centro horizontal del escenario. */
  cx: number;
}

/** Un layout dibuja su escena en `e.c` (HTML y animaciones). */
export type LayoutFn = (e: LayoutEnv) => void;
