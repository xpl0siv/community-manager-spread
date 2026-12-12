import { describe, expect, it } from "vitest";
import { alignCaptions, SpeechTimeline } from "../src/speech.js";

const SCRIPT =
  "El pleno aprobó el carril bici. Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros. La oposición criticó la falta de consulta.";
// cues por frase con una pausa de 0,4 s entre frases
const CUES = [
  { start: 0.1, end: 2.1, text: "El pleno aprobó el carril bici." },
  {
    start: 2.5,
    end: 8.5,
    text: "Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros."
  },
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
      {
        start: 3.4,
        end: 9.9,
        text: "Según el concejal, las obras empezarán en septiembre y costarán 1,2 millones de euros."
      },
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
    const { chunks } = alignCaptions(
      "La oposición criticó la falta de consulta a los comerciantes de la zona.",
      [],
      6,
      70
    );
    expect(chunks).toHaveLength(2);
    expect(chunks.map((c) => c.text).join(" ")).toBe(
      "La oposición criticó la falta de consulta a los comerciantes de la zona."
    );
    expect(Math.abs(chunks[0]!.text.length - chunks[1]!.text.length)).toBeLessThan(12);
    const long = alignCaptions(
      "Uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete.",
      [],
      9,
      40
    ).chunks;
    expect(long.every((c) => c.text.length <= 40)).toBe(true);
    expect(long.map((c) => c.text).join(" ")).toBe(
      "Uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete."
    );
    const lens = long.map((c) => c.text.length);
    expect(Math.max(...lens) - Math.min(...lens)).toBeLessThan(16);
  });
  it("prefiere cortar tras una coma cercana", () => {
    const { chunks } =
      alignCaptions(
        "El ministro anunció ayer por la tarde, tras la reunión del consejo, nuevas medidas urgentes.",
        [],
        8,
        60
      ).chunks.length > 1
        ? alignCaptions(
            "El ministro anunció ayer por la tarde, tras la reunión del consejo, nuevas medidas urgentes.",
            [],
            8,
            60
          )
        : { chunks: [] };
    expect(chunks[0]!.text.endsWith(",")).toBe(true);
  });

  describe("palabra activa (karaoke)", () => {
    const words = SCRIPT.split(" ");
    // cues por palabra SIN puntuación y con una pausa tras cada frase
    let t = 0.2;
    const cues = words.map((w) => {
      const c = { start: t, end: t + 0.4, text: w.replace(/[.,]/g, "") };
      t += 0.45 + (/[.]$/.test(w) ? 0.4 : 0);
      return c;
    });
    it("cada palabra recibe el tiempo exacto de su cue, aunque falte la puntuación", () => {
      const { chunks, timeline } = alignCaptions(SCRIPT, cues, t + 0.5, 60);
      expect(timeline.wordLevel).toBe(true);
      const all = chunks.flatMap((c) => c.words);
      expect(all.map((w) => w.text)).toEqual(words);
      all.forEach((w, i) => expect(w.start, `${w.text}`).toBeCloseTo(cues[i]!.start, 1));
    });
    it("palabras ordenadas y contiguas dentro de cada subtítulo; la última llega al final del subtítulo", () => {
      for (const c of alignCaptions(SCRIPT, cues, t + 0.5, 40).chunks) {
        c.words.forEach((w, k) => {
          expect(w.end).toBeGreaterThanOrEqual(w.start);
          if (k > 0) expect(w.start).toBeGreaterThanOrEqual(c.words[k - 1]!.start);
          if (k < c.words.length - 1) expect(w.end).toBeCloseTo(c.words[k + 1]!.start, 2);
        });
        expect(c.words.at(-1)!.end).toBeCloseTo(c.start + c.duration, 2);
        expect(c.words[0]!.start).toBeCloseTo(c.start, 2);
      }
    });
    it("tolera palabras que no coinciden (números leídos distinto) interpolando entre vecinas", () => {
      const bad = cues.map((c) => (c.text === "1,2" ? { ...c, text: "uno" } : c));
      const { chunks, timeline } = alignCaptions(SCRIPT, bad, t + 0.5, 60);
      expect(timeline.wordLevel).toBe(true);
      const w = chunks.flatMap((c) => c.words).find((x) => x.text === "1,2")!;
      const i = words.indexOf("1,2");
      expect(w.start).toBeGreaterThanOrEqual(cues[i - 1]!.start);
      expect(w.start).toBeLessThanOrEqual(cues[i + 1]!.start);
    });
    it("con cues de frase las palabras se interpolan dentro de la frase (sin alineación directa)", () => {
      const { chunks, timeline } = alignCaptions(SCRIPT, CUES, 12, 80);
      expect(timeline.wordLevel).toBe(false);
      const ws = chunks.flatMap((c) => c.words);
      expect(ws[0]!.start).toBeCloseTo(0.1, 1);
      expect(ws.find((w) => w.text === "septiembre")!.start).toBeGreaterThan(5);
      expect(ws.find((w) => w.text === "septiembre")!.start).toBeLessThan(8.5);
    });
    it("cues que no se parecen al guion no se usan", () => {
      const junk = words.map((_, i) => ({ start: i, end: i + 0.5, text: `zzz${i}` }));
      expect(new SpeechTimeline(SCRIPT, junk, 30).wordLevel).toBe(false);
    });
  });
});

