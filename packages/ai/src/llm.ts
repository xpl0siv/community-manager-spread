import { AiError, ollamaHttpError, readStats, type OllamaStats } from "./index.js";
import { thinkField } from "./think.js";
import { observeTokensPerSec } from "./profile.js";

/**
 * Una sola puerta al modelo local para todas las tareas (plan, guion, revisión, análisis). Dos dialectos:
 *  - `ollama` (por defecto): `POST /api/chat` de Ollama.
 *  - `openai`: API compatible con OpenAI de `llama-server` (llama.cpp): `POST /v1/chat/completions`. Hace falta para modelos que solo corren en
 *    llama.cpp reciente (p. ej. Qwen4). `OLLAMA_BASE_URL` apunta entonces al llama-server (p. ej. http://127.0.0.1:8080).
 * `LLM_API=openai` en el entorno lo activa. El resto del código no distingue.
 */
export type LlmApi = "ollama" | "openai";
export const llmApi = (env: Record<string, string | undefined> = process.env): LlmApi =>
  (env.LLM_API ?? "ollama").trim().toLowerCase() === "openai" ? "openai" : "ollama";
/** Clave opcional del endpoint openai (LLM_API_KEY): si está definida se envía como `Authorization: Bearer` (p. ej. la API key de Strata). */
export const llmApiKey = (env: Record<string, string | undefined> = process.env): string =>
  (env.LLM_API_KEY ?? "").trim();

export interface ChatRequest {
  baseUrl: string;
  model: string;
  messages: { role: string; content: string }[];
  /** Pide salida JSON. */
  json?: boolean;
  maxTokens: number;
  temperature: number;
  numCtx?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  api?: LlmApi;
}
export interface ChatResponse {
  content: string;
  stats?: OllamaStats;
}

export async function chat(r: ChatRequest): Promise<ChatResponse> {
  const f = r.fetch ?? fetch;
  const api = r.api ?? llmApi();
  const think = thinkField();
  if (api === "openai") {
    const key = llmApiKey();
    const res = await f(new URL("/v1/chat/completions", r.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model: r.model || "local",
        messages: r.messages,
        stream: false,
        temperature: r.temperature,
        max_tokens: r.maxTokens,
        ...(r.json ? { response_format: { type: "json_object" } } : {}),
        // modelos con razonamiento en llama.cpp: se desactiva por la plantilla de chat (OLLAMA_THINK=off)
        ...(think.think === false ? { chat_template_kwargs: { enable_thinking: false } } : {})
      }),
      signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
    });
    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 200);
      } catch {
        /* sin cuerpo */
      }
      // 503 mientras llama-server carga el modelo: se puede reintentar
      throw new AiError(`llama-server respondió ${res.status}${detail ? `: ${detail}` : ""}`, res.status >= 500);
    }
    const b = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { completion_tokens?: number; prompt_tokens?: number };
      timings?: {
        prompt_n?: number;
        prompt_ms?: number;
        predicted_n?: number;
        predicted_ms?: number;
        predicted_per_second?: number;
      };
    };
    const t = b.timings;
    const out = t?.predicted_n ?? b.usage?.completion_tokens;
    observeTokensPerSec(t?.predicted_per_second, out ?? 0);
    return {
      content: b.choices?.[0]?.message?.content ?? "",
      stats: out
        ? {
            totalMs: Math.round((t?.prompt_ms ?? 0) + (t?.predicted_ms ?? 0)),
            loadMs: 0,
            promptTokens: t?.prompt_n ?? b.usage?.prompt_tokens ?? 0,
            promptMs: Math.round(t?.prompt_ms ?? 0),
            outputTokens: out,
            outputMs: Math.round(t?.predicted_ms ?? 0),
            tokensPerSec: Math.round((t?.predicted_per_second ?? 0) * 10) / 10
          }
        : undefined
    };
  }
  const res = await f(new URL("/api/chat", r.baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: r.model,
      messages: r.messages,
      stream: false,
      ...(r.json ? { format: "json" } : {}),
      ...think,
      keep_alive: "30m",
      options: { temperature: r.temperature, num_ctx: r.numCtx ?? 12288, num_predict: r.maxTokens }
    }),
    signal: AbortSignal.timeout(r.timeoutMs ?? 300_000)
  });
  if (!res.ok) throw await ollamaHttpError(res, r.model);
  const body = (await res.json()) as { message?: { content?: string } } & Record<string, number | undefined>;
  const stats = readStats(body);
  observeTokensPerSec(stats?.tokensPerSec, stats?.outputTokens ?? 0);
  return { content: body.message?.content ?? "", stats };
}
