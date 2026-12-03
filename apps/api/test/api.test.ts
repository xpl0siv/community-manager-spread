import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, withTx } from "@cms/database";
import { buildServer } from "../src/server.js";

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const env = { APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: "z" };
const article = { sourceId: "s", externalId: "1", url: "https://e.com/a", title: "T" };
const h = { "x-api-key": env.API_KEY };

describe("config", () => {
  it("rechaza API_KEY corta, usa review_all y trata vacíos como no definidos", () => {
    expect(() => loadConfig({ ...env, API_KEY: "short" })).toThrow();
    const c = loadConfig({ ...env, FFMPEG_PATH: "", EDITORIAL_MODE: "" });
    expect(c.EDITORIAL_MODE).toBe("review_all");
    expect(c.FFMPEG_PATH).toBe("ffmpeg");
  });
});

describe.skipIf(!DB)("api + postgres", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const app = buildServer(loadConfig(env), pool);
  beforeAll(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
  });
  afterAll(async () => { await app.close(); await pool.end(); });

  it("health es público y comprueba la BD", async () => {
    expect((await app.inject("/health")).statusCode).toBe(200);
  });
  it("exige API key", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/articles", payload: article })).statusCode).toBe(401);
  });
  it("rechaza campos extra", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: { ...article, evil: 1 } })).statusCode).toBe(400);
  });
  it("persiste, es idempotente y encola exactamente una vez en el outbox", async () => {
    const a = await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: article });
    const b = await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: article });
    expect(a.statusCode).toBe(202);
    expect(b.statusCode).toBe(200);
    expect(b.json().status).toBe("duplicate");
    expect(b.json().id).toBe(a.json().id);
    expect((await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='editorial'")).rows[0].n).toBe(1);
    expect((await app.inject({ url: `/v1/articles/${a.json().id}`, headers: h })).json().status).toBe("RECEIVED");
  });
  it("decisión: solo desde AWAITING_REVIEW", async () => {
    const id = (await pool.query("SELECT id FROM articles LIMIT 1")).rows[0].id;
    const body = { decision: "approve", decidedBy: "tester" };
    expect((await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body })).statusCode).toBe(409);
    await withTx(pool, (c) => c.query("UPDATE articles SET status='AWAITING_REVIEW' WHERE id=$1", [id]));
    await pool.query("INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review) VALUES ($1,'m','{}',false)", [id]);
    const r = await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body });
    expect(r.json().status).toBe("APPROVED");
    expect((await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='render'")).rows[0].n).toBe(1);
    expect((await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body })).statusCode).toBe(409);
  });
  it("ids no UUID se rechazan", async () => {
    expect((await app.inject({ url: "/v1/articles/not-a-uuid", headers: h })).statusCode).toBe(400);
  });
});
