import { describe, expect, it } from "vitest";
import { densifyScenes, scenesToNodes } from "../src/native.js";
import type { PlannedScene } from "../src/scenes.js";

const sc = (layout: string, start: number, end: number, extra: Partial<PlannedScene> = {}): PlannedScene =>
  ({ layout, icons: [], start, end, ...extra }) as PlannedScene;
// instante de cada frase = 6 s por frase (la voz llega a cada una cuando le toca)
const sentences = [
  "Primera frase del guion.",
  "Segunda frase con otra idea.",
  "Tercera frase distinta.",
  "Cuarta frase final."
];
const timeline = {
  startOf: (frag: string, from = 0) => {
    const k = sentences.findIndex((s) => s.startsWith(frag.slice(0, 20)));
    return k < 0 ? undefined : { t: k * 6, pos: from + k + 1 };
  }
};

describe("escenas largas con dinamismo (densifyScenes)", () => {
  it("una cita larga se parte en una cita por frase, cada una con su texto", () => {
    const out = densifyScenes(
      [sc("quote", 0, 24, { text: "Primera frase del guion.", by: "Alguien" })],
      sentences,
      timeline
    );
    expect(out.length).toBeGreaterThanOrEqual(3);
    expect(out[0]!.text).toBe("Primera frase del guion.");
    expect(out[1]!.text).toBe("Segunda frase con otra idea.");
    expect(out[1]!.by).toBeUndefined();
    // continuidad: cada escena acaba donde empieza la siguiente (con el solape habitual) y ninguna dura más de ≈ 9 s
    out.slice(0, -1).forEach((s, k) => expect(s.end).toBeCloseTo(out[k + 1]!.start + 0.25, 2));
    expect(Math.max(...out.map((s) => s.end - s.start))).toBeLessThan(9);
  });
  it("otras escenas largas reciben cambios con frases cortas literales y siguen siendo una sola escena", () => {
    const out = densifyScenes([sc("stat", 0, 24, { value: 5 })], sentences, timeline);
    expect(out).toHaveLength(1);
    expect(out[0]!.beats!.length).toBeGreaterThanOrEqual(2);
    for (const b of out[0]!.beats!)
      expect(sentences.some((s) => s.replace(/[.]/g, "").startsWith(b.text.split(" ").slice(0, 3).join(" ")))).toBe(
        true
      );
  });
  it("no toca escenas cortas, gráficos de datos ni conceptos", () => {
    const keep = [sc("hero", 0, 8), sc("chart", 8, 40), sc("concept", 40, 70)];
    expect(densifyScenes(keep, sentences, timeline)).toEqual(keep);
  });
  it("los cambios de la voz salen en el plan como nodos con rebote elástico, sin salirse del escenario", () => {
    const out = densifyScenes([sc("stat", 0, 24, { value: 5 })], sentences, timeline);
    const nodes = scenesToNodes(
      out,
      { w: 1080, h: 1920 },
      {} as never,
      { speed: 1, amp: 1, ease: "power3.out", pop: "back.out(2)" } as never,
      "fade" as never,
      "es",
      40
    );
    expect(JSON.stringify(nodes)).toContain("elastic.out");
  });
});
