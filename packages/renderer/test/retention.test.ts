import { describe, expect, it } from "vitest";
import { aggregateRetention, analyzeRetention, retentionAt, type VideoTimeline } from "../src/retention.js";

// Curva SINTÉTICA de forma conocida (no son datos de audiencia): 100 % → 80 % lineal en 10 s, cae al 40 % entre 10 y 12 s y luego plana.
const curve = [
  { at: 0, ratio: 1 },
  { at: 0.5, ratio: 0.8 },
  { at: 0.6, ratio: 0.4 },
  { at: 1, ratio: 0.4 }
];
const tl: VideoTimeline = {
  scenes: [
    { layout: "hero", start: 0, end: 4 },
    { layout: "duo", start: 4, end: 10, clip: true },
    { layout: "stat", start: 10, end: 14 },
    { layout: "cta", start: 14, end: 20 }
  ],
  captions: [
    { start: 0, duration: 4, text: "Gancho" },
    { start: 4, duration: 6, text: "Desarrollo con clip" },
    { start: 10, duration: 4, text: "La cifra que aburre" },
    { start: 14, duration: 6, text: "Cierre" }
  ]
};

describe("retención real: curva × línea de tiempo", () => {
  it("interpola la audiencia en cualquier segundo", () => {
    expect(retentionAt(curve, 20, 5)).toBeCloseTo(0.9);
    expect(retentionAt(curve, 20, 11)).toBeCloseTo(0.6);
    expect(retentionAt(curve, 20, 99)).toBe(0.4);
  });
  it("señala la escena y la frase donde se va la gente", () => {
    const r = analyzeRetention(curve, 20, tl)!;
    expect(r.hook3s).toBeCloseTo(0.94);
    const stat = r.scenes.find((s) => s.layout === "stat")!;
    expect(stat.rel).toBeGreaterThan(2);
    expect(r.scenes.find((s) => s.layout === "duo")!.clip).toBe(true);
    expect(r.leaks[0]).toMatchObject({ layout: "stat" });
    expect(r.leaks[0]!.text).toContain("La cifra que aburre");
    expect(r.leaks[0]!.t).toBeGreaterThanOrEqual(9.5);
    expect(r.leaks[0]!.t).toBeLessThan(12);
  });
  it("sin curva no hay informe (nada se inventa)", () => {
    expect(analyzeRetention([], 20, tl)).toBeUndefined();
    expect(analyzeRetention(curve, 0, tl)).toBeUndefined();
  });
  it("agrega varios vídeos y solo concluye con muestra suficiente", () => {
    const one = analyzeRetention(curve, 20, tl)!;
    const few = aggregateRetention([one]);
    expect(few.videos).toBe(1);
    expect(few.notes.join(" ")).toMatch(/pocos datos/);
    expect(few.notes.join(" ")).not.toMatch(/stat.*pierden/);
    const many = aggregateRetention(Array.from({ length: 6 }, () => one));
    expect(many.notes.join(" ")).toMatch(/«stat» pierden audiencia/);
    expect(many.byLayout[0]!.layout).toBe("stat");
    expect(aggregateRetention([]).notes[0]).toMatch(/Aún no hay curvas/);
  });
});
