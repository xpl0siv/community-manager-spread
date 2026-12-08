import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate } from "@cms/database";
import { _topicCache } from "../src/admin-topic.js";
import { buildServer } from "../src/server.js";

/** «Tema verificado» y «guion de producto» (rutas del panel). Búsqueda, lectura y modelo SIMULADOS; filas propias, se borran al final. */
const m = vi.hoisted(() => ({
  plan: vi.fn(),
  verify: vi.fn(),
  product: vi.fn(),
  research: vi.fn(),
  article: vi.fn(),
  wiki: vi.fn()
}));
vi.mock("@cms/ai", async (orig) => ({
  ...(await orig<typeof import("@cms/ai")>()),
  planTopicResearch: m.plan,
  verifyTopic: m.verify,
  generateProductScript: m.product
}));
vi.mock("@cms/media-search", async (orig) => ({
  ...(await orig<typeof import("@cms/media-search")>()),
  searchNews: vi.fn(),
  researchNews: m.research,
  articleFromHit: m.article,
  searchWiki: m.wiki
}));

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const env = {
  APP_ENV: "test",
  API_KEY: "k".repeat(32),
  DATABASE_URL: "x",
  REDIS_URL: "y",
  DATA_ROOT: "/tmp/cms-topic"
};
const RUN = `${Date.now()}`;

const hit = (n: number) => ({
  title: `Noticia ${n}`,
  url: `https://m${n}.example/${RUN}`,
  source: `Medio ${n}`,
  published: "Sat, 05 Dec 2026 10:00:00 GMT",
  summary: `Resumen ${n}`
});
const VERIF = {
  claims: [
    { statement: "El paro bajó un 11,9 % en el año", status: "corroborated", sources: [1, 2], date: "2026-12" },
    { statement: "El paro juvenil sigue en el 25 %", status: "unverified", sources: [1] },
    { statement: "El gasto público subió, o bajó, según la fuente", status: "contradicted", sources: [1, 2] }
  ],
  report: "El paro bajó según dos medios. ".repeat(6),
  guion: "El paro cayó un 11,9 % según dos medios independientes. ".repeat(3)
};

