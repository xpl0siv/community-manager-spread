import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { NativePlan } from "./native.js";

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXE = process.platform === "win32" ? "cms-render.exe" : "cms-render";

/** Localiza el binario nativo: CMS_RENDER_BIN, `native/bin/` (descargado por el instalador) o la compilación local. */
export function nativeBinary(explicit?: string): string | undefined {
  const root = path.resolve(HERE, "../../..");
  const cands = [
    explicit,
    process.env.CMS_RENDER_BIN,
    path.join(root, "native", "bin", EXE),
    path.join(root, "native", "cms-render", "target", "release", EXE)
  ];
  return cands.find((c): c is string => !!c && existsSync(c));
}

export interface NativeRenderOptions {
  plan: NativePlan;
  output: string;
  planPath: string;
  bin?: string;
  ffmpeg?: string;
  encoder?: "x264" | "nvenc";
  /** Aceleración en GPU del motor nativo (RENDER_NATIVE_GPU; hoy: el parallax). Sin GPU utilizable el binario sigue en CPU con el mismo resultado. */
  gpu?: boolean;
  preset?: string;
  crf?: number;
  timeoutMs?: number;
  /** Instantáneas PNG (segundos) en `snapDir`, sin codificar vídeo. */
  snap?: number[];
  snapDir?: string;
}

export async function renderNative(o: NativeRenderOptions): Promise<{ stdout: string; stderr: string }> {
  const bin = nativeBinary(o.bin);
  if (!bin) throw new Error("No se encontró cms-render (compila native/cms-render o define CMS_RENDER_BIN)");
  const attempt = async (plan: NativePlan): Promise<{ stdout: string; stderr: string }> => {
    await writeFile(o.planPath, JSON.stringify(plan));
    return runOnce(plan);
  };
  const runOnce = async (_plan: NativePlan): Promise<{ stdout: string; stderr: string }> => {
    const args = [o.planPath];
    if (o.snap?.length) {
      args.push("--snap", o.snap.join(","), "--snap-dir", o.snapDir ?? path.dirname(o.planPath));
    } else args.push("-o", o.output);
    if (o.ffmpeg && /[\\/]/.test(o.ffmpeg)) args.push("--ffmpeg", o.ffmpeg);
    if (o.encoder) args.push("--encoder", o.encoder);
    if (o.gpu) args.push("--gpu", "on");
    if (o.preset) args.push("--preset", o.preset);
    if (o.crf) args.push("--crf", String(o.crf));
    const r = await run(bin, args, { timeout: o.timeoutMs ?? 300_000, windowsHide: true, maxBuffer: 20_000_000 });
    return { stdout: r.stdout, stderr: r.stderr };
  };
  try {
    return await attempt(o.plan);
  } catch (e) {
    // un ffmpeg antiguo puede no soportar la mezcla de efectos (amix normalize): se reintenta sin ellos
    if (o.plan.sfx?.length && !o.snap?.length) return attempt({ ...o.plan, sfx: [] });
    throw e;
  }
}
