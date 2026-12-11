import { describe, expect, it } from "vitest";
import { projectTrack, resolveVenue } from "../src/index.js";

const ring = (n: number) =>
  Array.from({ length: n }, (_, i) => [
    7 + 0.02 * Math.cos((i / n) * 2 * Math.PI),
    43.7 + 0.01 * Math.sin((i / n) * 2 * Math.PI)
  ]);
const geo = {
  features: [
    {
      properties: { id: "mc-1929", Name: "Circuit de Monaco" },
      geometry: { type: "LineString", coordinates: ring(100) }
    }
  ]
};
let _calls = 0;
const fake = (async () => (++_calls, new Response(JSON.stringify(geo)))) as unknown as typeof fetch;

describe("recintos", () => {
  it("proyecta el trazado a 0..1000 sin deformar", () => {
    const p = projectTrack(ring(100))!;
    expect(p.track.length).toBeLessThanOrEqual(240);
    const xs = p.track.map((q) => q[0]),
      ys = p.track.map((q) => q[1]);
    expect(Math.max(...xs, ...ys)).toBe(1000);
    expect(Math.min(...xs)).toBe(0);
    expect(p.aspect).toBeGreaterThan(1);
  });
  it("rechaza coordenadas no numéricas o fuera de rango", () => {
    expect(projectTrack([[1, 2]])).toBeUndefined();
    expect(projectTrack(Array.from({ length: 30 }, () => ["x", 1]))).toBeUndefined();
    expect(projectTrack(Array.from({ length: 30 }, (_, i) => [500 + i, 1]))).toBeUndefined();
  });
  it("circuito: solo si la noticia es de F1 y nombra el circuito; el título es el texto literal", async () => {
    const v = await resolveVenue("Mónaco, el circuito más lento de la Fórmula 1", "El Gran Premio es urbano.", {
      fetch: fake
    });
    expect(v).toMatchObject({ kind: "circuit", title: "Mónaco", subtitle: "Circuit de Monaco" });
    expect(v?.track?.length).toBeGreaterThan(20);
    expect(await resolveVenue("Mónaco, paraíso fiscal", "Un país pequeño.", { fetch: fake })).toBeUndefined();
  });
  it("sin red no inventa el trazado", async () => {
    const bad = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await resolveVenue("Silverstone en la Fórmula 1", "", { fetch: bad })).toBeUndefined();
  });
  it("pistas: exige hablar del recinto y deporte claro", async () => {
    expect((await resolveVenue("Medidas del campo de fútbol", "El portero defiende el área.", {}))?.kind).toBe(
      "football"
    );
    expect((await resolveVenue("La pista de tenis", "El tenista saca.", {}))?.kind).toBe("tennis");
    expect((await resolveVenue("La pista de baloncesto", "Los triples.", {}))?.kind).toBe("basketball");
    expect(await resolveVenue("El Madrid gana", "Un gol de penalti.", {})).toBeUndefined();
  });
});
