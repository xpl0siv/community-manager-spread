import { describe, expect, it } from "vitest";
import { detectConcepts, detectMacroMoves } from "../src/concepts.js";

const kinds = (t: string) => detectMacroMoves(t, 3).map((c) => c.kind);

describe("conceptos macro: la dirección del gráfico sale de lo que dice el texto", () => {
  it("subidas → tendencia alcista, con el literal del texto", () => {
    expect(kinds("El euríbor sube por tercer mes")).toEqual(["uptrend"]);
    expect(detectMacroMoves("El euríbor sube por tercer mes", 1)[0]!.label.toLowerCase()).toContain("euríbor sube");
  });
  it("caídas → tendencia bajista", () => {
    expect(kinds("El Ibex 35 cae un 2% por los aranceles")).toEqual(["downtrend"]);
    expect(kinds("La inflación baja al 2,8%")).toEqual(["downtrend"]);
    expect(kinds("El precio del petróleo se desploma")).toEqual(["downtrend"]);
  });
  it("sin sujeto financiero no se dispara", () => {
    expect(kinds("Una persona sube la escalera")).toEqual([]);
  });
  it("no contamina detectConcepts (tutoriales)", () => {
    expect(detectConcepts("el IBEX sube", 3)).toEqual([]);
  });
});
