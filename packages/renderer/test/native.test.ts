import { describe, expect, it } from "vitest";
import { buildNativePlan, hookPhrase, type N } from "../src/native.js";

const base = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "El Ayuntamiento de Valencia aprueba un nuevo carril bici",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 14,
  script:
    "El Ayuntamiento de Valencia aprobó un carril bici de 4,5 kilómetros. Las obras empezarán en septiembre y costarán 1,2 millones de euros. La oposición criticó la falta de consulta.",
  cues: [],
  language: "es",
  category: "local" as const,
  urgency: 0.2,
  location: "Valencia",
  sourceLabel: "example.com",
  images: [],
  scenes: [
    { layout: "hero", anchor: "El Ayuntamiento de Valencia", icons: ["bicycle"] },
    { layout: "stat", anchor: "carril bici de 4,5", value: 4.5, unit: "km", label: "carril bici" },
    { layout: "place", anchor: "Las obras empezarán", icons: ["pin"], keyword: "Valencia" }
  ]
};
const all = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(all)];
const kinds = (plan: { root: N }) => all(plan.root).map((n) => n.k);

describe("plan nativo", () => {
  it("incluye gancho cinético, zoom punch, efectos de sonido y tarjeta final por defecto", () => {
    const { plan, result } = buildNativePlan(base);
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
    expect(result.scenes).toBeGreaterThanOrEqual(2);
    const nodes = all(plan.root);
    const hook = nodes.find((n) => n.k === "group" && n.vis?.[1] === 2.7);
    expect(hook).toBeTruthy();
    expect(JSON.stringify(hook)).toContain("EL AYUNTAMIENTO".toLowerCase().slice(0, 0) + "El");
    expect(nodes.some((n) => n.k === "label" && String(n.st?.text).startsWith("¿"))).toBe(true); // pregunta final
    expect(plan.sfx?.some((s) => s.k === "hit")).toBe(true);
    expect(plan.sfx?.filter((s) => s.k === "whoosh").length).toBe(result.scenes - 1);
    // «zoom punch»: el fondo tiene tweens de escala
    const bg = plan.root.kids![0]!;
    expect(bg.tw?.some((t) => t.p === "s" && t.t === 1.035)).toBe(true);
  });
  it("cada recurso se puede desactivar", () => {
    const { plan } = buildNativePlan({ ...base, viral: { hook: false, punch: false, sfx: false, cta: false } });
    expect(plan.sfx).toEqual([]);
    expect(plan.root.kids![0]!.tw).toBeUndefined();
    expect(all(plan.root).some((n) => n.k === "label" && String(n.st?.text).startsWith("¿"))).toBe(false);
    expect(all(plan.root).some((n) => n.k === "group" && n.vis?.[1] === 2.7)).toBe(false);
  });
  it("la frase de gancho es la primera frase (≤ 14 palabras) o sus 12 primeras palabras", () => {
    expect(hookPhrase("Primera frase corta. Segunda.")).toBe("Primera frase corta");
    expect(
      hookPhrase(
        "una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis. Otra."
      ).split(" ").length
    ).toBe(12);
  });
  it("la tarjeta final se adapta al idioma y la categoría; el sticker añade su atribución al pie", () => {
    const en = buildNativePlan({
      ...base,
      language: "en",
      category: "sports" as const,
      sticker: { path: "/tmp/s.gif", width: 200, height: 100, credit: "GIF vía GIPHY" }
    });
    expect(all(en.plan.root).some((n) => n.k === "label" && n.st?.text === "Who wins? Tell us below")).toBe(true);
    expect(all(en.plan.root).some((n) => n.k === "gif")).toBe(true);
    expect(JSON.stringify(en.plan.root)).toContain("GIF vía GIPHY");
  });
  it("todos los nodos usan solo tipos conocidos por el reproductor", () => {
    const known = new Set([
      "group",
      "rect",
      "radial",
      "text",
      "words",
      "svg",
      "img",
      "pattern",
      "wedges",
      "counter",
      "label",
      "flow",
      "flowword",
      "hrow",
      "darken",
      "gif"
    ]);
    const { plan } = buildNativePlan(base);
    for (const k of kinds(plan)) expect(known.has(k), k).toBe(true);
  });
});

describe("imagen propia superpuesta (logotipo/marca)", () => {
  const logo = (position: "tl" | "tr" | "center", size: "s" | "m" | "l" = "m", w = 600, h = 200) => ({
    path: "/tmp/ov.png",
    width: w,
    height: h,
    position,
    size
  });
  const find = (plan: { root: N }) => all(plan.root).find((n) => n.k === "img" && n.st?.path === "/tmp/ov.png")!;
  const labelX = (plan: { root: N }, pred: (t: string) => boolean) =>
    all(plan.root).find((n) => n.k === "label" && n.y === 72 && pred(String(n.st?.text)))!.x!; // la insignia y el lugar van en la fila superior (y = margen)
  it("se dibuja dentro del lienzo, sin deformarse, y respeta el tamaño pedido", () => {
    for (const position of ["tl", "tr", "center"] as const)
      for (const size of ["s", "m", "l"] as const) {
        const n = find(buildNativePlan({ ...base, overlay: logo(position, size) }).plan);
        expect(n, `${position}/${size}`).toBeTruthy();
        expect(n.x).toBeGreaterThanOrEqual(0);
        expect(n.x! + n.w!).toBeLessThanOrEqual(1080);
        expect(n.y! + n.h!).toBeLessThanOrEqual(1920);
        expect(Math.abs(n.w! / n.h! - 3)).toBeLessThan(0.1); // la proporción 600×200 se conserva
      }
    expect(find(buildNativePlan({ ...base, overlay: logo("tr", "s") }).plan).w).toBeLessThan(
      find(buildNativePlan({ ...base, overlay: logo("tr", "l") }).plan).w!
    );
    // un logotipo muy alto no invade el título: en las esquinas la altura se limita
    expect(find(buildNativePlan({ ...base, overlay: logo("tl", "l", 300, 900) }).plan).h).toBeLessThanOrEqual(112);
  });
  it("en las esquinas desplaza la insignia (arriba izquierda) o el lugar (arriba derecha) para no taparlos", () => {
    const none = buildNativePlan(base).plan;
    const tl = buildNativePlan({ ...base, overlay: logo("tl") }).plan,
      tr = buildNativePlan({ ...base, overlay: logo("tr") }).plan;
    const isBadge = (t: string) => t === "LOCAL" || (t.length < 14 && t === t.toUpperCase());
    const isLoc = (t: string) => t === "Valencia";
    expect(labelX(tl, isBadge)).toBeGreaterThan(labelX(none, isBadge));
    expect(labelX(tl, isLoc)).toBe(labelX(none, isLoc));
    expect(labelX(tr, isLoc)).toBeLessThan(labelX(none, isLoc));
    expect(labelX(tr, isBadge)).toBe(labelX(none, isBadge));
  });
  it("sin imagen superpuesta el plan no cambia; en el centro aparece semitransparente por defecto", () => {
    expect(all(buildNativePlan(base).plan.root).some((n) => n.k === "img" && n.st?.path === "/tmp/ov.png")).toBe(false);
    const c = JSON.stringify(find(buildNativePlan({ ...base, overlay: logo("center") }).plan));
    expect(c).toContain("0.4");
  });
});
