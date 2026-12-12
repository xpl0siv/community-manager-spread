import { describe, expect, it } from "vitest";
import { buildNativePlan, hookPhrase, keyWords, type N } from "../src/native.js";
import { lintVideo } from "../src/video-lint.js";
import {
  ZONES,
  cleanLabel,
  directScenes,
  parseEsNumber,
  percentFigures,
  quantityFigures,
  unitsFromText
} from "../src/director.js";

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
      "grain",
      "fx",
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
  it("en las esquinas desplaza la insignia (arriba izquierda) o al narrador (arriba derecha) para no taparlos", () => {
    const none = buildNativePlan(base).plan;
    const tl = buildNativePlan({ ...base, overlay: logo("tl") }).plan,
      tr = buildNativePlan({ ...base, overlay: logo("tr") }).plan;
    const isBadge = (t: string) => t === "LOCAL" || (t.length < 14 && t === t.toUpperCase());
    const narratorX = (pl: { root: N }) =>
      Number(
        all(pl.root).find(
          (n) => n.k === "group" && n.kids?.some((c) => c.k === "svg" && String(c.st?.svg).includes("crispEdges"))
        )!.x
      );
    expect(labelX(tl, isBadge)).toBeGreaterThan(labelX(none, isBadge));
    expect(narratorX(tl)).toBe(narratorX(none));
    expect(narratorX(tr)).toBeLessThan(narratorX(none));
    expect(labelX(tr, isBadge)).toBe(labelX(none, isBadge));
  });
  it("sin imagen superpuesta el plan no cambia; en el centro aparece semitransparente por defecto", () => {
    expect(all(buildNativePlan(base).plan.root).some((n) => n.k === "img" && n.st?.path === "/tmp/ov.png")).toBe(false);
    const c = JSON.stringify(find(buildNativePlan({ ...base, overlay: logo("center") }).plan));
    expect(c).toContain("0.4");
  });
});

