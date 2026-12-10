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

import { cleanLabel, figureLabel } from "../src/director.js";
describe("etiquetas de cifras", () => {
  it("un adverbio no es una etiqueta; las palabras previas literales sí", () => {
    expect(cleanLabel("respectivamente")).toBe("");
    expect(cleanLabel("aproximadamente")).toBe("");
    expect(cleanLabel("el alquiler medio")).toBe("Alquiler medio");
    expect(figureLabel({ pre: ["el", "precio", "medio", "de", "la"] }, "Dato", 1)).toBe("Precio medio");
    expect(figureLabel({ pre: ["en"] }, "Dato", 2)).toBe("Dato 2");
    expect(figureLabel({ label: "Paro" }, "Dato", 1)).toBe("Paro");
  });
});

describe("diseño: nada se corta ni se trunca", () => {
  const build = (scenes: PlannedScene[]) =>
    scenesToNodes(
      scenes,
      { w: 1080, h: 1920 },
      {} as never,
      { speed: 1, amp: 1, ease: "power3.out", pop: "back.out(2)" } as never,
      "fade" as never,
      "es",
      40
    );
  const texts = (n: unknown): { text: string; fs: number }[] => {
    const out: { text: string; fs: number }[] = [];
    const walk = (x: any) => {
      if (!x || typeof x !== "object") return;
      if (x.st && typeof x.st.text === "string") out.push({ text: x.st.text, fs: x.st.fs });
      for (const v of Object.values(x)) walk(v);
    };
    walk(n);
    return out;
  };
  it("la frase de un cambio de la voz cabe entera (palabras completas, sin «…»)", () => {
    const long = "Cómo afectará esto a los préstamos bancarios que se aceleran en un 3,6% este año";
    const nodes = build([sc("stat", 0, 12, { value: 5, beats: [{ t: 3, text: long }] })]);
    const chip = texts(nodes).find((t) => long.startsWith(t.text.slice(0, 12)));
    expect(chip).toBeDefined();
    expect(chip!.text).not.toContain("…");
    expect(long.startsWith(chip!.text)).toBe(true);
    expect(chip!.text.length * chip!.fs * 0.58).toBeLessThan(1080 - 48);
  });
  it("en la comparación, una palabra larga reduce la etiqueta hasta caber en la tarjeta", () => {
    const nodes = build([
      sc("compare", 0, 6, {
        items: [
          { label: "Respectivamente", value: "44,6", unit: "%" },
          { label: "Parque", value: "1,3", unit: "%" }
        ]
      })
    ]);
    const lab = texts(nodes).find((t) => t.text === "Respectivamente")!;
    expect(lab.text.length * lab.fs * 0.6).toBeLessThanOrEqual(1080 * 0.4 * 0.9 + 1);
  });
});

describe("plan determinista: escenas largas repartidas por frases", () => {
  const infer = (s: string) =>
    s.includes("Segunda") ? ({ layout: "stat", icons: ["trending-up"], value: 5, unit: "%" } as never) : undefined;
  it("corta en las frases, cada tramo con su escena y sin repetir composición seguida", () => {
    const out = densifyScenes([sc("hero", 0, 24, { icons: ["home"] })], sentences, timeline, infer);
    expect(out.length).toBeGreaterThanOrEqual(3);
    expect(out[0]!.layout).toBe("hero");
    expect(out[1]!.layout).toBe("stat"); // la frase 2 sugiere una cifra
    for (let k = 1; k < out.length; k++) {
      expect(out[k]!.start).toBeCloseTo(out[k - 1]!.end, 1); // sin huecos ni solapes
      expect(`${out[k]!.layout}|${out[k]!.icons.join()}`).not.toBe(`${out[k - 1]!.layout}|${out[k - 1]!.icons.join()}`);
    }
    expect(out.at(-1)!.end).toBe(24);
  });
  it("no toca escenas con datos reales (gráfico, resumen…) ni escenas cortas ni sin `infer`", () => {
    expect(densifyScenes([sc("chart", 0, 24)], sentences, timeline, infer)).toHaveLength(1);
    expect(densifyScenes([sc("hero", 0, 5)], sentences, timeline, infer)).toHaveLength(1);
    expect(densifyScenes([sc("hero", 0, 24)], sentences, timeline).every((x) => x.layout === "hero")).toBe(true);
  });
});
