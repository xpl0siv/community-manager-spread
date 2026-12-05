/**
 * Progreso de una publicación en el pipeline, para la barra del panel. Es una ESTIMACIÓN: cada fase automática avanza según el tiempo que
 * llevan las anteriores de media (guion y render reales de tu equipo) y nunca llega al 100 % de su tramo hasta que termina de verdad.
 * Los pasos en los que espera una persona (revisar el guion, aprobar el vídeo) no tienen tiempo estimado.
 */
export type Stage =
  "script" | "script_review" | "render" | "video_review" | "publish" | "done" | "failed" | "rejected" | "unknown";

export interface Progress {
  stage: Stage;
  /** Posición en el indicador de pasos: 0 Fuente, 1 Guion IA, 2 Revisar guion, 3 Renderizar, 4 Aprobar vídeo, 5 Publicar. */
  step: number;
  label: string;
  /** 0–100, o null si falló. */
  percent: number | null;
  elapsedSec: number | null;
  /** Segundos que se estiman restantes de la fase automática actual (null cuando espera a una persona). */
  etaSec: number | null;
  waitingForYou: boolean;
}

export interface ProgressInput {
  status: string;
  error?: string | null;
  /** Desde cuándo está en este estado. */
  statusAt?: Date | string | null;
  now?: Date;
  /** Duración media del guion y del render en segundos (de los últimos trabajos reales). */
  avgScriptSec: number;
  avgRenderSec: number;
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function computeProgress(i: ProgressInput): Progress {
  const now = (i.now ?? new Date()).getTime();
  const since = i.statusAt ? new Date(i.statusAt).getTime() : NaN;
  const elapsed = Number.isFinite(since) ? Math.max(0, (now - since) / 1000) : null;
  const rest = (avg: number) => (elapsed === null ? null : Math.max(3, Math.round(avg - elapsed)));
  const frac = (avg: number) => (elapsed === null || avg <= 0 ? 0 : clamp(elapsed / avg, 0, 0.95));
  const el = elapsed === null ? null : Math.round(elapsed);
  const base = { elapsedSec: el, waitingForYou: false };
  switch (i.status) {
    case "RECEIVED":
    case "ANALYZING":
      return {
        ...base,
        stage: "script",
        step: 1,
        label: i.error ? "Ollama no responde: reintentando el guion…" : "Ollama está escribiendo el guion…",
        percent: Math.round(5 + 20 * frac(i.avgScriptSec)),
        etaSec: i.error ? null : rest(i.avgScriptSec)
      };
    case "AWAITING_REVIEW":
      return {
        ...base,
        stage: "script_review",
        step: 2,
        label: "Esperando tu revisión del guion",
        percent: 30,
        etaSec: null,
        waitingForYou: true
      };
    case "APPROVED":
    case "RENDERING":
      return {
        ...base,
        stage: "render",
        step: 3,
        label: "Generando la voz y el vídeo…",
        percent: Math.round(40 + 45 * frac(i.avgRenderSec)),
        etaSec: rest(i.avgRenderSec)
      };
    case "AWAITING_VIDEO_REVIEW":
      return {
        ...base,
        stage: "video_review",
        step: 4,
        label: "Esperando tu aprobación del vídeo",
        percent: 90,
        etaSec: null,
        waitingForYou: true
      };
    case "RENDERED":
    case "PUBLISHING":
      return {
        ...base,
        stage: "publish",
        step: 5,
        label: "Aprobado: publicando en las redes",
        percent: 95,
        etaSec: null
      };
    case "PUBLISHED":
      return { ...base, stage: "done", step: 5, label: "Publicado", percent: 100, etaSec: null };
    case "FAILED":
      return { ...base, stage: "failed", step: 1, label: "No se pudo completar", percent: null, etaSec: null };
    case "REJECTED":
      return { ...base, stage: "rejected", step: 2, label: "Rechazado", percent: null, etaSec: null };
    default:
      return { ...base, stage: "unknown", step: 0, label: i.status, percent: null, etaSec: null };
  }
}

/** Promedios reales con respaldo razonable si todavía no hay historial. Se guardan 5 minutos para no consultar en cada sondeo. */
export interface Averages {
  avgScriptSec: number;
  avgRenderSec: number;
}
export function cachedAverages(load: () => Promise<Averages>, ttlMs = 5 * 60_000) {
  let hit: { at: number; v: Averages } | undefined;
  return async (now = Date.now()): Promise<Averages> => {
    if (hit && now - hit.at < ttlMs) return hit.v;
    let v: Averages;
    try {
      v = await load();
    } catch {
      v = { avgScriptSec: 45, avgRenderSec: 90 };
    }
    hit = { at: now, v };
    return v;
  };
}
