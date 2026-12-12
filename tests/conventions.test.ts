import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Trinquete de convenciones (docs/CONVENTIONS.md): las reglas de tamaño y estilo heredadas no bloquean, pero su número de infracciones
 * por regla no puede SUBIR. Cuando baja, se actualiza la referencia con `UPDATE_CONVENTIONS=1 npx vitest run tests/conventions.test.ts`.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const BASELINE = path.join(ROOT, "tests/conventions-baseline.json");

function countByRule(): Record<string, number> {
  const bin = path.join(ROOT, "node_modules/.bin/oxlint");
  let out: string;
  try {
    out = execFileSync(bin, ["-f", "json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    // oxlint sale con código ≠ 0 si hay errores: la salida JSON sigue siendo válida (los errores los vigila `npm run lint`)
    out = String((e as { stdout?: string }).stdout ?? "");
  }
  const { diagnostics } = JSON.parse(out) as { diagnostics: { code?: string; severity: string }[] };
  const counts: Record<string, number> = {};
  for (const d of diagnostics) if (d.severity === "warning" && d.code) counts[d.code] = (counts[d.code] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

describe("convenciones de código (trinquete)", () => {
  it("ninguna regla tiene más infracciones que la referencia", () => {
    const now = countByRule();
    if (process.env.UPDATE_CONVENTIONS) writeFileSync(BASELINE, JSON.stringify(now, null, 2) + "\n");
    const base = JSON.parse(readFileSync(BASELINE, "utf8")) as Record<string, number>;
    const worse = Object.entries(now)
      .filter(([rule, n]) => n > (base[rule] ?? 0))
      .map(([rule, n]) => `${rule}: ${base[rule] ?? 0} → ${n}`);
    expect(worse, "infracciones nuevas (ver docs/CONVENTIONS.md)").toEqual([]);
  }, 60_000);
});
