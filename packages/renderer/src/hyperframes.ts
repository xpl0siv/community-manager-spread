import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const require = createRequire(import.meta.url);

/** Ruta del CLI de HyperFrames fijado en package.json (se ejecuta con node: sin npx ni shell). */
export function localHyperframesBin(): string {
  const pkgPath = require.resolve("hyperframes/package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { bin: string | Record<string, string> };
  const rel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin.hyperframes;
  if (!rel) throw new Error("No se encontró el binario de HyperFrames");
  return path.resolve(path.dirname(pkgPath), rel);
}

function command(cli: string, args: string[]): { file: string; args: string[] } {
  if (cli === "local") return { file: process.execPath, args: [localHyperframesBin(), ...args] };
  return { file: cli, args }; // ejecutable explícito elegido por el administrador (nunca derivado de datos externos)
}

const env = () => ({ ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" });

export interface RenderOptions { projectDir: string; output: string; cli?: string; workers?: number; timeoutMs?: number }

export async function renderProject(o: RenderOptions): Promise<{ stdout: string }> {
  const c = command(o.cli ?? "local", ["render", o.projectDir, "-o", o.output, "--quiet", "-w", String(o.workers ?? 1)]);
  const r = await run(c.file, c.args, { timeout: o.timeoutMs ?? 600_000, windowsHide: true, env: env(), maxBuffer: 20_000_000 });
  return { stdout: r.stdout };
}

export async function hyperframesDoctor(cli = "local"): Promise<{ ok: boolean; output: string }> {
  const c = command(cli, ["doctor"]);
  try {
    const r = await run(c.file, c.args, { timeout: 120_000, windowsHide: true, env: env() });
    return { ok: true, output: r.stdout };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `${err.stdout ?? ""}${err.stderr ?? ""}` || err.message };
  }
}
