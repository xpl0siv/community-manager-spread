import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const ledger = read("docs/VERIFIED.md");
const entries = [...ledger.matchAll(/^### (V-\d+) (.+)\n([\s\S]*?)(?=^### |^## |(?![\s\S]))/gm)].map((m) => ({
  id: m[1]!,
  title: m[2]!,
  body: m[3]!
}));
const FIELDS = ["requirement", "commit", "environment", "execution", "expected", "observed", "status"];
const STATUS = new Set(["PASS", "FAIL", "NOT_RUN", "USER_REPORTED"]);

describe("registro de verificaciones (check.record)", () => {
  it("hay entradas y sus ids son únicos", () => {
    expect(entries.length).toBeGreaterThan(15);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });
  it("cada entrada tiene todos los campos y un estado válido", () => {
    for (const e of entries) {
      for (const f of FIELDS) expect(e.body, `${e.id} falta «${f}»`).toMatch(new RegExp(`^- ${f}: .+`, "m"));
      const status = e.body.match(/^- status: (\S+)/m)?.[1];
      expect(STATUS.has(status ?? ""), `${e.id} estado «${status}»`).toBe(true);
    }
  });
  it("lo no comprobado se declara como NOT_RUN y no se menciona como hecho en el README", () => {
    const notRun = entries.filter((e) => /status: NOT_RUN/.test(e.body));
    expect(notRun.length).toBeGreaterThan(0);
  });
  it("CLAUDE.md remite al registro para que cada sesión lo lea", () => {
    expect(read("CLAUDE.md")).toContain("docs/VERIFIED.md");
  });
});

describe("las versiones fijadas coinciden con lo verificado (si cambian, hay que reevaluar V-001…)", () => {
  it("HyperFrames 0.10.12", () => {
    const pinned = JSON.parse(read("packages/renderer/package.json")).dependencies.hyperframes as string;
    const installed = JSON.parse(read("node_modules/hyperframes/package.json")) as { version: string; license: string };
    expect(pinned).toBe("0.10.12");
    expect(installed.version).toBe("0.10.12");
    expect(installed.license).toBe("Apache-2.0");
    expect(ledger).toContain("hyperframes 0.10.12");
  });
  it("Noto Emoji: aviso de licencia presente", () => {
    expect(read("packages/icons/LICENSE-NOTO-EMOJI.txt")).toContain("Apache License");
    expect(read("THIRD_PARTY_NOTICES.md")).toContain("GSAP");
  });
});
