import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, receiveArticle, setArticleStatus } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Seguimiento de una publicación en UNA petición, con progreso. No hace DROP SCHEMA: usa una noticia propia y la borra al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe.skipIf(!DB)("seguimiento con progreso", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  let id = "";
  const follow = (i: string) => app.inject({ method: "GET", url: `/v1/admin/follow/${i}`, headers: h });
  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-follow"
      }),
      pool
    );
    id = (
      await receiveArticle(pool, {
        sourceId: "follow-test",
        externalId: randomUUID(),
        url: "https://e.example/f",
        title: "Seguimiento",
        content: "Texto. ".repeat(40)
      })
    ).id;
  });
  afterAll(async () => {
    await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
    await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
    await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    await app.close();
    await pool.end();
  });

  it("devuelve noticia, cola filtrada y progreso en una sola respuesta", async () => {
    const r = (await follow(id)).json();
    expect(r.fs).toMatchObject({ id, status: "RECEIVED", title: "Seguimiento", errorKind: null });
    expect(r.q.items).toEqual([]);
    expect(r.q.processing.map((x: { id: string }) => x.id)).toEqual([id]); // solo la que se sigue
    expect(r.progress).toMatchObject({ stage: "script", step: 1 });
    expect(r.progress.percent).toBeGreaterThanOrEqual(5);
    expect(r.progress.etaSec).toBeGreaterThanOrEqual(3);
  });

  it("si Ollama falla, el progreso lo dice y el error se clasifica", async () => {
    await setArticleStatus(
      pool,
      id,
      "FAILED",
      "No se pudo contactar con Ollama en 127.0.0.1:11434: x (tras 3 intentos)"
    );
    const r = (await follow(id)).json();
    expect(r.fs).toMatchObject({ status: "FAILED", errorKind: "OLLAMA_DOWN" });
    expect(r.progress).toMatchObject({ stage: "failed", percent: null });
  });

  it("el estado cambia la fecha (status_at) y con ello el tiempo transcurrido", async () => {
    await setArticleStatus(pool, id, "RENDERING");
    const r = (await follow(id)).json();
    expect(r.progress).toMatchObject({ stage: "render", step: 3 });
    expect(r.progress.elapsedSec).toBeLessThan(5);
  });

  it("id inválido 400, inexistente 404 y sin clave 401", async () => {
    expect((await follow("no-es-un-id")).statusCode).toBe(400);
    expect((await follow(randomUUID())).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/v1/admin/follow/${id}` })).statusCode).toBe(401);
  });
});
