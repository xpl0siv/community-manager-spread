import { describe, expect, it } from "vitest";
import { expectedGoals, hasPreviewIntent, normCdf, poisson1x2, resolvePreview, toPercents } from "../src/index.js";

describe("estimación de probabilidades", () => {
  it("porcentajes enteros que suman 100", () => {
    for (const p of [
      [1, 1, 1],
      [0.5, 0.3, 0.2],
      [0.333, 0.333, 0.334],
      [0.9, 0.1]
    ]) {
      const r = toPercents(p);
      expect(r.reduce((a, b) => a + b, 0)).toBe(100);
    }
    expect(toPercents([0.5, 0.3, 0.2])).toEqual([50, 30, 20]);
  });
  it("Poisson 1X2 suma 1 y favorece al de más goles esperados", () => {
    const [h, d, a] = poisson1x2(2, 0.8);
    expect(h + d + a).toBeCloseTo(1, 3);
    expect(h).toBeGreaterThan(a);
    const [h2, d2, a2] = poisson1x2(1.2, 1.2);
    expect(h2).toBeCloseTo(a2, 6);
    expect(d2).toBeGreaterThan(0.25);
  });
  it("normal estándar", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 5);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1)).toBeCloseTo(0.1587, 3);
  });
  it("goles esperados: el local con ventaja de campo y fuerzas encogidas; sin muestra no hay estimación", () => {
    const liga = Array.from({ length: 10 }, () => ({ gp: 10, gf: 15, ga: 15 }));
    const [lh, la] = expectedGoals({ gp: 10, gf: 15, ga: 15 }, { gp: 10, gf: 15, ga: 15 }, liga)!;
    expect(lh).toBeGreaterThan(la);
    const [fh] = expectedGoals({ gp: 10, gf: 30, ga: 8 }, { gp: 10, gf: 15, ga: 15 }, liga)!;
    expect(fh).toBeGreaterThan(lh);
    expect(expectedGoals(liga[0]!, liga[1]!, [liga[0]!])).toBeUndefined();
  });
  it("intención: exige previa/probabilidad, no una noticia suelta", () => {
    expect(hasPreviewIntent("Previa de la jornada")).toBe(true);
    expect(hasPreviewIntent("¿Quién ganará el clásico?")).toBe(true);
    expect(hasPreviewIntent("El Barça gana en Balaídos")).toBe(false);
  });
  it("sin fuente (ACB/Euroliga) no inventa probabilidades", async () => {
    const f = (async () => new Response("{}")) as unknown as typeof fetch;
    expect(await resolvePreview("Previa de la ACB: probabilidades", "baloncesto", { fetch: f })).toBeUndefined();
    expect(await resolvePreview("Probabilidades de la Euroliga", "baloncesto", { fetch: f })).toBeUndefined();
  });
});
