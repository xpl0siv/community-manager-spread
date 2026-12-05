import { execFile } from "node:child_process";
import { access, readFile, rm, writeFile, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

/**
 * Mapa de profundidad de una foto (para el efecto «parallax» del motor nativo), en CPU y sin GPU: Depth Anything V2 Small (Apache-2.0) con
 * onnxruntime-node (opcional; `npm run parallax:setup` lo instala y descarga el modelo). Un fondo tarda ≈ 0,6 s. Salida: PNG en gris,
 * blanco = cerca, negro = lejos, de 518×518 (el render lo alinea a la foto). Si falta el modelo o la librería no se rompe nada: no hay parallax.
 */
export const DEPTH_SIZE = 518;
export const DEPTH_MODEL_FILE = "depth-anything-v2-small-q4f16.onnx";

/** Ruta del modelo: `PARALLAX_MODEL` o, por defecto, `<DATA_ROOT>/models/…` (donde lo deja `npm run parallax:setup`). */
export function depthModelPath(c: { PARALLAX_MODEL: string; DATA_ROOT: string }): string {
  return c.PARALLAX_MODEL || path.join(c.DATA_ROOT, "models", DEPTH_MODEL_FILE);
}
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export interface DepthOptions {
  /** Ruta del modelo `depth-anything-v2-small-q4f16.onnx`. */
  model: string;
  ffmpeg?: string;
}

/** RGB (518×518, 8 bits, entrelazado) → tensor NCHW normalizado como espera el modelo. */
export function toTensorData(rgb: Uint8Array, size = DEPTH_SIZE): Float32Array {
  const n = size * size;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) out[c * n + i] = ((rgb[i * 3 + c] ?? 0) / 255 - MEAN[c]!) / STD[c]!;
  return out;
}

/**
 * Profundidad del modelo → gris 8 bits. Se recorta el 2 % de los extremos (valores atípicos) para aprovechar todo el rango y se invierte
 * si hace falta: el resultado siempre es «más alto = más cerca».
 */
export function depthToGray(depth: ArrayLike<number>): Uint8Array {
  const n = depth.length;
  const sorted = Float32Array.from(depth as ArrayLike<number> as number[]).sort();
  const lo = sorted[Math.floor(n * 0.02)] ?? 0;
  const hi = sorted[Math.min(n - 1, Math.floor(n * 0.98))] ?? 1;
  const span = hi - lo || 1;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(255 * Math.min(1, Math.max(0, (depth[i]! - lo) / span)));
  return out;
}

interface Session {
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: ArrayLike<number> }>>;
}
interface Ort {
  InferenceSession: { create(path: string): Promise<Session> };
  Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown;
}
let cached: { model: string; ort: Ort; session: Session } | undefined;

/** ¿Hay modelo y librería? Devuelve el motivo si no (para avisar en el panel y en el log). */
export async function depthAvailable(model: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!model) return { ok: false, reason: "no hay modelo de profundidad configurado (PARALLAX_MODEL)" };
  try {
    await access(model);
  } catch {
    return { ok: false, reason: `falta el modelo de profundidad (${model}): ejecuta «npm run parallax:setup»` };
  }
  try {
    await import(/* @vite-ignore */ "onnxruntime-node" as string);
  } catch {
    return { ok: false, reason: "falta onnxruntime-node: ejecuta «npm run parallax:setup»" };
  }
  return { ok: true };
}

async function load(model: string) {
  if (cached?.model === model) return cached;
  const ort = (await import(/* @vite-ignore */ "onnxruntime-node" as string)) as unknown as Ort;
  const session = await ort.InferenceSession.create(model);
  cached = { model, ort, session };
  return cached;
}

/** Crea el mapa de profundidad de `imagePath` en `outPath` (PNG gris). Lanza si no se puede. */
export async function estimateDepth(imagePath: string, outPath: string, o: DepthOptions): Promise<void> {
  const ff = o.ffmpeg ?? "ffmpeg";
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-depth-"));
  try {
    const rawIn = path.join(dir, "in.rgb");
    await exec(
      ff,
      [
        "-v",
        "error",
        "-y",
        "-i",
        imagePath,
        "-frames:v",
        "1",
        "-vf",
        `scale=${DEPTH_SIZE}:${DEPTH_SIZE}`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        rawIn
      ],
      { timeout: 60_000, windowsHide: true }
    );
    const rgb = await readFile(rawIn);
    if (rgb.length !== DEPTH_SIZE * DEPTH_SIZE * 3) throw new Error("imagen no válida para estimar la profundidad");
    const { ort, session } = await load(o.model);
    const res = await session.run({
      pixel_values: new ort.Tensor("float32", toTensorData(rgb), [1, 3, DEPTH_SIZE, DEPTH_SIZE])
    });
    const out = res.predicted_depth;
    if (!out || out.data.length !== DEPTH_SIZE * DEPTH_SIZE)
      throw new Error("respuesta inesperada del modelo de profundidad");
    const rawOut = path.join(dir, "out.gray");
    await writeFile(rawOut, depthToGray(out.data));
    await exec(
      ff,
      [
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "-s",
        `${DEPTH_SIZE}x${DEPTH_SIZE}`,
        "-i",
        rawOut,
        "-frames:v",
        "1",
        outPath
      ],
      { timeout: 60_000, windowsHide: true }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
