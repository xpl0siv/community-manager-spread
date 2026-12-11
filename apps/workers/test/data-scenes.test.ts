import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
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
const ROOT = mkdtempSync(path.join(os.tmpdir(), "cms-ds-"));
const base = (over: Partial<DataSceneInput>): DataSceneInput => ({
  config: config(),
  log: { warn: (_o, m) => void warnings.push(String(m ?? "")) },
  id: "a",
  // carpeta nueva por ejecución: la caché en disco de una ejecución anterior no debe responder por el fetch simulado
  root: ROOT,
  imageDir: path.join(ROOT, "img"),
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
      base({ fetch, root: path.join(ROOT, "badges"), category: "sports", title: "El Barça gana 2-1 al Atlético" })
    );
    expect(r.score?.homeColor).toBe("#a50044");
    expect(r.score?.homeBadgePath).toBeUndefined(); // el mismo fetch simulado no sirve imágenes
    expect(r.notes.some((n) => /Sin escudo de Barcelona/.test(n))).toBe(true);
  });

  it("local: la ciudad de la noticia da calidad del aire real; los grados que contradicen al tiempo piden revisión", async () => {
    const forecast = {
      current: { time: "2026-12-04T21:00", temperature_2m: 17, weather_code: 2, wind_speed_10m: 10 },
      daily: {
        time: ["2026-12-04"],
        temperature_2m_max: [19],
        temperature_2m_min: [11],
        precipitation_sum: [0],
        weather_code: [2]
      }
    };
    const fetch = (async (url: string) =>
      url.includes("geocoding")
        ? json({
            results: [
              { name: "Valencia", latitude: 39.47, longitude: -0.38, admin1: "Comunidad Valenciana", country: "España" }
            ]
          })
        : url.includes("air-quality")
          ? json({ current: { time: "2026-12-04T20:00", european_aqi: 50, pm2_5: 11, pm10: 16.2 } })
          : json(forecast)) as unknown as typeof globalThis.fetch;
    const air = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "local"),
        category: "local",
        place: "Valencia",
        title: "Mala calidad del aire en Valencia"
      })
    );
    expect(air.local?.kind).toBe("air");
    expect(air.notes[0]).toMatch(/Calidad del aire de Valencia según Open-Meteo: índice 50 \(moderada\)/);
    const hot = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "local2"),
        category: "local",
        place: "Valencia",
        title: "Ola de calor en Valencia con 40 grados"
      })
    );
    expect(hot.local).toBeUndefined();
    expect(hot.reasons[0]).toMatch(/el texto dice 40 grados pero Open-Meteo indica 17 °C ahora en Valencia/);
    const off = await resolveDataScenes(
      base({
        fetch,
        config: config({ LOCAL_DATA: "false" }),
        category: "local",
        place: "Valencia",
        title: "Mala calidad del aire en Valencia"
      })
    );
    expect(off.local).toBeUndefined();
  });

  it("política: la ficha sale de Wikidata; un cargo que no consta pide revisión", async () => {
    const item = (id: string) => ({ mainsnak: { datavalue: { value: { id } } } });
    const ent = {
      entities: {
        Q57367: {
          id: "Q57367",
          labels: { es: { value: "Pedro Sánchez" } },
          sitelinks: { eswiki: {} },
          claims: { P31: [item("Q5")], P39: [item("Q1")] }
        }
      }
    };
    const fetch = (async (url: string) =>
      url.includes("wbsearchentities")
        ? json({ search: [{ id: "Q57367" }] })
        : url.includes("props=claims")
          ? json(ent)
          : json({
              entities: { Q1: { labels: { es: { value: "presidente del Gobierno de España" } } } }
            })) as unknown as typeof globalThis.fetch;
    const ok = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "pol"),
        category: "politics",
        title: "Pedro Sánchez anuncia medidas",
        script: "El presidente Pedro Sánchez habló."
      })
    );
    expect(ok.person?.qid).toBe("Q57367");
    expect(ok.notes[0]).toMatch(/Ficha de Pedro Sánchez según Wikidata/);
    const bad = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "pol2"),
        category: "politics",
        title: "Pedro Sánchez anuncia medidas",
        script: "El alcalde Pedro Sánchez habló."
      })
    );
    expect(bad.person).toBeUndefined();
    expect(bad.reasons[0]).toMatch(/llama «alcalde» a Pedro Sánchez/);
    const off = await resolveDataScenes(
      base({
        fetch,
        config: config({ POLITICS_DATA: "false" }),
        category: "politics",
        title: "Pedro Sánchez anuncia medidas"
      })
    );
    expect(off.person).toBeUndefined();
  });

  it("cultura: la ficha del artista sale de MusicBrainz y no se pide si la categoría no es cultura", async () => {
    const urls: string[] = [];
    const fetch = (async (url: string) => {
      urls.push(String(url));
      return url.includes("/artist/")
        ? json({ artists: [{ id: "m1", name: "Rosalía", score: 100, type: "Person", country: "ES" }] })
        : json({ "release-groups": [{ title: "Lux", "first-release-date": "2025-11-07", "secondary-types": [] }] });
    }) as unknown as typeof globalThis.fetch;
    const r = await resolveDataScenes(
      base({ fetch, root: path.join(ROOT, "cul"), category: "culture", title: "Nuevo disco de Rosalía" })
    );
    expect(r.person).toMatchObject({
      name: "Rosalía",
      kicker: "ÚLTIMO ÁLBUM",
      office: { label: "Lux", sinceYear: 2025 }
    });
    expect(r.notes[0]).toMatch(/último álbum «Lux» \(2025\)/);
    expect(urls.some((u) => u.includes("musicbrainz"))).toBe(true); // en cultura sí se consulta
    urls.length = 0;
    const other = await resolveDataScenes(base({ fetch, category: "sports", title: "Nuevo disco de Rosalía" }));
    expect(other.person).toBeUndefined();
    // lo que promete el nombre del test (antes no se comprobaba): fuera de cultura no se consulta MusicBrainz
    expect(urls.filter((u) => u.includes("musicbrainz"))).toEqual([]);
  });

  it("tecnología: sin paquete de npm, la historia de la portada de Hacker News da un ranking real", async () => {
    const fetch = (async () =>
      json({
        hits: [
          { title: "Rust 2.0 released with new borrow checker", points: 900, num_comments: 410 },
          { title: "Linux 7.0 kernel", points: 500, num_comments: 90 }
        ]
      })) as unknown as typeof globalThis.fetch;
    const r = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "hn"),
        category: "technology",
        title: "Rust 2.0 llega con nuevo borrow checker"
      })
    );
    expect(r.rank?.rows[0]).toMatchObject({ rank: 1, points: 900, main: true });
    expect(r.notes[0]).toMatch(/Portada de Hacker News .* puesto 1 con 900 puntos y 410 comentarios/);
    const none = await resolveDataScenes(
      base({ fetch, root: path.join(ROOT, "hn2"), category: "technology", title: "Cocina de otoño" })
    );
    expect(none.rank).toBeUndefined();
  });

  it("deportes: la clasificación real aparece cuando el texto habla de la tabla; dar por líder a quien no lo es pide revisión", async () => {
    const r = (pos: number, team: string, pts: number) => ({
      intRank: String(pos),
      strTeam: team,
      intPlayed: "15",
      intGoalDifference: "10",
      intPoints: String(pts),
      dateUpdated: "2026-12-04 20:00:00"
    });
    const fetch = (async (url: string) =>
      /l=4335/.test(url)
        ? json({ table: [r(1, "Barcelona", 42), r(2, "Real Madrid", 36), r(3, "Villarreal", 30)] })
        : json({ table: [] })) as unknown as typeof globalThis.fetch;
    const ok = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "tab"),
        category: "sports",
        title: "El Barcelona lidera la clasificación",
        script: "El Barcelona suma 42 puntos."
      })
    );
    expect(ok.table?.rows[0]).toMatchObject({ team: "Barcelona", pts: 42, main: true });
    expect(ok.notes[0]).toMatch(
      /Clasificación de La Liga \(2026-2027\) según TheSportsDB: líder Barcelona con 42 puntos/
    );
    const bad = await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "tab2"),
        category: "sports",
        title: "El Real Madrid lidera la clasificación",
        script: "El Real Madrid manda."
      })
    );
    expect(bad.table).toBeUndefined();
    expect(bad.reasons[0]).toMatch(/da por líder a Real Madrid .* puesto 2 de La Liga/);
  });

  it("otras: dato contrastado de Wikipedia solo en la categoría «otras» y si el flag está activo", async () => {
    const fetch = (async () =>
      json({
        type: "standard",
        title: "Banco Central Europeo",
        description: "banco central de la eurozona",
        extract:
          "El Banco Central Europeo es la institución que gestiona el euro y la política monetaria de la eurozona.",
        content_urls: { desktop: { page: "https://es.wikipedia.org/wiki/Banco_Central_Europeo" } }
      })) as unknown as typeof globalThis.fetch;
    const title = "Lagarde habla en el Banco Central Europeo";
    const r = await resolveDataScenes(base({ fetch, root: path.join(ROOT, "fact"), category: "other", title }));
    expect(r.fact).toMatchObject({ title: "Banco Central Europeo", source: "Wikipedia" });
    expect(r.notes[0]).toMatch(/Dato contrastado de Wikipedia sobre «Banco Central Europeo»/);
    expect(
      (await resolveDataScenes(base({ fetch, root: path.join(ROOT, "fact2"), category: "sports", title }))).fact
    ).toBeUndefined();
    expect(
      (await resolveDataScenes(base({ fetch, config: config({ FACTS_DATA: "false" }), category: "other", title }))).fact
    ).toBeUndefined();
  });

  it("tecnología: descargas reales de npm con nota; en otra categoría no se piden", async () => {
    const days = Array.from({ length: 30 }, (_, k) => ({
      downloads: 40_000_000 + k * 10_000,
      day: new Date(Date.UTC(2026, 10, 4 + k)).toISOString().slice(0, 10)
    }));
    let calls = 0;
    const fetch = (async (url: string) => {
      calls++;
      return url.includes("api.npmjs.org") ? json({ downloads: days }) : json({ version: "19.3.1" });
    }) as unknown as typeof globalThis.fetch;
    const t = await resolveDataScenes(
      base({ fetch, root: path.join(ROOT, "tech"), category: "technology", title: "React lanza una nueva versión" })
    );
    expect(t.market?.ticker).toBe("REACT");
    expect(t.notes[0]).toMatch(
      /Gráfico de React en npm \(datos de npm\): .* % en el periodo \(última versión 19\.3\.1\)/
    );
    const before = calls;
    await resolveDataScenes(
      base({ fetch, root: path.join(ROOT, "tech2"), category: "culture", title: "React lanza una nueva versión" })
    );
    expect(calls).toBe(before);
  });

  it("mapa fuera del catálogo: con MAP_GEOCODE se localiza con OpenStreetMap (rótulo literal y atribución); sin él, nada sale a la red", async () => {
    const urls: string[] = [];
    const fetch = (async (u: URL | string) => {
      urls.push(String(u));
      return json([
        {
          lat: "40.3083",
          lon: "-3.7329",
          name: "Getafe",
          category: "boundary",
          addresstype: "city",
          importance: 0.5
        }
      ]);
    }) as typeof globalThis.fetch;
    const root = `/tmp/cms-ds-geo-${Date.now()}`;
    const off = await resolveDataScenes(
      base({ fetch, root, title: "Un incendio arrasa una nave en Getafe", category: "local" })
    );
    expect(off.map).toBeUndefined();
    expect(urls.some((u) => u.includes("nominatim"))).toBe(false);
    const on = await resolveDataScenes(
      base({
        fetch,
        root,
        config: config({ MAP_GEOCODE: "true" }),
        title: "Un incendio arrasa una nave en Getafe",
        category: "local"
      })
    );
    expect(on.map).toMatchObject({ label: "Getafe", kind: "city", lat: 40.3083 });
    expect(on.map!.source).toMatch(/OpenStreetMap contributors/);
    expect(on.map!.pins ?? []).toEqual([]);
    expect(urls.filter((u) => u.includes("nominatim"))).toHaveLength(1);
  });
  it("tecnología: código literal de la documentación oficial (llms.txt) con nota de revisión; CODE_DOCS=false o otra categoría no piden nada", async () => {
    const urls: string[] = [];
    const fetch = (async (u: string) => {
      urls.push(String(u));
      if (String(u).endsWith("/llms.txt")) return new Response("- [Configuring Vite](/config.md)");
      return new Response(
        "```js\nimport { defineConfig } from 'vite'\nexport default defineConfig({\n  server: {}\n})\n```"
      );
    }) as unknown as typeof globalThis.fetch;
    const title = "Vite y su configuración del servidor";
    const t = await resolveDataScenes(base({ fetch, root: path.join(ROOT, "docs"), category: "technology", title }));
    expect(t.code).toMatchObject({ kind: "docs", source: { url: "https://vite.dev/config.md" } });
    expect(t.notes.join(" ")).toMatch(/documentación de Vite/);
    const docsCalls = () => urls.filter((u) => u.startsWith("https://vite.dev/")).length;
    const before = docsCalls();
    await resolveDataScenes(base({ fetch, root: path.join(ROOT, "docs2"), category: "culture", title }));
    await resolveDataScenes(
      base({
        fetch,
        root: path.join(ROOT, "docs3"),
        category: "technology",
        title,
        config: config({ CODE_DOCS: "false" })
      })
    );
    expect(docsCalls()).toBe(before);
  });
});
