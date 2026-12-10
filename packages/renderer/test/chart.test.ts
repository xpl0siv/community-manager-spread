import { describe, expect, it } from "vitest";
import { buildNativePlan, withChart, type N } from "../src/native.js";
import type { ChartSeries } from "../src/scenes.js";

const market: ChartSeries = {
  ticker: "BTC",
  name: "Bitcoin",
  currency: "USDT",
  source: "Binance",
  points: [100, 104, 98, 110, 120, 115, 130, 128, 140],
  dates: Array.from({ length: 9 }, (_, k) => `2026-11-${String(20 + k).padStart(2, "0")}`),
  mark: { icon: "currency-btc" },
  first: 100,
  last: 140,
  changePct: 40,
  high: 140,
  low: 98,
  asOf: "2026-11-28"
};
const input = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Bitcoin sube",
  script:
    "El Bitcoin sube un cuarenta por ciento en nueve días. Los inversores celebran el repunte. Los analistas piden prudencia.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 20,
  category: "economy" as const
};
const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];

describe("escena de gráfico con datos reales", () => {
  it("sustituye una ilustración de subida/bajada y, si no la hay, se inserta tras la primera escena (máx. 8)", () => {
    const sc = (layout: string) => ({ layout, icons: ["star"] }) as never;
    expect(withChart([sc("hero"), sc("rise"), sc("duo")], market).map((x) => x.layout)).toEqual([
      "hero",
      "chart",
      "duo"
    ]);
    expect(withChart([sc("hero"), sc("duo")], market).map((x) => x.layout)).toEqual(["hero", "chart", "duo"]);
    const full = Array.from({ length: 8 }, (_, k) => sc(k === 3 ? "hero" : "alert"));
    const out = withChart(full, market);
    expect(out).toHaveLength(8);
    expect(out.filter((x) => x.layout === "chart")).toHaveLength(1);
  });
  it("el plan nativo dibuja precio contado, variación, línea con la forma real de la serie y la fuente", () => {
    const { plan, result } = buildNativePlan({ ...input, market });
    expect(result.chart).toBe("line");
    expect(result.sceneLayouts).toContain("chart");
    const nodes = flat(plan.root);
    const counter = nodes.find(
      (n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.f === 100 && t.t === 140)
    );
    expect(counter, "contador de precio de 100 a 140").toBeTruthy();
    // la moneda: placa con el icono de bitcoin junto al ticker
    expect(nodes.some((n) => n.k === "svg" && n.st?.color && String(n.st.svg).includes("<svg"))).toBe(true);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["BTC", "Bitcoin"]));
    expect(texts.some((t) => /^▲ \+40,00 %$/.test(t))).toBe(true);
    expect(texts.some((t) => /Datos: Binance · USDT · cierre/.test(t))).toBe(true);
    const svgs = nodes.filter((n) => n.k === "svg").map((n) => String(n.st?.svg));
    const poly = svgs.find((s) => s.includes("<polyline"))!;
    expect(poly.match(/\d+,\d+/g)).toHaveLength(market.points.length);
  });
  it("sin datos de mercado no hay escena de gráfico", () => {
    expect(buildNativePlan(input).result.sceneLayouts).not.toContain("chart");
  });
});

describe("escena de marcador con datos reales", () => {
  const score = {
    league: "Spanish La Liga",
    date: "2026-12-02",
    status: "FT",
    home: "Barcelona",
    away: "Atlético Madrid",
    homeScore: 2,
    awayScore: 1,
    source: "TheSportsDB"
  };
  it("dibuja goles que cuentan hasta el resultado, nombres, ganador, fecha y fuente; sin escudos usa iniciales", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "sports", score });
    expect(result.chart).toBe("score");
    expect(result.sceneLayouts).toContain("score");
    const nodes = flat(plan.root);
    const counters = nodes.filter((n) => n.k === "counter").map((n) => n.tw?.find((t) => t.p === "val")?.t);
    expect(counters).toEqual(expect.arrayContaining([2, 1]));
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["Barcelona", "Atlético Madrid", "BAR", "ATL"])); // iniciales: no hay escudos
    expect(texts.some((t) => /^FINAL · 2 dic$/.test(t))).toBe(true);
    expect(texts.some((t) => /Datos: TheSportsDB/.test(t))).toBe(true);
    const win = nodes.find((n) => n.k === "text" && n.st?.text === "Barcelona")!;
    expect(win.st?.color).not.toBe("#ffffff"); // el ganador va resaltado
  });
  it("con escudos descargados usa las imágenes", () => {
    const { plan } = buildNativePlan({
      ...input,
      category: "sports",
      score: { ...score, homeBadgePath: "/tmp/h.png", awayBadgePath: "/tmp/a.png" }
    });
    expect(
      flat(plan.root)
        .filter((n) => n.k === "img")
        .map((n) => n.st?.path)
    ).toEqual(expect.arrayContaining(["/tmp/h.png", "/tmp/a.png"]));
  });
});

