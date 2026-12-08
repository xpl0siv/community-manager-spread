import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { assertLocalBaseUrl, llmApi, ollamaErrorKind } from "@cms/ai";
import { access } from "node:fs/promises";
import path from "node:path";
import { getArticle, retryEditorial } from "@cms/database";
import { depthModelPath } from "@cms/renderer";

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
  problem?: "down" | "model_missing" | "not_configured" | "not_allowed" | "auth";
  detail?: string;
  /** Protocolo que habla el servidor: «ollama» o «openai» (llama-server, LM Studio, Strata). */
  api?: "ollama" | "openai";
  /** Tiempo de la consulta de estado en ms (solo si respondió). */
  latencyMs?: number;
  /** ¿Hay LLM_API_KEY configurada? (nunca se devuelve el valor). */
  hasKey?: boolean;
}

/** Mensaje cuando el servidor rechaza la clave: Strata la renueva y la copia de docker.env/.env queda vieja. */
const AUTH_HELP =
  "El servidor del modelo rechazó la clave de API (401/403). Si es Strata, su clave se renueva: ejecuta scripts\\start-system.ps1 (la copia a docker.env y recrea los contenedores) o pega la api_key actual en LLM_API_KEY y recrea con «docker compose up -d».";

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
  const api = llmApi();
  const base: OllamaStatus = {
    reachable: false,
    host,
    model,
    modelInstalled: false,
    models: [],
    api,
    hasKey: !!config.LLM_API_KEY
  };
  const t0 = Date.now();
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
      if (r.status === 401 || r.status === 403) return { ...base, problem: "auth", detail: AUTH_HELP };
      if (!r.ok) return { ...base, problem: "down", detail: `llama-server respondió ${r.status}` };
      const jj = (await r.json()) as { data?: { id?: string }[] };
      const ids = (jj.data ?? []).flatMap((m) => (typeof m.id === "string" ? [m.id] : [])).slice(0, 12);
      // llama-server no exige que el nombre coincida: si responde, hay un modelo cargado
      return {
        ...base,
        reachable: true,
        models: ids,
        modelInstalled: true,
        latencyMs: Date.now() - t0,
        problem: model ? undefined : "not_configured"
      };
    }
    const res = await (ollamaProbeDeps.fetch ?? fetch)(new URL("/api/tags", config.OLLAMA_BASE_URL), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3000)
    });
    if (res.status === 401 || res.status === 403) return { ...base, problem: "auth", detail: AUTH_HELP };
    if (!res.ok) return { ...base, problem: "down", detail: `Ollama respondió ${res.status}` };
    const j = (await res.json()) as { models?: { name?: string }[] };
    const models = (j.models ?? []).flatMap((m) => (typeof m.name === "string" ? [m.name] : [])).slice(0, 12);
    const latencyMs = Date.now() - t0;
    if (!model) return { ...base, reachable: true, models, latencyMs, problem: "not_configured" };
    const installed = (j.models ?? []).some((m) => typeof m.name === "string" && same(m.name, model));
    return {
      ...base,
      reachable: true,
      models,
      modelInstalled: installed,
      latencyMs,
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

export interface ModelsStatus {
  checkedAt: string;
  /** Modelo de lenguaje (Ollama, llama-server, LM Studio o Strata). */
  llm: OllamaStatus;
  /** Modelo de profundidad del efecto «parallax» (opcional). Solo el nombre del archivo, nunca la ruta. */
  depth: { enabled: boolean; installed: boolean; file: string };
}

export async function modelsStatus(config: Config): Promise<ModelsStatus> {
  const file = depthModelPath(config);
  const [llm, installed] = await Promise.all([
    probeOllama(config),
    access(file).then(
      () => true,
      () => false
    )
  ]);
  return {
    checkedAt: new Date().toISOString(),
    llm,
    depth: { enabled: !!config.PARALLAX_DEFAULT, installed, file: path.basename(file) }
  };
}

export function registerAdminOllama(app: FastifyInstance, config: Config, pool: Pool) {
  app.get("/v1/admin/ollama/status", async () => probeOllama(config));
  // Estado de TODOS los modelos para el indicador del panel (consulta ligera: no carga nada ni gasta tokens)
  app.get("/v1/admin/models/status", async () => modelsStatus(config));

  // Reintenta el guion de una noticia que falló por Ollama. Solo si Ollama ya responde: si no, se dice por qué sin gastar otro intento.
  app.post<{ Params: { id: string } }>("/v1/admin/articles/:id/retry", async (req, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))
      return reply.code(400).send({ error: "invalid_id" });
    const a = await getArticle(pool, req.params.id);
    if (!a) return reply.code(404).send({ error: "not_found" });
    const st = await probeOllama(config);
    if (ollamaErrorKind(a.error) && (!st.reachable || !st.modelInstalled))
      return reply.code(409).send({ error: "ollama_unavailable", status: st });
    const ok = await retryEditorial(pool, req.params.id, "admin-panel");
    return ok ? { status: "RECEIVED" } : reply.code(409).send({ error: "not_retryable" });
  });
}
