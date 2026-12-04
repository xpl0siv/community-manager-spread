import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { resolveDataScenes, type DataSceneInput } from "../src/data-scenes.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const config = (env: Record<string, string> = {}) =>
  loadConfig({
    APP_ENV: "test",
    API_KEY: "k".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-ds",
    ...env
  });

const warnings: string[] = [];
const base = (over: Partial<DataSceneInput>): DataSceneInput => ({
  config: config(),
  log: { warn: (_o, m) => void warnings.push(String(m ?? "")) },
  id: "a",
  root: "/tmp/cms-ds",
  imageDir: "/tmp/cms-ds/img",
  nativeReady: true,
  title: "",
  script: "",
  ...over
});

const kline = (n: number) =>
  Array.from({ length: n }, (_, k) => [Date.UTC(2026, 10, 1 + k), "0", "0", "0", String(100 + k), "0"]);

describe("escenas de datos reales del worker", () => {
  it("sin motor nativo no se pide ningún dato", async () => {
    let calls = 0;
    const fetch = (async () => {
      calls++;
      return json([]);
    }) as unknown as typeof globalThis.fetch;
    const r = await resolveDataScenes(base({ nativeReady: false, fetch, title: "Bitcoin sube" }));
    expect(r).toEqual({ reasons: [], notes: [] });
    expect(calls).toBe(0);
  });

  it("bolsa: devuelve la serie y una nota de dónde salen los datos", async () => {
    const fetch = (async () => json(kline(31))) as unknown as typeof globalThis.fetch;
    const r = await resolveDataScenes(base({ fetch, title: "El Bitcoin sube", category: "economy" }));
    expect(r.market?.ticker).toBe("BTC");
    expect(r.notes[0]).toMatch(/Gráfico de BTC con datos de Binance: 30 %/);
    expect(r.reasons).toEqual([]);
  });

  it("deportes: si el texto contradice el marcador real, no hay marcador y se pide revisión", async () => {
    const event = {
      dateEvent: new Date().toISOString().slice(0, 10),
      strLeague: "Spanish La Liga",
      strHomeTeam: "Barcelona",
      strAwayTeam: "Atlético Madrid",
      intHomeScore: "2",
      intAwayScore: "1",
      strStatus: "FT"
    };
    const fetch = (async (url: string) =>
      url.includes("searchteams")
        ? json({
            teams: [{ idTeam: "1", strTeam: url.includes("Atl") ? "Atlético Madrid" : "Barcelona", strSport: "Soccer" }]
          })
        : json({ results: [event] })) as unknown as typeof globalThis.fetch;
    const wrong = await resolveDataScenes(
      base({ fetch, category: "sports", title: "El Barça gana 5-0 al Atlético", script: "" })
    );
    expect(wrong.score).toBeUndefined();
    expect(wrong.reasons[0]).toMatch(/el texto dice 5-0 pero TheSportsDB indica Barcelona 2-1 Atlético Madrid/);
    expect(warnings.some((w) => w.includes("contraste"))).toBe(true);
  });

  it("indicador: coincidencia → escena y nota; cifra distinta → motivo de revisión", async () => {
    const stat = {
      id: ["freq", "geo", "time"],
      size: [1, 3, 1],
      dimension: {
        geo: { category: { index: { ES: 0, EU27_2020: 1, DE: 2 } } },
        time: { category: { index: { "2026-10": 0 } } }
      },
      value: { 0: 10.3, 1: 6.2, 2: 4.1 }
    };
    const fetch = (async () => json(stat)) as unknown as typeof globalThis.fetch;
    const ok = await resolveDataScenes(base({ fetch, category: "economy", title: "El paro en España baja al 10,3 %" }));
    expect(ok.indicator?.rows[0]).toMatchObject({ label: "España", value: 10.3 });
    expect(ok.notes[0]).toMatch(/Indicador de Eurostat: Tasa de paro de España: 10,3 %/);
    const bad = await resolveDataScenes(base({ fetch, category: "economy", title: "El paro en España baja al 9 %" }));
    expect(bad.indicator).toBeUndefined();
    expect(bad.reasons[0]).toMatch(/el texto dice 9 % pero Eurostat/);
  });

  it("los apagados por configuración no se piden", async () => {
    let calls = 0;
    const fetch = (async () => {
      calls++;
      return json({});
    }) as unknown as typeof globalThis.fetch;
    const off = config({ MARKET_DATA: "false", SPORTS_DATA: "false", INDICATORS_DATA: "false", QUAKES_DATA: "false" });
    await resolveDataScenes(
      base({ config: off, fetch, title: "Bitcoin sube. El paro en España. Terremoto en Japón", category: "world" })
    );
    expect(calls).toBe(0);
  });

  it("deportes: sin escudo descargable se avisa a quien revisa y se usa el color del club", async () => {
    const event = {
      dateEvent: new Date().toISOString().slice(0, 10),
      strLeague: "Spanish La Liga",
      strHomeTeam: "Barcelona",
      strAwayTeam: "Atlético Madrid",
      intHomeScore: "2",
      intAwayScore: "1",
      strStatus: "FT"
    };
    const fetch = (async (url: string) =>
      url.includes("searchteams")
        ? json({
            teams: [
              {
                idTeam: "1",
                strTeam: url.includes("Atl") ? "Atlético Madrid" : "Barcelona",
                strSport: "Soccer",
                strBadge: "https://r2.thesportsdb.com/b.png",
                strColour1: "#a50044"
              }
            ]
          })
        : json({ results: [event] })) as unknown as typeof globalThis.fetch;
    const r = await resolveDataScenes(
      base({ fetch, root: "/tmp/cms-ds-badges", category: "sports", title: "El Barça gana 2-1 al Atlético" })
    );
    expect(r.score?.homeColor).toBe("#a50044");
    expect(r.score?.homeBadgePath).toBeUndefined(); // el mismo fetch simulado no sirve imágenes
    expect(r.notes.some((n) => /Sin escudo de Barcelona/.test(n))).toBe(true);
  });
});
