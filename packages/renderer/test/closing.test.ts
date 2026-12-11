import { describe, expect, it } from "vitest";
import { buildCoverPlan, highlightRange } from "../src/cover.js";
import { buildNativePlan, literalIn, type N } from "../src/native.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const base = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Deja de usar enum",
  category: "technology" as const,
  script:
    "Deja de usar enum. Genera código en tiempo de ejecución que casi nunca necesitas. Una constante con as const es JavaScript normal. De ella derivas el tipo. En el siguiente: satisfies. Envíaselo a quien todavía crea un enum.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 24
};
const labels = (p: ReturnType<typeof buildNativePlan>["plan"]) =>
  flat(p.root)
    .filter((n) => n.k === "label")
    .map((n) => String(n.st?.text));

describe("cierre del vídeo", () => {
  it("usa el cierre propio y el siguiente capítulo si están literalmente en el guion", () => {
    const { plan } = buildNativePlan({
      ...base,
      viral: { ask: "Envíaselo a quien todavía crea un enum.", next: "satisfies" }
    });
    expect(labels(plan)).toEqual(
      expect.arrayContaining(["Envíaselo a quien todavía crea un enum.", "Siguiente: satisfies"])
    );
  });
  it("ignora textos que no están en el guion (nada inventado en pantalla)", () => {
    const { plan } = buildNativePlan({ ...base, viral: { ask: "¡Sígueme ya!", next: "genéricos" } });
    const l = labels(plan);
    expect(l).not.toContain("¡Sígueme ya!");
    expect(l.some((t) => t.startsWith("Siguiente"))).toBe(false);
    expect(l).toContain("Guárdalo · Compártelo");
  });
  it("literalIn no distingue mayúsculas ni espacios", () => {
    expect(literalIn("Hola  Mundo cruel", "hola mundo")).toBe("hola mundo");
    expect(literalIn("Hola", "adiós")).toBeUndefined();
  });
});

describe("palabra remarcada en el título de la portada", () => {
  it("toma el texto literal pedido o, si no está, la palabra clave", () => {
    expect(highlightRange("Angular 22 rompe tu change detection", "change detection")).toEqual([4, 5]);
    expect(highlightRange("TypeScript: Deja de usar enum", "ENUM")).toEqual([4, 4]);
    expect(highlightRange("El paro baja un 11,9 %", "inventado")).toEqual([4, 5]);
  });
  it("la portada bold dibuja el titular con el rango en el color de acento", () => {
    const plan = buildCoverPlan({
      variant: "bold",
      format: "tall",
      title: "Deja de usar enum",
      highlight: "enum",
      category: "technology"
    });
    const f = flat(plan.root).find((n) => n.k === "flow")!;
    expect(f.st).toMatchObject({ accentIdx: 3, accentTo: 3, upper: true, va: "bottom" });
  });
});
