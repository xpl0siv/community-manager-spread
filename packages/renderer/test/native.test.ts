import { describe, expect, it } from "vitest";
import { buildNativePlan, hookPhrase, keyWords, type N } from "../src/native.js";
import { ZONES, directScenes, percentFigures } from "../src/director.js";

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
      chunks: [chunk("el paro cayó un 11,9 % este año", 4.5), chunk("y el 56 % sigue sin empleo", 8.5)]
    });
    const body = apart.scenes.filter(
      (s) => (s.layout === "stat" || s.layout === "compare") && s.start < apart.closing.summary![0]
    );
    expect(body.map((s) => s.layout)).toEqual(["stat", "compare"]);
    expect(body[1]!.items!.map((i) => i.value)).toEqual(["11,9", "56"]);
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
      if (!sc.vis || !sc.kids?.length) continue; // la escena «databars» es solo el hueco de la tarjeta y va vacía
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
          ["Paro juvenil", "Jóvenes con contrato temporal"].includes(String(n.st?.text)) &&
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
    expect(xs.map((t) => t.at)).toEqual([...xs.map((t) => t.at)].sort((a, b) => a - b));
    expect(Math.max(...xs.map((t) => t.at + t.d))).toBeLessThan(0.3);
  });
});
