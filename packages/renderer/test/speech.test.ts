import { describe, expect, it } from "vitest";
import { alignCaptions, SpeechTimeline } from "../src/speech.js";

const SCRIPT = "El pleno aprobó el carril bici. Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros. La oposición criticó la falta de consulta.";
// cues por frase con una pausa de 0,4 s entre frases
const CUES = [
  { start: 0.1, end: 2.1, text: "El pleno aprobó el carril bici." },
  { start: 2.5, end: 8.5, text: "Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros." },
  { start: 8.9, end: 11.5, text: "La oposición criticó la falta de consulta." }
];

describe("alineación de subtítulos con el audio", () => {
  it("cada frase empieza exactamente cuando empieza su cue (no por reparto de caracteres)", () => {
    const { chunks } = alignCaptions(SCRIPT, CUES, 12, 80);
    const startOf = (txt: string) => chunks.find((c) => c.text.startsWith(txt))!.start;
    expect(startOf("El pleno")).toBeCloseTo(0.1, 1);
    expect(startOf("Según el concejal")).toBeCloseTo(2.5, 1);
    expect(startOf("La oposición")).toBeCloseTo(8.9, 1);
  });
  it("con locución irregular (pausas largas) el reparto por longitud se desfasa y los cues no", () => {
    const slow = [
      { start: 0.1, end: 2.1, text: "El pleno aprobó el carril bici." },
      { start: 3.4, end: 9.9, text: "Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros." },
      { start: 11.2, end: 13.6, text: "La oposición criticó la falta de consulta." }
    ];
    const prop = alignCaptions(SCRIPT, [], 14, 80).chunks.find((c) => c.text.startsWith("La oposición"))!.start;
    const real = alignCaptions(SCRIPT, slow, 14, 80).chunks.find((c) => c.text.startsWith("La oposición"))!.start;
    expect(real).toBeCloseTo(11.2, 1);
    expect(Math.abs(prop - real)).toBeGreaterThan(0.5);
  });
  it("subtítulos ordenados, sin huecos ni solapes, y el último cubre el final", () => {
    const { chunks, timeline } = alignCaptions(SCRIPT, CUES, 12, 40);
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i]!.start).toBeGreaterThanOrEqual(chunks[i - 1]!.start);
      expect(chunks[i - 1]!.start + chunks[i - 1]!.duration).toBeCloseTo(chunks[i]!.start, 2);
    }
    const last = chunks.at(-1)!;
    expect(last.start + last.duration).toBeGreaterThanOrEqual(timeline.endSec);
    expect(chunks.every((c) => c.text.length <= 40 || !c.text.includes(" "))).toBe(true);
    expect(chunks.map((c) => c.text).join(" ")).toBe(SCRIPT);
  });
  it("cues por palabra: la palabra clave cae en su momento real", () => {
    const words = SCRIPT.split(" ");
    const cues = words.map((w, i) => ({ start: i * 0.5, end: i * 0.5 + 0.45, text: w }));
    const tl = new SpeechTimeline(SCRIPT, cues, words.length * 0.5);
    const i = words.indexOf("septiembre");
    expect(tl.find(["septiembre"])).toBeCloseTo(i * 0.5, 1);
    expect(tl.find(["1,2"])).toBeCloseTo(words.indexOf("1,2") * 0.5, 1);
    expect(tl.find(["no existe"])).toBeUndefined();
  });
  it("ignora cues incoherentes con el guion y cae al reparto por longitud", () => {
    const tl = new SpeechTimeline(SCRIPT, [{ start: 0, end: 1, text: "otra cosa" }], 12);
    expect(tl.usesCues).toBe(false);
    expect(tl.at(SCRIPT.length)).toBeCloseTo(12, 5);
  });
  it("robusto con guion vacío o espacios raros", () => {
    expect(alignCaptions("", [], 5).chunks).toEqual([]);
    expect(alignCaptions("  Hola   mundo \n adiós.  ", [], 5).chunks.map((c) => c.text)).toEqual(["Hola mundo adiós."]);
  });

  it("parte las frases largas en trozos equilibrados y no deja palabras sueltas", () => {
    const { chunks } = alignCaptions("La oposición criticó la falta de consulta a los comerciantes de la zona.", [], 6, 70);
    expect(chunks).toHaveLength(2);
    expect(chunks.map((c) => c.text).join(" ")).toBe("La oposición criticó la falta de consulta a los comerciantes de la zona.");
    expect(Math.abs(chunks[0]!.text.length - chunks[1]!.text.length)).toBeLessThan(12);
    const long = alignCaptions("Uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete.", [], 9, 40).chunks;
    expect(long.every((c) => c.text.length <= 40)).toBe(true);
    expect(long.map((c) => c.text).join(" ")).toBe("Uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete.");
    const lens = long.map((c) => c.text.length);
    expect(Math.max(...lens) - Math.min(...lens)).toBeLessThan(16);
  });
  it("prefiere cortar tras una coma cercana", () => {
    const { chunks } = alignCaptions("El ministro anunció ayer por la tarde, tras la reunión del consejo, nuevas medidas urgentes.", [], 8, 60).chunks.length > 1
      ? alignCaptions("El ministro anunció ayer por la tarde, tras la reunión del consejo, nuevas medidas urgentes.", [], 8, 60) : { chunks: [] };
    expect(chunks[0]!.text.endsWith(",")).toBe(true);
  });
});

