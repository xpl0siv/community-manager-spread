import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getSetting, migrate } from "@cms/database";
import { buildServer } from "../src/server.js";
import { cleanEngine, scriptIssues } from "../src/auto.js";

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

  it("motor por vídeo: solo nativo o hyperframes; se guarda al crear y al regenerar; /engines dice qué hay", async () => {
    expect(["native", "hyperframes", "chrome", undefined, 3].map(cleanEngine)).toEqual([
      "native",
      "hyperframes",
      undefined,
      undefined,
      undefined
    ]);
    const eng = (await req("GET", "/v1/auto/engines")).json();
    expect(eng).toMatchObject({ native: true });
    expect(typeof eng.hyperframes).toBe("boolean");
    const sc = `${SCRIPT} Motor elegido ${Date.now()}.`;
    const r = await req("POST", "/v1/auto/videos", { script: sc, engine: "hyperframes" });
    expect(r.statusCode).toBe(202);
    const id = r.json().id as string;
    created.push(id);
    expect(await getSetting(pool, `engine:${id}`)).toMatchObject({ engine: "hyperframes" });
    // sin fotos de fondo por defecto (el flujo automático no usa Pixabay); `images: true` las activa
    expect(await getSetting(pool, `article_visuals:${id}`)).toMatchObject({ images: false });
    // el mismo guion con OTRO motor es otro vídeo (antes salía «duplicado» y la elección se perdía)
    const again = await req("POST", "/v1/auto/videos", { script: sc, engine: "native", images: true });
    expect(again.statusCode).toBe(202);
    expect(again.json().id).not.toBe(id);
    created.push(again.json().id);
    expect(await getSetting(pool, `article_visuals:${again.json().id}`)).toMatchObject({ images: true });
    const bad = (await req("POST", "/v1/auto/videos", { script: `${sc} otro`, engine: "rm -rf" })).json().id as string;
    created.push(bad);
    expect(await getSetting(pool, `engine:${bad}`)).toBeUndefined();
    // regenerar con otro motor
    await pool.query("UPDATE articles SET status='AWAITING_VIDEO_REVIEW' WHERE id=$1", [id]);
    const g = await req("POST", `/v1/auto/videos/${id}/decision`, {
      decision: "regenerate",
      engine: "native",
      script: `${sc} Con otro motor y guion nuevo.`
    });
    expect(g.statusCode).toBe(200);
    expect(await getSetting(pool, `engine:${id}`)).toMatchObject({ engine: "native" });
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
    // sin análisis editorial: el texto para publicar es el título (nunca vacío) y ≤ 100 caracteres
    expect(pend.social).toBe(row.title);
    // con análisis: descripción + hashtags del análisis, ≤ 100 en total (límite del título de YouTube)
    await pool.query(
      "INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review) VALUES ($1, 'test', $2, false)",
      [
        id,
        JSON.stringify({
          description:
            "El carril bici de Valencia ya mide 4,5 kilómetros tras la última ampliación aprobada por el pleno. ".repeat(
              3
            ),
          hashtags: ["Valencia", "carril bici", "movilidad", "valencia"]
        })
      ]
    );
    const pend2 = (await req("GET", "/v1/auto/pending")).json().items.find((x: { id: string }) => x.id === id);
    expect([...pend2.social].length).toBeLessThanOrEqual(100);
    expect(pend2.social).toMatch(/^El carril bici de Valencia ya mide 4,5 kilómetros/);
    expect(pend2.social.split("\n")[1]).toBe("#Valencia #carrilbici #movilidad"); // sin repetir (mayúsculas aparte)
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

  it("/stop: con la parada activa no se crean ni regeneran vídeos (423) y se puede reanudar; exige la clave", async () => {
    expect((await req("GET", "/v1/auto/halt", undefined, {})).statusCode).toBe(401);
    expect((await req("GET", "/v1/auto/halt")).json()).toEqual({ halted: false });
    expect((await req("POST", "/v1/auto/halt", { halted: "si" })).statusCode).toBe(400);
    try {
      expect((await req("POST", "/v1/auto/halt", { halted: true })).json()).toEqual({ halted: true });
      expect((await req("GET", "/v1/auto/halt")).json()).toEqual({ halted: true });
      const blocked = await req("POST", "/v1/auto/videos", {
        script: `${SCRIPT} Un detalle distinto para que no sea un duplicado del vídeo anterior de la prueba.`
      });
      expect(blocked.statusCode).toBe(423);
      expect(blocked.json().error).toBe("halted");
      const rows = await pool.query("SELECT 1 FROM articles WHERE title LIKE '%detalle distinto%'");
      expect(rows.rows).toHaveLength(0);
      expect(
        (
          await req("POST", `/v1/auto/videos/${created[0] ?? "0f8b4c2e-1d3a-4b5c-8d9e-0a1b2c3d4e5f"}/decision`, {
            decision: "regenerate"
          })
        ).statusCode
      ).not.toBe(200);
    } finally {
      expect((await req("POST", "/v1/auto/halt", { halted: false })).json()).toEqual({ halted: false });
    }
    await pool.query("DELETE FROM system_settings WHERE key='n8n_halt'");
  });

  it("POST /v1/auto/revise: valida el cuerpo, respeta /stop y habla con el LLM que indique n8n", async () => {
    expect((await req("POST", "/v1/auto/revise", { script: "corto" })).statusCode).toBe(400);
    expect(
      (await req("POST", "/v1/auto/revise", { script: "x".repeat(30), change: "a", llm: { baseUrl: "ftp://x" } }))
        .statusCode
    ).toBe(400);
    // LLM inalcanzable: error claro, no un 500
    const r = await req("POST", "/v1/auto/revise", {
      script: "x ".repeat(40),
      change: "más corto",
      llm: { baseUrl: "http://127.0.0.1:9", model: "m" }
    });
    expect(r.statusCode).toBe(502);
    expect(r.json().error).toBe("llm_unavailable");
    await req("POST", "/v1/auto/halt", { halted: true });
    try {
      expect((await req("POST", "/v1/auto/revise", { script: "x ".repeat(40), change: "a" })).statusCode).toBe(423);
    } finally {
      await req("POST", "/v1/auto/halt", { halted: false });
    }
    await pool.query("DELETE FROM system_settings WHERE key='n8n_halt'");
  });

  it("el prompt de la idea obliga a escribir siempre el guion, aunque la idea sea vaga", async () => {
    const p = (await req("GET", "/v1/auto/prompt?kind=idea")).json();
    expect(p.system).toMatch(/Escribe SIEMPRE el guion/);
    expect(p.system).toMatch(/El TEMA es la idea/);
    const rw = (await req("GET", "/v1/auto/prompt?kind=rewrite")).json();
    expect(rw.system).toMatch(/IDEA ORIGINAL/);
    expect(rw.system).toMatch(/UNA sola versión/);
    expect(rw.system).toMatch(/NO las inventes/);
    expect(rw.system).toMatch(/entre 60 y 252 palabras/);
  });

  it("el mismo guion no crea dos vídeos", async () => {
    const r = await req("POST", "/v1/auto/videos", { script: SCRIPT });
    expect(r.json().status).toBe("duplicate");
  });
  it("borradores por mensaje de Telegram: cada guion se guarda con «chat:mensaje» y se lee de vuelta", async () => {
    const key = "-100123:987654";
    const put = (k: string, payload: unknown) =>
      app.inject({ method: "PUT", url: `/v1/auto/drafts/${k}`, headers: h, payload: payload as object });
    expect((await put("mal", { script: "x" })).statusCode).toBe(400);
    expect((await put(key, { script: " " })).statusCode).toBe(400);
    expect((await put(key, { script: "Guion A.", title: "Título A", topic: "tema A" })).statusCode).toBe(200);
    expect((await put("-100123:987655", { script: "Guion B." })).statusCode).toBe(200);
    expect((await req("GET", `/v1/auto/drafts/${key}`)).json()).toMatchObject({
      found: true,
      script: "Guion A.",
      title: "Título A",
      topic: "tema A"
    });
    expect((await req("GET", "/v1/auto/drafts/-100123:987655")).json()).toMatchObject({
      found: true,
      script: "Guion B."
    });
    expect((await req("GET", "/v1/auto/drafts/-100123:1")).json()).toEqual({ found: false });
    expect((await req("GET", `/v1/auto/drafts/${key}`, undefined, {})).statusCode).toBe(401);
    await pool.query("DELETE FROM system_settings WHERE key LIKE 'draft:-100123:%'");
  });
  it("POST /v1/auto/seen es atómico: solo la primera ejecución ve un mensaje como nuevo; sin clave (tareas) siempre pasa", async () => {
    const k = `m:777:${Date.now()}|3`;
    const post = (key: unknown) => req("POST", "/v1/auto/seen", { key });
    const [a, b] = await Promise.all([post(k), post(k)]);
    expect([a.json().fresh, b.json().fresh].sort()).toEqual([false, true]);
    expect((await post(k)).json().fresh).toBe(false);
    expect((await post(null)).json().fresh).toBe(true);
    expect((await post("clave con espacios ñ")).statusCode).toBe(400);
    await pool.query("DELETE FROM system_settings WHERE key LIKE 'seen:m:777:%'");
  });
});
