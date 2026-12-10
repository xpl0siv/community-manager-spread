import { describe, expect, it } from "vitest";
import { mergeCues, splitForTts, synthesizeParallel } from "../src/parallel.js";

const text = (n: number, w = 12) =>
  Array.from(
    { length: n },
    (_, k) => `Esta es la frase número ${k + 1} ${"de relleno ".repeat(Math.max(0, w - 6)).trim()}.`
  ).join(" ");

describe("voz en partes concurrentes", () => {
  it("reparte por frases (nunca corta una), equilibrado y sin perder texto", () => {
    const t = text(12);
    for (const n of [1, 2, 3, 4]) {
      const parts = splitForTts(t, n);
      expect(parts).toHaveLength(n);
      expect(parts.join(" ")).toBe(t.replace(/\s+/g, " ").trim());
      for (const p of parts) expect(p).toMatch(/[.!?…]$/); // termina en una frase completa
      const sizes = parts.map((p) => p.length);
      expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(2.2);
    }
  });
  it("con pocas frases no inventa partes vacías", () => {
    expect(splitForTts("Una sola frase corta.", 3)).toEqual(["Una sola frase corta."]);
    const two = splitForTts("Primera frase. Segunda frase.", 3);
    expect(two).toEqual(["Primera frase.", "Segunda frase."]);
  });
  it("une las marcas de tiempo desplazando cada parte lo que duran las anteriores", () => {
    const m = mergeCues([
      { cues: [{ start: 0.1, end: 0.5, text: "a" }], durationSec: 2 },
      {
        cues: [
          { start: 0, end: 0.4, text: "b" },
          { start: 0.5, end: 1, text: "c" }
        ],
        durationSec: 3
      },
      { cues: [{ start: 0.2, end: 0.6, text: "d" }], durationSec: 1 }
    ]);
    expect(m.map((c) => [c.text, c.start, c.end])).toEqual([
      ["a", 0.1, 0.5],
      ["b", 2, 2.4],
      ["c", 2.5, 3],
      ["d", 5.2, 5.6]
    ]);
  });

  const mk = () => {
    const calls: { text: string; at: number }[] = [];
    let active = 0,
      peak = 0;
    const synth = async (o: { text: string; outPath: string }) => {
      active++;
      peak = Math.max(peak, active);
      calls.push({ text: o.text, at: Date.now() });
      await new Promise((r) => setTimeout(r, 40));
      active--;
      return { cues: [{ start: 0, end: 1, text: o.text.split(" ")[3] ?? "x" }], source: "words" as const };
    };
    return { synth, calls, peak: () => peak };
  };
  it("sintetiza las partes A LA VEZ (no una tras otra), las une y devuelve las marcas con su desplazamiento", async () => {
    const m = mk();
    let concat: string[] = [];
    const prog: [number, number][] = [];
    const t0 = Date.now();
    const r = await synthesizeParallel({
      text: text(24, 14),
      outPath: "/tmp/out.mp3",
      voice: "es-ES-ElviraNeural",
      maxParts: 3,
      minWordsPerPart: 40,
      onProgress: (d, t) => prog.push([d, t]),
      deps: { synth: m.synth, duration: async () => 10, concat: async (files) => void (concat = files) }
    });
    expect(r.parts).toBe(3);
    expect(m.peak()).toBe(3); // tres a la vez
    expect(Date.now() - t0).toBeLessThan(40 * 3); // ≈ una petición, no tres
    expect(concat).toHaveLength(3);
    expect(r.cues.map((c) => c.start)).toEqual([0, 10, 20]);
    expect(r.source).toBe("words");
    expect(prog[0]).toEqual([0, 3]);
    expect(prog.at(-1)).toEqual([3, 3]);
  });
  it("un guion corto va en una sola petición", async () => {
    const m = mk();
    const r = await synthesizeParallel({
      text: text(3),
      outPath: "/tmp/o.mp3",
      voice: "es-ES-ElviraNeural",
      deps: { synth: m.synth }
    });
    expect(r.parts).toBe(1);
    expect(m.calls).toHaveLength(1);
  });
  it("si una parte falla, vuelve a una sola petición con el texto completo (siempre correcta)", async () => {
    let n = 0;
    const synth = async (o: { text: string }) => {
      if (++n === 2) throw new Error("red");
      return { cues: [], source: "none" as const, ...(o.text ? {} : {}) };
    };
    const r = await synthesizeParallel({
      text: text(24, 14),
      outPath: "/tmp/o.mp3",
      voice: "es-ES-ElviraNeural",
      maxParts: 3,
      minWordsPerPart: 40,
      deps: { synth, duration: async () => 5, concat: async () => undefined }
    });
    expect(r.parts).toBe(1);
  });
});

describe("partes de la voz: no se corta en siglas ni en decimales", () => {
  it("«EE.UU. fue del 3.5» se queda en la misma parte", () => {
    const t =
      "La inflación de EE.UU. fue del 3.5 por ciento en noviembre. El dato sorprendió a los mercados. Los bonos subieron. La Fed decidirá en enero.";
    const parts = splitForTts(t, 3);
    expect(parts.some((p) => p.includes("EE.UU. fue del 3.5 por ciento"))).toBe(true);
    expect(parts.join(" ")).toBe(t);
  });
  it("con voces intercaladas cada parte usa una voz distinta, por frases completas, y los tiempos siguen sumando", async () => {
    const used: [string, string][] = [];
    const r = await synthesizeParallel({
      text: text(12, 10),
      outPath: "x.mp3",
      voice: "es-ES-AlvaroNeural",
      voices: ["es-ES-AlvaroNeural", "es-ES-ElviraNeural"],
      deps: {
        synth: async (o) => {
          used.push([o.voice, o.text]);
          return { cues: [{ start: 0, end: 1, text: "w" }], source: "words" as const };
        },
        duration: async () => 2,
        concat: async () => undefined
      }
    });
    expect(r.parts).toBeGreaterThanOrEqual(2);
    expect(used.map((u) => u[0])).toEqual(
      used.map((_, i) => (i % 2 === 0 ? "es-ES-AlvaroNeural" : "es-ES-ElviraNeural"))
    );
    for (const [, t] of used) expect(t).toMatch(/[.!?…]$/);
    expect(r.cues.map((c) => c.start)).toEqual(r.cues.map((_, i) => i * 2));
  });
});