describe("escena de indicador con datos reales", () => {
  const indicator = {
    label: "Tasa de paro",
    unit: "%",
    country: "España",
    period: "oct 2026",
    source: "Eurostat",
    rows: [
      { label: "España", value: 10.3, main: true },
      { label: "Media UE", value: 6.2, main: false },
      { label: "Alemania", value: 4.1, main: false }
    ]
  };
  it("dibuja la cifra que cuenta, una barra por territorio proporcional al valor y la fuente", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "economy", indicator });
    expect(result.chart).toBe("indic");
    const nodes = flat(plan.root);
    expect(nodes.find((n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.t === 10.3))).toBeTruthy();
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["Tasa de paro", "España · oct 2026", "6,2 %", "4,1 %"]));
    expect(texts.some((t) => /Datos: Eurostat · oct 2026/.test(t))).toBe(true);
    const bars = nodes
      .filter((n) => n.k === "rect" && n.tw?.some((t) => t.p === "sx") && !(n.y === 0 && n.h === 12)) // sin la barra de progreso
      .map((n) => n.w!);
    expect(bars).toHaveLength(3);
    expect(bars[0]! / bars[1]!).toBeCloseTo(10.3 / 6.2, 1);
  });
});

describe("escena de terremoto con datos reales", () => {
  const quake = {
    mag: 5.7,
    place: "262 km WSW of Adak, Alaska",
    lat: 51.16,
    lon: 179.76,
    depthKm: 18,
    time: "2026-12-03T10:59Z",
    source: "USGS",
    others: [
      { lat: 52, lon: 178, mag: 3.1 },
      { lat: -40, lon: 10, mag: 4 }
    ],
    landPath: "M10,10 L20,10 L20,20Z"
  };
  it("dibuja magnitud que cuenta, lugar traducido, mapa con tierra, epicentro con ondas y solo los sismos del recuadro", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "world", quake });
    expect(result.chart).toBe("quake");
    const nodes = flat(plan.root);
    expect(nodes.find((n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.t === 5.7))).toBeTruthy();
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["TERREMOTO", "a 262 km al OSO de Adak, Alaska"]));
    expect(texts.some((t) => /Profundidad 18 km · 3 dic 2026, 10:59 UTC/.test(t))).toBe(true);
    expect(texts.some((t) => /Datos: USGS/.test(t))).toBe(true);
    expect(nodes.some((n) => n.k === "svg" && String(n.st?.svg).includes('d="M10,10 L20,10 L20,20Z"'))).toBe(true);
    expect(nodes.filter((n) => n.k === "rect" && n.tw?.some((t) => t.p === "s" && t.t === 2.6))).toHaveLength(3); // tres ondas
  });
});

describe("escena local con datos reales", () => {
  const day = (date: string, max: number, min: number, rain: number, icon: string) => ({
    date,
    max,
    min,
    rain,
    label: "x",
    icon
  });
  const weather = {
    kind: "weather" as const,
    place: "Valencia",
    region: "Comunidad Valenciana",
    time: "2026-12-04T21:00",
    source: "Open-Meteo",
    weather: {
      temp: 17.4,
      wind: 12.3,
      label: "Poco nuboso",
      icon: "cloud-sun",
      days: [
        day("2026-12-04", 19, 11, 0, "cloud-sun"),
        day("2026-12-05", 21, 12, 4.2, "weather-rainy"),
        day("2026-12-06", 16, 9, 12.5, "weather-lightning-rainy")
      ]
    }
  };
  it("tiempo: temperatura que cuenta, tres tarjetas de día con máxima y mínima, viento y fuente", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "local", local: weather });
    expect(result.chart).toBe("local");
    const nodes = flat(plan.root);
    expect(nodes.find((n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.t === 17))).toBeTruthy();
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["Valencia", "Hoy", "19°", "11°", "21°", "9°"]));
    expect(texts.some((t) => /Poco nuboso\nViento 12 km\/h/.test(t))).toBe(true);
    expect(texts.some((t) => /Datos: Open-Meteo · lluvia prevista hasta 12,5 mm/.test(t))).toBe(true);
  });
  it("aire: índice que cuenta, nivel con su color, escala de seis tramos y partículas", () => {
    const air = {
      kind: "air" as const,
      place: "Valencia",
      time: "2026-12-04T20:00",
      source: "Open-Meteo",
      air: { aqi: 50, pm25: 11, pm10: 16.2, level: { key: "moderate", label: "Moderada" } }
    };
    const { plan } = buildNativePlan({ ...input, category: "local", local: air });
    const nodes = flat(plan.root);
    expect(nodes.find((n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.t === 50))).toBeTruthy();
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["Calidad moderada"]));
    expect(texts.some((t) => /PM2,5: 11,0 µg\/m³/.test(t))).toBe(true);
    expect(
      nodes.filter((n) => n.k === "rect" && n.tw?.some((t) => t.p === "sx") && !(n.y === 0 && n.h === 12))
    ).toHaveLength(6); // sin la barra de progreso
  });
});

