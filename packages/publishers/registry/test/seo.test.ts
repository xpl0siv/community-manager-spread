import { describe, expect, it } from "vitest";
import { seoText } from "@cms/publisher-core";

const n = (s: string) => [...s].length;

describe("seoText: descripción + hashtags para posicionar (≤ 100 en total: el título de YouTube)", () => {
  it("cabe todo: descripción, salto de línea y hashtags normalizados sin repetir", () => {
    expect(
      seoText({
        title: "T",
        description: "ASML multiplicó por 136 su precio.",
        hashtags: ["ASML", "bolsa", "#bolsa", "Bolsa"]
      })
    ).toBe("ASML multiplicó por 136 su precio.\n#ASML #bolsa");
  });
  it("con descripción larga: corta en una frase completa o en una palabra (con «…»), nunca a mitad, y respeta el límite", () => {
    const long =
      "Primera frase con datos del vídeo y algo de contexto útil para buscar. Segunda frase que ya no cabe porque es bastante larga.".repeat(
        3
      );
    const t = seoText({ title: "T", description: long, hashtags: ["bolsa", "acciones", "inversión"] });
    expect(n(t)).toBeLessThanOrEqual(100);
    expect(t.split("\n")[0]).toMatch(/[.…]$/);
    expect(t.split("\n")[1]).toBe("#bolsa #acciones #inversión");
    expect(seoText({ title: "T", description: "x", hashtags: ["a1", "b2", "c3", "d4", "e5"] }).split("\n")[1]).toBe(
      "#a1 #b2 #c3"
    );
    const words = seoText({ title: "T", description: "palabra ".repeat(80), hashtags: [] });
    expect(words.endsWith("palabra…")).toBe(true);
    expect(n(words)).toBeLessThanOrEqual(100);
  });
  it("muchos hashtags: como mucho 3 y al menos el 55 % para la descripción; los emojis cuentan como uno", () => {
    const tags = Array.from({ length: 40 }, (_, k) => `etiqueta${k}`);
    const t = seoText({ title: "T", description: "📉 ".repeat(150), hashtags: tags });
    expect(n(t)).toBeLessThanOrEqual(100);
    expect(n(t.split("\n")[0]!)).toBeGreaterThanOrEqual(50);
    expect(t.split("\n")[1]!.split(" ").length).toBeLessThanOrEqual(3);
  });
  it("sin descripción usa el título; quita los hashtags que vinieran dentro del texto", () => {
    expect(seoText({ title: "Título del vídeo", description: "" })).toBe("Título del vídeo");
    expect(seoText({ title: "T", description: "Texto #repetido aquí", hashtags: ["bolsa"] })).toBe(
      "Texto aquí\n#bolsa"
    );
  });
});