describe("director de escenas: zonas y reglas de composición", () => {
  const ZONE = { stageTop: 470, stageBottom: 1340, captionTop: 1348 };
  const text = { summary: "EN RESUMEN", question: "¿Te afecta?", save: "Guárdalo", datum: "Dato" };
  const words = (t: string, start: number, per = 0.3) =>
    t.split(" ").map((x, k) => ({ text: x, start: start + k * per, end: start + (k + 1) * per }));
  const chunk = (t: string, start: number) => {
    const w = words(t, start);
    return { start, duration: w[w.length - 1]!.end - start, words: w };
  };
  const hero = (start: number, end: number) => ({ layout: "hero" as const, icons: ["chart"], start, end });
  const run = (o: Partial<Parameters<typeof directScenes>[0]> = {}) =>
    directScenes({
      planned: [hero(0.5, 6), { ...hero(6, 12), layout: "place" as const }],
      chunks: [],
      dataPoints: [],
      duration: 20,
      introEnd: 3,
      cta: true,
      lang: "es",
      text,
      ...o
    });
  const layouts = (r: ReturnType<typeof run>) => r.scenes.map((s) => s.layout);

  it("las zonas no se pisan: la escena acaba antes de que empiecen los subtítulos y estos antes del pie", () => {
    expect(ZONES.scene.y + ZONES.scene.h).toBe(ZONE.stageBottom);
    expect(ZONES.scene.y + ZONES.scene.h).toBeLessThan(ZONES.subscene.y);
    expect(ZONES.subscene.y + ZONES.subscene.h).toBeLessThan(ZONES.footer.y);
    expect(ZONES.top.y + ZONES.top.h).toBeLessThan(ZONES.subtop.y);
    expect(ZONES.subtop.y + ZONES.subtop.h).toBeLessThan(ZONES.scene.y);
  });

  it("detecta «11,9 %» (también partido en dos palabras) y etiqueta con datos verificados o con palabras literales", () => {
    const f = percentFigures(
      [
        chunk("el paro cayó un 11,9 % en el último año", 4),
        {
          start: 8,
          duration: 1.2,
          words: [
            { text: "56", start: 8, end: 8.3 },
            { text: "%", start: 8.3, end: 8.6 },
            { text: "de", start: 8.6, end: 8.7 },
            { text: "los", start: 8.7, end: 8.8 },
            { text: "jóvenes", start: 8.8, end: 9 }
          ]
        }
      ],
      3,
      [{ label: "Paro juvenil", value: 11.9, unit: "%" }]
    );
    expect(f.map((x) => x.value)).toEqual([11.9, 56]);
    expect(f[0]!.label).toBe("Paro juvenil"); // dato verificado
    expect(f[1]!.label).toBe("Jóvenes"); // palabras literales tras el %, sin «de los»
  });

  it("un porcentaje dicho sin escena propia crea su escena stat en el momento en que se dice", () => {
    const r = run({ chunks: [chunk("el paro cayó un 11,9 % este año", 5)] });
    const st = r.scenes.find((s) => s.layout === "stat")!;
    expect(st.value).toBe(11.9);
    expect(st.start).toBeGreaterThan(5);
    expect(st.start).toBeLessThan(6.5);
  });

  it("no duplica una escena stat que el plan ya trae para esa cifra", () => {
    const r = run({
      planned: [hero(0.5, 5), { layout: "stat", icons: [], value: 11.9, unit: "%", start: 5, end: 10 }],
      chunks: [chunk("el paro cayó un 11,9 % este año", 5.2)]
    });
    expect(r.scenes.filter((s) => s.layout === "stat")).toHaveLength(1);
  });

  it("varios porcentajes → comparativa: casi a la vez entra ya como «A frente a B»; separados, la segunda convierte la escena", () => {
    const together = run({ chunks: [chunk("del 56 % al 30 % de los adultos", 5)] });
    expect(
      layouts(together)
        .filter((l) => l === "compare" || l === "stat")
        .slice(0, 1)
    ).toEqual(["compare"]);
    expect(together.scenes.some((s) => s.layout === "stat" && (s.value === 56 || s.value === 30))).toBe(false);
    const apart = run({
      chunks: [chunk("el paro cayó un 11,9 % este año", 4.5), chunk("mientras el 56 % sigue sin empleo", 8.5)],
      dataPoints: [
        { label: "Paro juvenil", value: 11.9, unit: "%" },
        { label: "Sin empleo", value: 56, unit: "%" }
      ]
    });
    const body = apart.scenes.filter(
      (s) => (s.layout === "stat" || s.layout === "compare") && s.start < apart.closing.summary![0]
    );
    expect(body.map((s) => s.layout)).toEqual(["stat", "compare"]);
    expect(body[1]!.items!.map((i) => i.value)).toEqual(["11,9", "56"]);
  });

  it("cifras que no se relacionan no se comparan: sin enlace («frente a», «mientras»…) o sin etiquetas con contenido, cada una tiene su escena", () => {
    const r = run({
      chunks: [chunk("el paro cayó un 11,9 % este año", 4.5), chunk("y el 56 % sigue sin empleo", 8.5)]
    });
    const body = r.scenes.filter(
      (s) => (s.layout === "stat" || s.layout === "compare") && s.start < r.closing.summary![0]
    );
    expect(body.map((s) => s.layout)).toEqual(["stat", "stat"]);
  });

  it("como mucho 2 comparativas seguidas: la tercera pasa a cifra suelta", () => {
    const r = directScenes({
      planned: [hero(0.5, 6)],
      chunks: [chunk("subió un 1 % y un 2 % ya", 4), chunk("frente al 3 % y mientras el 4 % y un 5 % ya", 9.5)],
      dataPoints: [1, 2, 3, 4, 5].map((v) => ({ label: `Dato ${v}`, value: v, unit: "%" })),
      duration: 40,
      introEnd: 3,
      cta: false,
      lang: "es",
      text
    });
    let run = 0,
      maxRun = 0;
    for (const sc of r.scenes) {
      run = sc.layout === "compare" ? run + 1 : 0;
      maxRun = Math.max(maxRun, run);
    }
    expect(maxRun).toBeLessThanOrEqual(2);
  });

  it("nunca hay dos escenas activas a la vez (salvo el fundido de 0,25 s) y siempre se cubre hasta el final", () => {
    const r = run({
      chunks: [
        chunk("cayó un 11,9 % este año", 4),
        chunk("el 56 % sigue sin empleo", 7),
        chunk("frente al 30 % de adultos", 10)
      ],
      dataPoints: [
        { label: "A", value: 11.9, unit: "%" },
        { label: "B", value: 56, unit: "%" },
        { label: "C", value: 30, unit: "%" }
      ]
    });
    for (let k = 1; k < r.scenes.length; k++) {
      expect(r.scenes[k]!.start).toBeGreaterThanOrEqual(r.scenes[k - 1]!.start + 1.5);
      expect(r.scenes[k - 1]!.end - r.scenes[k]!.start).toBeLessThanOrEqual(0.2501);
    }
    expect(r.scenes[r.scenes.length - 1]!.end).toBe(20);
  });

  it("el cierre es siempre RESUMEN → COMPARACIÓN → CTA, y nada del cuerpo invade esas ventanas", () => {
    const r = run({
      chunks: [chunk("cayó un 11,9 % este año", 4)],
      dataPoints: [
        { label: "Paro juvenil", value: 11.9, unit: "%" },
        { label: "Sin empleo", value: 56, unit: "%" }
      ]
    });
    expect(layouts(r).slice(-3)).toEqual(["summary", "compare", "cta"]);
    const c = r.closing;
    expect(c.summary![1]).toBeLessThanOrEqual(c.compare![0]);
    expect(c.compare![1]).toBeLessThanOrEqual(c.cta![0]);
    const closingStart = c.summary![0];
    for (const s of r.scenes.slice(0, -3)) expect(s.start).toBeLessThan(closingStart - 1.1);
    const sum = r.scenes.find((s) => s.layout === "summary")!;
    expect(sum.items!.map((i) => i.label)).toEqual(["Paro juvenil", "Sin empleo"]);
  });

  it("con 3 o más cifras comparables, la comparación es el gráfico de barras; la CTA es opcional; un vídeo corto solo lleva CTA", () => {
    const three = run({
      dataPoints: [11.9, 56, 30].map((v, k) => ({ label: `D${k}`, value: v, unit: "%" }))
    });
    expect(layouts(three).slice(-3)).toEqual(["summary", "databars", "cta"]);
    expect(
      layouts(
        run({ cta: false, dataPoints: [11.9, 56].map((v, k) => ({ label: `D${k}`, value: v, unit: "%" })) })
      ).includes("cta")
    ).toBe(false);
    const short = run({
      duration: 9,
      planned: [hero(0.5, 9)],
      dataPoints: [11.9, 56].map((v, k) => ({ label: `D${k}`, value: v, unit: "%" }))
    });
    expect(layouts(short)).not.toContain("summary");
    expect(layouts(short)[layouts(short).length - 1]).toBe("cta");
  });

  const withPct = {
    ...base,
    title: "El paro juvenil cae un 11,9 % y marca mínimo",
    audioDurationSec: 26,
    script:
      "El paro juvenil bajó. Según el INE, el paro cayó un 11,9 % en el último año. Aun así, el 56 % de los jóvenes sigue sin empleo estable, frente al 30 % de los adultos. La brecha con los adultos sigue siendo enorme y preocupa a los expertos desde hace muchos años. Y tú, ¿lo notas?",
    dataPoints: [
      { label: "Paro juvenil", value: 11.9, unit: "%" },
      { label: "Sin empleo estable", value: 56, unit: "%" },
      { label: "Adultos", value: 30, unit: "%" }
    ],
    scenes: [
      { layout: "hero", anchor: "El paro juvenil bajó", icons: ["chart"] },
      { layout: "place", anchor: "La cifra más baja", icons: ["pin"], keyword: "España" }
    ]
  };

  it("en el plan: los datos son escenas (sin pops ni paneles superpuestos) y la CTA no es un velo a pantalla completa", () => {
    const { plan, result } = buildNativePlan(withPct);
    expect(result.sceneLayouts.slice(-3)).toEqual(["summary", "databars", "cta"]);
    const nodes = all(plan.root);
    expect(nodes.some((n) => n.k === "counter" && !String(n.id ?? "").startsWith("sc"))).toBeDefined();
    // ningún velo oscuro a pantalla completa (la antigua tarjeta final lo era)
    expect(
      nodes.some(
        (n) =>
          n.k === "rect" && n.st?.fill === "rgba(0,0,0,.72)" && Number(n.w) >= 1080 && Number(n.h) >= 1920 && !n.vis
      )
    ).toBe(false);
    expect(
      nodes.filter(
        (n) =>
          n.k === "group" &&
          n.vis &&
          n.vis[1] === 20 &&
          n.kids?.some((c) => c.k === "rect" && c.st?.fill === "rgba(0,0,0,.72)")
      )
    ).toEqual([]);
  });

  it("en el plan: la tarjeta DATOS solo vive en su ventana, dentro de la zona ESCENA y sin tocar los subtítulos", () => {
    const { plan } = buildNativePlan(withPct);
    const card = all(plan.root).find((n) => n.k === "rect" && n.st?.accentBar !== undefined && n.vis)!;
    expect(card).toBeTruthy();
    expect(Number(card.y)).toBeGreaterThanOrEqual(ZONE.stageTop);
    expect(Number(card.y) + Number(card.h)).toBeLessThanOrEqual(ZONE.stageBottom);
    // ninguna escena del escenario está activa mientras se ve la tarjeta
    const stage = plan.root.kids!.find((n) => n.k === "group" && n.st?.clip === true)!;
    for (const sc of stage.kids ?? []) {
      const inner = sc.st?.layer ? sc : (sc.kids?.[0] ?? sc); // con cámara cada escena va dentro de un grupo envolvente
      if (!sc.vis || !inner.kids?.length) continue; // la escena «databars» es solo el hueco de la tarjeta y va vacía
      const overlap = Math.min(sc.vis[1], card.vis![1]) - Math.max(sc.vis[0], card.vis![0]);
      expect(overlap).toBeLessThanOrEqual(0.2501);
    }
  });

  it("en el plan: subtítulos centrados bajo la escena, sin ubicación, narrador pixel-art en SUBTOP y sin titular suelto tras la portada", () => {
    const { plan } = buildNativePlan(withPct);
    const nodes = all(plan.root);
    const caps = nodes.filter((n) => n.k === "words");
    expect(caps.length).toBeGreaterThan(0);
    for (const c of caps) {
      expect(c.st?.align).toBe("center");
      expect(Number(c.y)).toBeGreaterThanOrEqual(ZONE.captionTop);
    }
    expect(nodes.some((n) => n.k === "label" && n.st?.icon && String(n.st.icon).includes("M12 2a7"))).toBe(false); // sin píldora de ubicación
    const narrator = nodes.find(
      (n) => n.k === "group" && n.kids?.some((c) => c.k === "svg" && String(c.st?.svg).includes("crispEdges"))
    )!;
    expect(narrator).toBeTruthy();
    expect(Number(narrator.y)).toBeLessThan(ZONE.stageTop);
    expect(Number(narrator.x)).toBeGreaterThan(540); // a la derecha; la etiqueta de categoría va a la izquierda
    expect(nodes.some((n) => n.k === "text" && n.st?.text === withPct.title)).toBe(false);
  });

  it("viral.hook desactivado: sin portada, subtítulos desde el segundo 0 y titular normal arriba", () => {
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
    expect(all(off.root).some((n) => n.k === "text" && n.st?.text === withPct.title)).toBe(true);
  });
});

