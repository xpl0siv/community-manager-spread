import { describe, expect, it } from "vitest";
import { pickMapPlace, placesMentioned } from "../src/index.js";

describe("lugares con mapa", () => {
  it("devuelve el literal del texto (con tilde y mayúsculas), nunca el alias", () => {
    const h = pickMapPlace("Málaga bate su récord de turistas", "")!;
    expect(h.label).toBe("Málaga");
    expect(h.place.name).toBe("malaga");
  });
  it("exige mayúscula inicial: «lima» (fruta) o «palma» (árbol) no son lugares", () => {
    expect(placesMentioned("Zumo", "El zumo de lima y la palma datilera, lima, lima")).toEqual([]);
  });
  it("«Palma de Mallorca» cuenta una vez, no también como «Palma»", () => {
    const h = placesMentioned("x", "Palma de Mallorca crece")[0]!;
    expect(h.label).toBe("Palma de Mallorca");
    expect(h.count).toBe(1);
  });
  it("solo merece mapa si está en el titular o se nombra dos veces", () => {
    expect(pickMapPlace("El paro baja", "Ocurrió en Sevilla")).toBeUndefined();
    expect(pickMapPlace("El paro baja", "En Sevilla. Y de nuevo Sevilla.")?.label).toBe("Sevilla");
    expect(pickMapPlace("Ceuta lidera la subida", "")?.place.kind).toBe("city");
  });
  it("el titular pesa más que el cuerpo y gana el más mencionado", () => {
    const h = pickMapPlace("Barcelona y Madrid", "Madrid Madrid")!;
    expect(h.label).toBe("Madrid");
  });
  it("las coordenadas del catálogo son plausibles", () => {
    for (const x of placesMentioned("Madrid Tokio Lima Sevilla Sidney Nueva York", "")) {
      expect(Math.abs(x.place.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(x.place.lon)).toBeLessThanOrEqual(180);
    }
  });
});