describe.skipIf(!DB)("tema verificado (modo «tema» del panel)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const ids: string[] = [];
  let app: ReturnType<typeof buildServer>;
  const post = (url: string, payload: unknown, a = app) =>
    a.inject({ method: "POST", url, headers: h, payload: payload as object });

  beforeAll(async () => {
    await migrate(pool, migrations);
  });
  // servidor nuevo por prueba: el límite de 6/min cuenta todas las llamadas (también las inválidas)
  beforeEach(() => {
    app = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m" }), pool);
  });
  afterEach(async () => {
    await app.close();
  });
  const setup = (opts: { hits?: number; wiki?: boolean; verify?: unknown } = {}) => {
    m.plan.mockResolvedValue({ plan: { title: "Paro en España", queries: ["paro España 2026", "datos del INE"] } });
    m.research.mockResolvedValue({
      hits: Array.from({ length: opts.hits ?? 2 }, (_x, k) => hit(k + 1)),
      searched: ["paro España 2026"]
    });
    m.article.mockImplementation(async (x: { title: string }) => ({ content: `Texto leído de ${x.title}` }));
    m.wiki.mockResolvedValue(
      opts.wiki === false
        ? []
        : [{ title: "Paro", url: `https://es.wikipedia.org/wiki/Paro?${RUN}`, source: "Wikipedia", published: "" }]
    );
    m.verify.mockResolvedValue(opts.verify ?? { verification: VERIF });
  };
  afterAll(async () => {
    for (const id of ids) {
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    _topicCache.clear();
    await pool.end();
  });

  it("valida la petición: tema demasiado corto → 400; sin OLLAMA_MODEL → 409", async () => {
    expect((await post("/v1/admin/topic/verify", { q: "ab" })).statusCode).toBe(400);
    expect((await post("/v1/admin/topic/verify", {})).statusCode).toBe(400);
    const noModel = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "" }), pool);
    const r = await post("/v1/admin/topic/verify", { q: "paro en España" }, noModel);
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe("OLLAMA_NOT_CONFIGURED");
    await noModel.close();
  });

  it("exige la clave de API", async () => {
    setup();
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/topic/verify", payload: { q: "paro en España" } })).statusCode
    ).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/admin/topic/create", payload: {} })).statusCode).toBe(401);
  });

  it("propone el informe cotejado SIN crear nada: afirmaciones, fuentes (Wikipedia marcada), plan del modelo y token", async () => {
    setup();
    const before = (await pool.query("SELECT count(*)::int n FROM articles")).rows[0].n;
    const r = await post("/v1/admin/topic/verify", { q: `paro en España ${RUN}` });
    expect(r.statusCode).toBe(200);
    const j = r.json();
    expect(j.token).toMatch(/^[0-9a-f]{32}$/);
    expect(j.verification.claims.map((c: { status: string }) => c.status)).toEqual([
      "corroborated",
      "unverified",
      "contradicted"
    ]);
    expect(j.sources.map((s: { wiki: boolean }) => s.wiki)).toEqual([false, false, true]);
    expect(j.plan.model).toMatchObject({ used: true, queries: ["paro España 2026", "datos del INE"] });
    expect(j.net).toBeDefined();
    expect((await pool.query("SELECT count(*)::int n FROM articles")).rows[0].n).toBe(before);
    // la búsqueda usó las consultas del modelo
    expect(m.research.mock.calls.at(-1)![2]).toMatchObject({ queries: ["paro España 2026", "datos del INE"] });
  });

  it("si el modelo no planifica se sigue con las reglas de siempre y se explica por qué", async () => {
    setup();
    m.plan.mockResolvedValue({ error: "modelo apagado" });
    const j = (await post("/v1/admin/topic/verify", { q: `sin plan ${RUN}` })).json();
    expect(j.plan.model).toMatchObject({ used: false, reason: "modelo apagado" });
    expect(j.sources.length).toBeGreaterThan(0);
  });

  it("errores claros: el modelo no verifica → 502; sin noticias ni Wikipedia → 422 nothing_to_use", async () => {
    setup({ verify: { error: "verificación no válida (report)" } });
    const a = await post("/v1/admin/topic/verify", { q: `falla ${RUN}` });
    expect(a.statusCode).toBe(502);
    expect(a.json().message).toMatch(/verificación no válida/);
    setup({ hits: 0, wiki: false });
    const b = await post("/v1/admin/topic/verify", { q: `vacío ${RUN}` });
    expect(b.statusCode).toBe(422);
    expect(b.json().error).toBe("nothing_to_use");
  });

  it("limita a 6 verificaciones por minuto (cada una es una llamada al modelo)", async () => {
    setup();
    const a2 = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m" }), pool);
    const codes: number[] = [];
    for (let k = 0; k < 7; k++)
      codes.push((await post("/v1/admin/topic/verify", { q: `límite ${k} ${RUN}` }, a2)).statusCode);
    expect(codes.slice(0, 6).every((c) => c === 200)).toBe(true);
    expect(codes[6]).toBe(429);
    await a2.close();
  });

  it("crea el artículo con el informe verificado: certeza solo de lo corroborado, el resto atribuido; Wikipedia no entra en el contexto", async () => {
    setup();
    const q = `crear informe ${RUN}`;
    const v = (await post("/v1/admin/topic/verify", { q })).json();
    const r = await post("/v1/admin/topic/create", { token: v.token, context: "none" });
    expect(r.statusCode).toBe(202);
    expect(r.json().status).toBe("accepted");
    ids.push(r.json().id);
    const row = (await pool.query("SELECT title, content, language, url FROM articles WHERE id=$1", [r.json().id]))
      .rows[0];
    const c: string = row.content;
    expect(row.url).toMatch(/^https:\/\/topic\.local\//);
    expect(c).toMatch(/^INFORME VERIFICADO/);
    expect(c).toMatch(/HECHOS CORROBORADOS[\s\S]*El paro bajó un 11,9 % en el año \(Medio 1, Medio 2\)/);
    expect(c).toMatch(/HECHOS DE UNA SOLA FUENTE[\s\S]*según …[\s\S]*25 %/);
    expect(c).toMatch(/PUNTOS CONTRADICHOS/);
    expect(c).toMatch(/CONTEXTO DE LAS NOTICIAS \(solo para entender el porqué; NO uses cifras ni fechas/);
    expect(c).toContain("Texto leído de Noticia 1");
    // la fuente de Wikipedia se lista como fuente pero su texto no se usa como contexto
    expect(c).toMatch(/FUENTES:[\s\S]*wikipedia/);
    expect(c).not.toContain("Texto leído de Paro");
    // el mismo tema, el mismo informe → duplicado, no un segundo artículo
    const again = await post("/v1/admin/topic/create", { token: v.token });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ status: "duplicate", id: r.json().id });
  });

  it("propuesta caducada: sin tema → 410; con tema se rehace sola y lo avisa", async () => {
    setup();
    expect((await post("/v1/admin/topic/create", { token: "0".repeat(32) })).statusCode).toBe(410);
    expect((await post("/v1/admin/topic/create", { token: "no-es-un-token" })).statusCode).toBe(410);
    const r = await post("/v1/admin/topic/create", { token: "0".repeat(32), q: `caducada ${RUN}` });
    expect(r.statusCode).toBe(202);
    ids.push(r.json().id);
    expect(r.json().notes.join(" ")).toMatch(/caducado/);
  });
});