describe("etiquetas largas en la comparativa y en el gráfico de barras", () => {
  const long = [
    { label: "Paro juvenil", value: 11.9, unit: "%" },
    { label: "Jóvenes con contrato temporal", value: 56, unit: "%" },
    { label: "Adultos con contrato temporal", value: 30, unit: "%" },
    { label: "Brecha salarial", value: 18, unit: "%" }
  ];
  const input = {
    ...base,
    title: "Paro juvenil",
    audioDurationSec: 26,
    script:
      "El paro juvenil baja un 11,9 % en el último año. Aun así, el 56 % de los jóvenes tiene contrato temporal, frente al 30 % de los adultos. La brecha salarial es de un 18 % para los jóvenes. Los expertos piden mejorar la calidad del empleo en todo el país. Y tú, ¿lo notas?",
    dataPoints: long,
    scenes: [{ layout: "hero", anchor: "El paro juvenil baja", icons: ["chart"] }]
  };
  it("comparativa: las dos tarjetas usan el mismo tamaño de etiqueta (la larga no deja a la otra diminuta)", () => {
    const { plan } = buildNativePlan(input);
    const sizes = all(plan.root)
      .filter(
        (n) =>
          n.k === "text" &&
          ["Jóvenes con contrato temporal", "Adultos con contrato temporal"].includes(String(n.st?.text)) &&
          n.st?.align === "center"
      )
      .map((n) => Number(n.st?.fs));
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    expect(new Set(sizes).size).toBe(1);
  });
  it("barras: la tarjeta reserva el alto de las etiquetas (≤ 2 líneas) y la fuente queda debajo de ellas", () => {
    const { plan } = buildNativePlan(input);
    const card = all(plan.root).find((n) => n.k === "rect" && n.st?.accentBar !== undefined && n.vis)!;
    const labels = (card.kids ?? []).filter((n) => n.k === "text" && long.some((p) => p.label === n.st?.text));
    const src = (card.kids ?? []).find((n) => n.k === "text" && String(n.st?.text).startsWith("Fuente"))!;
    expect(labels).toHaveLength(4);
    const fs = Number(labels[0]!.st?.fs);
    // las etiquetas ocupan como mucho 2 líneas: la fuente empieza por debajo de la 2.ª línea
    expect(Number(src.y)).toBeGreaterThanOrEqual(Number(labels[0]!.y) + fs * 1.12 * 2);
    expect(Number(card.y) + Number(card.h)).toBeLessThanOrEqual(1340);
  });
});

