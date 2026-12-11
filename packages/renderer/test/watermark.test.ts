import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCoverPlan } from "../src/cover.js";
import { buildNativePlan, type N } from "../src/native.js";
import { BUILTIN_WATERMARK, loadWatermark, pngSize } from "../src/watermark.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const input = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Titular",
  script: "Una noticia de prueba suficientemente larga. Tiene varias frases. Y un final.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 20,
  category: "economy" as const
};

describe("marca de propiedad (logotipo en pequeño)", () => {
  it("el logotipo incluido es un PNG legible y es la opción por defecto", () => {
    expect(pngSize(BUILTIN_WATERMARK)).toEqual({ width: 480, height: 334 });
    expect(loadWatermark()?.path).toBe(BUILTIN_WATERMARK);
  });

  it("un PNG propio válido se usa; uno que no es PNG o no existe cae al logotipo del proyecto", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "wm-"));
    const header = Buffer.alloc(32);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header);
    header.writeUInt32BE(200, 16);
    header.writeUInt32BE(100, 20);
    const own = path.join(dir, "mio.png");
    await writeFile(own, header);
    expect(loadWatermark(own)).toEqual({ path: own, width: 200, height: 100 });
    const fake = path.join(dir, "falso.png");
    await writeFile(fake, "no soy un png");
    expect(loadWatermark(fake)?.path).toBe(BUILTIN_WATERMARK);
    expect(loadWatermark(path.join(dir, "no-existe.png"))?.path).toBe(BUILTIN_WATERMARK);
  });

  it("el vídeo dibuja el logotipo abajo a la derecha con la proporción correcta; sin marca no hay imagen", () => {
    const wm = loadWatermark()!;
    const { plan } = buildNativePlan({ ...input, watermark: wm });
    const img = flat(plan.root).find((n) => n.k === "img" && n.st?.path === wm.path)!;
    expect(img).toBeTruthy();
    expect(img.w! / img.h!).toBeCloseTo(wm.width / wm.height, 1);
    expect(img.x! + img.w!).toBeLessThanOrEqual(plan.width);
    expect(img.x!).toBeGreaterThan(plan.width / 2); // a la derecha
    expect(img.y!).toBeGreaterThan(plan.height / 2); // abajo
    expect(flat(buildNativePlan(input).plan.root).some((n) => n.k === "img" && n.st?.path === wm.path)).toBe(false);
  });

  it("las portadas llevan el logotipo y el título deja ese sitio libre", () => {
    const wm = loadWatermark()!;
    const without = buildCoverPlan({
      variant: "bold",
      format: "wide",
      title: "Un titular de prueba",
      category: "economy"
    });
    const withWm = buildCoverPlan({
      variant: "bold",
      format: "wide",
      title: "Un titular de prueba",
      category: "economy",
      watermark: wm
    });
    const imgs = flat(withWm.root).filter((n) => n.k === "img" && n.st?.path === wm.path);
    expect(imgs).toHaveLength(1);
    expect(flat(without.root).some((n) => n.k === "img")).toBe(false);
    const titleW = (p: typeof without) =>
      flat(p.root).find(
        (n) =>
          (n.k === "text" && String(n.st?.text).includes("titular")) ||
          (n.k === "flow" && (n.st?.words as string[]).includes("titular"))
      )!.st!.tw as number;
    expect(titleW(withWm)).toBeLessThan(titleW(without));
  });
});