describe("gráfico con cifra abreviada (descargas de npm)", () => {
  it("usa los decimales y el sufijo de la serie y el pie propio en lugar del de precios", () => {
    const tech = {
      ...market,
      ticker: "REACT",
      name: "React en npm",
      currency: "descargas/día",
      source: "npm",
      mark: { icon: "package" },
      points: [36, 37, 38.8],
      dates: ["2026-11-10", "2026-11-20", "2026-12-03"],
      first: 36,
      last: 38.8,
      high: 39.5,
      low: 36,
      changePct: 7.78,
      asOf: "2026-12-03",
      decimals: 1,
      unitLabel: "M",
      caption: "Datos: npm · descargas diarias (media de 7 días)"
    };
    const { plan } = buildNativePlan({ ...input, category: "technology", market: tech });
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toContain("M");
    expect(texts).toContain("Datos: npm · descargas diarias (media de 7 días)");
    expect(texts.some((t) => /mín 36,0 M · {3}máx 39,5 M|mín 36,0 M\s+·\s+máx 39,5 M/.test(t))).toBe(true);
    expect(nodes.find((n) => n.k === "counter" && n.st?.dec === 1)).toBeTruthy();
  });
});

describe("escena de persona (política) con datos de Wikidata", () => {
  const person = {
    qid: "Q57367",
    name: "Pedro Sánchez",
    description: "político español",
    office: { label: "presidente del Gobierno de España", sinceYear: 2018, current: true },
    party: "Partido Socialista Obrero Español",
    source: "Wikidata"
  };
  it("muestra nombre, cargo, desde cuándo, partido y la fuente, sin foto", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "politics", person });
    expect(result.chart).toBe("person");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "Pedro Sánchez",
        "CARGO ACTUAL",
        "presidente del Gobierno de España",
        "Desde 2018",
        "Partido Socialista Obrero Español",
        "Datos: Wikidata (Q57367)"
      ])
    );
    expect(nodes.some((n) => n.k === "image")).toBe(false);
  });
});

describe("escena de ranking de Hacker News", () => {
  const rank = {
    asOf: "2026-12-04",
    source: "Hacker News",
    rows: [
      { rank: 1, title: "Rust 2.0 released", points: 900, comments: 410, main: true },
      {
        rank: 7,
        title: "Zig compiler gets faster with a very long title indeed",
        points: 60,
        comments: 10,
        main: false
      }
    ]
  };
  it("dibuja puesto, título (recortado), puntos, comentarios y la fuente", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "technology", rank });
    expect(result.chart).toBe("rank");
    const texts = flat(plan.root)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "HACKER NEWS · PORTADA",
        "#1",
        "Rust 2.0 released",
        "#7",
        "Zig compiler gets faster with a ver…",
        "Datos: Hacker News · 2026-12-04"
      ])
    );
    expect(texts.some((t) => /▲ 900 puntos · 410 comentarios/.test(t))).toBe(true);
  });
});

describe("escena de clasificación (deportes)", () => {
  const table = {
    league: "La Liga",
    season: "2026-2027",
    asOf: "2026-12-04",
    source: "TheSportsDB",
    rows: [
      { pos: 1, team: "Barcelona", played: 15, gd: 41, pts: 42, main: true },
      { pos: 2, team: "Real Madrid", played: 15, gd: 25, pts: 36, main: false },
      { pos: 3, team: "Sevilla", played: 14, gd: -2, pts: 20, badgePath: "/tmp/sevilla.png", main: false }
    ]
  };
  it("dibuja cabecera, filas con puntos, diferencia con signo, iniciales sin escudo y escudo con él", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "sports", table });
    expect(result.chart).toBe("table");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "CLASIFICACIÓN · LA LIGA",
        "Temporada 2026-2027 · a 2026-12-04",
        "+41",
        "-2",
        "BAR",
        "RM",
        "Datos: TheSportsDB"
      ])
    );
    expect(nodes.some((n) => n.k === "img" && n.st?.path === "/tmp/sevilla.png")).toBe(true);
    // los puntos suben contando hasta su valor real (contador animado), uno por fila
    const counters = nodes.filter((n) => n.k === "counter");
    expect(counters.length).toBe(3);
    expect(JSON.stringify(plan)).toContain('"p":"val","f":0,"t":42');
  });
});