describe("portada disruptiva: palabra principal enorme desde el primer fotograma y titular por fases", () => {
  it("elige las palabras principales del titular: cifra (con su %), sigla+cifra, nombre propio o palabra larga; la de más peso primero", () => {
    expect(keyWords("El paro juvenil baja un 11,9 % pero la calidad del empleo no")[0]!.text).toBe("11,9 %");
    expect(keyWords("Bolsa: el IBEX 35 se dispara").map((k) => k.text)[0]).toBe("IBEX 35");
    // mayúscula tras «:» = inicio de frase, no nombre propio
    expect(keyWords("Serie 4: Deja de usar enum").map((k) => k.text)).not.toContain("Deja");
    expect(keyWords("El Gobierno aprueba el mayor plan de vivienda en Valencia").map((k) => k.text)).toContain(
      "Valencia"
    );
    expect(keyWords("sí o no")).toEqual([]);
    expect(keyWords("").length).toBe(0);
    // máximo 2, todo literal del titular
    const t = "Apple lanza 3 modelos con 20 % más batería en Madrid";
    const ks = keyWords(t);
    expect(ks.length).toBeLessThanOrEqual(2);
    for (const k of ks) expect(t).toContain(k.text);
  });

  const mk = (title: string) => buildNativePlan({ ...base, title, audioDurationSec: 14 }).plan;
  const cover = (pl: { root: N }) => all(pl.root).find((n) => n.k === "group" && n.vis?.[1] === 3.05)!;
  const flowWords = (title: string) => (all(cover(mk(title))).find((n) => n.k === "flow")?.st?.words as string[]) ?? [];

  it("no repite palabras: una palabra repetida no ocupa los dos golpes y la coletilla «explicado fácil» no es principal", () => {
    const ks = keyWords("Envolvente alcista y Envolvente bajista: explicado fácil");
    expect(ks.map((k) => k.text)).toEqual(["Envolvente", "alcista"]);
    expect(ks[0]!.from).toBe(0); // cuenta su PRIMERA aparición
    expect(keyWords("Media exponencial y Bandas de Bollinger: explicado fácil").map((k) => k.text)).not.toContain(
      "explicado"
    );
  });

  it("si las principales abren el titular, debajo va solo el resto (no «Precios / Precios de la ram»)", () => {
    expect(flowWords("Precios de la ram")).toEqual(["de", "la", "ram"]);
    expect(flowWords("Envolvente alcista y Envolvente bajista: explicado fácil")[0]).toBe("y");
    // la principal en medio del titular: el titular completo sigue debajo, con ella resaltada
    expect(flowWords("Por qué sube y baja el precio de la luz").join(" ")).toBe(
      "Por qué sube y baja el precio de la luz"
    );
  });

  it("la portada se despeja en 0,2 s (menos fotogramas mezclados que la plataforma pueda tomar como miniatura)", () => {
    const g = cover(mk("Precios de la ram"));
    expect((g.tw ?? []).find((t) => t.p === "op" && t.t === 0)).toMatchObject({ at: 2.8, d: 0.2 });
  });

  it("el primer fotograma ya tiene la palabra principal: grande, sin entrada desde vacío (sin opacidad 0 al inicio)", () => {
    const g = cover(mk("El paro juvenil baja un 11,9 % pero la calidad del empleo no"));
    const key = (g.kids ?? []).find((n) => n.k === "text" && n.st?.text === "11,9 %")!;
    expect(key).toBeTruthy();
    expect(Number(key.st?.fs)).toBeGreaterThanOrEqual(150);
    const tw = key.tw ?? [];
    expect(tw.some((t) => t.p === "op" && t.at === 0)).toBe(false);
    expect(tw.find((t) => t.p === "s")).toMatchObject({ at: 0, f: 1.12, t: 1 }); // golpe de escala en el instante 0
    // destello de acento en el primer instante
    expect(
      (g.kids ?? []).some(
        (n) => n.k === "rect" && (n.tw ?? []).some((t) => t.p === "op" && t.f === 1 && t.t === 0 && t.at === 0)
      )
    ).toBe(true);
  });

  it("va por fases: 1) principal a 0 s, 2) segunda principal a 0,45 s, 3) titular completo palabra a palabra desde ≈ 0,9 s", () => {
    const g = cover(mk("El Gobierno aprueba el mayor plan de vivienda de la historia en Valencia"));
    const keys = (g.kids ?? []).filter((n) => n.k === "text" && Number(n.st?.fs) >= 96);
    expect(keys.length).toBe(2);
    const at = (n: N, p: string) => (n.tw ?? []).find((t) => t.p === p)?.at;
    expect(at(keys[0]!, "s")).toBe(0);
    expect(at(keys[1]!, "op")).toBe(0.45);
    expect(Number(keys[0]!.st?.fs)).toBeGreaterThanOrEqual(Number(keys[1]!.st?.fs));
    const flow = (g.kids ?? []).find((n) => n.k === "flow")!;
    const starts = (flow.kids ?? []).map((w) => Math.min(...(w.tw ?? []).map((t) => t.at)));
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(0.9);
    expect(Math.max(...starts)).toBeLessThan(2.4); // el titular completo se forma antes de que se despeje la portada
    expect(flow.st?.words).toHaveLength(
      "El Gobierno aprueba el mayor plan de vivienda de la historia en Valencia".split(" ").length
    );
  });

  it("sin palabras principales claras el titular completo ocupa la portada (como antes) y todo cabe en el ancho", () => {
    const g = cover(mk("Sí o no"));
    expect((g.kids ?? []).some((n) => n.k === "flow")).toBe(true);
    for (const t of all(g).filter((n) => n.k === "text" && Number(n.st?.fs) >= 96)) {
      expect(String(t.st?.text).length * Number(t.st?.fs) * 0.6).toBeLessThanOrEqual(1080 * 0.95);
    }
  });

  it("la palabra principal vibra al entrar (glitch) y vuelve a su sitio", () => {
    const g = cover(mk("El paro juvenil baja un 11,9 % pero la calidad del empleo no"));
    const key = (g.kids ?? []).find((n) => n.k === "text" && n.st?.text === "11,9 %")!;
    const xs = (key.tw ?? []).filter((t) => t.p === "x");
    expect(xs.length).toBe(4);
    expect(xs.at(-1)!.t).toBe(0);
    expect(xs.map((t) => t.at)).toEqual(xs.map((t) => t.at).sort((a, b) => a - b));
    expect(Math.max(...xs.map((t) => t.at + t.d))).toBeLessThan(0.3);
  });
});

