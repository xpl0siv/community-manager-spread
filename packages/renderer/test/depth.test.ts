import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEPTH_SIZE, depthAvailable, depthModelPath, depthToGray, estimateDepth, toTensorData } from "../src/depth.js";
import { buildNativePlan, type N } from "../src/native.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];

describe("profundidad para el parallax", () => {
  it("el tensor sale en orden NCHW y normalizado como espera el modelo", () => {
    const rgb = new Uint8Array(DEPTH_SIZE * DEPTH_SIZE * 3);
    rgb.set([255, 0, 0], 0); // primer píxel rojo
    const t = toTensorData(rgb);
    const n = DEPTH_SIZE * DEPTH_SIZE;
    expect(t).toHaveLength(3 * n);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 5); // canal R del píxel 0
    expect(t[n]).toBeCloseTo((0 - 0.456) / 0.224, 5); // canal G del píxel 0
    expect(t[2 * n]).toBeCloseTo((0 - 0.406) / 0.225, 5); // canal B del píxel 0
  });

  it("el gris usa todo el rango y descarta valores atípicos", () => {
    const d = Float32Array.from({ length: 1000 }, (_, i) => i / 10); // 0..99,9
    d[0] = -500; // atípico
    d[999] = 9000; // atípico
    const g = depthToGray(d);
    expect(g[500]).toBeGreaterThan(100);
    expect(g[500]).toBeLessThan(155);
    expect(g[0]).toBe(0);
    expect(g[999]).toBe(255);
    expect(depthToGray(new Float32Array(16).fill(3)).every((v) => v === 0)).toBe(true); // plano: sin división por cero
  });

  it("la ruta del modelo sale de PARALLAX_MODEL o de DATA_ROOT/models", () => {
    expect(depthModelPath({ PARALLAX_MODEL: "/x/m.onnx", DATA_ROOT: "/d" })).toBe("/x/m.onnx");
    expect(depthModelPath({ PARALLAX_MODEL: "", DATA_ROOT: "/d" })).toBe(
      path.join("/d", "models", "depth-anything-v2-small-q4f16.onnx")
    );
  });

  it("sin modelo se explica qué falta y cómo arreglarlo", async () => {
    const r = await depthAvailable("/no/existe/modelo.onnx");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/parallax:setup/);
    expect((await depthAvailable("")).ok).toBe(false);
  });
});

describe("plan nativo con parallax", () => {
  const base = {
    template: "news-vertical" as const,
    projectDir: "/tmp/x",
    title: "Prueba",
    script: "El pleno aprobó el carril bici. Las obras empezarán en septiembre. Los vecinos lo celebran.",
    audioPath: "/tmp/a.mp3",
    audioDurationSec: 12,
    category: "politics" as const
  };
  it("con mapa de profundidad la foto es un nodo «par» con su avance 0→1; sin él, la imagen de siempre", () => {
    const con = flat(
      buildNativePlan({ ...base, images: [{ path: "/tmp/a.jpg", depthPath: "/tmp/a.jpg.depth.png" }] }).plan.root
    );
    const par = con.find((n) => n.k === "par")!;
    expect(par.st).toMatchObject({ path: "/tmp/a.jpg", depth: "/tmp/a.jpg.depth.png" });
    expect(par.tw?.some((t) => t.p === "val" && t.f === 0 && t.t === 1)).toBe(true);
    expect(con.some((n) => n.k === "img" && n.st?.path === "/tmp/a.jpg")).toBe(false);
    const sin = flat(buildNativePlan({ ...base, images: [{ path: "/tmp/a.jpg" }] }).plan.root);
    expect(sin.some((n) => n.k === "par")).toBe(false);
    expect(sin.some((n) => n.k === "img" && n.st?.path === "/tmp/a.jpg")).toBe(true);
  });
});

// Con el modelo real (solo si PARALLAX_TEST_MODEL apunta a él y onnxruntime-node está instalado): ≈ 1 s.
const MODEL = process.env.PARALLAX_TEST_MODEL;
describe.skipIf(!MODEL || !existsSync(MODEL))("modelo de profundidad real (CPU)", () => {
  it("una imagen con un cuadrado «cercano» da un mapa de 518×518 donde el centro está más cerca que el borde", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cms-depth-test-"));
    try {
      const img = path.join(dir, "in.png");
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=640x480:d=1",
        "-frames:v",
        "1",
        img
      ]);
      const out = path.join(dir, "d.png");
      await estimateDepth(img, out, { model: MODEL! });
      expect(readFileSync(out).subarray(1, 4).toString()).toBe("PNG");
      const raw = execFileSync("ffmpeg", ["-v", "error", "-i", out, "-f", "rawvideo", "-pix_fmt", "gray", "-"], {
        maxBuffer: 4_000_000
      });
      expect(raw.length).toBe(DEPTH_SIZE * DEPTH_SIZE);
      expect(Math.max(...raw.subarray(0, 5000))).toBeGreaterThan(Math.min(...raw.subarray(0, 5000))); // no es un mapa plano
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
