import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";

const MAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/main.ts");
const TSX = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const run = (cwd: string, ...args: string[]) =>
  execFileSync(process.execPath, ["--import", TSX, MAIN, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NODE_NO_WARNINGS: "1" }
  });

describe("cms init", () => {
  it("genera un .env válido, sin claves duplicadas, y no lo sobrescribe", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-init-"));
    run(d, "init", "--data-root", "D:\\MediaEngine\\data");
    const env = await readFile(path.join(d, ".env"), "utf8");
    const keys = env
      .split("\n")
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => l.split("=")[0]);
    expect(new Set(keys).size).toBe(keys.length);
    const kv = Object.fromEntries(
      env
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)])
    );
    const pg = kv.POSTGRES_PASSWORD!;
    expect(pg.length).toBeGreaterThan(16);
    expect(kv.DATABASE_URL).toContain(pg);
    expect(kv.DATA_ROOT).toBe("D:\\MediaEngine\\data");
    expect(loadConfig(kv).EDITORIAL_MODE).toBe("review_all");
    const again = run(d, "init");
    expect(again).toContain("no se modifica");
    expect(await readFile(path.join(d, ".env"), "utf8")).toBe(env);
  }, 60_000);

  it("sin .env, doctor y migrate indican ejecutar init (en lugar de errores crípticos)", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-noenv-"));
    const env = { ...process.env, NODE_NO_WARNINGS: "1", API_KEY: "", DATABASE_URL: "", REDIS_URL: "", DATA_ROOT: "" };
    for (const cmd of ["doctor", "migrate"]) {
      let out = "";
      try {
        execFileSync(process.execPath, ["--import", TSX, MAIN, cmd], { cwd: d, encoding: "utf8", env, stdio: "pipe" });
      } catch (e) {
        const x = e as { stdout?: string; stderr?: string; status?: number };
        out = `${x.stdout}${x.stderr}`;
        expect(x.status).toBe(1);
      }
      expect(out).toContain("npm run cms -- init");
    }
  }, 60_000);
});