describe("cifras que no son porcentajes: dinero, cantidades y cambios «de X a Y»", () => {
  const w = (t: string, start: number, per = 0.3) =>
    t.split(" ").map((x, k) => ({ text: x, start: start + k * per, end: start + (k + 1) * per }));
  const ck = (t: string, start: number) => {
    const ws = w(t, start);
    return { start, duration: ws[ws.length - 1]!.end - start, words: ws };
  };
  const text = { summary: "EN RESUMEN", question: "¿?", save: "Guárdalo", datum: "Dato" };

  it("lee números en formato español y limpia etiquetas sin contenido", () => {
    expect(parseEsNumber("503.000")).toBe(503000);
    expect(parseEsNumber("1,602")).toBe(1.602);
    expect(parseEsNumber("11,9")).toBe(11.9);
    expect(parseEsNumber("19.639,5")).toBe(19639.5);
    expect(parseEsNumber("hola")).toBeUndefined();
    expect(cleanLabel("Puntos en")).toBe("Puntos");
    expect(cleanLabel("en en")).toBe("");
    expect(cleanLabel("de los jóvenes sigue")).toBe("Jóvenes sigue");
    expect(cleanLabel("el año")).toBe("");
  });

  it("«pasó de 503.000 a más de 766.000»: un cambio con su sujeto y la moneda tomada de la noticia (nunca inventada)", () => {
    const chunks = [ck("El gasto público pasó de 503.000 a más de 766.000 en cinco años", 5)];
    const withUnit = quantityFigures(chunks, 3, [], unitsFromText("el gasto subió a 766.000 euros en cinco años"));
    expect(withUnit.changes).toHaveLength(1);
    expect(withUnit.changes[0]).toMatchObject({ from: 503000, to: 766000, unit: "€", subject: "Gasto público" });
    expect(withUnit.changes[0]!.tTo).toBeGreaterThan(withUnit.changes[0]!.tFrom);
    expect(withUnit.figures).toEqual([]); // ni X ni Y se repiten como cifras sueltas
    // sin moneda en el guion ni en la noticia no se pone ninguna
    expect(quantityFigures(chunks, 3).changes[0]!.unit).toBe("");
  });

  it("cifra suelta: la etiqueta es el sujeto que la precede (literal) y, si no lo hay, lo que la sigue", () => {
    const f = (s: string) => quantityFigures([ck(s, 5)], 3).figures[0]!;
    expect(f("La deuda pública alcanza ya 1.602.000 millones de euros según el Banco de España")).toMatchObject({
      label: "Deuda pública",
      unit: "millones de €"
    });
    expect(f("Unos 3.000 euros de ayuda directa").label).toBe("Ayuda directa");
  });

  it("número y unidad caben en el ancho: una unidad larga va en su propia línea y el cuerpo baja si hace falta", () => {
    const { plan } = buildNativePlan({
      ...base,
      audioDurationSec: 20,
      title: "La deuda pública bate récord",
      script:
        "Hoy hablamos de las cuentas del Estado y de lo que nos cuesta. La deuda pública alcanza ya 1.602.000 millones de euros según el Banco de España.",
      scenes: [{ layout: "hero", anchor: "Hoy hablamos", icons: ["chart"] }]
    });
    const nodes = all(plan.root);
    const counter = nodes.find((n) => n.k === "counter" && (n.tw ?? []).some((t) => t.p === "val" && t.t === 1602000))!;
    expect(counter).toBeTruthy();
    expect("1.602.000".length * 0.6 * Number(counter.st?.fs)).toBeLessThanOrEqual(1080 * 0.92);
    const unit = nodes.find((n) => n.k === "text" && n.st?.text === "millones de €")!;
    expect(unit.st?.ha).toBe("center"); // en su propia línea, centrada
  });

  it("«52 por ciento» (como lo escribe un guion para la voz) es un porcentaje, anclado a la palabra de la cifra; no cuenta como cantidad", () => {
    const f = percentFigures([ck("Es un incremento del 52 por ciento frente al año pasado", 5)], 3);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ value: 52, unit: "%" });
    expect(f[0]!.t).toBeCloseTo(5 + 4 * 0.3, 2);
    expect(quantityFigures([ck("subió un 1.200 por ciento en diez años", 5)], 3).figures).toEqual([]);
    expect(percentFigures([ck("lo dijo por ciento y pico de motivos", 5)], 3)).toEqual([]);
  });

  it("detecta la unidad del propio guion: euros → €, «millones de euros», puntos…", () => {
    const f = (t: string) => quantityFigures([ck(t, 5)], 3).figures;
    expect(f("la deuda es de 1,602 billones de euros hoy")[0]).toMatchObject({ value: 1.602, unit: "billones de €" });
    expect(f("el Ibex cerró en 19.639 puntos ayer")[0]).toMatchObject({ value: 19639, unit: "puntos" });
    expect(f("costó 3.000 euros en total")[0]).toMatchObject({ value: 3000, unit: "€" });
    // años, números pequeños sin unidad y porcentajes no cuentan
    expect(f("en 2026 hubo 3 casos y un 12 % más")).toEqual([]);
  });

  it("el director crea la escena «change» con el segundo valor a su instante y la mete en el resumen del cierre", () => {
    const r = directScenes({
      planned: [{ layout: "hero", icons: ["chart"], start: 0.5, end: 8 }],
      chunks: [ck("El gasto público pasó de 503.000 a más de 766.000 en cinco años", 5)],
      dataPoints: [],
      duration: 24,
      introEnd: 3,
      cta: true,
      lang: "es",
      sourceText: "el gasto llegó a 766.000 euros",
      text
    });
    const ch = r.scenes.find((s) => s.layout === "change")!;
    expect(ch).toMatchObject({ from: 503000, value: 766000, unit: "€", label: "Gasto público" });
    expect(ch.delay!).toBeGreaterThanOrEqual(0.5);
    expect(ch.start).toBeGreaterThanOrEqual(4.5);
    expect(r.scenes.some((s) => s.layout === "stat" && s.value === 766000)).toBe(false);
  });

  it("en el plan: la escena «change» dibuja 2 barras con la unidad, el contador hasta el valor final y la flecha", () => {
    const { plan } = buildNativePlan({
      ...base,
      audioDurationSec: 20,
      title: "El gasto público se dispara",
      script:
        "El Banco de España avisa. El gasto público pasó de 503.000 a más de 766.000 en cinco años. Y tú, ¿lo notas?",
      sourceText: "El gasto público pasó de 503.000 a 766.000 euros",
      scenes: [{ layout: "hero", anchor: "El Banco de España avisa", icons: ["chart"] }]
    });
    const nodes = all(plan.root);
    const counter = nodes.find(
      (n) => n.k === "counter" && (n.tw ?? []).some((t) => t.p === "val" && t.f === 503000 && t.t === 766000)
    )!;
    expect(counter).toBeTruthy();
    expect(nodes.some((n) => n.k === "text" && String(n.st?.text) === "€")).toBe(true);
    expect(nodes.some((n) => n.k === "text" && /503\.000 €/.test(String(n.st?.text)))).toBe(true);
    expect(nodes.some((n) => n.k === "svg" && String(n.st?.svg).includes("<path"))).toBe(true); // la flecha
  });

  it("las columnas son prismas 3D (cara frontal, lateral y tapa) y el valor inicial va bajo su columna, donde la flecha no lo pisa", () => {
    const { plan } = buildNativePlan({
      ...base,
      audioDurationSec: 20,
      title: "El gasto público se dispara",
      script:
        "El Banco de España avisa. El gasto público pasó de 503.000 a más de 766.000 millones de euros en cinco años. Y tú, ¿lo notas?",
      scenes: [{ layout: "hero", anchor: "El Banco de España avisa", icons: ["chart"] }]
    });
    const nodes = all(plan.root);
    const prisms = nodes.filter((n) => n.k === "svg" && (String(n.st?.svg).match(/<polygon/g) ?? []).length === 2);
    expect(prisms).toHaveLength(2);
    for (const p of prisms) expect(p).toMatchObject({ ox: 0.5, oy: 1 }); // crecen desde la base
    const labA = nodes.find((n) => n.k === "text" && /^503\.000 millones de €$/.test(String(n.st?.text)))!;
    expect(labA).toBeTruthy();
    const baseA = Math.max(...prisms.map((p) => (p.y ?? 0) + (p.h ?? 0)));
    expect(labA.y).toBeGreaterThan(baseA); // bajo la base, no encima de la columna
  });
});

