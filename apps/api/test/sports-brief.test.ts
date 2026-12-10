import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Noticia deportiva comentada desde datos. La fuente (ESPN) se SIMULA; filas propias, se borran al final. */
const m = vi.hoisted(() => ({ preview: vi.fn(), recap: vi.fn() }));
vi.mock("@cms/sports", async (orig) => ({
  ...(await orig<typeof import("@cms/sports")>()),
  resolvePreview: m.preview,
  resolveRecap: m.recap
}));

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const env = {
  APP_ENV: "test",
  API_KEY: "k".repeat(32),
  DATABASE_URL: "x",
  REDIS_URL: "y",
  DATA_ROOT: "/tmp/cms-sports-brief"
};
const pm = (home: string, away: string, a: number, d: number, b: number, main = false) => ({
  home,
  away,
  date: "2026-12-12",
  pHome: a,
  pDraw: d,
  pAway: b,
  xgHome: 1.8,
  xgAway: 1.1,
  main
});
const PREVIEW = {
  league: "La Liga",
  kind: "football",
  method: "Estimación propia",
  source: "ESPN",
  matches: [pm("Alfa", "Beta", 60, 22, 18), pm("Gama", "Delta", 34, 28, 38), pm("Épsilon", "Zeta", 45, 27, 28, true)]
};
const ev = (kind: string, who: string) => ({ minute: "10'", kind, team: "home", who });
const rm = (home: string, away: string, hs: number, as: number, events: unknown[] = []) => ({
  home,
  away,
  homeScore: hs,
  awayScore: as,
  date: "2026-12-06",
  events,
  main: false
});
const RECAP = {
  league: "La Liga",
  kind: "football",
  from: "2026-12-04",
  to: "2026-12-07",
  source: "ESPN",
  matches: [
    rm("A", "B", 4, 1, [ev("goal", "Ana"), ev("goal", "Ana")]),
    rm("C", "D", 1, 1),
    rm("E", "F", 0, 2, [ev("red", "Eva")]),
    rm("G", "H", 2, 2)
  ]
};

describe.skipIf(!DB)("noticia deportiva comentada (previa / resumen)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const ids: string[] = [];
  let app: ReturnType<typeof buildServer>;
  const post = (payload: unknown) =>
    app.inject({ method: "POST", url: "/v1/admin/sports/brief", headers: h, payload: payload as object });
  beforeAll(async () => {
    await migrate(pool, migrations);
  });
  beforeEach(() => {
    app = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m" }), pool);
    m.preview.mockResolvedValue(PREVIEW);
    m.recap.mockResolvedValue(RECAP);
  });
  afterEach(async () => {
    await app.close();
  });
  afterAll(async () => {
    for (const id of ids) {
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await pool.end();
  });

  it("valida la petición y exige clave", async () => {
    expect((await post({ kind: "otra", league: "La Liga" })).statusCode).toBe(400);
    expect((await post({ kind: "previa", league: "x" })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/v1/admin/sports/brief", payload: {} })).statusCode).toBe(401);
  });
  it("previa: devuelve la propuesta sin crear nada; cada cifra del guion sale de los datos", async () => {
    const r = await post({ kind: "previa", league: "La Liga" });
    expect(r.statusCode).toBe(200);
    const j = r.json();
    expect(j.script).toMatch(/estimación propia, que no son cuotas/);
    expect(j.script).toContain("Alfa");
    expect(j.script).toContain("60 %");
    // todos los porcentajes citados existen en los datos
    const given = new Set(PREVIEW.matches.flatMap((x) => [x.pHome, x.pDraw, x.pAway]));
    for (const n of j.script.match(/\d+(?= %)/g)) expect(given.has(Number(n))).toBe(true);
    expect(j.script).not.toMatch(/\bVAR\b|polémic/i); // no inventa polémicas
    expect(j.script).toMatch(/sin lesiones ni alineaciones/); // y avisa de lo que el modelo NO sabe
    expect(j.words).toBeGreaterThanOrEqual(12);
  });
  it("resumen: totales, mayor diferencia, goleador y rojas calculados de los datos", async () => {
    const j = (await post({ kind: "resumen", league: "La Liga" })).json();
    expect(j.script).toContain("4 partidos y 13 goles");
    expect(j.script).toMatch(/A, que ganó 4 a 1 a B/);
    expect(j.script).toMatch(/una tarjeta roja/);
    expect(j.script).toMatch(/Ana, con 2 goles/);
  });
  it("create: entra como guion literal (202) y repetirlo es duplicado", async () => {
    const a = await post({ kind: "previa", league: "La Liga", create: true, context: "none" });
    expect(a.statusCode).toBe(202);
    ids.push(a.json().id);
    const row = (await pool.query("SELECT title, content FROM articles WHERE id=$1", [a.json().id])).rows[0];
    expect(row.content).toMatch(/^GUION LITERAL/);
    expect(row.title).toMatch(/Previa de La Liga/);
    const b = await post({ kind: "previa", league: "La Liga", create: true, context: "none" });
    expect(b.statusCode).toBe(200);
    expect(b.json().status).toBe("duplicate");
  });
  it("sin datos fiables: 404 claro, nada inventado", async () => {
    m.preview.mockResolvedValue(undefined);
    const r = await post({ kind: "previa", league: "ACB" });
    expect(r.statusCode).toBe(404);
    expect(r.json().error).toBe("no_data");
  });
});
