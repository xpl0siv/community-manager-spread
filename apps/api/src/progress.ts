/**
 * Progreso de una publicación en el pipeline, para la barra del panel. Es una ESTIMACIÓN: cada fase automática avanza según el tiempo que
 * llevan las anteriores de media (guion y render reales de tu equipo) y nunca llega al 100 % de su tramo hasta que termina de verdad.
 * Los pasos en los que espera una persona (revisar el guion, aprobar el vídeo) no tienen tiempo estimado.
 */
export type Stage =
  | "script"
  | "script_review"
  | "render"
  | "video_review"
  | "publish"
  | "done"
  | "failed"
  | "rejected"
  | "unknown";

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

/** Estado de una de las «dos cargas» de la generación (voz y vídeo), tal como lo registra el worker en `phase:<id>`. */
export interface PhaseRaw {
  state: "waiting" | "running" | "done" | "error";
  at: number;
  ms?: number;
  done?: number;
  total?: number;
}
export interface PhaseView {
  key: "voice" | "video";
  label: string;
  state: "pending" | "waiting" | "running" | "done" | "error";
  /** 0–100; null si no empezó. */
  percent: number | null;
  elapsedSec: number | null;
  etaSec: number | null;
  detail: string;
}

/**
 * Las dos cargas del render: la VOZ (síntesis, en partes a la vez) y el VÍDEO (dibujar y codificar). El porcentaje mezcla lo hecho (partes de voz
 * terminadas) con el tiempo que llevan frente a lo que suelen tardar (medias móviles de los últimos trabajos), y nunca llega al 100 % hasta terminar.
 */
export function phaseViews(
  raw: { voice?: PhaseRaw; video?: PhaseRaw } | undefined,
  avg: { voiceMs?: number; videoMs?: number } | undefined,
  fallbackVideoMs: number,
  now = Date.now()
): PhaseView[] {
  const one = (key: "voice" | "video", label: string, p: PhaseRaw | undefined, avgMs: number): PhaseView => {
    if (!p)
      return {
        key,
        label,
        state: "pending",
        percent: null,
        elapsedSec: null,
        etaSec: null,
        detail: key === "video" ? "Espera a la voz" : "En cola"
      };
    const sec = Math.max(0, Math.round((now - p.at) / 1000));
    if (p.state === "done")
      return {
        key,
        label,
        state: "done",
        percent: 100,
        elapsedSec: Math.round((p.ms ?? 0) / 1000),
        etaSec: 0,
        detail: "Terminada"
      };
    if (p.state === "error")
      return { key, label, state: "error", percent: null, elapsedSec: sec, etaSec: null, detail: "Falló" };
    if (p.state === "waiting")
      return {
        key,
        label,
        state: "waiting",
        percent: 0,
        elapsedSec: sec,
        etaSec: null,
        detail: "En cola: otro vídeo se está generando"
      };
    const byTime = Math.min(95, (sec * 1000 * 100) / Math.max(1000, avgMs));
    const byParts = p.total && p.total > 1 ? Math.min(95, ((p.done ?? 0) / p.total) * 100) : 0;
    const pct = Math.round(Math.max(byTime, byParts));
    const detail =
      p.total && p.total > 1
        ? `${p.done ?? 0} de ${p.total} partes a la vez`
        : key === "video"
          ? "Dibujando y codificando"
          : "Sintetizando";
    return {
      key,
      label,
      state: "running",
      percent: pct,
      elapsedSec: sec,
      etaSec: Math.max(2, Math.round(avgMs / 1000 - sec)),
      detail
    };
  };
  return [
    one("voice", "Voz", raw?.voice, avg?.voiceMs ?? 9000),
    one("video", "Vídeo", raw?.video, avg?.videoMs ?? fallbackVideoMs)
  ];
}