describe.skipIf(!DB)("modo «guion de producto» (solo texto, sin crear nada)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const body = {
    product: "Botella térmica de acero",
    audience: "runners",
    transformation: "agua fría 12 h",
    goal: "Reels orgánico",
    seconds: 30,
    cast: "una persona",
    tone: "cercano"
  };
  const post = (payload: unknown, a = app) =>
    a.inject({ method: "POST", url: "/v1/admin/product-script", headers: h, payload: payload as object });
  beforeAll(async () => {
    await migrate(pool, migrations);
  });
  beforeEach(() => {
    app = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m", CONTENT_LANGUAGE: "ca" }), pool);
  });
  afterEach(async () => {
    await app.close();
  });
  afterAll(async () => {
    await pool.end();
  });

  it("exige la clave de API y valida el cuerpo (producto corto, duración fuera de rango, idioma no ISO)", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/admin/product-script", payload: body })).statusCode).toBe(401);
    for (const bad of [
      { ...body, product: "ab" },
      { ...body, seconds: 5 },
      { ...body, seconds: 120 },
      { ...body, language: "español" },
      { ...body, extra: 1 },
      {}
    ]) {
      const r = await post(bad);
      if (!("extra" in bad)) expect(r.statusCode).toBe(400);
    }
    expect((await post({ ...body, seconds: 5 })).json().error).toBe("invalid_body");
  });

  it("genera el documento con el modelo configurado y el idioma del canal por defecto", async () => {
    m.product.mockResolvedValue({ script: "## Escena 1\nGancho", stats: { evalCount: 10 } });
    const n = (await pool.query("SELECT count(*)::int n FROM articles")).rows[0].n;
    const r = await post(body);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ script: "## Escena 1\nGancho", model: "m" });
    expect(m.product.mock.calls.at(-1)![0]).toMatchObject({ language: "ca", seconds: 30 });
    expect(m.product.mock.calls.at(-1)![1]).toMatchObject({ model: "m" });
    expect((await pool.query("SELECT count(*)::int n FROM articles")).rows[0].n).toBe(n); // solo texto: no crea nada
    expect((await post({ ...body, language: "en" })).statusCode).toBe(200);
    expect(m.product.mock.calls.at(-1)![0].language).toBe("en");
  });

  it("traduce los fallos: sin modelo → 409, modelo caído → 502 con su tipo", async () => {
    const { AiError } = await import("@cms/ai");
    m.product.mockRejectedValueOnce(new AiError("OLLAMA_MODEL no está configurado", false, "OLLAMA_NOT_CONFIGURED"));
    const a = await post(body);
    expect(a.statusCode).toBe(409);
    m.product.mockRejectedValueOnce(
      new AiError("No se pudo contactar con Ollama en http://127.0.0.1:11434: conexión rechazada", true)
    );
    const b = await post(body);
    expect(b.statusCode).toBe(502);
    expect(b.json().kind).toBe("OLLAMA_DOWN");
  });

  it("limita a 6 generaciones por minuto", async () => {
    m.product.mockResolvedValue({ script: "ok" });
    const a2 = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m" }), pool);
    const codes: number[] = [];
    for (let k = 0; k < 7; k++) codes.push((await post(body, a2)).statusCode);
    expect(codes.slice(0, 6).every((c) => c === 200)).toBe(true);
    expect(codes[6]).toBe(429);
    await a2.close();
  });
});

