import { describe, expect, it } from "vitest";
import { buildCoverPlan, COVER_SIZE, COVER_VARIANTS, SAFE_TALL, thesisHighlight, titleFont } from "../src/cover.js";
import { landLayers, type N } from "../src/native.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const texts = (plan: ReturnType<typeof buildCoverPlan>) =>
  flat(plan.root)
    .filter((n) => n.k === "text")
    .map((n) => String(n.st?.text));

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
const quake = {
  mag: 5.7,
  place: "262 km WSW of Adak, Alaska",
  lat: 51.16,
  lon: 179.76,
  depthKm: 18,
  time: "2026-12-03T10:59Z",
  source: "USGS",
  others: [],
  landPath: "M10,10 L20,10 L20,20Z"
};

describe("portadas (planes)", () => {
  it("las seis variantes existen y cada tamaño es el esperado", () => {
    expect(COVER_VARIANTS).toEqual(["bold", "split", "neon", "market", "score", "quake"]);
    expect(COVER_SIZE).toEqual({ wide: { w: 1280, h: 720 }, tall: { w: 1080, h: 1920 } });
  });

  it("el título se ajusta: más largo, letra más pequeña; nunca se corta una palabra", () => {
    expect(titleFont("Corto", 1000, 3, 150, 60)).toBe(150);
    const long = titleFont(
      "Un titular bastante largo para comprobar el ajuste de líneas en la portada",
      1000,
      3,
      150,
      60
    );
    expect(long).toBeLessThan(150);
    // una palabra de 19 letras en 589 px: el tamaño baja por debajo del mínimo para que quepa entera
    const fs = titleFont("EXTRAORDINARIAMENTE largo", 589, 4, 120, 56);
    expect(fs).toBeLessThan(56);
    expect(19 * fs * 0.72).toBeLessThanOrEqual(589);
    expect(titleFont("x".repeat(200), 1000, 3, 150, 60)).toBe(24);
  });

  it("bold vertical: titular e insignia fuera de la zona que tapan Reels/TikTok/Shorts", () => {
    const { w: W, h: H } = COVER_SIZE.tall;
    const plan = buildCoverPlan({
      variant: "bold",
      format: "tall",
      title: "Angular 22 rompe tu change detection",
      category: "technology"
    });
    const bar = flat(plan.root).find((n) => n.k === "rect" && n.w === Math.round(W * 0.012))!;
    expect(bar.y! + bar.h!).toBeLessThanOrEqual(Math.round(H * (1 - SAFE_TALL.bottom)));
    const title = flat(plan.root).find((n) => n.k === "flow")!;
    expect(title.y).toBeLessThanOrEqual(Math.round(H * (1 - SAFE_TALL.bottom)));
    const badge = flat(plan.root).find((n) => n.k === "group" && n.kids?.some((k) => k.st?.text === "TECNOLOGÍA"))!;
    expect(badge.y).toBeGreaterThanOrEqual(Math.round(H * SAFE_TALL.top));
  });

  it("marcador: goles, nombres, iniciales sin escudo, ganador resaltado y título superpuesto", () => {
    const plan = buildCoverPlan({
      variant: "score",
      format: "wide",
      title: "El Barça gana 2-1",
      category: "sports",
      score
    });
    const t = texts(plan);
    expect(t).toEqual(
      expect.arrayContaining(["2 – 1", "Barcelona", "Atlético Madrid", "BAR", "ATL", "El Barça gana 2-1"])
    );
    const winner = flat(plan.root).find((n) => n.k === "text" && n.st?.text === "Barcelona")!;
    expect(winner.st?.color).not.toBe("#ffffff");
  });

  it("marcador con escudos usa las imágenes", () => {
    const plan = buildCoverPlan({
      variant: "score",
      format: "tall",
      title: "x y z",
      category: "sports",
      score: { ...score, homeBadgePath: "/tmp/h.png", awayBadgePath: "/tmp/a.png" }
    });
    expect(
      flat(plan.root)
        .filter((n) => n.k === "img")
        .map((n) => n.st?.path)
    ).toEqual(["/tmp/h.png", "/tmp/a.png"]);
  });

  it("terremoto: magnitud, lugar traducido, mapa con tierra y tres ondas; sin datos no dibuja la variante", () => {
    const plan = buildCoverPlan({
      variant: "quake",
      format: "wide",
      title: "Terremoto en Alaska",
      category: "world",
      quake
    });
    expect(texts(plan)).toEqual(expect.arrayContaining(["M 5,7", "a 262 km al OSO de Adak, Alaska"]));
    expect(flat(plan.root).some((n) => n.k === "svg" && String(n.st?.svg).includes("M10,10 L20,10 L20,20Z"))).toBe(
      true
    );
    expect(
      flat(plan.root).filter((n) => n.k === "rect" && n.st?.radp === 50 && n.st?.bc).length
    ).toBeGreaterThanOrEqual(3);
    const empty = buildCoverPlan({ variant: "quake", format: "wide", title: "x y z" });
    expect(flat(empty.root).filter((n) => n.k === "svg")).toHaveLength(0);
  });
});

