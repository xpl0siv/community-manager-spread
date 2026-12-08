import { describe, expect, it } from "vitest";
import { pickMapPlace, pickMapScene, placesMentioned } from "../src/index.js";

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

describe("mapa con varios lugares en el mismo texto", () => {
  it("«Ceuta lideró…, seguida de Asturias y Melilla» en un mapa de España lleva las tres chinchetas con su rótulo literal", () => {
    const r = pickMapScene(
      "El precio de la vivienda en España sube",
      "Ceuta lideró con un 16,7%, seguida de Asturias y Melilla. España vuelve a subir."
    )!;
    expect(r.main.label).toBe("España");
    expect(r.pins.map((p) => p.label).sort()).toEqual(["Asturias", "Ceuta", "Melilla"]);
  });
  it("sin otros lugares cerca no hay chinchetas extra; lugares lejanos no se mezclan", () => {
    expect(pickMapScene("Sevilla estrena metro", "")!.pins).toEqual([]);
    const r = pickMapScene("España y Japón firman", "España. Tokio. España. Tokio.")!;
    expect(r.pins.map((p) => p.label)).not.toContain("Tokio");
  });
  it("una ciudad principal con otras cercanas se incluye a sí misma entre las chinchetas", () => {
    const r = pickMapScene("Madrid y Toledo", "Madrid Toledo")!;
    expect(r.pins.map((p) => p.label).sort()).toEqual(["Madrid", "Toledo"]);
  });
});