describe.skipIf(!DB)("tutorial de conceptos de bolsa (tema libre sin contraste)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const ids: string[] = [];
  let app: ReturnType<typeof buildServer>;
  const post = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });
  beforeAll(async () => {
    await migrate(pool, migrations);
  });
  beforeEach(() => {
    app = buildServer(loadConfig({ ...env, OLLAMA_MODEL: "m" }), pool);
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

  it("el catálogo agrupa por familia, con nivel y definición, y pide la clave de API", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/topic/concepts" })).statusCode).toBe(401);
    const r = await app.inject({ method: "GET", url: "/v1/admin/topic/concepts", headers: h });
    expect(r.statusCode).toBe(200);
    const j = r.json();
    expect(j.max).toBe(3);
    const all = j.families.flatMap((f: { items: { id: string }[] }) => f.items.map((i) => i.id));
    expect(all).toEqual(expect.arrayContaining(["macd", "support", "head_shoulders", "bollinger", "rsi", "stop_loss"]));
    expect(
      j.families.find((f: { id: string }) => f.id === "osciladores").items.map((i: { id: string }) => i.id)
    ).toEqual(expect.arrayContaining(["macd", "rsi", "stochastic"]));
  });

  it("valida: sin conceptos o con ids desconocidos → 400; más de 4 → 400", async () => {
    expect((await post("/v1/admin/topic/tutorial", {})).statusCode).toBe(400);
    expect((await post("/v1/admin/topic/tutorial", { concepts: ["nope"] })).json().error).toBe("no_concepts");
    const five = ["macd", "rsi", "support", "doji", "gap"];
    expect((await post("/v1/admin/topic/tutorial", { concepts: five })).json().error).toBe("too_many_concepts");
  });

  it("crea el artículo SIN buscar ni cotejar: definiciones, ids, reglas y título «Qué es …»; se pueden repetir los mismos conceptos", async () => {
    const r = await post("/v1/admin/topic/tutorial", { concepts: ["macd", "support"], context: "none" });
    expect(r.statusCode).toBe(202);
    ids.push(r.json().id);
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.research).not.toHaveBeenCalled();
    const row = (await pool.query("SELECT title, content, url FROM articles WHERE id=$1", [r.json().id])).rows[0];
    expect(row.url).toMatch(/^https:\/\/topic\.local\/tutorial-/);
    expect(row.title).toBe("Soporte y MACD: explicado fácil");
    expect(row.content).toMatch(/^TUTORIAL DE BOLSA/);
    expect(row.content).toMatch(/CONCEPTOS_IDS: macd,support/);
    expect(row.content.indexOf("- Soporte [")).toBeLessThan(row.content.indexOf("- MACD [")); // de menos a más nivel
    expect(row.content).toMatch(/no recomiendes comprar ni vender/);
    const again = await post("/v1/admin/topic/tutorial", { concepts: ["macd", "support"], context: "none" });
    expect(again.statusCode).toBe(202);
    expect(again.json().id).not.toBe(r.json().id);
    ids.push(again.json().id);
    const one = await post("/v1/admin/topic/tutorial", {
      concepts: ["macd"],
      q: "Cómo leer el MACD en una semana",
      context: "none"
    });
    ids.push(one.json().id);
    expect((await pool.query("SELECT title FROM articles WHERE id=$1", [one.json().id])).rows[0].title).toBe(
      "Cómo leer el MACD en una semana"
    );
  });

  it("prerrequisitos (aviso, no bloquea) y ejemplo real: un valor del catálogo y solo con indicadores que se calculan de los precios", async () => {
    const cat = (await app.inject({ method: "GET", url: "/v1/admin/topic/concepts", headers: h })).json();
    const items = cat.families.flatMap((f: { items: { id: string; requires: string[]; real: boolean }[] }) => f.items);
    expect(items.find((x: { id: string }) => x.id === "macd")).toMatchObject({ requires: ["ema"], real: true });
    expect(items.find((x: { id: string }) => x.id === "double_top").real).toBe(false);
    expect(cat.examples.some((e: { id: string }) => e.id === "SAN")).toBe(true);
    const r = await post("/v1/admin/topic/tutorial", { concepts: ["macd"], example: "SAN", context: "none" });
    expect(r.statusCode).toBe(202);
    ids.push(r.json().id);
    expect(r.json().example).toBe("SAN");
    expect(r.json().prereqs).toEqual([
      { id: "macd", label: "MACD", missing: [{ id: "ema", label: "Media exponencial" }] }
    ]);
    const row = (await pool.query("SELECT content FROM articles WHERE id=$1", [r.json().id])).rows[0];
    expect(row.content).toMatch(/^EJEMPLO_REAL: SAN$/m);
    expect(row.content).toMatch(/SE DA POR SABIDO[^\n]*Media exponencial/);
    expect((await post("/v1/admin/topic/tutorial", { concepts: ["macd"], example: "NOPE" })).json().error).toBe(
      "unknown_example"
    );
    expect((await post("/v1/admin/topic/tutorial", { concepts: ["double_top"], example: "SAN" })).json().error).toBe(
      "example_not_applicable"
    );
  });

  it("guion completo en «Tema»: vista previa (palabras, duración, conceptos) e ingesta directa tal cual; con conceptos puede ir como clase", async () => {
    const script =
      "¿Tendencia alcista y Doji? Hoy te los explico fácil. Una tendencia alcista es cuando el precio forma máximos y mínimos cada vez más altos. " +
      "Para identificarla trazas una recta por debajo de los mínimos. El Doji es una vela cuya apertura y cierre casi coinciden. Indica indecisión. ¿Los conocías?";
    const pv = (await post("/v1/admin/topic/script/preview", { script })).json();
    expect(pv.words).toBe(script.split(" ").length);
    expect(pv.concepts.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining(["uptrend", "doji"]));
    expect(pv.title).toBe("Tendencia alcista y Doji?");
    expect((await post("/v1/admin/topic/script", { script: "Muy corto." })).json().error).toBe("script_length");
    const news = await post("/v1/admin/topic/script", { script, context: "none" });
    expect(news.statusCode).toBe(202);
    ids.push(news.json().id);
    expect(news.json().tutorial).toBe(false);
    const row = (await pool.query("SELECT title, content FROM articles WHERE id=$1", [news.json().id])).rows[0];
    expect(row.content).toMatch(/^GUION LITERAL/);
    expect(row.content.endsWith(script)).toBe(true); // el texto, intacto
    expect(row.content).not.toMatch(/TUTORIAL DE BOLSA/);
    expect(m.verify).not.toHaveBeenCalled();
    // como clase: marcas de tutorial con los conceptos detectados y título de clase
    const cls = await post("/v1/admin/topic/script", { script: `${script} Hasta la próxima.`, tutorial: true });
    ids.push(cls.json().id);
    expect(cls.json()).toMatchObject({ tutorial: true });
    const row2 = (await pool.query("SELECT title, content FROM articles WHERE id=$1", [cls.json().id])).rows[0];
    expect(row2.content).toMatch(/^TUTORIAL DE BOLSA \(clase con guion propio\)\.$/m);
    expect(row2.content).toMatch(/^CONCEPTOS_IDS: .*uptrend/m);
    expect(row2.title).toMatch(/explicado fácil|Qué es/);
  });

  it("plan de curso: episodios ordenados; los ya creados como tutorial salen como hechos", async () => {
    const c0 = (await app.inject({ method: "GET", url: "/v1/admin/topic/course", headers: h })).json();
    expect(c0.total).toBe(c0.episodes.length);
    const first = c0.episodes[0];
    expect(first).toMatchObject({ n: 1, level: 1 });
    expect(first.labels.length).toBe(first.ids.length);
    const r = await post("/v1/admin/topic/tutorial", { concepts: first.ids, context: "none" });
    ids.push(r.json().id);
    const c1 = (await app.inject({ method: "GET", url: "/v1/admin/topic/course", headers: h })).json();
    expect(c1.episodes[0].done).toBe(true);
    expect(c1.done).toBeGreaterThanOrEqual(1);
    expect((await app.inject({ method: "GET", url: "/v1/admin/topic/course" })).statusCode).toBe(401);
  });
});
