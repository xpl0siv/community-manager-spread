import { describe, expect, it } from "vitest";
import {
  detectQuake,
  fmtTime,
  LAND_PATH,
  magnitudeIn,
  pickQuake,
  placeEs,
  placesIn,
  resolveQuake
} from "../src/index.js";

const NOW = new Date("2026-12-04T12:00:00Z");
const feat = (mag: number, place: string, hoursAgo: number, lon = 0, lat = 0, type = "earthquake") => ({
  properties: { mag, place, time: NOW.getTime() - hoursAgo * 3_600_000, type },
  geometry: { coordinates: [lon, lat, 10] as [number, number, number] }
});
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });

describe("detección", () => {
  it("necesita palabra clave de sismo y un lugar o una magnitud", () => {
    expect(detectQuake("Un terremoto de magnitud 5,7 sacude Alaska", "")).toEqual({ mag: 5.7, places: ["alaska"] });
    expect(detectQuake("Sismo en Japón", "")?.places).toEqual(["japan"]);
    expect(detectQuake("La bolsa se hunde en Japón", "")).toBeUndefined(); // sin palabra clave
    expect(detectQuake("Un terremoto sacude la región", "")).toBeUndefined(); // ni lugar ni magnitud
    expect(placesIn("Turquía y Grecia")).toEqual(expect.arrayContaining(["turkey", "greece"]));
  });
  it("lee la magnitud en las formas habituales", () => {
    expect(magnitudeIn("de magnitud 6,1")).toBe(6.1);
    expect(magnitudeIn("magnitud 7")).toBe(7);
    expect(magnitudeIn("de 6.4 grados en la escala de Richter")).toBe(6.4);
    expect(magnitudeIn("sin cifra")).toBeUndefined();
  });
});

describe("elección del sismo real", () => {
  const feats = [
    feat(5.7, "262 km WSW of Adak, Alaska", 20),
    feat(6.8, "10 km N of Tokyo, Japan", 30),
    feat(5.0, "36 km WNW of Naha, Japan", 100),
    feat(7.1, "ocean", 1, 0, 0, "explosion")
  ];
  it("con magnitud: la más cercana (±0,3) en el lugar; sin ella: solo las últimas 48 h", () => {
    expect(pickQuake(feats, { mag: 5.7, places: ["alaska"] }, NOW)?.properties.place).toMatch(/Adak/);
    expect(pickQuake(feats, { mag: 5.0, places: ["japan"] }, NOW)?.properties.place).toMatch(/Naha/); // hace 100 h pero la noticia da la magnitud
    expect(pickQuake(feats, { places: ["japan"] }, NOW)?.properties.place).toMatch(/Tokyo/); // la de Naha (100 h) queda fuera
    expect(pickQuake(feats, { mag: 9, places: ["alaska"] }, NOW)).toBeUndefined();
    expect(pickQuake(feats, { places: ["alaska", "japan"] }, NOW)?.properties.mag).toBe(6.8); // el mayor reciente
  });
  it("traduce el lugar y formatea la hora", () => {
    expect(placeEs("262 km WSW of Adak, Alaska")).toBe("a 262 km al OSO de Adak, Alaska");
    expect(fmtTime(NOW.getTime())).toBe("2026-12-04T12:00Z");
  });
});

describe("USGS simulado", () => {
  it("resuelve el sismo, sus vecinos y el contraste de la magnitud; un fallo no rompe", async () => {
    const f = (async (u: string) =>
      u.includes("latitude=")
        ? json({ features: [feat(3, "x", 5, 1, 1), feat(5.7, "y", 20, 2, 2)] })
        : json({ features: [feat(5.7, "262 km WSW of Adak, Alaska", 20, 179.7, 51.1)] })) as unknown as typeof fetch;
    const r = (await resolveQuake("Un terremoto de magnitud 5,7 sacude Alaska", "", { fetch: f, now: () => NOW }))!;
    expect(r.data).toMatchObject({ mag: 5.7, depthKm: 10, source: "USGS", time: "2026-12-03T16:00Z" });
    expect(r.data.others).toHaveLength(2);
    expect(r.contrast).toEqual({ ok: true, said: 5.7 });
    const bad = await resolveQuake("Un terremoto de magnitud 6,5 sacude Alaska", "", {
      fetch: (async (u: string) =>
        u.includes("latitude=")
          ? json({ features: [] })
          : json({ features: [feat(5.7, "x Alaska", 20)] })) as unknown as typeof fetch,
      now: () => NOW
    });
    expect(bad).toBeUndefined(); // 6,5 no está a ±0,3 de 5,7: no hay sismo compatible
    const msgs: string[] = [];
    expect(
      await resolveQuake("Sismo en Japón", "", {
        fetch: (async () => new Response("x", { status: 503 })) as unknown as typeof fetch,
        now: () => NOW,
        log: (m) => msgs.push(m)
      })
    ).toBeUndefined();
    expect(msgs[0]).toMatch(/HTTP 503/);
  });
  it("el contorno del mundo es un path válido en grados", () => {
    expect(LAND_PATH.startsWith("M")).toBe(true);
    expect(LAND_PATH.length).toBeGreaterThan(20_000);
  });
});
