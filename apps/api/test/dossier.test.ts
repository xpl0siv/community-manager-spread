import path from "node:path";
import { LOGO_SVG_RE } from "@cms/contracts";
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

  it("logotipo opcional desde la web oficial: se guarda saneado con el dossier; si no hay o la web no es https, se sigue sin logo y se avisa", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 30"><path d="M0 0h10v10H0z" fill="#ffffff"/></svg>';
    expect(LOGO_SVG_RE.test(svg)).toBe(true);
    expect(LOGO_SVG_RE.test(svg.replace("<path", "<script/><path"))).toBe(false); // el contrato no admite nada más que trazos
    const prev = dossierDeps.fetchSiteLogo;
    const asked: string[] = [];
    dossierDeps.fetchSiteLogo = async (site) => (
      asked.push(site),
      site.includes("sinlogo") ? undefined : { svg, aspect: 3.6, source: "nvidia.com" }
    );
    try {
      dossierDeps.resetLimit?.();
      const t = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono con logo" })).json()
        .token as string;
      const r = await post("/v1/admin/sources/dossier/create", { token: t, logoSite: "https://www.nvidia.com" });
      expect(r.statusCode, r.body).toBeLessThan(300);
      ids.push(r.json().id);
      expect(asked).toEqual(["https://www.nvidia.com"]);
      const saved = await getSetting<{ logo?: { source: string; svg: string } }>(pool, `dossier:${r.json().id}`);
      expect(saved?.logo).toMatchObject({ source: "nvidia.com", svg });
      // sin logo vectorial en la web: se crea igual y lo dice
      const t2 = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono sin logo" })).json()
        .token as string;
      const r2 = await post("/v1/admin/sources/dossier/create", { token: t2, logoSite: "https://sinlogo.example" });
      expect(r2.statusCode, r2.body).toBeLessThan(300);
      ids.push(r2.json().id);
      expect(JSON.stringify(r2.json())).toContain("sin logo");
      // una web http: no se intenta
      const t3 = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono http" })).json().token as string;
      const r3 = await post("/v1/admin/sources/dossier/create", { token: t3, logoSite: "http://www.nvidia.com" });
      expect(r3.statusCode, r3.body).toBeLessThan(300);
      ids.push(r3.json().id);
      expect(asked).toHaveLength(2);
      expect((await getSetting<{ logo?: unknown }>(pool, `dossier:${r3.json().id}`))?.logo).toBeUndefined();
    } finally {
      dossierDeps.fetchSiteLogo = prev;
    }
  });

  it("bolsa española (^IBEX, Yahoo): se analiza, se contrasta la cifra falsa y se crea el vídeo sin «dossier_invalid»", async () => {
    const mk = (id: string, fix: Record<string, number>, base: number): SeriesFull => {
      const i2 = INSTRUMENTS.find((x) => x.id === id)!;
      const ds: string[] = [];
      const cs: number[] = [];
      for (let t = Date.parse("2026-10-01"); t <= Date.parse("2026-12-04"); t += 86400000) {
        const d2 = new Date(t);
        if ([0, 6].includes(d2.getUTCDay())) continue;
        const iso = d2.toISOString().slice(0, 10);
        ds.push(iso);
        cs.push(fix[iso] ?? (cs[cs.length - 1] ?? base) * 1.0002);
      }
      return {
        id,
        ticker: i2.ticker,
        name: i2.name,
        kind: i2.kind,
        currency: i2.currency,
        mark: i2.mark,
        symbol: i2.symbol,
        provider: i2.provider,
        source: "Yahoo Finance",
        dates: ds,
        closes: cs,
        asOf: ds.at(-1)!
      };
    };
    const ibex = mk("IBEX", { "2026-11-27": 19386.3, "2026-11-30": 19394.1, "2026-12-04": 19466.3 }, 19000);
    const indra = mk("IDR", { "2026-11-27": 51.54, "2026-12-04": 65.96 }, 49);
    const prev = dossierDeps.deps;
    dossierDeps.deps = {
      search: async () => [
        {
          title: "El IBEX 35 tras las elecciones: Indra se dispara",
          url: "https://e.example/ibex",
          source: "Cinco Días",
          published: "Mon, 30 Nov 2026 20:00:00 GMT"
        }
      ],
      read: async () =>
        "El IBEX 35 cayó un 3,62% en la sesión posterior a los comicios por la falta de visibilidad. Indra cotiza a 65,96 € con un alza del 22% desde el anuncio de los resultados electorales. Indra sube un 5 % el 26 de noviembre en bolsa. El IBEX 35 cotiza a 19.466 puntos.",
      series: async (i) => (i.id === "IBEX" ? ibex : i.id === "IDR" ? indra : Promise.reject(new Error("no"))),
      now: () => new Date("2026-12-05T10:00:00Z")
    };
    try {
      const j = (await post("/v1/admin/sources/dossier", { q: "Elecciones 2026: impacto en la Bolsa" })).json();
      console.error(
        "DBG",
        JSON.stringify({
          w: j.dossier.warnings,
          t: j.dossier.tickers.map((t: any) => [t.ticker, t.events.length]),
          h: j.dossier.hook
        })
      );
      expect(j.dossier.checks.some((c: { verdict: string }) => c.verdict === "wrong")).toBe(true);
      expect(j.dossier.tickers.some((t: { symbol?: string }) => t.symbol === "^IBEX")).toBe(true);
      const r = await post("/v1/admin/sources/dossier/create", { token: j.token });
      expect(r.statusCode, r.body).toBeLessThan(300);
      ids.push(r.json().id);
      const art = (await pool.query("SELECT content FROM articles WHERE id=$1", [r.json().id])).rows[0];
      expect(art.content).toContain("CONTRASTE DE DATOS");
      expect(art.content).toContain("CORRECCIÓN IBEX 35");
    } finally {
      dossierDeps.deps = prev;
    }
  });

  it("un TEXTO largo (no solo un tema): se planifican varias búsquedas, el tema se resume y se devuelven las consultas hechas", async () => {
    dossierDeps.resetLimit?.();
    const text =
      "Según Cinco Días, NVIDIA se disparó un 51 % el 14 de julio en bolsa tras el acuerdo con el Pentágono. Los analistas hablan de un hito histórico para el sector de los semiconductores y de la inteligencia artificial en Estados Unidos. NVIDIA cotiza al alza desde entonces.";
    const seen: string[] = [];
    const ok = dossierDeps.deps!;
    dossierDeps.deps = { ...ok, search: async (q) => (seen.push(q), ok.search(q)) };
    try {
      const j = (await post("/v1/admin/sources/dossier", { q: text })).json();
      expect(seen.length).toBeGreaterThan(1); // varias consultas, no el texto entero recortado
      for (const q of seen) expect(q.length).toBeLessThanOrEqual(100);
      expect(j.dossier.topic.length).toBeLessThanOrEqual(80);
      expect(j.plan.entities).toContain("NVIDIA");
      expect(j.plan.searched.length).toBe(seen.length);
      expect(j.canContinue).toBe(true);
    } finally {
      dossierDeps.deps = ok;
    }
  });

  it("el modelo local planifica y el informe sale con la comparativa de hechos (elecciones 2026 respecto a 2023) sin bloquear si el modelo no está", async () => {
    const mk = (): SeriesFull => {
      const i2 = INSTRUMENTS.find((x) => x.id === "IBEX")!;
      const ds: string[] = [];
      const cs: number[] = [];
      for (let t = Date.parse("2023-01-02"); t <= Date.parse("2026-12-04"); t += 86400000) {
        const d2 = new Date(t);
        if ([0, 6].includes(d2.getUTCDay())) continue;
        const iso = d2.toISOString().slice(0, 10);
        ds.push(iso);
        const prev = cs[cs.length - 1] ?? 10000;
        cs.push(iso === "2023-07-24" ? prev * 1.006 : iso === "2026-11-30" ? prev * 0.964 : prev * 1.0001);
      }
      return {
        id: "IBEX",
        ticker: i2.ticker,
        name: i2.name,
        kind: i2.kind,
        currency: i2.currency,
        mark: i2.mark,
        symbol: i2.symbol,
        provider: i2.provider,
        source: "Yahoo Finance",
        dates: ds,
        closes: cs,
        asOf: ds.at(-1)!
      };
    };
    const ibex = mk();
    const prevDeps = dossierDeps.deps;
    const wiki = (title: string, text: string) => ({
      title,
      url: `https://es.wikipedia.org/wiki/${title}`,
      source: "Wikipedia",
      content: text
    });
    const queries: string[] = [];
    dossierDeps.deps = {
      search: async (q) => (
        queries.push(q),
        [
          {
            title: "El IBEX 35 tras las elecciones",
            url: "https://e.example/n",
            source: "Diario",
            published: "Mon, 30 Nov 2026 20:00:00 GMT",
            content: "El IBEX 35 cayó un 3,6% en la sesión posterior a las elecciones."
          }
        ]
      ),
      read: async (h) => h.content ?? "",
      series: async (i) => (i.id === "IBEX" ? ibex : Promise.reject(new Error("no"))),
      wiki: async (q) => [
        q.includes("2023")
          ? wiki(
              "Elecciones_2023",
              "Las elecciones generales de España se celebraron el 23 de julio de 2023 en todo el país."
            )
          : wiki(
              "Elecciones_2026",
              "Las elecciones generales de España se celebraron el 29 de noviembre de 2026 en todo el país."
            )
      ],
      now: () => new Date("2026-12-05T10:00:00Z")
    };
    dossierDeps.planner = async () => ({
      plan: {
        title: "Bolsa española y elecciones: 2026 frente a 2023",
        queries: ["IBEX 35 elecciones generales 2026", "IBEX 35 elecciones generales 2023 reacción bolsa"],
        instruments: ["IBEX 35"],
        events: [
          { label: "Elecciones generales 2023", query: "fecha elecciones generales España 2023", year: 2023 },
          { label: "Elecciones generales 2026", query: "fecha elecciones generales España 2026", year: 2026 }
        ],
        compare: true
      }
    });
    try {
      dossierDeps.resetLimit?.();
      const j = (
        await post("/v1/admin/sources/dossier", { q: "bolsa españa con elecciones 2026 respecto 2023" })
      ).json();
      expect(queries).toEqual(
        expect.arrayContaining([
          "IBEX 35 elecciones generales 2026",
          "IBEX 35 elecciones generales 2023 reacción bolsa"
        ])
      ); // las del modelo
      expect(j.plan.model).toMatchObject({ used: true, instruments: ["IBEX 35"] });
      expect(j.dossier.topic).toBe("Bolsa española y elecciones: 2026 frente a 2023");
      expect(j.dossier.comparison.rows.map((r: { date: string }) => r.date)).toEqual(["2023-07-23", "2026-11-29"]);
      expect(j.ready).toBe(true);
      const r = await post("/v1/admin/sources/dossier/create", { token: j.token });
      expect(r.statusCode, r.body).toBeLessThan(300);
      ids.push(r.json().id);
      const art = (await pool.query("SELECT content FROM articles WHERE id=$1", [r.json().id])).rows[0];
      expect(art.content).toContain("Reacción de IBEX 35");
      expect(art.content).toMatch(/^INFORME VERIFICADO/);
      expect(art.content).toContain(
        "CONTEXTO DE LAS NOTICIAS (solo para entender el porqué; NO uses cifras ni fechas de esta parte"
      );
      expect(art.content.indexOf("Reacción de IBEX 35")).toBeLessThan(art.content.indexOf("CONTEXTO DE LAS NOTICIAS"));
      expect(art.content).toContain("Elecciones generales 2023");
      // el modelo local no está disponible: se sigue con reglas y se explica
      dossierDeps.planner = async () => ({ error: "Ollama no responde" });
      dossierDeps.resetLimit?.();
      const j2 = (
        await post("/v1/admin/sources/dossier", { q: "bolsa españa con elecciones 2026 respecto 2023" })
      ).json();
      expect(j2.plan.model).toMatchObject({ used: false, reason: "Ollama no responde" });
      expect(j2.canContinue).toBe(true);
    } finally {
      dossierDeps.deps = prevDeps;
      dossierDeps.planner = undefined;
    }
  });

  it("valida el tema y la clave; sin token ni tema no hay propuesta que recuperar", async () => {
    dossierDeps.resetLimit?.();
    expect((await post("/v1/admin/sources/dossier", { q: "ab" })).statusCode).toBe(400);
    expect((await post("/v1/admin/sources/dossier/create", { token: "0".repeat(32) })).statusCode).toBe(410);
    expect((await post("/v1/admin/sources/dossier/create", { token: "no-es-un-token" })).statusCode).toBe(410);
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/sources/dossier", payload: { q: "Nvidia y el Pentágono" } }))
        .statusCode
    ).toBe(401);
  });

  it("NO bloquea: propuesta caducada → se rehace sola; sin valores con serie → vídeo normal con las noticias; sin nada → mensaje claro", async () => {
    const ok = dossierDeps.deps!;
    // 1) el token caducó pero se manda el tema: se vuelve a analizar y se crea con gráficos
    dossierDeps.resetLimit?.();
    const rec = await post("/v1/admin/sources/dossier/create", {
      token: "0".repeat(32),
      q: "Nvidia y el Pentágono recuperado"
    });
    expect(rec.statusCode, rec.body).toBeLessThan(300);
    expect(rec.json()).toMatchObject({ degraded: false });
    expect(rec.json().notes.join(" ")).toMatch(/caducado/);
    ids.push(rec.json().id);
    // 2) el proveedor de precios falla: el dossier sale sin valores, pero se puede continuar como vídeo normal
    dossierDeps.deps = {
      ...ok,
      series: async () => {
        throw new Error("límite de la API");
      }
    };
    try {
      const j = (await post("/v1/admin/sources/dossier", { q: "Nvidia y el Pentágono sin precios" })).json();
      expect(j.ready).toBe(false);
      expect(j.canContinue).toBe(true);
      expect(j.dossier.warnings.join(" ")).toMatch(/Sin serie de NVDA: límite de la API/);
      const r = await post("/v1/admin/sources/dossier/create", { token: j.token });
      expect(r.statusCode, r.body).toBe(202);
      expect(r.json()).toMatchObject({ degraded: true });
      ids.push(r.json().id);
      const art = (await pool.query("SELECT content FROM articles WHERE id=$1", [r.json().id])).rows[0];
      expect(art.content).toContain("Según Ejemplo:");
      expect(await getSetting(pool, `dossier:${r.json().id}`)).toBeUndefined(); // sin gráficos: formato normal
      // 3) ni noticias ni precios: no hay de qué partir, pero se explica qué hacer
      dossierDeps.deps = { ...dossierDeps.deps!, search: async () => [] };
      const n = (await post("/v1/admin/sources/dossier", { q: "tema sin noticias" })).json();
      expect(n.canContinue).toBe(false);
      const none = await post("/v1/admin/sources/dossier/create", { token: n.token });
      expect(none.statusCode).toBe(422);
      expect(none.json().error).toBe("nothing_to_use");
      expect(none.json().message).toMatch(/Mi propio texto/);
    } finally {
      dossierDeps.deps = ok;
    }
    expect(_dossierCache.size).toBeGreaterThan(0);
  });
});