const parts = (s: string) => alignCaptions(s, [], 20, 70).chunks.map((c) => c.text);

describe("subtítulos legibles en cualquier fotograma (la plataforma puede tomar cualquiera como miniatura)", () => {
  it("no corta tras artículo, preposición o conjunción, ni entre cifra y unidad, ni dentro de un nombre propio", () => {
    const bad = [/ por$/, / el$/, / la$/, / de$/, / y$/, /\d$/, /Reserva$/];
    const cases = [
      "Bitcoin pierde un 19,3 por ciento en el último mes y cae por debajo de los 60.000 dólares por primera vez desde marzo.",
      "El BCE sitúa el tipo de depósito en el 2,50 % y la Reserva Federal mantiene el techo del tipo en el 4,00 %, mientras la inflación en España sube al 4,1 % en noviembre."
    ];
    for (const c of cases) {
      const ps = parts(c);
      expect(ps.length).toBeGreaterThan(1);
      for (const p of ps.slice(0, -1)) for (const b of bad) expect(p, p).not.toMatch(b);
      expect(ps.join(" ")).toBe(c); // nada se pierde ni se reordena
    }
  });
  it("un trozo que suena entero bajo la portada se une al siguiente si su frase sigue (sin «…cubre por completo el de…» suelto)", async () => {
    const { joinHiddenChunks } = await import("../src/native/application/build/captions.js");
    const s =
      "La envolvente alcista es una vela verde cuyo cuerpo cubre por completo el de la vela roja anterior. Suele aparecer tras una bajada.";
    const { chunks } = alignCaptions(s, [], 10, 70);
    expect(chunks[0]!.text.endsWith(".")).toBe(false);
    const until = chunks[0]!.start + chunks[0]!.duration + 0.05; // la portada tapa entero el primer trozo
    const out = joinHiddenChunks(chunks, until);
    expect(out[0]!.text.startsWith("La envolvente alcista")).toBe(true);
    expect(out[0]!.words.length).toBe(chunks[0]!.words.length + chunks[1]!.words.length);
    // sin portada, nada cambia; una frase oculta que ya terminó no se arrastra
    expect(joinHiddenChunks(chunks, 0)).toEqual(chunks);
    const two = alignCaptions("Primera frase corta. Segunda frase que se ve.", [], 6, 70).chunks;
    expect(joinHiddenChunks(two, two[0]!.start + two[0]!.duration + 0.05)[0]!.text).toBe("Segunda frase que se ve.");
  });
});
