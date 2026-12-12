import type { EditorialAnalysis } from "@cms/contracts";
import type { getRenderInput } from "@cms/database";
import type { parseTutorial } from "@cms/renderer";
import type { createTracker } from "../phases.js";
import type { resolveDataScenes } from "../data-scenes.js";

/** Entrada del render ya validada (el guion existe; si no, el handler falla antes de lanzar ninguna tarea). */
export type RenderInput = NonNullable<Awaited<ReturnType<typeof getRenderInput>>>;
/** Análisis editorial; `undefined` en análisis antiguos que no cumplen el esquema actual. */
export type Analysis = EditorialAnalysis | undefined;
/** Tutorial de conceptos de bolsa detectado en el texto (o `undefined`). */
export type Tutorial = ReturnType<typeof parseTutorial>;
/** Resultado de las escenas de datos reales (cada formato opcional + avisos para la revisión). */
export type DataScenes = Awaited<ReturnType<typeof resolveDataScenes>>;
/** Registro de las fases «voz» y «vídeo» que muestra el panel. */
export type Tracker = ReturnType<typeof createTracker>;
/** Registro mínimo: las tareas solo avisan (`warn`), nunca necesitan más. */
export interface WarnLog {
  warn(o: object, m?: string): void;
}

/** Mensaje legible de cualquier excepción. */
export const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
