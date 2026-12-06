import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { assertLocalBaseUrl, llmApi, ollamaErrorKind } from "@cms/ai";
import { getArticle, retryEditorial } from "@cms/database";

/** Solo para tests: sustituye la conexión con Ollama. */
export const ollamaProbeDeps: { fetch?: typeof fetch } = {};

export interface OllamaStatus {
  reachable: boolean;
  /** Dirección que se intenta (host:puerto; nunca credenciales). */
  host: string;
  model: string;
  modelInstalled: boolean;
  /** Modelos instalados (hasta 12), por si el configurado no existe. */
  models: string[];
  problem?: "down" | "model_missing" | "not_configured" | "not_allowed";
  detail?: string;
}

const same = (a: string, b: string) => a === b || a === `${b}:latest` || `${a}:latest` === b;

/** Comprueba si Ollama responde y tiene el modelo configurado (consulta ligera: lista de modelos, sin cargar nada). */
export async function probeOllama(config: Config): Promise<OllamaStatus> {
  const model = config.OLLAMA_MODEL;
  let host = "?";
  try {
    host = new URL(config.OLLAMA_BASE_URL).host;
  } catch {
    /* url inválida: la validación de config ya avisa */
  }
  const base: OllamaStatus = { reachable: false, host, model, modelInstalled: false, models: [] };
  try {
    assertLocalBaseUrl(config.OLLAMA_BASE_URL, config.ALLOW_REMOTE_OLLAMA);
  } catch (e) {
    return { ...base, problem: "not_allowed", detail: (e as Error).message };
  }
  try {
    // llama-server (LLM_API=openai): lista de modelos en /v1/models; sirve UN modelo, el que se cargó al arrancar
    if (llmApi() === "openai") {
      const r = await (ollamaProbeDeps.fetch ?? fetch)(new URL("/v1/models", config.OLLAMA_BASE_URL), {
        headers: {
          accept: "application/json",
          ...(config.LLM_API_KEY ? { authorization: `Bearer ${config.LLM_API_KEY}` } : {})
        },
        signal: AbortSignal.timeout(3000)
      });
      if (!r.ok) return { ...base, problem: "down", detail: `llama-server respondió ${r.status}` };
      const jj = (await r.json()) as { data?: { id?: string }[] };
      const ids = (jj.data ?? []).flatMap((m) => (typeof m.id === "string" ? [m.id] : [])).slice(0, 12);
      // llama-server no exige que el nombre coincida: si responde, hay un modelo cargado
      return {
        ...base,
        reachable: true,
        models: ids,
        modelInstalled: true,
        problem: model ? undefined : "not_configured"
      };
    }
    const res = await (ollamaProbeDeps.fetch ?? fetch)(new URL("/api/tags", config.OLLAMA_BASE_URL), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) return { ...base, problem: "down", detail: `Ollama respondió ${res.status}` };
    const j = (await res.json()) as { models?: { name?: string }[] };
    const models = (j.models ?? []).flatMap((m) => (typeof m.name === "string" ? [m.name] : [])).slice(0, 12);
    if (!model) return { ...base, reachable: true, models, problem: "not_configured" };
    const installed = (j.models ?? []).some((m) => typeof m.name === "string" && same(m.name, model));
    return {
      ...base,
      reachable: true,
      models,
      modelInstalled: installed,
      problem: installed ? undefined : "model_missing"
    };
  } catch (e) {
    const code = (e as { cause?: { code?: string } })?.cause?.code;
    return {
      ...base,
      problem: "down",
      detail: code === "ECONNREFUSED" ? "conexión rechazada: Ollama no está arrancado" : (e as Error).message
    };
  }
}

export function registerAdminOllama(app: FastifyInstance, config: Config, pool: Pool) {
  app.get("/v1/admin/ollama/status", async () => probeOllama(config));

  // Reintenta el guion de una noticia que falló por Ollama. Solo si Ollama ya responde: si no, se dice por qué sin gastar otro intento.
  app.post<{ Params: { id: string } }>("/v1/admin/articles/:id/retry", async (req, reply) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const a = await getArticle(pool, req.params.id);
    if (!a) return reply.code(404).send({ error: "not_found" });
    const st = await probeOllama(config);
    if (ollamaErrorKind(a.error) && (!st.reachable || !st.modelInstalled))
      return reply.code(409).send({ error: "ollama_unavailable", status: st });
    const ok = await retryEditorial(pool, req.params.id, "admin-panel");
    return ok ? { status: "RECEIVED" } : reply.code(409).send({ error: "not_retryable" });
  });
}
