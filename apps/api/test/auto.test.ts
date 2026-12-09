import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getSetting, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";
import { scriptIssues } from "../src/auto.js";

/** Automatización con n8n + Telegram: guion → vídeo, pendientes con URL firmada, decisiones. Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const ROOT = `/tmp/cms-auto-${Date.now()}`;

describe("revisión de guiones que llegan de n8n", () => {
  it("limpia lo típico de un LLM y separa errores (422) de avisos", () => {
    const r = scriptIssues(
      "**Guion:** ¿Sabías que el carril bici de Valencia mide ya 4,5 kilómetros? El pleno lo aprobó ayer. Las obras empiezan en septiembre y costarán 1,2 millones. Los comercios piden más carga y descarga. ¿Lo usarías?"
    );
    expect(r.script.startsWith("¿Sabías")).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(scriptIssues("Muy corto.").errors[0]).toMatch(/demasiado corto/);
    expect(scriptIssues(`${"Texto de prueba con palabras. ".repeat(8)} Compra ya estas acciones.`).errors).toContain(
      "recomienda comprar o vender"
    );
    expect(scriptIssues(`${"Texto de prueba con palabras. ".repeat(8)} Más en https://x.com`).errors[0]).toMatch(
      /enlaces/
    );
    expect(scriptIssues("Texto de prueba con palabras. ".repeat(8)).warnings[0]).toMatch(/pregunta/);
  });
});

describe.skipIf(!DB)("API de automatización (n8n + Telegram)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const created: string[] = [];
  const req = (method: "GET" | "POST", url: string, payload?: unknown, headers: Record<string, string> = h) =>
    app.inject({ method, url, headers, payload: payload as object });
  const SCRIPT =
    "¿Sabías que el carril bici de Valencia mide ya 4,5 kilómetros? El pleno lo aprobó ayer por mayoría. Las obras empiezan en septiembre y costarán 1,2 millones de euros. Los comercios piden más zonas de carga. ¿Lo usarías cada día?";
  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: ROOT }),
      pool
    );
  });
  afterAll(async () => {
    for (const id of created) {
      await pool.query("DELETE FROM system_settings WHERE key = ANY($1)", [
        [`auto:${id}`, `auto_approve_script:${id}`]
      ]);
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM scripts WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM editorial_reviews WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM audit_logs WHERE target=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });

  it("exige la clave de la API y da los prompts del guionista (las reglas viven en el proyecto)", async () => {
    expect((await req("GET", "/v1/auto/prompt", undefined, {})).statusCode).toBe(401);
    const p = (await req("GET", "/v1/auto/prompt?kind=news")).json();
    expect(p.system).toMatch(/nunca inventes datos/);
    expect((await req("GET", "/v1/auto/prompt?kind=x")).statusCode).toBe(400);
  });

  it("un guion con fallos graves vuelve con 422 y los motivos (para que n8n pida la corrección)", async () => {
    const r = await req("POST", "/v1/auto/videos", { script: "Corto." });
    expect(r.statusCode).toBe(422);
    expect(r.json().issues[0]).toMatch(/demasiado corto/);
  });

  it("crea el vídeo con el guion LITERAL, marca la aprobación automática del guion y lo sigue hasta Telegram", async () => {
    const r = await req("POST", "/v1/auto/videos", { script: SCRIPT, origin: "telegram", chat: "12345" });
    expect(r.statusCode).toBe(202);
    const id = r.json().id as string;
    created.push(id);
    const row = (await pool.query("SELECT content, title FROM articles WHERE id=$1", [id])).rows[0];
    expect(row.content.endsWith(SCRIPT)).toBe(true);
    expect(row.title).toBe("Sabías que el carril bici de Valencia mide ya 4,5 kilómetros?");
    expect(await getSetting(pool, `auto_approve_script:${id}`)).toBe(true);
    // simula el final del render: vídeo pendiente de revisión con su MP4
    await pool.query("UPDATE articles SET status='AWAITING_VIDEO_REVIEW' WHERE id=$1", [id]);
    await pool.query(
      "INSERT INTO scripts (article_id, body) VALUES ($1,$2) ON CONFLICT (article_id) DO UPDATE SET body=$2",
      [id, SCRIPT]
    );
    mkdirSync(path.join(ROOT, "renders"), { recursive: true });
    writeFileSync(path.join(ROOT, "renders", `${id}.mp4`), "x");
    const pend = (await req("GET", "/v1/auto/pending")).json().items.find((x: { id: string }) => x.id === id);
    expect(pend).toMatchObject({ state: "ready", chat: "12345", origin: "telegram", script: SCRIPT });
    expect(pend.video).toMatch(new RegExp(`^/media/${id}\\.mp4\\?exp=\\d+&sig=[0-9a-f]{64}$`));
    // la URL firmada sirve el vídeo sin la clave de la API
    expect((await app.inject({ method: "GET", url: pend.video })).statusCode).not.toBe(403);
    expect((await req("POST", `/v1/auto/videos/${id}/notified`)).json()).toEqual({ ok: true });
    expect((await req("GET", "/v1/auto/pending")).json().items.some((x: { id: string }) => x.id === id)).toBe(false);
    // estado y guion actual (para reescribirlo con lo que pide la persona)
    expect((await req("GET", `/v1/auto/videos/${id}`)).json()).toMatchObject({
      status: "AWAITING_VIDEO_REVIEW",
      script: SCRIPT
    });
    // «Descartar»
    expect((await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "discard" })).json()).toEqual({
      ok: true,
      decision: "discard"
    });
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [id])).rows[0].status).toBe("REJECTED");
    expect((await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "accept" })).statusCode).toBe(409);
    expect((await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "nope" })).statusCode).toBe(400);
    expect((await req("POST", "/v1/auto/videos/0000/decision", { decision: "accept" })).statusCode).toBe(400);
  });

  it("«cambiar» con un guion reescrito: se analiza de nuevo desde cero (nada del guion viejo queda) y vuelve a avisarse", async () => {
    const s1 = SCRIPT.replace("carril bici", "tranvía");
    const id = (await req("POST", "/v1/auto/videos", { script: s1, origin: "telegram", chat: "1" })).json()
      .id as string;
    created.push(id);
    await pool.query("UPDATE articles SET status='AWAITING_VIDEO_REVIEW' WHERE id=$1", [id]);
    await req("POST", `/v1/auto/videos/${id}/notified`);
    const s2 =
      "¿Sabías que el tranvía de Valencia sumará 3 líneas nuevas? El pleno lo aprobó ayer por mayoría. Las obras durarán dos años. Los vecinos piden más frecuencia. ¿Lo usarías cada día?";
    expect(
      (await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "regenerate", script: "Corto." })).statusCode
    ).toBe(422);
    const r = await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "regenerate", script: s2 });
    expect(r.json()).toMatchObject({ ok: true, decision: "regenerate" });
    const row = (await pool.query("SELECT status, content FROM articles WHERE id=$1", [id])).rows[0];
    expect(row.status).toBe("RECEIVED");
    expect(row.content.endsWith(s2)).toBe(true);
    const q = await pool.query("SELECT 1 FROM outbox WHERE queue='editorial' AND payload->>'articleId'=$1", [id]);
    expect(q.rowCount).toBeGreaterThan(0);
    expect(await getSetting(pool, `auto:${id}`)).toMatchObject({ notified: false, rounds: 1 });
    // ya en marcha: no se puede volver a cambiar hasta que haya vídeo
    expect(
      (await req("POST", `/v1/auto/videos/${id}/decision`, { decision: "regenerate", script: s2 })).statusCode
    ).toBe(409);
  });

  it("el mismo guion no crea dos vídeos", async () => {
    const r = await req("POST", "/v1/auto/videos", { script: SCRIPT });
    expect(r.json().status).toBe("duplicate");
  });
});
