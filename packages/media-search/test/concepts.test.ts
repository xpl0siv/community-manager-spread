import { describe, expect, it } from "vitest";
import { categoriesTouched, detectConcepts, loadConcepts, stem } from "../src/concepts.js";

describe("catálogo cerrado de conceptos", () => {
  it("carga los 200 conceptos con su traducción de consulta y 20 categorías", () => {
    const c = loadConcepts();
    expect(c).toHaveLength(200);
    expect(new Set(c.map((x) => x.category)).size).toBe(20);
    expect(c.every((x) => x.en.length > 1)).toBe(true);
    expect(c.find((x) => x.name === "Corazón")?.en).toBe("heart");
  });
  it("detecta por nombre, sinónimo, acentos y plurales", () => {
    const h = (s: string) => detectConcepts(s).map((x) => x.concept.name);
    expect(h("El corazón late")).toContain("Corazón");
    expect(h("Los corazones laten")).toContain("Corazón");
    expect(h("Su coche es nuevo")).toContain("Automóvil"); // sinónimo
    expect(h("La energía solar crece")).toContain("Energía solar");
  });
  it("«energía solar» absorbe a «energía»", () => {
    const n = detectConcepts("La energía solar crece").map((x) => x.concept.name);
    expect(n).not.toContain("Energía");
  });
  it("no detecta conceptos no visuales (abstractos)", () => {
    expect(detectConcepts("La verdad y la justicia importan")).toEqual([]);
  });
  it("cuenta categorías distintas", () => {
    expect(categoriesTouched("Un perro cruza el puente junto al río. El tren llega.").sort()).toEqual([
      "Construcción",
      "Naturaleza",
      "Seres vivos",
      "Transporte"
    ]);
  });
  it("stem quita acentos y plurales", () => {
    expect(stem("Ríos")).toBe(stem("río"));
  });
});
