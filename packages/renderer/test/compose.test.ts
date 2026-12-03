import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildProject, planScenes, TEMPLATE_VERSION } from "../src/index.js";

const SCRIPT = "El puerto de Valencia invertirá 2,5 millones de euros en nuevas grúas. Según la autoridad portuaria, las obras empezarán en septiembre. Cientos de vecinos criticaron la falta de consulta.";
const tl = (m: Record<string, number>) => ({ find: (n: string[]) => m[n[0]!] });

describe("planScenes", () => {
  const sp = (a?: string) => ({ layout: "hero" as const, icons: ["dog"], anchor: a });
  it("empieza cada escena en su frase ancla y las enlaza sin huecos", () => {
    const r = planScenes([sp("a"), sp("b"), sp("c")], tl({ a: 0.1, b: 6, c: 12 }), 16, 17);
    expect(r.map((x) => x.start)).toEqual([0.5, 5.7, 11.7]);
    expect(r[0]!.end).toBeCloseTo(5.95, 2);
    expect(r.at(-1)!.end).toBe(17);
  });
  it("sin ancla reparte por igual; garantiza al menos 1,8 s entre escenas y descarta las que no caben", () => {
    const r = planScenes([sp(), sp(), sp(), sp()], tl({}), 12, 13);
    expect(r.map((x) => x.start)).toEqual([0.5, 3, 6, 9]);
    const close = planScenes([sp("a"), sp("b")], tl({ a: 1, b: 1.2 }), 12, 13);
    expect(close[1]!.start - close[0]!.start).toBeGreaterThanOrEqual(1.799);
    const late = planScenes([sp("a"), sp("b")], tl({ a: 1, b: 17.5 }), 17, 18);
    expect(late).toHaveLength(1);
    expect(planScenes([], tl({}), 5, 6)).toEqual([]);
  });
});

describe("buildProject (HTML generado, sin Chrome)", () => {
  const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
  const make = async (extra: object = {}) => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-bp-"));
    const audio = path.join(d, "a.mp3"); await writeFile(audio, "x");
    const info = await buildProject({ template: "news-vertical", projectDir: path.join(d, "p"), title: "Título <b>x</b>", script: SCRIPT, audioPath: audio, audioDurationSec: 14, language: "es", sourceLabel: "ejemplo.es", ...extra } as never);
    return { info, dir: path.join(d, "p"), html: await readFile(path.join(d, "p", "index.html"), "utf8") };
  };
  it("subtítulos con una palabra por <span> y animación de palabra activa", async () => {
    const { html, info } = await make();
    expect(html).toContain('id="w0_0" class="w"');
    expect(html).toMatch(/tl\.to\("#w0_0", \{ color: "#[0-9a-f]{6}", opacity: 1/);
    expect(html).toContain("text-wrap: balance");
    expect(info.captions).toBeGreaterThan(1);
  });
  it("usa las escenas dadas, copia solo los iconos necesarios y escapa el texto", async () => {
    const { html, info, dir } = await make({ scenes: [
      { anchor: "El puerto de Valencia", layout: "place", icons: ["pin", "ship"], keyword: "Valencia <script>alert(1)</script>" },
      { anchor: "Según la autoridad", layout: "travel", icons: ["bus"] },
      { anchor: "Cientos de vecinos", layout: "crowd", icons: ["person"] }
    ] });
    expect(info).toMatchObject({ scenes: 3, scenesInferred: false, sceneLayouts: ["place", "travel", "crowd"] });
    for (const k of ["pin", "ship", "bus", "person"]) expect(existsSync(path.join(dir, "assets", "icons", `${k}.svg`))).toBe(true);
    expect(existsSync(path.join(dir, "assets", "icons", "dog.svg"))).toBe(false);
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('class="scene clip"');
  });
  it("sin escenas (o con claves/layouts inválidos) las infiere del guion", async () => {
    const a = await make({ scenes: [] });
    expect(a.info.scenesInferred).toBe(true);
    expect(a.info.scenes).toBeGreaterThan(0);
    const b = await make({ scenes: [{ layout: "explosion", icons: ["dog"] }, { layout: "hero", icons: ["../../etc/passwd"] }] });
    expect(b.info.scenesInferred).toBe(true);
    expect(b.html).not.toContain("passwd");
  });
  it("con gráfico el escenario se reduce (no se oculta) y el gráfico no tapa las escenas", async () => {
    const { html, info } = await make({ dataPoints: [{ label: "A", value: 2.5, unit: "M€" }, { label: "B", value: 1.8, unit: "M€" }] });
    expect(info.chart).toBe("bars");
    expect(html).toMatch(/tl\.to\("#stage", \{ scale: 0\.52/);
    expect(html).not.toMatch(/tl\.to\("#stage", \{ opacity: 0/);
  });
  it("modo horizontal y última hora", async () => {
    const h = await make({ template: "news-horizontal" });
    expect(h.info).toMatchObject({ width: 1920, height: 1080 });
    const b = await make({ urgency: 0.9 });
    expect(b.info.breaking).toBe(true);
    expect(TEMPLATE_VERSION).toBe("0.3.0");
  });
  it.skipIf(!hasFfmpeg)("ffmpeg disponible", () => { expect(hasFfmpeg).toBe(true); });
});