describe("escena de dato contrastado (otras)", () => {
  const fact = {
    title: "Banco Central Europeo",
    description: "banco central de la eurozona",
    summary: "El Banco Central Europeo gestiona el euro.",
    url: "https://es.wikipedia.org/wiki/Banco_Central_Europeo",
    source: "Wikipedia"
  };
  it("muestra el título, el resumen literal y la fuente con su licencia y enlace", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "other", fact });
    expect(result.chart).toBe("fact");
    const texts = flat(plan.root)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "Banco Central Europeo",
        "DATO CONTRASTADO",
        "El Banco Central Europeo gestiona el euro.",
        "Fuente: Wikipedia (CC BY-SA 4.0) · es.wikipedia.org/wiki/Banco_Central_Europeo"
      ])
    );
  });
});

describe("escena de mapa de localización", () => {
  const map = {
    label: "Ceuta",
    lat: 35.89,
    lon: -5.32,
    span: 9,
    kind: "city" as const,
    source: "Natural Earth",
    landPath: "M10,10 L20,10 L20,20Z"
  };
  it("rotula con el literal del texto, dibuja la tierra, la chincheta con ondas y la atribución", () => {
    const { plan, result } = buildNativePlan({ ...input, category: "society", map });
    expect(result.chart).toBe("map");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["UBICACIÓN", "Ceuta", "Mapa: Natural Earth"]));
    expect(nodes.some((n) => n.k === "svg" && String(n.st?.svg).includes('d="M10,10 L20,10 L20,20Z"'))).toBe(true);
    expect(nodes.filter((n) => n.k === "rect" && n.tw?.some((t) => t.p === "s" && t.t === 2.8))).toHaveLength(2);
  });
  it("una escena de datos reales de mayor prioridad desplaza al mapa", () => {
    const quake = {
      mag: 5,
      place: "x",
      lat: 0,
      lon: 0,
      depthKm: 1,
      time: "2026-12-03T10:59Z",
      source: "USGS",
      others: [],
      landPath: "M0,0Z"
    };
    const { result } = buildNativePlan({ ...input, category: "world", quake, map });
    expect(result.chart).toBe("quake");
  });
});

describe("tarjetas de comparación: la cifra con su unidad cabe en la tarjeta", () => {
  it("«27,85%» (la más larga del par) no se sale: las dos cifras comparten tamaño y miden menos que el ancho útil", () => {
    const { plan } = buildNativePlan({
      ...input,
      category: "economy",
      script:
        "Entre 2015 y 2025 los precios subieron un 84,6% frente al 27,85% de los salarios. El Banco de España descarta una burbuja. Cuéntanos qué opinas.",
      dataPoints: [
        { label: "Dato 1", value: 84.6, unit: "%" },
        { label: "Salarial", value: 27.85, unit: "%" }
      ]
    });
    const vals = flat(plan.root).filter(
      (n) =>
        n.k === "text" && n.st?.align === "center" && n.st?.fw === 900 && /^(84,6|27,85)%$/.test(String(n.st?.text))
    );
    expect(vals.length).toBeGreaterThanOrEqual(2);
    const fs = new Set(vals.map((n) => n.st!.fs));
    expect(fs.size).toBe(1);
    for (const v of vals)
      expect(Number(v.st!.fs) * 0.7 * String(v.st!.text).length).toBeLessThanOrEqual(1080 * 0.4 * 0.9);
  });
});

describe("mapa con varias chinchetas", () => {
  it("dibuja un rótulo literal y una chincheta por lugar y enmarca todos", () => {
    const map = {
      label: "España",
      lat: 40.2,
      lon: -3.7,
      span: 22,
      kind: "country" as const,
      pins: [
        { label: "Ceuta", lat: 35.89, lon: -5.32 },
        { label: "Asturias", lat: 43.3, lon: -5.9 },
        { label: "Melilla", lat: 35.29, lon: -2.94 }
      ],
      source: "Natural Earth",
      landPath: "M0,0Z"
    };
    const { plan } = buildNativePlan({ ...input, category: "society", map });
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["España", "Ceuta", "Asturias", "Melilla"]));
    expect(nodes.filter((n) => n.k === "rect" && n.tw?.some((t) => t.p === "s" && t.t === 2.8))).toHaveLength(6); // 3 chinchetas × 2 ondas
  });
});

