import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, receiveArticle, setArticleStatus } from "@cms/database";
import { ollamaProbeDeps } from "../src/admin-ollama.js";
import { buildServer } from "../src/server.js";

/**
 * Cuando Ollama no responde: estado, motivo claro y reintento SIN perder la noticia. Ollama SIMULADO.
 * No borra nada ajeno: no hace DROP SCHEMA; solo crea una noticia con identificador propio y al final borra lo suyo.
 */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const DOWN =
  "No se pudo contactar con Ollama en 127.0.0.1:11434: conexión rechazada (Ollama no está arrancado) (tras 3 intentos)";

describe.skipIf(!DB)("Ollama caído: aviso y reintento", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  let id = "";
  const queued = async () =>
    (
      await pool.query("SELECT count(*)::int AS n FROM outbox WHERE queue='editorial' AND payload->>'articleId'=$1", [
        id
      ])
    ).rows[0].n as number;

  beforeAll(async () => {
    await migrate(pool, migrations); // idempotente: solo aplica lo que falte
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ollama",
        OLLAMA_MODEL: "qwen3:8b"
      }),
      pool
    );
    id = (
      await receiveArticle(pool, {
        sourceId: "ollama-test",
        externalId: randomUUID(),
        url: "https://e.example/a",
        title: "Titular",
        content: "Texto. ".repeat(40)
      })
    ).id;
    await setArticleStatus(pool, id, "FAILED", DOWN);
  });
  afterAll(async () => {
    ollamaProbeDeps.fetch = undefined;
    if (id) {
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM audit_logs WHERE target=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });
  const get = (url: string) => app.inject({ method: "GET", url, headers: h });
  const retry = () => app.inject({ method: "POST", url: `/v1/admin/articles/${id}/retry`, headers: h, payload: {} });

  it("con llama-server (LLM_API=openai) el estado usa /v1/models y no exige que el nombre coincida", async () => {
    let asked = "";
    ollamaProbeDeps.fetch = (async (u: URL) => {
      asked = String(u);
      return new Response(JSON.stringify({ data: [{ id: "Qwen4-35B-A3B-UD-IQ4_XS" }] }));
    }) as unknown as typeof fetch;
    process.env.LLM_API = "openai";
    try {
      expect((await get("/v1/admin/ollama/status")).json()).toMatchObject({
        reachable: true,
        modelInstalled: true,
        models: ["Qwen4-35B-A3B-UD-IQ4_XS"]
      });
      expect(asked).toMatch(/\/v1\/models$/);
      ollamaProbeDeps.fetch = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
      expect((await get("/v1/admin/ollama/status")).json()).toMatchObject({ reachable: false, problem: "down" });
    } finally {
      delete process.env.LLM_API;
    }
  });

  it("el estado distingue apagado, modelo sin descargar y listo", async () => {
    ollamaProbeDeps.fetch = (async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    }) as unknown as typeof fetch;
    expect((await get("/v1/admin/ollama/status")).json()).toMatchObject({
      reachable: false,
      problem: "down",
      model: "qwen3:8b",
      host: "127.0.0.1:11434"
    });
    ollamaProbeDeps.fetch = (async () => json({ models: [{ name: "llama3:8b" }] })) as unknown as typeof fetch;
    expect((await get("/v1/admin/ollama/status")).json()).toMatchObject({
      reachable: true,
      modelInstalled: false,
      problem: "model_missing",
      models: ["llama3:8b"]
    });
    ollamaProbeDeps.fetch = (async () => json({ models: [{ name: "qwen3:8b" }] })) as unknown as typeof fetch;
    expect((await get("/v1/admin/ollama/status")).json()).toMatchObject({ reachable: true, modelInstalled: true });
    expect((await app.inject({ method: "GET", url: "/v1/admin/ollama/status" })).statusCode).toBe(401);
  });

  it("la noticia fallida indica el tipo de error para que el panel explique cómo arreglarlo", async () => {
    expect((await get(`/v1/articles/${id}`)).json()).toMatchObject({ status: "FAILED", errorKind: "OLLAMA_DOWN" });
  });

  it("las noticias que fallaron antes de publicar salen en «Publicaciones → Fallidas» (lista, calendario y contador)", async () => {
    const f = (await get("/v1/admin/failures")).json();
    const mine = f.items.find((x: { id: string }) => x.id === id);
    expect(mine).toMatchObject({ title: "Titular", errorKind: "OLLAMA_DOWN" });
    expect(mine.error).toContain("tras 3 intentos");
    expect(f.byDay.reduce((n: number, d: { n: number }) => n + d.n, 0)).toBeGreaterThanOrEqual(1);
    const q = (await get("/v1/admin/queue")).json();
    expect(q.publications.articlesFailed).toBeGreaterThanOrEqual(1);
    expect((await app.inject({ method: "GET", url: "/v1/admin/failures" })).statusCode).toBe(401);
  });

  it("reintentar con Ollama aún apagado NO gasta otro intento: 409 con el motivo", async () => {
    ollamaProbeDeps.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const r = await retry();
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ error: "ollama_unavailable", status: { reachable: false, problem: "down" } });
    expect((await get(`/v1/articles/${id}`)).json().status).toBe("FAILED");
    expect(await queued()).toBe(1); // solo el trabajo original
  });

  describe("indicador de estado de los modelos (panel)", () => {
    const models = () => get("/v1/admin/models/status");
    it("exige la clave de API y devuelve el estado del modelo de lenguaje y del de profundidad (solo el nombre del archivo, nunca la ruta)", async () => {
      expect((await app.inject({ method: "GET", url: "/v1/admin/models/status" })).statusCode).toBe(401);
      ollamaProbeDeps.fetch = (async () => json({ models: [{ name: "qwen3:8b" }] })) as unknown as typeof fetch;
      const j = (await models()).json();
      expect(j.llm).toMatchObject({
        reachable: true,
        modelInstalled: true,
        api: "ollama",
        hasKey: false,
        host: "127.0.0.1:11434"
      });
      expect(typeof j.llm.latencyMs).toBe("number");
      expect(j.depth.file).toMatch(/\.onnx$/);
      expect(j.depth.file).not.toMatch(/[\\/]/);
      expect(j.depth).toMatchObject({ enabled: false, installed: false });
      expect(Number.isNaN(Date.parse(j.checkedAt))).toBe(false);
    });
    it("un servidor que no responde figura como «down» con su motivo", async () => {
      ollamaProbeDeps.fetch = (async () => {
        throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
      }) as unknown as typeof fetch;
      expect((await models()).json().llm).toMatchObject({
        reachable: false,
        problem: "down",
        detail: expect.stringMatching(/rechazada/)
      });
    });
    it("Strata (LLM_API=openai) que rechaza la clave: problema «auth» con la ayuda de renovarla; se envía la clave y NUNCA se devuelve su valor", async () => {
      const secret = "sk-strata-clave-de-prueba-123";
      const a2 = buildServer(
        loadConfig({
          APP_ENV: "test",
          API_KEY: "k".repeat(32),
          DATABASE_URL: "x",
          REDIS_URL: "y",
          DATA_ROOT: "/tmp/cms-ollama",
          OLLAMA_MODEL: "qwen4",
          LLM_API_KEY: secret
        }),
        pool
      );
      let auth = "";
      ollamaProbeDeps.fetch = (async (_u: URL, init: RequestInit) => {
        auth = String((init.headers as Record<string, string>).authorization ?? "");
        return json({ error: { type: "authentication_error", message: "missing or wrong API key" } }, 401);
      }) as unknown as typeof fetch;
      process.env.LLM_API = "openai";
      try {
        const r = await a2.inject({ method: "GET", url: "/v1/admin/models/status", headers: h });
        const j = r.json();
        expect(auth).toBe(`Bearer ${secret}`);
        expect(j.llm).toMatchObject({ reachable: false, problem: "auth", api: "openai", hasKey: true });
        expect(j.llm.detail).toMatch(/start-system\.ps1/);
        expect(r.body).not.toContain(secret);
        // la ruta antigua del estado también lo distingue (el asistente de «Ollama no responde» lo usa)
        expect((await a2.inject({ method: "GET", url: "/v1/admin/ollama/status", headers: h })).json().problem).toBe(
          "auth"
        );
        // con la clave buena responde conectado
        ollamaProbeDeps.fetch = (async () => json({ data: [{ id: "qwen4-35b-a3b" }] })) as unknown as typeof fetch;
        expect(
          (await a2.inject({ method: "GET", url: "/v1/admin/models/status", headers: h })).json().llm
        ).toMatchObject({
          reachable: true,
          modelInstalled: true,
          models: ["qwen4-35b-a3b"]
        });
      } finally {
        delete process.env.LLM_API;
        await a2.close();
      }
    });
    it("un 403 de Ollama tras un proxy también se distingue de «caído»", async () => {
      ollamaProbeDeps.fetch = (async () => new Response("", { status: 403 })) as unknown as typeof fetch;
      expect((await models()).json().llm).toMatchObject({ reachable: false, problem: "auth" });
    });
  });

  it("con Ollama ya arrancado vuelve a poner la noticia en cola (queda auditado); no se puede repetir", async () => {
    ollamaProbeDeps.fetch = (async () => json({ models: [{ name: "qwen3:8b" }] })) as unknown as typeof fetch;
    const r = await retry();
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ status: "RECEIVED" });
    expect((await get(`/v1/articles/${id}`)).json()).toMatchObject({
      status: "RECEIVED",
      error: null,
      errorKind: null
    });
    expect(await queued()).toBe(2);
    expect(
      (await pool.query("SELECT 1 FROM audit_logs WHERE action='article.retry_editorial' AND target=$1", [id])).rowCount
    ).toBe(1);
    expect((await retry()).statusCode).toBe(409); // ya no está fallida
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/articles/no-es-un-id/retry", headers: h, payload: {} }))
        .statusCode
    ).toBe(400);
  });
});