describe("fondo más claro y grano", () => {
  const mk = (extra: object = {}) =>
    buildNativePlan({ ...base, images: [], title: "El gasto público se dispara", ...extra }).plan;
  const grains = (pl: { root: N }) => all(pl.root).filter((n) => n.k === "grain");
  it("hay grano (mosaico que se suma al lienzo) sobre las escenas y en la portada (con opacidad moderada); `grain:false` lo quita", () => {
    const on = mk();
    expect(grains(on).length).toBeGreaterThanOrEqual(2); // escenas + portada
    for (const g of grains(on)) {
      expect(Number(g.st?.amount)).toBeGreaterThan(0.2);
      expect(Number(g.st?.amount)).toBeLessThanOrEqual(0.6);
      expect(String(g.st?.path)).toMatch(/grain\.jpg$/);
      expect([g.w, g.h]).toEqual([1080, 1920]);
    }
    expect(grains(mk({ grain: false }))).toHaveLength(0);
  });
  it("el grano va por encima del escenario pero por debajo de los subtítulos (que quedan nítidos)", () => {
    const pl = mk();
    const kids = pl.root.kids!;
    const gi = kids.findIndex((n) => n.k === "grain");
    const stage = kids.findIndex((n) => n.k === "group" && n.st?.clip === true);
    const caption = kids.findIndex((n) => n.k === "words");
    expect(stage).toBeGreaterThanOrEqual(0);
    expect(gi).toBeGreaterThan(stage);
    expect(caption).toBeGreaterThan(gi);
  });
  it("el velo sobre las fotos es más suave que antes (el centro ≤ 0,32 y los extremos ≤ 0,72) y sin foto aún más", () => {
    const veil = (pl: { root: N }) => all(pl.root).find((n) => n.k === "darken")!.st!.stops as [number, number][];
    const withPhoto = veil(buildNativePlan({ ...base, images: [{ path: "/tmp/x.jpg" }] }).plan);
    expect(withPhoto.map((x) => x[1])).toEqual([0.5, 0.3, 0.3, 0.72]);
    const none = veil(mk());
    expect(Math.max(...none.map((x) => x[1]))).toBeLessThanOrEqual(0.6);
  });
});

