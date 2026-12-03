import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { buildServer } from "../src/server.js";

const env = { APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: "z" };
const article = { sourceId: "s", externalId: "1", url: "https://e.com/a", title: "T" };

describe("config", () => {
  it("rechaza API_KEY corta y usa review_all por defecto", () => {
    expect(() => loadConfig({ ...env, API_KEY: "short" })).toThrow();
    expect(loadConfig(env).EDITORIAL_MODE).toBe("review_all");
  });
});

describe("api", () => {
  const app = buildServer(loadConfig(env));
  it("health es público", async () => {
    expect((await app.inject("/health")).statusCode).toBe(200);
  });
  it("exige API key", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/articles", payload: article });
    expect(r.statusCode).toBe(401);
  });
  it("acepta artículo válido y rechaza campos extra", async () => {
    const h = { "x-api-key": env.API_KEY };
    expect((await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: article })).statusCode).toBe(202);
    expect((await app.inject({ method: "POST", url: "/v1/articles", headers: h, payload: { ...article, evil: 1 } })).statusCode).toBe(400);
  });
});
