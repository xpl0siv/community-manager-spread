import { describe, expect, it } from "vitest";
import { buildNativePlan, hookPhrase, popPlan, type N } from "../src/native.js";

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
    // portada de apertura: el titular a gran tamaño durante los 3 primeros segundos
    const hook = nodes.find((n) => n.k === "group" && n.vis?.[1] === 3.05);
    expect(hook).toBeTruthy();
    expect(JSON.stringify(hook)).toContain("flowword");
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
    expect(all(plan.root).some((n) => n.k === "group" && n.vis?.[1] === 3.05)).toBe(false);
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

describe("pop de porcentajes y portada", () => {
  const words = (t: string, start: number, per = 0.3) =>
    t.split(" ").map((x, k) => ({ text: x, start: start + k * per, end: start + (k + 1) * per }));
  const chunk = (t: string, start: number) => {
    const w = words(t, start);
    return { start, duration: w[w.length - 1]!.end - start, words: w };
  };
  const withPct = {
    ...base,
    title: "El paro juvenil cae un 11,9 % y marca mínimo",
    audioDurationSec: 14,
    script:
      "El paro juvenil bajó. Según el INE, el paro cayó un 11,9 % en el último año. Aun así, el 56 % de los jóvenes sigue sin empleo estable.",
    scenes: [{ layout: "hero", anchor: "El paro juvenil bajó", icons: ["chart"] }]
  };

  it("nunca dibuja un panel/velo oscuro en mitad de la pantalla (el fondo ya lleva su filtro): el pop es solo cifra, halo y barra", () => {
    // losa = rectángulo casi negro y translúcido-opaco, ancho (≥ 80 % del lienzo o del escenario), sin ventana propia y que no empieza en y=0
    // (los velos de pantalla completa de siempre —darken, portada— arrancan en y=0 y cubren todo el alto)
    const slabs = (root: N) =>
      all(root).filter((n) => {
        const f = n.st?.fill;
        const m = typeof f === "string" ? /^rgba\((\d+),(\d+),(\d+),(\d*\.?\d+)\)$/.exec(f) : null;
        if (n.k !== "rect" || !m || n.vis) return false;
        const dark = Number(m[1]) < 60 && Number(m[2]) < 60 && Number(m[3]) < 60 && Number(m[4]) >= 0.3;
        return dark && Number(n.w) >= 800 && Number(n.h) >= 300 && Number(n.h) < 1800;
      });
    const pct = {
      ...withPct,
      scenes: [
        { layout: "hero", anchor: "El paro juvenil bajó", icons: ["chart"] },
        { layout: "stat", anchor: "cayó un 11,9", value: 11.9, unit: "%", label: "paro juvenil" }
      ]
    };
    for (const input of [withPct, pct]) expect(slabs(buildNativePlan(input).plan.root)).toEqual([]);
    expect(all(buildNativePlan(withPct).plan.root).filter((n) => n.k === "counter").length).toBeGreaterThan(0);
  });

  it("la escena de debajo se atenúa durante el pop (no conviven dos cifras) y vuelve después", () => {
    const { plan } = buildNativePlan(withPct);
    const stage = plan.root.kids!.find((n) => n.k === "group" && n.st?.clip === true)!;
    const op = (stage.tw ?? []).filter((t) => t.p === "op");
    expect(op.length).toBeGreaterThanOrEqual(2);
    expect(op.some((t) => t.t === 0)).toBe(true);
    expect(op[op.length - 1]!.t).toBe(1);
    // tweens de la misma propiedad en orden temporal (el motor los evalúa en secuencia)
    expect(op.map((t) => t.at)).toEqual([...op.map((t) => t.at)].sort((a, b) => a - b));
  });

  it("un trozo que empieza durante la portada pero sigue hablando después sí cuenta", () => {
    const c = chunk("Según el INE el paro cayó un 11,9 % en el último año", 2.0);
    const p = popPlan([c]);
    expect(p).toHaveLength(1);
    expect(p[0]!.t0).toBeGreaterThanOrEqual(2.7);
    expect(p[0]!.val).toBe(11.9);
    // uno que acaba con la portada no
    expect(popPlan([chunk("sube un 5 %", 1.0)])).toHaveLength(0);
  });

  it("no repite la cifra si una escena stat/compare ya la muestra en grande; sí si es otra", () => {
    const c = chunk("el paro cayó un 11,9 % este año", 5);
    const sc = (value: number) => ({ layout: "stat", icons: [], value, start: 4, end: 9 }) as never;
    expect(popPlan([c], [sc(11.9)])).toHaveLength(0);
    expect(popPlan([c], [sc(56)])).toHaveLength(1);
    const cmp = {
      layout: "compare",
      icons: [],
      items: [
        { label: "a", value: "11,9" },
        { label: "b", value: "3" }
      ],
      start: 4,
      end: 9
    } as never;
    expect(popPlan([c], [cmp])).toHaveLength(0);
  });

  it("pops consecutivos no se solapan; «11,9» + «%» en dos palabras también se reconoce", () => {
    const a = {
      start: 3,
      duration: 1.2,
      words: [
        { text: "11,9", start: 3, end: 3.4 },
        { text: "%", start: 3.4, end: 3.6 }
      ]
    };
    const b = chunk("y un 5 % más", 4.0);
    const p = popPlan([a, b]);
    expect(p[0]!.val).toBe(11.9);
    for (let k = 1; k < p.length; k++) expect(p[k]!.t0).toBeGreaterThanOrEqual(p[k - 1]!.end);
  });

  it("viral.hook desactivado: sin portada, subtítulos desde el segundo 0 y titular normal", () => {
    const on = buildNativePlan(withPct).plan;
    const off = buildNativePlan({ ...withPct, viral: { hook: false } }).plan;
    const firstCap = (pl: { root: N }) =>
      Math.min(
        ...all(pl.root)
          .filter((n) => n.k === "words")
          .map((n) => Number(n.vis?.[0]))
      );
    expect(firstCap(on)).toBeGreaterThanOrEqual(2.8);
    expect(firstCap(off)).toBeLessThan(2.8);
    expect(all(off.root).some((n) => n.k === "group" && n.vis?.[1] === 3.05)).toBe(false);
    const titleSize = (pl: { root: N }) =>
      Number(all(pl.root).find((n) => n.k === "text" && n.st?.text === withPct.title)!.st!.fs);
    expect(titleSize(off)).toBeGreaterThan(titleSize(on));
  });
});