describe("escena «change»: la punta de la flecha sigue la tangente de la curva", () => {
  const build = (script: string) =>
    buildNativePlan({
      ...base,
      images: [],
      camera: false,
      audioDurationSec: 20,
      title: "Gasto",
      script: `El Banco de España advierte de la deuda pública. ${script}`,
      sourceText: "766.000 euros 503.000 euros",
      scenes: []
    }).plan;
  const arrowSvg = (pl: { root: N }) =>
    all(pl.root)
      .filter((n) => n.k === "svg" && /Q /.test(String(n.st?.svg)))
      .map((n) => String(n.st?.svg))[0];
  const nums = (s: string) => (s.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const angle = (dx: number, dy: number) => (Math.atan2(dy, dx) * 180) / Math.PI;
  for (const [name, script] of [
    ["sube", "El gasto pasó de 503.000 a más de 766.000 en cinco años."],
    ["baja", "El paro pasó de 766.000 a menos de 503.000 en cinco años."]
  ] as const) {
    it(`${name}: la bisectriz de la punta apunta en la dirección en que la curva llega al destino (< 1°) y la punta tiene 28° de abertura`, () => {
      const svg = arrowSvg(build(script))!;
      expect(svg).toBeTruthy();
      const [curve, head] = svg.match(/d="([^"]+)"/g)!.map((d) => d.slice(3, -1));
      const [ax, _ay, qx, qy, bx, by] = nums(curve!.replace(/[MQ]/g, ""));
      const [h1x, h1y, tx, ty, h2x, h2y] = nums(head!.replace(/[ML]/g, ""));
      expect([tx, ty]).toEqual([bx, by]); // la punta está en el extremo de la curva
      const tangent = angle(bx! - qx!, by! - qy!);
      const bisector = angle(tx! - (h1x! + h2x!) / 2, ty! - (h1y! + h2y!) / 2);
      expect(Math.abs(tangent - bisector)).toBeLessThan(1);
      const a1 = angle(tx! - h1x!, ty! - h1y!),
        a2 = angle(tx! - h2x!, ty! - h2y!);
      expect(Math.abs(Math.abs(a1 - a2) - 56)).toBeLessThan(1);
      expect(ax).toBeLessThan(bx!); // de la primera barra a la segunda
    });
  }
});

