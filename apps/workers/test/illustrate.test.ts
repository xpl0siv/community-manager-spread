import { describe, expect, it } from "vitest";
import { ART_LAYOUTS, extractSvg, illustrateScenes } from "../src/illustrate.js";

const SCRIPT = "El mar Muerto se seca. Los sumideros se abren bajo la sal. ¿Tú qué opinas?";
const OK = `<svg viewBox="0 0 400 400"><rect x="0" y="0" width="400" height="400" fill="dark" data-anim="fade"/><rect x="0" y="130" width="400" height="120" fill="dim" data-anim="rise"/><rect x="0" y="290" width="400" height="110" fill="dim"/><circle cx="200" cy="200" r="90" fill="accent" data-anim="pop"/><path d="M0 300 L400 300" stroke="light" stroke-width="4" data-anim="draw"/></svg>`;
const base = { baseUrl: "http://x", model: "m", title: "Mar Muerto", script: SCRIPT };

describe("ilustrador (HyperFrames)", () => {
  it("extrae el SVG aunque venga entre ``` o con texto alrededor", () => {
    expect(extractSvg("Aquí tienes:\n```svg\n" + OK + "\n```\nListo")).toBe(OK);
    expect(extractSvg("<think>hmm <svg></svg></think>" + OK)).toBe(OK);
    expect(extractSvg("sin dibujo")).toBe("");
  });
  it("dibuja solo las escenas de iconos; las de datos conservan su plantilla; el máximo se respeta", async () => {
    const calls: string[] = [];
    const out = await illustrateScenes({
      ...base,
      scenes: [
        { layout: "hero", anchor: "El mar Muerto" },
        { layout: "stat" },
        { layout: "rise", anchor: "sumideros" },
        { layout: "crowd", anchor: "opinas" }
      ],
      max: 2,
      ask: async (m) => (calls.push(m[1]!.content), OK)
    });
    expect(out.map((x) => !!x)).toEqual([true, false, true, false]);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("ESCENA 1 de 4");
    expect(calls[1]).toContain("sumideros se abren bajo la sal"); // el tramo es la frase que contiene el ancla
  });
  it("si el SVG no vale, le devuelve los motivos y lo reintenta una vez; si sigue mal, esa escena queda con su plantilla", async () => {
    const seen: string[] = [];
    const logs: string[] = [];
    let n = 0;
    const out = await illustrateScenes({
      ...base,
      scenes: [
        { layout: "hero", anchor: "mar Muerto" },
        { layout: "rise", anchor: "sumideros" }
      ],
      parallel: 1,
      log: (m) => logs.push(m),
      ask: async (m) => {
        seen.push(m[m.length - 1]!.content);
        n++;
        if (n === 1) return `<svg><script>x</script><circle r="1"/></svg>`; // 1.ª escena, intento 1: mal
        if (n === 2) return OK; // 1.ª escena, intento 2: bien
        return "no sé dibujar"; // 2.ª escena: mal las dos veces
      }
    });
    expect(out.map((x) => !!x)).toEqual([true, false]);
    expect(seen[1]).toMatch(/No vale: etiquetas no permitidas/);
    expect(logs.join(" ")).toMatch(/escena 2 descartada/);
  });
  it("si el modelo falla, el vídeo sigue sin arte", async () => {
    const out = await illustrateScenes({
      ...base,
      scenes: [{ layout: "hero", anchor: "mar" }],
      ask: async () => {
        throw new Error("caído");
      }
    });
    expect(out).toEqual([undefined]);
  });
});

describe("formas sugeridas por embeddings", () => {
  it("el prompt incluye las formas del kit más cercanas a la frase cuando hay embeddings", async () => {
    const seen: string[] = [];
    const embed = async (t: string[]) =>
      t.map((x, i) => (i === 0 ? [1, 0] : /volcán|volcano/i.test(x) ? [1, 0] : [0, 1]));
    await illustrateScenes({
      baseUrl: "x",
      model: "m",
      title: "T",
      script: "El volcán entra en erupción.",
      mood: "serio",
      scenes: [{ layout: "hero", anchor: "El volcán entra en erupción", icons: [] }],
      embed: embed as any,
      ask: async (m) => {
        seen.push(m[1]!.content);
        return "<svg></svg>";
      }
    });
    expect(seen[0]).toMatch(/Formas del kit más cercanas por significado a este tramo \(úsalas si encajan\): volcano/);
  });
  it("sin embeddings no añade la línea, y steps/headline también se dibujan", async () => {
    const seen: string[] = [];
    await illustrateScenes({
      baseUrl: "x",
      model: "m",
      title: "T",
      script: "Primero esto. Luego aquello.",
      scenes: [{ layout: "steps", anchor: "Primero esto", icons: [] }],
      ask: async (m) => {
        seen.push(m[1]!.content);
        return "<svg></svg>";
      }
    });
    expect(seen[0]).not.toMatch(/Formas del kit más cercanas/);
    expect(ART_LAYOUTS.has("steps") && ART_LAYOUTS.has("headline")).toBe(true);
  });
});
