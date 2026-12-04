import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { airLevel, contrastTemperature, detectLocalKind, resolveLocal, weatherCode } from "../src/index.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const NOW = new Date("2026-12-04T20:00:00Z");

const geo = {
  results: [{ name: "Valencia", latitude: 39.47, longitude: -0.38, admin1: "Comunidad Valenciana", country: "España" }]
};
const forecast = {
  current: { time: "2026-12-04T21:00", temperature_2m: 17.4, weather_code: 2, wind_speed_10m: 12.3 },
  daily: {
    time: ["2026-12-04", "2026-12-05", "2026-12-06"],
    temperature_2m_max: [19, 21, 16],
    temperature_2m_min: [11, 12, 9],
    precipitation_sum: [0, 4.2, 12.5],
    weather_code: [2, 61, 95]
  }
};
const airData = { current: { time: "2026-12-04T20:00", european_aqi: 50, pm2_5: 11, pm10: 16.2 } };
const fake = (calls: string[] = []) =>
  (async (url: string) => {
    calls.push(url);
    if (url.includes("geocoding-api")) return json(geo);
    if (url.includes("air-quality-api")) return json(airData);
    if (url.includes("api.open-meteo.com/v1/forecast")) return json(forecast);
    throw new Error(`url inesperada ${url}`);
  }) as unknown as typeof fetch;

describe("detección y escalas", () => {
  it("distingue calidad del aire (prioridad) y tiempo; ignora el resto", () => {
    expect(detectLocalKind("Alerta por mala calidad del aire", "")).toBe("air");
    expect(detectLocalKind("Ola de calor con 40 grados", "")).toBe("weather");
    expect(detectLocalKind("El tiempo que perdemos en el tráfico", "")).toBeUndefined(); // «tiempo» solo no basta
    expect(detectLocalKind("Contaminación y calor", "")).toBe("air");
  });
  it("códigos WMO → descripción e icono; EAQI → tramos de la AEMA", () => {
    expect(weatherCode(0)).toEqual({ label: "Despejado", icon: "weather-sunny" });
    expect(weatherCode(61).icon).toBe("weather-rainy");
    expect(weatherCode(95).icon).toBe("weather-lightning-rainy");
    expect(weatherCode(73).icon).toBe("weather-snowy");
    expect([10, 30, 50, 70, 90, 150].map((v) => airLevel(v).key)).toEqual([
      "good",
      "fair",
      "moderate",
      "poor",
      "verypoor",
      "extreme"
    ]);
  });
});

describe("datos reales (Open-Meteo simulado)", () => {
  it("tiempo: ciudad geocodificada, temperatura, viento, tres días y contraste con los grados del texto", async () => {
    const calls: string[] = [];
    const r = (await resolveLocal("Ola de calor en Valencia: 19 grados", "", "Valencia", {
      fetch: fake(calls),
      now: () => NOW
    }))!;
    expect(r.data).toMatchObject({
      kind: "weather",
      place: "Valencia",
      region: "Comunidad Valenciana",
      source: "Open-Meteo"
    });
    expect(r.data.weather).toMatchObject({ temp: 17.4, wind: 12.3, label: "Poco nuboso", icon: "cloud-sun" });
    expect(r.data.weather!.days.map((d) => [d.max, d.min, d.icon])).toEqual([
      [19, 11, "cloud-sun"],
      [21, 12, "weather-rainy"],
      [16, 9, "weather-lightning-rainy"]
    ]);
    expect(r.contrast).toEqual({ ok: true, said: 19 });
    expect(calls[0]).toContain("name=Valencia");
    expect(calls[1]).toContain("latitude=39.47&longitude=-0.38");
  });
  it("contraste: una temperatura que no está cerca de ninguna real se marca", () => {
    const w = {
      temp: 17,
      wind: 0,
      label: "",
      icon: "",
      days: [{ date: "d", max: 19, min: 11, rain: 0, label: "", icon: "" }]
    };
    expect(contrastTemperature("hará 40 grados", w)).toEqual({ ok: false, said: 40 });
    expect(contrastTemperature("máxima de 20°", w)).toEqual({ ok: true, said: 20 });
    expect(contrastTemperature("sin cifra", w)).toBeUndefined();
  });
  it("aire: índice, partículas y tramo; sin ciudad o sin palabra clave no hay datos", async () => {
    const r = (await resolveLocal("Mala calidad del aire en Valencia", "", "Valencia", {
      fetch: fake(),
      now: () => NOW
    }))!;
    expect(r.data.air).toEqual({ aqi: 50, pm25: 11, pm10: 16.2, level: { key: "moderate", label: "Moderada" } });
    expect(r.contrast).toBeUndefined();
    expect(await resolveLocal("Mala calidad del aire", "", undefined, { fetch: fake() })).toBeUndefined();
    expect(await resolveLocal("Un concierto en Valencia", "", "Valencia", { fetch: fake() })).toBeUndefined();
  });
  it("rechaza respuestas absurdas, usa caché y un fallo no rompe el vídeo", async () => {
    const msgs: string[] = [];
    const absurd = (async (u: string) =>
      u.includes("geocoding")
        ? json(geo)
        : json({
            current: { temperature_2m: 999, weather_code: 1 },
            daily: forecast.daily
          })) as unknown as typeof fetch;
    expect(
      await resolveLocal("Calor en Valencia", "", "Valencia", { fetch: absurd, log: (m) => msgs.push(m) })
    ).toBeUndefined();
    expect(msgs[0]).toMatch(/no válida/);
    const dir = await mkdtemp(path.join(os.tmpdir(), "loc-"));
    const calls: string[] = [];
    await resolveLocal("Calor en Valencia", "", "Valencia", { fetch: fake(calls), cacheDir: dir, now: () => NOW });
    const n = calls.length;
    await resolveLocal("Calor en Valencia", "", "Valencia", { fetch: fake(calls), cacheDir: dir, now: () => NOW });
    expect(calls.length).toBe(n);
    const down = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    expect(
      await resolveLocal("Calor en Valencia", "", "Madrid", { fetch: down, log: (m) => msgs.push(m) })
    ).toBeUndefined();
    expect(msgs.at(-1)).toMatch(/HTTP 429/);
    const nowhere = (async () => json({})) as unknown as typeof fetch;
    expect(
      await resolveLocal("Calor en Atlantis", "", "Atlantis", { fetch: nowhere, log: (m) => msgs.push(m) })
    ).toBeUndefined();
    expect(msgs.at(-1)).toMatch(/no se encontró «Atlantis»/);
  });
});