describe("apertura épica: la miniatura es el primer fotograma y la cámara la atraviesa hacia el titular", () => {
  const title = "El Gobierno aprueba el mayor plan de vivienda de la historia en Valencia";
  const coverOf = (pl: { root: N }) =>
    all(pl.root).find((n) => n.k === "group" && (n.kids ?? []).some((k) => k.k === "flow"))!;
  const openerOf = (pl: { root: N }) =>
    pl.root.kids!.find((n) => n.k === "group" && n.vis?.[0] === 0 && n.vis[1] === 0.95);
  const image = { path: "/tmp/thumb.jpg", width: 1080, height: 1920 };

  it("con miniatura vertical: imagen a pantalla completa visible desde 0 s (sin entrar desde vacío) y despejada antes de 1 s", () => {
    const { plan } = buildNativePlan({ ...base, title, opener: { image } });
    const op = openerOf(plan)!;
    expect(op).toBeTruthy();
    expect(op.vis![0]).toBe(0);
    const img = all(op).find((n) => n.k === "img")!;
    expect(img).toMatchObject({ x: 0, y: 0, w: 1080, h: 1920 });
    // sin opacidad 0 al inicio: el primer fotograma ES la portada (la vista previa de la plataforma)
    expect(
      all(op).some((n) => (n.tw ?? []).some((t) => t.p === "op" && t.at === 0 && t.f === 0 && n.k !== "rect"))
    ).toBe(false);
    const fade = (op.tw ?? []).find((t) => t.p === "op")!;
    expect(fade.at + fade.d).toBeLessThanOrEqual(1);
    // va por encima de la portada del titular (se dibuja después)
    expect(plan.root.kids!.indexOf(op)).toBeGreaterThan(plan.root.kids!.indexOf(coverOf(plan)));
  });

  it("el titular disruptivo arranca cuando la cámara atraviesa la miniatura y la portada dura un poco más", () => {
    const sin = coverOf(buildNativePlan({ ...base, title }).plan);
    const con = coverOf(buildNativePlan({ ...base, title, opener: { image } }).plan);
    expect(con.vis![1]).toBeGreaterThan(sin.vis![1]!);
    const firstKey = (g: N) =>
      Math.min(...(g.kids ?? []).filter((n) => n.k === "text").flatMap((n) => (n.tw ?? []).map((t) => t.at)));
    expect(firstKey(sin)).toBe(0);
    expect(firstKey(con)).toBeCloseTo(0.9, 2);
  });

  it("miniatura apaisada: tarjeta entera (sin recortar su título) sobre la misma foto desenfocada", () => {
    const { plan } = buildNativePlan({ ...base, title, opener: { image: { ...image, width: 1280, height: 720 } } });
    const imgs = all(openerOf(plan)!).filter((n) => n.k === "img");
    expect(imgs).toHaveLength(2);
    expect(imgs[0]!.st?.blur).toBeGreaterThan(0);
    expect(imgs[1]!.w! / imgs[1]!.h!).toBeCloseTo(1280 / 720, 1);
    expect(imgs[1]!.w!).toBeLessThanOrEqual(1080);
  });

  it("portada compuesta al vuelo (plan IR) cuando aún no hay miniatura elegida; sin titular o con viral.hook desactivado no hay apertura", () => {
    const plan0: N = {
      k: "group",
      x: 0,
      y: 0,
      w: 1080,
      h: 1920,
      kids: [{ k: "img", x: 0, y: 0, w: 1080, h: 1920, st: { path: "/x.jpg" } }]
    };
    expect(openerOf(buildNativePlan({ ...base, title, opener: { plan: plan0 } }).plan)).toBeTruthy();
    expect(
      openerOf(buildNativePlan({ ...base, title, opener: { image }, viral: { hook: false } }).plan)
    ).toBeUndefined();
  });
});

describe("revisión genérica del vídeo (cualquier formato) con la línea de tiempo real", () => {
  const voice = (script: string) => {
    let t = 0.3;
    const cues = script.split(" ").map((w) => {
      const c = { text: w, start: t, end: t + 0.3 };
      t += 0.36 + (/[.?!]$/.test(w) ? 0.45 : 0);
      return c;
    });
    return { cues, dur: t + 0.4 };
  };
  const mk = (script: string, extra: object = {}) => {
    const v = voice(script);
    return {
      v,
      ...buildNativePlan({
        ...base,
        title: "El gasto público se dispara",
        script,
        cues: v.cues,
        audioDurationSec: v.dur,
        category: "economy" as const,
        scenes: undefined,
        location: undefined,
        ...extra
      })
    };
  };
  it("una cifra dicha durante la portada del titular no se pierde: su escena entra al despejarse", () => {
    const { result } = mk(
      "El gasto público pasó de 503.000 a más de 766.000 millones de euros en una década. La oposición pide una auditoría. Los expertos piden prudencia."
    );
    const first = result.timeline![0]!;
    expect(first.layout).toBe("change");
    expect(first.start).toBeLessThanOrEqual(result.introEnd! + 0.6);
  });
  it("expone escenas y subtítulos; avisa de un cierre sin tiempo y de subtítulos demasiado rápidos", () => {
    const { result, v } = mk(
      "El Ibex 35 sube un 2 por ciento. Los bancos lideran. Santander gana un 5 por ciento. BBVA un 3 por ciento. Fin."
    );
    expect(result.timeline!.length).toBeGreaterThan(1);
    expect(result.captionTimes!.every((c) => c.chars > 0)).toBe(true);
    const fast = { ...result, captionTimes: [{ start: 5, duration: 1, chars: 60 }] };
    expect(
      lintVideo({ script: "x", duration: v.dur, result: fast }).some((w) => /caracteres por segundo/.test(w))
    ).toBe(true);
    const noCta = {
      ...result,
      timeline: [...result.timeline!.filter((s) => s.layout !== "cta"), { layout: "cta", start: 10, end: 10.5 }]
    };
    expect(
      lintVideo({ script: "x", duration: v.dur, result: noCta }).some((w) => /llamada a la acción apenas se ve/.test(w))
    ).toBe(true);
    const hole = {
      ...result,
      timeline: [
        { layout: "stat", start: 4, end: 6 },
        { layout: "cta", start: 12, end: 15 }
      ]
    };
    expect(lintVideo({ script: "x", duration: 15.4, result: hole }).some((w) => /no hay escena/.test(w))).toBe(true);
  });
});
