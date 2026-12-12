import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_DIR, panelScripts } from "../apps/api/src/admin-files.js";

// Capas del panel /admin (DDD): core ← features ← shell ← main. Una capa solo importa de sí misma o de las de su izquierda.
const LAYERS = ["core", "features", "shell", "main"] as const;
const layerOf = (rel: string) => (rel === "main.js" ? "main" : (rel.split("/")[0] as (typeof LAYERS)[number]));
// Cuenta toda dependencia relativa: `import … from`, `export … from` (reexportes de los index.js), `import "./x"` e `import("./x")`.
const DEP_RE = /(?:^(?:import|export)\s[^;]*?\sfrom\s*|^import\s*|\bimport\(\s*)"(\.[^"]+)"/gm;
const importsOf = (rel: string) =>
  [...readFileSync(path.join(ADMIN_DIR, rel), "utf8").matchAll(DEP_RE)].map((m) =>
    path
      .relative(ADMIN_DIR, path.resolve(path.dirname(path.join(ADMIN_DIR, rel)), m[1]!))
      .split(path.sep)
      .join("/")
  );

describe("arquitectura del panel (capas DDD)", () => {
  const files = panelScripts();
  it("el panel son módulos ES por dominio (ya no hay un app.js monolítico)", () => {
    expect(files).toContain("main.js");
    expect(files).not.toContain("app.js");
    for (const f of files) expect(LAYERS, f).toContain(layerOf(f));
    expect(files.filter((f) => f.startsWith("features/")).length).toBeGreaterThanOrEqual(10);
  });
  it("las dependencias van hacia dentro: core ← features ← shell ← main", () => {
    const bad: string[] = [];
    for (const f of files)
      for (const imp of importsOf(f)) {
        expect(files, `${f} importa un fichero que no existe: ${imp}`).toContain(imp);
        if (LAYERS.indexOf(layerOf(imp)) > LAYERS.indexOf(layerOf(f))) bad.push(`${f} → ${imp}`);
      }
    expect(bad).toEqual([]);
  });
  it("una sección no importa otra sección (salvo las piezas comunes de features/shared)", () => {
    // contexto = features/<nombre> (fichero o carpeta): dentro de un mismo contexto los módulos sí se importan entre sí
    const ctxOf = (x: string) => x.split("/")[1]!.replace(/\.js$/, "");
    const bad: string[] = [];
    const isShared = (x: string) => x.startsWith("features/shared/");
    for (const f of files.filter((x) => x.startsWith("features/") && !isShared(x)))
      for (const imp of importsOf(f))
        if (imp.startsWith("features/") && !isShared(imp) && ctxOf(imp) !== ctxOf(f)) bad.push(`${f} → ${imp}`);
    expect(bad).toEqual([]);
  });
  it("los contextos troceados (editorial, vídeos, fuentes, cuentas, publicaciones, piezas comunes) no tienen módulos de más de 300 líneas", () => {
    const ed = files.filter((f) => /^features\/(editorial|videos|sources|accounts|publishing|shared)\//.test(f));
    expect(ed.length).toBeGreaterThanOrEqual(60);
    for (const f of ed)
      expect(readFileSync(path.join(ADMIN_DIR, f), "utf8").split("\n").length, f).toBeLessThanOrEqual(300);
  });
  it("index.html carga solo main.js como módulo", () => {
    const html = readFileSync(path.join(ADMIN_DIR, "index.html"), "utf8");
    expect(html).toContain('<script type="module" src="/admin/main.js"></script>');
    expect(html.match(/<script/g)).toHaveLength(1);
  });
});
