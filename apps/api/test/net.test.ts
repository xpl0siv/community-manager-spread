import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import { _resetNet, noteNet } from "@cms/netwatch";
import { dossierDeps } from "../src/admin-dossier.js";
import { netProbeDeps } from "../src/admin-net.js";
import { buildServer } from "../src/server.js";

/** Detección de cortes y microcortes de conexión: estado, sondas y aviso al analizar un tema. No toca datos reales. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const netErr = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } });

describe.skipIf(!DB)("conexión: cortes y microcortes", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-net"
      }),
      pool
    );
  });
  afterAll(async () => {
    netProbeDeps.fetch = undefined;
    dossierDeps.deps = undefined;
    await app.close();
    await pool.end();
  });
  beforeEach(() => {
    _resetNet();
    dossierDeps.resetLimit?.();
  });
  const get = (url: string) => app.inject({ method: "GET", url, headers: h });

  it("sin clave no hay acceso; sin datos el estado es unknown", async () => {
    expect((await app.inject("/v1/admin/net/status")).statusCode).toBe(401);
    expect((await get("/v1/admin/net/status")).json().status.state).toBe("unknown");
  });
  it("la sonda comprueba cada servicio: un HTTP 429 es «hay conexión»; un fallo de red es un corte, con su tipo", async () => {
    netProbeDeps.fetch = (async (u: string | URL | Request) => {
      const url = String(u);
      if (url.includes("yahoo")) throw netErr("ENOTFOUND");
      return new Response("", { status: url.includes("bing") ? 429 : 200 });
    }) as typeof fetch;
    const j = (await get("/v1/admin/net/status?probe=1")).json();
    const by = Object.fromEntries(j.probe.map((p: { name: string }) => [p.name, p]));
    expect(by["Noticias (Bing)"]).toMatchObject({ ok: true, detail: "HTTP 429" });
    expect(by["Mercado (Yahoo Finance)"]).toMatchObject({ ok: false });
    expect(by["Mercado (Yahoo Finance)"].detail).toMatch(/ENOTFOUND/);
    expect(by["Referencia (Wikipedia)"].ok).toBe(true);
    expect(j.status.state).toBe("flaky"); // éxitos y un fallo: microcortes
    expect(j.status.kinds).toMatchObject({ dns: 1 });
  });
  it("al analizar un tema se informa de cuántas peticiones fallaron DURANTE el análisis (y de cuáles no)", async () => {
    noteNet("anterior.example", false, netErr("ECONNRESET")); // anterior: no cuenta
    dossierDeps.deps = {
      search: async () => {
        noteNet("www.bing.com", true);
        noteNet("www.bing.com", false, netErr("ECONNRESET"));
        return [
          {
            title: "El IBEX 35 sube",
            url: "https://e.example/n",
            source: "Diario",
            content: "El IBEX 35 sube con fuerza en la sesión."
          }
        ];
      },
      read: async (x) => x.content ?? "",
      series: async () => {
        noteNet("query1.finance.yahoo.com", false, netErr("ETIMEDOUT"));
        throw new Error("fetch failed");
      },
      now: () => new Date("2026-12-05T10:00:00Z")
    };
    const r = await app.inject({
      method: "POST",
      url: "/v1/admin/sources/dossier",
      headers: h,
      payload: { q: "ibex 35 hoy" }
    });
    const j = r.json();
    expect(j.net).toMatchObject({ ok: 1, failed: 2, flaky: true });
    expect(j.net.kinds).toMatchObject({ reset: 1, timeout: 1 });
    expect(j.canContinue).toBe(true); // el corte no bloquea: se puede recrear o continuar
    // una segunda pasada sin fallos no arrastra los de antes
    dossierDeps.deps = {
      ...dossierDeps.deps!,
      series: async () => Promise.reject(new Error("sin datos")),
      search: async () => []
    };
    dossierDeps.resetLimit?.();
    const j2 = (
      await app.inject({ method: "POST", url: "/v1/admin/sources/dossier", headers: h, payload: { q: "ibex 35 hoy" } })
    ).json();
    expect(j2.net.failed).toBe(0);
  });
});
