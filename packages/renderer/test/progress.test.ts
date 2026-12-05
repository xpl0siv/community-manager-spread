import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildNativePlan, type N } from "../src/native.js";
import { buildProject } from "../src/project.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const base = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Nvidia sube en bolsa",
  script:
    "Nvidia sube un cinco por ciento en bolsa. Los inversores celebran el repunte. Los analistas piden prudencia.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 12,
  category: "economy" as const
};

describe("barra de progreso arriba", () => {
  it("nativo: pista tenue + relleno del color principal que va de 0 a 1 durante todo el vídeo, encima de todo", () => {
    const { plan } = buildNativePlan(base);
    const kids = plan.root.kids!;
    const fill = kids[kids.length - 1]!;
    expect(fill).toMatchObject({ k: "rect", x: 0, y: 0, w: 1080, h: 12, ox: 0 });
    expect(fill.tw).toEqual([expect.objectContaining({ p: "sx", f: 0, t: 1, at: 0, d: plan.duration, e: "none" })]);
    expect(String(fill.st?.fill)).toMatch(/^#/); // el color principal de la paleta
    expect(kids[kids.length - 2]).toMatchObject({ k: "rect", y: 0, w: 1080, h: 12 }); // la pista
    // el gancho y el resto quedan por debajo
    expect(flat(plan.root).filter((n) => n.k === "rect" && n.y === 0 && n.h === 12)).toHaveLength(2);
  });
  it("se puede desactivar", () => {
    const { plan } = buildNativePlan({ ...base, progressBar: false });
    expect(flat(plan.root).some((n) => n.k === "rect" && n.y === 0 && n.h === 12)).toBe(false);
  });
  it("HyperFrames: el mismo elemento con su animación; desactivable", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cms-pb-"));
    const audioPath = path.join(dir, "a.mp3");
    await writeFile(audioPath, "x");
    await buildProject({ ...base, audioPath, projectDir: path.join(dir, "on") });
    const html = await readFile(path.join(dir, "on", "index.html"), "utf8");
    expect(html).toContain('<div id="progress"><i id="progressFill"></i></div>');
    expect(html).toMatch(/tl\.fromTo\("#progressFill", \{ scaleX: 0 \}, \{ scaleX: 1, duration: \d/);
    await buildProject({ ...base, audioPath, projectDir: path.join(dir, "off"), progressBar: false });
    const html2 = await readFile(path.join(dir, "off", "index.html"), "utf8");
    expect(html2).not.toContain('progressFill"></i>');
    expect(html2).not.toContain('tl.fromTo("#progressFill"');
  });
});