describe("jornada de liga (escena round)", () => {
  it("se dibuja con título, marcadores y la fuente, y reparte el tiempo como escena de datos", () => {
    const round = {
      league: "La Liga",
      season: "2026-2027",
      round: 15,
      kind: "results" as const,
      source: "TheSportsDB",
      matches: [
        { home: "Barcelona", away: "Celta Vigo", homeScore: 4, awayScore: 1, date: "2026-12-05", main: true },
        { home: "Sevilla", away: "Málaga", homeScore: 6, awayScore: 1, date: "2026-12-06", main: false }
      ]
    };
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Resultados",
      script:
        "Resultados de la jornada de La Liga. El Barcelona goleó 4-1 al Celta. Así queda la jornada completa. Hasta la próxima.",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 20,
      category: "sports",
      round
    });
    expect(result.sceneLayouts).toContain("round");
    const texts = JSON.stringify(plan.root);
    for (const s of ["JORNADA 15 · LA LIGA", "4 - 1", "6 - 1", "Datos: TheSportsDB"]) expect(texts).toContain(s);
  });
});

describe("ascensos y descensos (escena moves)", () => {
  it("dibuja las dos bandas con los equipos y el pie de datos", () => {
    const moves = {
      league: "La Liga",
      season: "2026-2027",
      prevSeason: "2025-2026",
      stay: 17,
      source: "TheSportsDB",
      promoted: [{ name: "Málaga" }, { name: "Racing de Santander" }],
      relegated: [{ name: "Girona" }]
    };
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Quién sube",
      script:
        "La liga española ya tiene a todos sus equipos. Suben el Málaga y el Racing. Baja el Girona. Hasta la próxima.",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 20,
      category: "sports",
      moves
    });
    expect(result.sceneLayouts).toContain("moves");
    const s = JSON.stringify(plan.root);
    for (const x of [
      "LA LIGA 2026-2027",
      "SUBEN A PRIMERA",
      "BAJAN DE PRIMERA",
      "Málaga",
      "Girona",
      "Siguen 17 equipos"
    ])
      expect(s).toContain(x);
  });
});

describe("grupo de equipos (escena crests) y marcadores de baloncesto", () => {
  it("dibuja un escudo (o iniciales) y un nombre por equipo", () => {
    const crests = {
      title: "Fútbol",
      source: "TheSportsDB",
      teams: [{ name: "Barcelona", badgePath: "/tmp/b.png" }, { name: "Real Madrid" }, { name: "Sevilla" }]
    };
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Candidatos",
      script: "El Barcelona, el Real Madrid y el Sevilla son candidatos. Tres escudos. Hasta pronto amigos.",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 20,
      category: "sports",
      crests
    });
    expect(result.sceneLayouts).toContain("crests");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining(["FÚTBOL", "Barcelona", "Real Madrid", "Sevilla", "RM", "Escudos: TheSportsDB"])
    );
    expect(nodes.some((n) => n.k === "img" && n.st?.path === "/tmp/b.png")).toBe(true);
  });
  it("un marcador de tres cifras (116-78) se dibuja con cifras más pequeñas y separadas", () => {
    const mk = (hs: number, as: number) =>
      buildNativePlan({
        template: "news-vertical",
        projectDir: "/tmp/x",
        title: "t",
        script: "El Madrid ganó con claridad. Un partido espectacular. Hasta pronto.",
        audioPath: "/tmp/a.mp3",
        audioDurationSec: 18,
        category: "sports",
        score: {
          league: "Liga ACB",
          date: "2026-12-06",
          status: "FT",
          home: "A",
          away: "B",
          homeScore: hs,
          awayScore: as,
          source: "TheSportsDB"
        }
      });
    const fs = (p: ReturnType<typeof mk>) =>
      flat(p.plan.root)
        .filter((n) => n.k === "counter")
        .map((n) => n.st?.fs);
    const x = (p: ReturnType<typeof mk>) =>
      flat(p.plan.root)
        .filter((n) => n.k === "counter")
        .map((n) => n.x);
    expect(Number(fs(mk(116, 78))[0])).toBeLessThan(Number(fs(mk(2, 1))[0]));
    const [a, b] = x(mk(116, 78)) as number[];
    const [c, d] = x(mk(2, 1)) as number[];
    expect(b! - a!).toBeGreaterThan(d! - c!);
  });
});
