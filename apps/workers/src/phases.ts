import type { Pool } from "pg";
import { getSetting, setSetting } from "@cms/database";

/**
 * FASES DE LA GENERACIÓN (las «dos cargas» del panel): la VOZ (Edge TTS, red) y el VÍDEO (render, CPU). Se registran en `system_settings`
 * (`phase:<id>`) para que la API las muestre; las medias móviles de lo que tardan (`phase_avg`) dan el porcentaje y el tiempo restante.
 */
export type PhaseName = "voice" | "video";
export interface PhaseState {
  state: "waiting" | "running" | "done" | "error";
  /** Desde cuándo está en este estado (ms desde 1970). */
  at: number;
  /** Cuánto duró, cuando terminó. */
  ms?: number;
  /** Partes de voz terminadas / totales (la voz se sintetiza en partes a la vez). */
  done?: number;
  total?: number;
}
export type Phases = Partial<Record<PhaseName, PhaseState>>;
export const phaseKey = (articleId: string) => `phase:${articleId}`;
export const AVG_KEY = "phase_avg";

export interface PhaseAverages {
  voiceMs?: number;
  videoMs?: number;
  n?: number;
}

/** Registro de fases de UN trabajo: escribe cada cambio (son pocos) y no lanza nunca (el panel es informativo, no puede romper el render). */
export function createTracker(pool: Pool, articleId: string, now: () => number = Date.now) {
  const phases: Phases = {};
  let chain: Promise<unknown> = Promise.resolve();
  const flush = () => {
    const snapshot = JSON.parse(JSON.stringify(phases)) as Phases;
    chain = chain.then(() => setSetting(pool, phaseKey(articleId), snapshot)).catch(() => undefined);
    return chain;
  };
  return {
    phases,
    set(name: PhaseName, patch: Partial<PhaseState> & { state: PhaseState["state"] }) {
      const prev = phases[name];
      phases[name] = { ...(prev && prev.state === patch.state ? prev : {}), at: now(), ...patch };
      return flush();
    },
    /** Termina una fase midiendo cuánto duró desde que pasó a «running». */
    finish(name: PhaseName, state: "done" | "error" = "done") {
      const p = phases[name];
      const ms = p && p.state === "running" ? Math.max(0, now() - p.at) : (p?.ms ?? 0);
      phases[name] = { ...(p ?? { at: now() }), state, at: now(), ms };
      return flush().then(() => ms);
    },
    flush: () => chain
  };
}

/** Media móvil exponencial (peso 0,3 al último) de lo que tardan la voz y el vídeo; se usa para el porcentaje y el tiempo restante. */
export async function recordAverage(pool: Pool, name: PhaseName, ms: number): Promise<void> {
  if (!(ms > 0)) return;
  const cur = (await getSetting<PhaseAverages>(pool, AVG_KEY).catch(() => undefined)) ?? {};
  const key = name === "voice" ? "voiceMs" : "videoMs";
  const prev = cur[key];
  await setSetting(pool, AVG_KEY, {
    ...cur,
    [key]: prev ? Math.round(prev * 0.7 + ms * 0.3) : Math.round(ms),
    n: Math.min(50, (cur.n ?? 0) + 1)
  }).catch(() => undefined);
}

/**
 * Semáforo del paso que usa toda la CPU (dibujar y codificar el vídeo): varios trabajos pueden estar a la vez generando la voz y descargando
 * recursos (red), pero solo uno renderiza a la vez; así la voz del siguiente vídeo se hace mientras se renderiza el anterior sin que dos
 * renders se disputen los mismos núcleos.
 */
export class Gate {
  private tail: Promise<void> = Promise.resolve();
  private queued = 0;
  private running = false;
  /** ¿Hay un render en curso o esperando? (sirve para anunciar «en cola»). */
  get busy() {
    return this.running || this.queued > 0;
  }
  async acquire(): Promise<() => void> {
    this.queued++;
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    const wait = this.tail;
    this.tail = this.tail.then(() => next);
    await wait;
    this.queued--;
    this.running = true;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.running = false;
      release();
    };
  }
}
