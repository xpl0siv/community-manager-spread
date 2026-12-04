import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildProject,
  lintProject,
  normalizeScene,
  planScenes,
  TEMPLATE_VERSION,
  type SceneBase
} from "../src/index.js";

const SCRIPT =
  "El puerto de Valencia invertirá 2,5 millones de euros en nuevas grúas. Según la autoridad portuaria, las obras empezarán en septiembre. Cientos de vecinos criticaron la falta de consulta.";
const tl = (m: Record<string, number>) => ({ find: (n: string[]) => m[n[0]!] });
const sp = (a?: string): SceneBase => ({ layout: "hero", icons: ["dog"], anchor: a });

describe("planScenes", () => {
  it("empieza cada escena en su frase ancla y las enlaza sin huecos", () => {
    const r = planScenes([sp("a"), sp("b"), sp("c")], tl({ a: 0.1, b: 6, c: 12 }), 16, 17);
    expect(r.map((x) => x.start)).toEqual([0.5, 5.7, 11.7]);
    expect(r[0]!.end).toBeCloseTo(5.95, 2);
    expect(r.at(-1)!.end).toBe(17);
  });
  it("sin ancla reparte por igual; garantiza al menos 1,8 s entre escenas y descarta las que no caben", () => {
    expect(planScenes([sp(), sp(), sp(), sp()], tl({}), 12, 13).map((x) => x.start)).toEqual([0.5, 3, 6, 9]);
    const close = planScenes([sp("a"), sp("b")], tl({ a: 1, b: 1.2 }), 12, 13);
    expect(close[1]!.start - close[0]!.start).toBeGreaterThanOrEqual(1.799);
    expect(planScenes([sp("a"), sp("b")], tl({ a: 1, b: 17.5 }), 17, 18)).toHaveLength(1);
    expect(planScenes([], tl({}), 5, 6)).toEqual([]);
  });
});

describe("normalizeScene (segunda línea de defensa tras @cms/ai)", () => {
  it("resuelve iconos por nombre libre y rechaza lo desconocido", () => {
    expect(normalizeScene({ layout: "hero", icons: ["Bicycles", "zzz"] })).toMatchObject({
      layout: "hero",
      icons: ["bicycle"]
    });
    expect(normalizeScene({ layout: "hero", icons: ["../../etc/passwd"] })).toBeUndefined();
    expect(normalizeScene({ layout: "explosion", icons: ["dog"] })).toBeUndefined();
  });
  it("cada layout exige lo suyo y se degrada si falta", () => {
    expect(normalizeScene({ layout: "duo", icons: ["dog"] })?.layout).toBe("hero");
    expect(normalizeScene({ layout: "orbit", icons: ["lock", "laptop"] })?.layout).toBe("duo");
    expect(normalizeScene({ layout: "orbit", icons: ["lock", "laptop", "phone"] })?.icons).toHaveLength(3);
    expect(normalizeScene({ layout: "alert", icons: [] })?.icons).toEqual(["siren"]);
    expect(normalizeScene({ layout: "place", icons: ["bank"] })?.icons).toEqual(["pin", "bank"]);
    expect(normalizeScene({ layout: "stat", value: null })).toBeUndefined();
    expect(normalizeScene({ layout: "stat", value: 3 })).toMatchObject({ layout: "stat", value: 3 });
    expect(normalizeScene({ layout: "compare", items: [{ label: "a" }] })).toBeUndefined();
    expect(
      normalizeScene({ layout: "steps", items: [{ label: "a" }, { label: "b", icon: "crane" }] })?.items?.[1]?.icon
    ).toBe("crane");
    expect(normalizeScene({ layout: "quote", text: "" })).toBeUndefined();
    expect(normalizeScene({ layout: "headline", text: "Hola mundo" })).toMatchObject({ layout: "headline" });
  });
});

