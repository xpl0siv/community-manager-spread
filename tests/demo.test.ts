import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { panelScripts } from "../apps/api/src/admin-files.js";

/** Demo estática del panel (docs/demo, GitHub Pages): sin rutas absolutas, solo lectura, sin datos sensibles y al día con el panel real. */
const root = path.resolve(import.meta.dirname, "..");
const demo = (f: string) => readFileSync(path.join(root, "docs/demo", f), "utf8");
describe("demo estática del panel", () => {
  it("el panel copiado es idéntico al real (si cambia, regenera con scripts/demo/build.mts)", () => {
    for (const f of ["app.css", ...panelScripts()])
      expect(demo(f), f).toBe(readFileSync(path.join(root, "apps/api/src/admin", f), "utf8"));
  });
  it("usa rutas relativas (funciona bajo /<repo>/demo/) y carga el shim antes del panel", () => {
    const h = demo("index.html");
    expect(h).not.toMatch(/(?:src|href)="\/admin\//);
    expect(h.indexOf("demo-shim.js")).toBeGreaterThan(0);
    expect(h.indexOf("demo-shim.js")).toBeLessThan(h.indexOf("main.js"));
  });
  it("el shim bloquea todo lo que no sea GET y avisa de que es una demo", () => {
    const s = demo("demo-shim.js");
    expect(s).toMatch(/method !== "GET"[\s\S]*403/);
    expect(s).toMatch(/DEMO con datos ficticios/);
  });
  it("las respuestas grabadas no contienen claves, correos ni rutas privadas", () => {
    const f = demo("fixtures.json");
    expect(Object.keys(JSON.parse(f)).length).toBeGreaterThan(20);
    expect(f).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(f).not.toMatch(/\/home\/|\/tmp\/|[A-Za-z]:\\\\|sig=|"x-api-key"/i);
    expect(f).not.toMatch(/[0-9a-f]{64}/); // ninguna firma ni hash largo
  });
});
