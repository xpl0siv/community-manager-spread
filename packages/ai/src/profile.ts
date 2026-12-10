/**
 * Perfil del modelo local según la velocidad REAL de generación de esta máquina (tokens/s), medida en las propias respuestas de Ollama.
 * En CPU, un modelo de ~3 B genera ≈ 8 tokens/s: cada token de más cuesta ~0,12 s, así que lo que se ajusta es CUÁNTO se le pide (rondas, comprobación
 * extra, director del LLM y tope de tokens de salida), no los parámetros de Ollama. Sin medida todavía, o con `LLM_PROFILE=fast`, se mantiene el
 * comportamiento completo de siempre.
 *   rápido   (≥ 25 t/s, GPU o modelo pequeño): 3 rondas, segunda mirada del LLM, director del LLM con reintentos.
 *   medio    (10-25 t/s): 2 rondas, segunda mirada solo al crear, director con una sola ronda.
 *   ligero   (< 10 t/s, CPU con 3 B o más): 2 rondas, sin segunda mirada, SIN director del LLM (lo sustituye el plan de escenas determinista).
 */
export type LlmTier = "fast" | "balanced" | "lean";
export interface LlmProfile {
  tier: LlmTier;
  /** Tokens/s medidos (undefined = sin medir). */
  tps?: number;
  /** Rondas máximas del guionista/revisor. */
  rounds: number;
  /** Segunda mirada del LLM contra lo pedido, al crear (`check`) y al repasar con reglas (`checkOnFix`). */
  check: boolean;
  checkOnFix: boolean;
  /** El LLM propone escenas (si no, las decide el plan determinista del render). */
  directorLlm: boolean;
  directorRounds: number;
  /** Tope de tokens de salida: guion con título y resumen (≈ 650 tokens para 250 palabras) y propuesta del director. */
  scriptCap: number;
  directorCap: number;
}

const TIERS: Record<LlmTier, Omit<LlmProfile, "tier" | "tps">> = {
  fast: {
    rounds: 3,
    check: true,
    checkOnFix: true,
    directorLlm: true,
    directorRounds: 3,
    scriptCap: 3000,
    directorCap: 2500
  },
  balanced: {
    rounds: 2,
    check: true,
    checkOnFix: false,
    directorLlm: true,
    directorRounds: 1,
    scriptCap: 1100,
    directorCap: 1400
  },
  lean: {
    rounds: 2,
    check: false,
    checkOnFix: false,
    directorLlm: false,
    directorRounds: 1,
    scriptCap: 1100,
    directorCap: 1400
  }
};

export const FAST_TPS = 25;
export const LEAN_TPS = 10;

export function tierFor(tps: number | undefined, env: Record<string, string | undefined> = process.env): LlmTier {
  const forced = (env.LLM_PROFILE ?? "").trim().toLowerCase();
  if (forced === "fast" || forced === "balanced" || forced === "lean") return forced;
  if (!(tps && tps > 0)) return "fast";
  return tps >= FAST_TPS ? "fast" : tps >= LEAN_TPS ? "balanced" : "lean";
}
export const profileFor = (tier: LlmTier, tps?: number): LlmProfile => ({ tier, tps, ...TIERS[tier] });

let observed: number | undefined;
/** Media móvil de la velocidad de generación (solo respuestas con ≥ 40 tokens de salida: las cortas la falsean). */
export function observeTokensPerSec(tps: number | undefined, outputTokens: number): void {
  if (!(tps && tps > 0) || outputTokens < 40) return;
  observed = observed === undefined ? tps : observed * 0.6 + tps * 0.4;
}
export const measuredTokensPerSec = () => observed;
export const resetMeasuredTokensPerSec = () => {
  observed = undefined;
};
export const currentProfile = (env: Record<string, string | undefined> = process.env): LlmProfile =>
  profileFor(tierFor(observed, env), observed ? Math.round(observed * 10) / 10 : undefined);

/** Mide tokens/s con una generación corta de Ollama (≈ 3-5 s con el modelo ya cargado). `undefined` si no responde. */
export async function probeTokensPerSec(o: {
  baseUrl: string;
  model: string;
  fetch?: typeof fetch;
}): Promise<number | undefined> {
  try {
    const res = await (o.fetch ?? fetch)(new URL("/api/generate", o.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        prompt: "Cuenta de uno a veinte en español, separando con comas.",
        stream: false,
        keep_alive: "30m",
        options: { num_predict: 48, temperature: 0 }
      }),
      signal: AbortSignal.timeout(120_000)
    });
    if (!res.ok) return undefined;
    const b = (await res.json()) as { eval_count?: number; eval_duration?: number };
    if (!b.eval_count || !b.eval_duration || b.eval_count < 20) return undefined;
    const tps = (b.eval_count / b.eval_duration) * 1e9;
    observeTokensPerSec(tps, b.eval_count);
    return Math.round(tps * 10) / 10;
  } catch {
    return undefined;
  }
}
