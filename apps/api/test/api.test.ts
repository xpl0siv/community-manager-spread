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
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("health es público y comprueba la BD", async () => {
    expect((await app.inject("/health")).statusCode).toBe(200);
  });
  it("exige API key", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/articles", payload: article })).statusCode).toBe(401);
  });
  it("rechaza campos extra", async () => {
    expect(
      (await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: { ...article, evil: 1 } }))
        .statusCode
    ).toBe(400);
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
    expect(
      (await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body })).statusCode
    ).toBe(409);
    await withTx(pool, (c) => c.query("UPDATE articles SET status='AWAITING_REVIEW' WHERE id=$1", [id]));
    await pool.query(
      "INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review) VALUES ($1,'m','{}',false)",
      [id]
    );
    const r = await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body });
    expect(r.json().status).toBe("APPROVED");
    expect((await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='render'")).rows[0].n).toBe(1);
    expect(
      (await app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body })).statusCode
    ).toBe(409);
  });
  it("ids no UUID se rechazan", async () => {
    expect((await app.inject({ url: "/v1/articles/not-a-uuid", headers: h })).statusCode).toBe(400);
  });
});

describe.skipIf(!DB)("feeds, suscripciones e ingesta (n8n)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const app = buildServer(loadConfig({ ...env, INGEST_MAX_PER_HOUR: "3" }), pool);
  beforeAll(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("el catálogo y los grupos exigen API key y se pueden filtrar", async () => {
    expect((await app.inject("/v1/feeds/catalog")).statusCode).toBe(401);
    const r = (await app.inject({ url: "/v1/feeds/catalog?group=Spain&limit=3", headers: h })).json();
    expect(r.total).toBeGreaterThan(5);
    expect(r.items).toHaveLength(3);
    expect(r.items[0]).toMatchObject({ subscribed: false });
    expect(JSON.stringify(r)).not.toContain("credentials");
    const g = (await app.inject({ url: "/v1/feeds/groups", headers: h })).json();
    expect(g.groups.some((x: { name: string; kind: string }) => x.name === "Spain" && x.kind === "country")).toBe(true);
  });
  it("las suscripciones se validan contra el catálogo, se guardan, se auditan y alimentan a n8n con URL https", async () => {
    const cat = (await app.inject({ url: "/v1/feeds/catalog?group=Spain&limit=2", headers: h })).json().items as {
      id: string;
    }[];
    expect(
      (await app.inject({ method: "PUT", url: "/v1/feeds/subscriptions", headers: h, payload: { ids: ["no-existe"] } }))
        .statusCode
    ).toBe(400);
    expect(
      (await app.inject({ method: "PUT", url: "/v1/feeds/subscriptions", headers: h, payload: { ids: "x" } }))
        .statusCode
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/v1/feeds/subscriptions",
          headers: h,
          payload: { ids: [cat[0]!.id], maxItems: 99 }
        })
      ).statusCode
    ).toBe(400);
    const ok = await app.inject({
      method: "PUT",
      url: "/v1/feeds/subscriptions",
      headers: h,
      payload: { ids: [cat[0]!.id, cat[1]!.id, cat[0]!.id], maxItems: 2 }
    });
    expect(ok.json()).toEqual({ saved: 2, maxItems: 2 });
    const s = (await app.inject({ url: "/v1/feeds/subscriptions", headers: h })).json();
    expect(s.maxItems).toBe(2);
    expect(s.items).toHaveLength(2);
    expect(s.items.every((x: { url: string }) => x.url.startsWith("https://"))).toBe(true);
    expect(
      (await app.inject({ url: "/v1/feeds/catalog?group=Spain&limit=2", headers: h })).json().items[0].subscribed
    ).toBe(true);
    expect(
      (await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='feeds.subscriptions_saved'")).rows[0].n
    ).toBe(1);
  });
  it("la ingesta convierte el HTML del feed en texto plano y se limita por hora (429)", async () => {
    const post = (n: number, extra: object = {}) =>
      app.inject({
        method: "POST",
        url: "/v1/articles",
        headers: h,
        payload: {
          sourceId: "feed-x",
          externalId: `g-${n}`,
          url: `https://e.com/${n}`,
          title: `T &amp; ${n}`,
          content: "<p>Primer párrafo con &eacute;xito.</p><script>alert(1)</script><p>Segundo p&aacute;rrafo.</p>",
          ...extra
        }
      });
    const a = await post(1);
    expect(a.statusCode).toBe(202);
    const row = (await pool.query("SELECT title, content FROM articles WHERE id=$1", [a.json().id])).rows[0];
    expect(row.title).toBe("T & 1");
    expect(row.content).toBe("Primer párrafo con éxito.\n\nSegundo párrafo.");
    expect(row.content).not.toMatch(/[<>]|alert/);
    expect((await post(2)).statusCode).toBe(202);
    expect((await post(3)).statusCode).toBe(202);
    const blocked = await post(4);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toBe("ingest_rate_limited");
    expect(blocked.headers["retry-after"]).toBe("600");
  });
});
