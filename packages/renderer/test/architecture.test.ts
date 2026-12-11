import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Capas del render nativo (DDD): domain ← composition ← application. Una capa solo puede importar de sí misma o de las de su izquierda.
const ROOT = path.join(import.meta.dirname, "../src/native");
const LAYERS = ["domain", "composition", "application"] as const;
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
const layerOf = (file: string) => LAYERS.find((l) => path.relative(ROOT, file).startsWith(l + path.sep));
const importsOf = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/from "(\.[^"]+)"/g)].map((m) => path.resolve(path.dirname(file), m[1]!));

describe("arquitectura del render nativo (capas DDD)", () => {
  const all = files(ROOT);
  it("cada fichero pertenece a una capa", () => {
    expect(all.length).toBeGreaterThan(15);
    for (const f of all) expect(layerOf(f), f).toBeDefined();
  });
  it("las dependencias van solo hacia dentro: domain ← composition ← application", () => {
    const bad: string[] = [];
    for (const f of all) {
      const from = LAYERS.indexOf(layerOf(f)!);
      for (const imp of importsOf(f)) {
        if (!imp.startsWith(ROOT + path.sep)) continue; // fuera de native/ (design, scenes, camera…): permitido
        const to = LAYERS.indexOf(layerOf(imp.replace(/\.js$/, ".ts"))!);
        if (to > from) bad.push(`${path.relative(ROOT, f)} → ${path.relative(ROOT, imp)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("el dominio no depende de la composición ni del sistema de ficheros", () => {
    for (const f of all.filter((x) => layerOf(x) === "domain"))
      expect(readFileSync(f, "utf8"), f).not.toMatch(/from "node:fs/);
  });
  it("cada estrategia de escena está registrada una sola vez", async () => {
    const { SCENE_LAYOUTS } = await import("../src/native/composition/layouts/index.js");
    expect(Object.keys(SCENE_LAYOUTS).length).toBe(37);
  });
});
