import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(import.meta.dirname, "../scripts");
const files = readdirSync(dir).filter((f) => f.endsWith(".ps1"));

describe("scripts .ps1 (Windows PowerShell 5.1)", () => {
  it("incluye install, update y uninstall", () => {
    for (const f of ["install.ps1", "update.ps1", "uninstall.ps1", "dev.ps1", "demo.ps1", "doctor.ps1"])
      expect(files).toContain(f);
  });
  for (const f of files) {
    const buf = readFileSync(path.join(dir, f));
    const text = buf.toString("utf8");
    it(`${f}: UTF-8 con BOM (si no, 5.1 rompe los acentos)`, () => {
      expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    });
    it(`${f}: sin sintaxis exclusiva de PowerShell 7`, () => {
      const code = text
        .split("\n")
        .filter((l) => !l.trim().startsWith("#"))
        .join("\n");
      expect(code).not.toMatch(/\?\?|\?\.|\s&&\s|\s\|\|\s|ForEach-Object\s+-Parallel/);
    });
  }
  it("uninstall es destructivo solo con opt-in, confirmación literal y salvaguardas de ruta", () => {
    const t = readFileSync(path.join(dir, "uninstall.ps1"), "utf8");
    expect(t).toMatch(/-cne 'BORRAR'/);
    expect(t).toMatch(/\[switch\]\$RemoveData/);
    expect(t).toMatch(/Ruta demasiado amplia/);
    expect(t).not.toMatch(/n8n.*(down|remove|rm)/i);
  });
  it("install no instala programas sin -InstallMissing ni confirmación", () => {
    const t = readFileSync(path.join(dir, "install.ps1"), "utf8");
    expect(t).toMatch(/if \(\$InstallMissing/);
    expect(t).toMatch(/Read-Host "  ¿Instalar/);
  });
  it("la comprobación SHA-256 del motor nativo decodifica el .sha256 aunque llegue como bytes", () => {
    for (const f of ["install.ps1", "update.ps1"])
      expect(readFileSync(path.join(dir, f), "utf8")).toMatch(/-is \[byte\[\]\]/);
  });
});
