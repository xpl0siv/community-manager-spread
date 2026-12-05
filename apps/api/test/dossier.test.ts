import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getSetting, migrate } from "@cms/database";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import { _dossierCache, dossierDeps } from "../src/admin-dossier.js";
import { buildServer } from "../src/server.js";

/** Tema → dossier verificado → artículo. Búsqueda, lectura y series SIMULADAS. Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

const ins = INSTRUMENTS.find((x) => x.id === "NVDA")!;
const dates: string[] = [];
const closes: number[] = [];
for (let t = Date.parse("2026-01-05"); t <= Date.parse("2026-12-04"); t += 86400000) {
  const d = new Date(t);
  if ([0, 6].includes(d.getUTCDay())) continue;
  const iso = d.toISOString().slice(0, 10);
  const prev = closes[closes.length - 1] ?? 30;
  closes.push(iso === "2026-07-14" ? 45.3 : iso > "2026-07-14" ? prev * 0.999 : 30);
  dates.push(iso);
}
const serie: SeriesFull = {
  id: "NVDA",
  ticker: "NVDA",
  name: ins.name,
  kind: ins.kind,
  currency: "USD",
  mark: ins.mark,
  source: "Twelve Data",
  dates,
  closes,
  asOf: dates.at(-1)!
};
const TEXT =
  "El 14 de julio, NVIDIA se disparó un 51 % en bolsa tras anunciarse un acuerdo con el Pentágono. Los analistas hablan de un hito. El mercado reaccionó con euforia.";

describe.skipIf(!DB)("tema → dossier", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const ids: string[] = [];
  const post = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-dossier"
      }),
      pool
    );
    dossierDeps.deps = {
      search: async () => [
        {
          title: "NVIDIA se dispara tras el acuerdo con el Pentágono",
          url: "https://e.example/dossier-a",
          source: "Ejemplo",
          published: "Tue, 14 Jul 2026 21:00:00 GMT"
        }
      ],
      read: async () => TEXT,
      series: async (i) => {
        if (i.id !== "NVDA") throw new Error("sin datos de prueba");
        return serie;
      },
      now: () => new Date("2026-12-05T10:00:00Z")
    };
  });
  afterAll(async () => {
    dossierDeps.deps = undefined;
    for (const id of ids) {
      await pool.query("DELETE FROM system_settings WHERE key=$1", [`dossier:${id}`]);
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });

  it("propone un dossier con los hechos verificados contra la serie y avisos, sin crear nada todavía", async () => {
    const r = await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono" });
    expect(r.statusCode).toBe(200);
    const j = r.json();
    expect(j.ready).toBe(true);
    expect(j.token).toMatch(/^[0-9a-f]{32}$/);
    expect(j.dossier.tickers[0]).toMatchObject({ ticker: "NVDA", source: "Twelve Data" });
    expect(j.dossier.tickers[0].events[0]).toMatchObject({ date: "2026-07-14", verified: true });
    expect(j.dossier.hook.value).toBe("+51 %");
    expect(j.dossier.sources).toHaveLength(1);
  });

  it("crear: el artículo lleva los hechos como texto base del guion y el dossier se guarda aparte; repetir no duplica", async () => {
    const t = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono" })).json().token as string;
    const r = await post("/v1/admin/sources/dossier/create", { token: t });
    expect(r.statusCode).toBe(202);
    const id = r.json().id as string;
    ids.push(id);
    const art = (await pool.query("SELECT url, title, content FROM articles WHERE id=$1", [id])).rows[0];
    expect(art.url).toMatch(/^https:\/\/dossier\.local\//);
    expect(art.title).toBe("Nvidia y el Pentágono");
    expect(art.content).toContain("Según Ejemplo:");
    expect(art.content).toContain("+51 %");
    const saved = await getSetting<{ tickers: { ticker: string }[] }>(pool, `dossier:${id}`);
    expect(saved?.tickers[0]?.ticker).toBe("NVDA");
    const t2 = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono" })).json().token as string;
    const r2 = await post("/v1/admin/sources/dossier/create", { token: t2 });
    expect(r2.statusCode).toBe(200);
    expect(r2.json()).toMatchObject({ status: "duplicate", id });
  });

  it("valida: tema corto, token caducado o inventado, dossier sin hechos y sin clave de la API", async () => {
    expect((await post("/v1/admin/sources/dossier", { q: "ab" })).statusCode).toBe(400);
    expect((await post("/v1/admin/sources/dossier/create", { token: "0".repeat(32) })).statusCode).toBe(410);
    expect((await post("/v1/admin/sources/dossier/create", { token: "no-es-un-token" })).statusCode).toBe(410);
    dossierDeps.deps = {
      ...dossierDeps.deps!,
      series: async () => {
        throw new Error("límite de la API");
      }
    };
    const j = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono" })).json();
    expect(j.ready).toBe(false);
    expect(j.dossier.warnings.join(" ")).toMatch(/Sin serie de NVDA: límite de la API/);
    const bad = await post("/v1/admin/sources/dossier/create", { token: j.token });
    expect(bad.statusCode).toBe(422);
    expect(_dossierCache.size).toBeGreaterThan(0);
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/sources/dossier", payload: { q: "Nvidia y el Pentágono" } }))
        .statusCode
    ).toBe(401);
  });
});