describe("buildProject (HTML generado, sin Chrome)", () => {
  const make = async (extra: object = {}) => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-bp-"));
    const audio = path.join(d, "a.mp3");
    await writeFile(audio, "x");
    const info = await buildProject({
      template: "news-vertical",
      projectDir: path.join(d, "p"),
      title: "Título <b>x</b>",
      script: SCRIPT,
      audioPath: audio,
      audioDurationSec: 22,
      language: "es",
      sourceLabel: "ejemplo.es",
      ...extra
    } as never);
    return { info, dir: path.join(d, "p"), html: await readFile(path.join(d, "p", "index.html"), "utf8") };
  };
  const ALL = [
    { layout: "hero", icons: ["crane"], keyword: "nuevas grúas" },
    { layout: "travel", icons: ["truck", "factory"] },
    { layout: "duo", icons: ["ship", "city hall"] },
    { layout: "crowd", icons: ["person"] },
    { layout: "rise", icons: ["coin"] },
    { layout: "fall", icons: ["bus"] },
    { layout: "place", icons: ["pin", "bank"], keyword: "Valencia" },
    { layout: "stat", icons: ["bank"], value: 2.5, unit: "M€", label: "de inversión" },
    {
      layout: "compare",
      items: [
        { label: "este año", value: "2,5", icon: "chart-up" },
        { label: "el año anterior", value: "1,8" }
      ]
    },
    {
      layout: "steps",
      items: [{ label: "aprobación", icon: "scroll" }, { label: "obras" }, { label: "apertura", icon: "bridge" }]
    },
    { layout: "quote", text: "Es una obra necesaria", by: "El alcalde" },
    { layout: "headline", text: "Más información" },
    { layout: "orbit", icons: ["city", "ship", "truck", "factory", "bank"] },
    { layout: "alert", icons: ["siren"], text: "Última hora" }
  ];

  it("subtítulos con una palabra por <span> y animación de palabra activa", async () => {
    const { html, info } = await make();
    expect(html).toContain('id="w0_0" class="w"');
    expect(html).toMatch(/tl\.to\("#w0_0", \{ color: "#[0-9a-f]{6}", opacity: 1/);
    expect(html).toContain("text-wrap: balance");
    expect(info.captions).toBeGreaterThan(1);
  });
  it("los 14 tipos de escena se compilan (7 + 7 por vídeo), con sprite de iconos y sin copiar SVG sueltos", async () => {
    const one = await make({ scenes: ALL.slice(0, 7) }),
      two = await make({ scenes: ALL.slice(7) });
    const layouts = [...one.info.sceneLayouts, ...two.info.sceneLayouts];
    for (const layout of [
      "hero",
      "travel",
      "duo",
      "crowd",
      "rise",
      "fall",
      "place",
      "stat",
      "compare",
      "steps",
      "quote",
      "headline",
      "orbit",
      "alert"
    ])
      expect(layouts, layout).toContain(layout);
    expect(one.info.scenesInferred).toBe(false);
    expect(one.html).toContain('<symbol id="i-crane" viewBox="0 0 256 256">');
    expect(one.html).toContain('<use href="#i-crane"/>');
    expect(existsSync(path.join(one.dir, "assets", "icons", "crane.svg"))).toBe(false);
    expect(one.html).toContain('class="scene clip"');
  });
  it("el emoji es un toque opcional: se copia y se usa como <img>; los conceptos solo-emoji también", async () => {
    const { html, dir } = await make({
      scenes: [
        { layout: "hero", icons: ["emoji:dog"] },
        { layout: "hero", icons: ["eagle"] },
        { layout: "hero", icons: ["bicycle"] }
      ]
    });
    expect(existsSync(path.join(dir, "assets", "icons", "emoji-dog.svg"))).toBe(true);
    expect(existsSync(path.join(dir, "assets", "icons", "emoji-eagle.svg"))).toBe(true);
    expect(html).toContain('src="assets/icons/emoji-dog.svg"');
    expect(html).toContain('<symbol id="i-bicycle"');
  });
  it("stat: parte de cero con los decimales del valor y la cuenta se anima con onUpdate hasta el valor exacto", async () => {
    const { html } = await make({
      scenes: [
        { layout: "stat", value: 2.5, unit: "M€", label: "de inversión" },
        { layout: "hero", icons: ["dog"] }
      ],
      language: "es"
    });
    expect(html).toContain('class="statnum"');
    expect(html).toContain(">0,0</span>");
    expect(html).toContain("{ v: 2.5,");
    expect(html).toContain("onUpdate");
    expect(html).toContain("Intl.NumberFormat");
  });
  it("escapa el texto del modelo y de la fuente", async () => {
    const { html } = await make({
      scenes: [
        { layout: "quote", text: "<script>alert(1)</script> dijo", by: "<img onerror=x>" },
        { layout: "headline", text: "A<b>B" }
      ]
    });
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img onerror");
    expect(html).toContain("&lt;script&gt;");
  });
  it("sin escenas (o con escenas inválidas) las infiere del guion", async () => {
    const a = await make({ scenes: [] });
    expect(a.info.scenesInferred).toBe(true);
    expect(a.info.scenes).toBeGreaterThan(0);
    const b = await make({
      scenes: [
        { layout: "explosion", icons: ["dog"] },
        { layout: "hero", icons: ["../../etc/passwd"] }
      ]
    });
    expect(b.info.scenesInferred).toBe(true);
    expect(b.html).not.toContain("passwd");
  });
  it("la dirección de arte elige paleta, ánimo, fondo y transición; «auto» deriva de categoría y urgencia", async () => {
    const d = await make({ direction: { palette: "crimson", mood: "calm", background: "rays", transition: "wipe" } });
    expect(d.info).toMatchObject({ palette: "crimson", mood: "calm", backdrop: "rays", transition: "wipe" });
    expect(d.html).toContain("#fb7185");
    const eco = await make({ category: "economy" });
    expect(eco.info).toMatchObject({ palette: "emerald", mood: "serious", backdrop: "aurora", transition: "push" });
    expect((await make({ urgency: 0.9 })).info).toMatchObject({ palette: "crimson", mood: "urgent", breaking: true });
    expect((await make({ category: "sports" })).info.mood).toBe("energetic");
    expect((await make({ direction: { palette: "no-existe", mood: "xx" } })).info.palette).toBe("slate");
  });
  it("con gráfico el escenario se reduce (no se oculta)", async () => {
    const { html, info } = await make({
      dataPoints: [
        { label: "A", value: 2.5, unit: "M€" },
        { label: "B", value: 1.8, unit: "M€" }
      ]
    });
    expect(info.chart).toBe("bars");
    expect(html).toMatch(/tl\.to\("#stage", \{ scale: 0\.52/);
    expect(html).not.toMatch(/tl\.to\("#stage", \{ opacity: 0/);
  });
  it("formato horizontal y versión de plantilla", async () => {
    const h = await make({ template: "news-horizontal", scenes: ALL.slice(7, 13) });
    expect(h.info).toMatchObject({ width: 1920, height: 1080 });
    expect(TEMPLATE_VERSION).toBe("0.4.0");
  });
  it("regresión: el linter REAL de HyperFrames da 0 errores con los 14 tipos de escena (vertical y horizontal)", async () => {
    for (const template of ["news-vertical", "news-horizontal"] as const) {
      for (const scenes of [ALL.slice(0, 7), ALL.slice(7)]) {
        const { dir } = await make({ template, scenes, direction: { background: "grid" } });
        const r = await lintProject(dir);
        expect(
          r.findings.filter((f) => f.severity === "error"),
          template
        ).toEqual([]);
        expect(r.errors).toBe(0);
      }
    }
  }, 120_000);
});
