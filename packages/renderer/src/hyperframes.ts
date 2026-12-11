import os from "node:os";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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

/**
 * Chrome para HyperFrames dentro de la imagen Docker (`HYPERFRAMES=true`): el Dockerfile lo deja en HYPERFRAMES_HOME y guarda su ruta en
 * `chrome-path`. El sistema de ficheros es de solo lectura: HyperFrames necesita un HOME escribible (carpeta de bloqueos y cachés), así que
 * se usa uno temporal y el navegador se indica por PUPPETEER_EXECUTABLE_PATH. Fuera de Docker (sin HYPERFRAMES_HOME) no se toca nada.
 */
export function chromeFromImage(home = process.env.HYPERFRAMES_HOME): { exe: string; home: string } | undefined {
  if (!home) return undefined;
  try {
    const exe = readFileSync(path.join(home, "chrome-path"), "utf8").trim();
    return exe && existsSync(exe) ? { exe, home: path.join(os.tmpdir(), "hfh") } : undefined;
  } catch {
    return undefined;
  }
}
/** ¿Puede este equipo renderizar con HyperFrames? (Chrome de la imagen o, fuera de Docker, la CLI local con su propia descarga). */
export const hyperframesReady = (home = process.env.HYPERFRAMES_HOME): boolean =>
  home ? !!chromeFromImage(home) : true;

/** `ffmpeg` solo se pasa a HyperFrames si es una ruta explícita: un FFmpeg viejo en el PATH (p. ej. el de ImageMagick) le desactiva la captura rápida. */
const env = (ffmpeg?: string, fastCapture?: boolean) => ({
  ...process.env,
  ...(chromeFromImage() ? { HOME: chromeFromImage()!.home, PUPPETEER_EXECUTABLE_PATH: chromeFromImage()!.exe } : {}),
  HYPERFRAMES_NO_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
  ...(fastCapture ? { PRODUCER_EXPERIMENTAL_FAST_CAPTURE: "true" } : {}),
  ...(ffmpeg && /[\\/]/.test(ffmpeg) ? { HYPERFRAMES_FFMPEG_PATH: ffmpeg } : {})
});

export interface RenderOptions {
  projectDir: string;
  output: string;
  cli?: string;
  timeoutMs?: number;
  /** Procesos de Chrome en paralelo: número o "auto" = min(4, hilos). El «auto» de HyperFrames usó demasiados y fue más lento (26,9 s frente a 19,5 s con 4). */
  workers?: number | "auto";
  /** draft (la más rápida; SSIM 0,99 frente a looks en nuestras pruebas), looks (CRF 16) o delivery. */
  quality?: "draft" | "looks" | "delivery";
  fps?: number;
  /** Codificación por GPU (NVENC). Experimental: solo si el equipo la soporta. */
  gpu?: boolean;
  /** Aceleración por GPU del propio Chrome: true fuerza, false desactiva, "auto" (por defecto) la detecta. */
  browserGpu?: boolean | "auto";
  /** Ruta del FFmpeg a usar (FFMPEG_PATH). */
  ffmpeg?: string;
  /** Captura rápida experimental de HyperFrames (PRODUCER_EXPERIMENTAL_FAST_CAPTURE). En software (SwiftShader) no aporta nada; puede ayudar con GPU real. */
  fastCapture?: boolean;
  /** Sin --quiet: devuelve también los mensajes del motor (útil para ver si la captura rápida se desactiva). */
  verbose?: boolean;
}

export async function renderProject(o: RenderOptions): Promise<{ stdout: string; stderr: string }> {
  const args = [
    "render",
    o.projectDir,
    "-o",
    o.output,
    ...(o.verbose ? [] : ["--quiet"]),
    "-w",
    String(!o.workers || o.workers === "auto" ? Math.min(4, os.cpus().length) : o.workers)
  ];
  if (o.quality) args.push("-q", o.quality);
  if (o.fps) args.push("-f", String(o.fps));
  if (o.gpu) args.push("--gpu");
  if (o.browserGpu === true) args.push("--browser-gpu");
  else if (o.browserGpu === false) args.push("--no-browser-gpu");
  const c = command(o.cli ?? "local", args);
  const r = await run(c.file, c.args, {
    timeout: o.timeoutMs ?? 600_000,
    windowsHide: true,
    env: env(o.ffmpeg, o.fastCapture),
    maxBuffer: 20_000_000
  });
  return { stdout: r.stdout, stderr: r.stderr ?? "" };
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

export interface LintFinding {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
}
export interface LintResult {
  errors: number;
  warnings: number;
  findings: LintFinding[];
}

/** `hyperframes lint --json` sobre un proyecto generado. Sale con código 1 si hay errores, pero el JSON sigue en stdout. */
export async function lintProject(projectDir: string, cli = "local", timeoutMs = 60_000): Promise<LintResult> {
  const c = command(cli, ["lint", projectDir, "--json"]);
  let out = "";
  try {
    out = (await run(c.file, c.args, { timeout: timeoutMs, windowsHide: true, env: env(), maxBuffer: 20_000_000 }))
      .stdout;
  } catch (e) {
    const err = e as { stdout?: string; message: string };
    out = err.stdout ?? "";
    if (!out.includes("{")) throw new Error(`hyperframes lint falló: ${err.message}`, { cause: e });
  }
  const j = JSON.parse(out.slice(out.indexOf("{"))) as {
    errorCount?: number;
    warningCount?: number;
    findings?: LintFinding[];
  };
  return {
    errors: j.errorCount ?? 0,
    warnings: j.warningCount ?? 0,
    findings: (j.findings ?? [])
      .filter((f) => f.severity !== "info")
      .map((f) => ({ code: f.code, severity: f.severity, message: f.message }))
  };
}