describe("logotipos de tecnologías en la portada «bold»", () => {
  const logo = (c: string) => ({
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="${c}"/></svg>`,
    aspect: 1,
    source: "Simple Icons"
  });
  it("dibuja una ficha por logotipo (máximo 3) y el crédito de la fuente", () => {
    const base = {
      variant: "bold",
      format: "tall",
      title: "Angular 22",
      category: "technology",
      language: "es"
    } as const;
    const sin = JSON.stringify(buildCoverPlan(base).root);
    const con = JSON.stringify(
      buildCoverPlan({ ...base, logos: [logo("#fff"), logo("#3178C6"), logo("#fff"), logo("#fff")] }).root
    );
    expect(sin).not.toContain('"k":"svg"');
    expect(con.match(/"k":"svg"/g)).toHaveLength(3);
    expect(con).toContain("Logotipos: Simple Icons");
  });
});

describe("mapa que cruza la línea de fecha", () => {
  it("dibuja la tierra desplazada ±360° solo cuando la ventana se sale de [0, 360]", () => {
    const style = 'fill="red"';
    expect(landLayers("M1,1Z", 100, 50, style).match(/<path/g)).toHaveLength(1);
    expect(landLayers("M1,1Z", 340, 50, style)).toContain("translate(360 0)");
    expect(landLayers("M1,1Z", -10, 50, style)).toContain("translate(-360 0)");
    expect(landLayers("M1,1Z", -10, 400, style).match(/<path/g)).toHaveLength(3);
  });
});

describe("la moneda y el escudo siempre se ven", () => {
  const market = {
    ticker: "BTC",
    name: "Bitcoin",
    currency: "USDT",
    source: "Binance",
    mark: { icon: "currency-btc" },
    points: [5, 6, 4, 7, 9, 8, 12, 10, 14],
    dates: Array.from({ length: 9 }, (_, k) => `2026-11-${20 + k}`),
    first: 5,
    last: 14,
    changePct: 180,
    high: 14,
    low: 4,
    asOf: "2026-11-28"
  };
  it("portada de bolsa: placa con el icono de la moneda; con glifo, el texto del glifo", () => {
    const withIcon = buildCoverPlan({ variant: "market", format: "wide", title: "Bitcoin sube", market });
    expect(flat(withIcon.root).some((n) => n.k === "svg" && String(n.st?.svg).includes("<svg") && n.st?.color)).toBe(
      true
    );
    const withGlyph = buildCoverPlan({
      variant: "market",
      format: "tall",
      title: "Ether sube",
      market: { ...market, ticker: "ETH", mark: { glyph: "ETH" } }
    });
    expect(texts(withGlyph)).toContain("ETH");
  });
  it("marcador sin escudo: el fondo del club usa su color y las iniciales", () => {
    const plan = buildCoverPlan({
      variant: "score",
      format: "wide",
      title: "x y z",
      category: "sports",
      score: { ...score, homeColor: "#a50044", awayColor: "#cb3524" }
    });
    const fills = flat(plan.root)
      .filter((n) => n.k === "rect" && n.st?.radp === 50)
      .map((n) => n.st?.fill);
    expect(fills).toEqual(expect.arrayContaining(["#a50044", "#cb3524"]));
    expect(texts(plan)).toEqual(expect.arrayContaining(["BAR", "ATL"]));
  });
});

describe("palabra remarcada de la apertura (tesis del gancho)", () => {
  it("elige la negación que está en el titular y en la primera frase del guion", () => {
    expect(thesisHighlight("Comprar y mantener no es seguro", "Comprar y mantener no es seguro. El índice cayó.")).toBe(
      "no"
    );
  });
  it("sin negación, elige la cifra que figura en ambos", () => {
    expect(thesisHighlight("Pierden el 74% con CFD", "El 74% de las cuentas pierde dinero. Lo dice ESMA.")).toBe("74%");
  });
  it("no elige palabras que solo estén en el titular o solo en otra frase del guion", () => {
    expect(thesisHighlight("Bolsa española: no hay prisa", "Hoy el IBEX sube. No hay prisa.")).toBeUndefined();
  });
  it("sin coincidencia devuelve undefined (la portada usa su palabra clave automática)", () => {
    expect(thesisHighlight("Historia del euro", "El euro nació en 1999.")).toBeUndefined();
  });
});
