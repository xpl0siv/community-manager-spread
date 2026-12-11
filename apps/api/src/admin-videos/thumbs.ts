/** Miniaturas de imágenes candidatas: caché, concurrencia y descarga. */
import { randomBytes } from "node:crypto";
import { USER_AGENT, downloadImage } from "@cms/media-search";
import type { ImageCandidate } from "@cms/media-search";

// ---- vistas previas de candidatos (token → candidato en memoria; caducan a los 20 min) ----
interface Thumb {
  cand: ImageCandidate;
  at: number;
  bytes?: Buffer;
  type?: string;
  /** Último fallo (motivo legible) y cuándo: durante 5 s no se vuelve a insistir con el mismo candidato. */
  err?: string;
  errAt?: number;
}

export const thumbs = new Map<string, Thumb>();

export const TTL = 20 * 60 * 1000;

export function putThumb(cand: ImageCandidate): string {
  const now = Date.now();
  for (const [k, v] of thumbs) if (now - v.at > TTL) thumbs.delete(k);
  while (thumbs.size >= 400) thumbs.delete(thumbs.keys().next().value as string);
  const t = randomBytes(16).toString("hex");
  thumbs.set(t, { cand, at: now });
  return t;
}

export const _thumbs = thumbs;

// tests

// Descargas de miniaturas: como mucho 3 a la vez (el navegador pide 12-24 de golpe y las APIs de miniaturas limitan por ráfaga).
let thumbBusy = 0;

const thumbWaiters: (() => void)[] = [];

export async function withThumbSlot<T>(fn: () => Promise<T>): Promise<T> {
  // el hueco se TRASPASA al que espera (no se libera y se vuelve a coger): entre medias no puede colarse una petición nueva y pasar de 3
  if (thumbBusy >= 3) await new Promise<void>((r) => thumbWaiters.push(r));
  else thumbBusy++;
  try {
    return await fn();
  } finally {
    const next = thumbWaiters.shift();
    if (next) next();
    else thumbBusy--;
  }
}

/** Solo para tests: cuántas descargas simultáneas hay y la espera entre reintentos. */
export const thumbTuning: { retryWaitMs: number; peak: number; lookup?: (host: string) => Promise<string[]> } = {
  retryWaitMs: 1500,
  peak: 0
};

/**
 * Descarga la vista previa de un candidato: primero su miniatura y, si falla, la imagen original; cada una con un reintento si el fallo
 * parece pasajero (429, 5xx, tiempo agotado). Openverse recibe la identificación del proyecto (su API la pide); el resto, la neutra.
 * Los rechazos no ponen el servidor en pausa (el control de ráfagas es el límite de 3 a la vez). Lanza con el motivo de cada intento.
 */
export async function fetchPreview(cand: ImageCandidate): Promise<{ data: Buffer; contentType: string }> {
  const sources = [
    ...(cand.thumbUrl ? [{ label: "miniatura", url: cand.thumbUrl, max: 3 * 1024 * 1024 }] : []),
    { label: "original", url: cand.url, max: 8 * 1024 * 1024 }
  ];
  const why: string[] = [];
  for (const s of sources) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const host = new URL(s.url).hostname;
        thumbTuning.peak = Math.max(thumbTuning.peak, thumbBusy);
        return await downloadImage(s.url, {
          maxBytes: s.max,
          timeoutMs: 15_000,
          pause: false,
          lookup: thumbTuning.lookup,
          userAgent: host === "api.openverse.org" ? USER_AGENT : undefined
        });
      } catch (e) {
        const m = (e as Error).message;
        const transient = /HTTP (429|5\d\d)|abort|timeout|tiempo/i.test(m);
        if (attempt === 1 || !transient) {
          why.push(`${s.label}: ${m}`);
          break;
        }
        await new Promise((r) => setTimeout(r, thumbTuning.retryWaitMs));
      }
    }
  }
  throw new Error(why.join(" · "));
}

/** Solo para tests: sustituye `fetch` en las llamadas a Ollama. */
export const ollamaFetch: { fn?: typeof fetch } = {};
