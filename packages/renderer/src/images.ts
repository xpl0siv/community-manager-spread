import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { probeMedia } from "./probe.js";

const run = promisify(execFile);

/**
 * Prepara una imagen propia para superponerla (logotipo/marca): PNG con transparencia, lado máximo 900 px, sin metadatos.
 * No se exige tamaño mínimo (un logotipo puede ser pequeño). Lanza si no decodifica.
 */
export async function normalizeOverlay(
  data: Buffer,
  outPath: string,
  o: { ffmpeg?: string; ffprobe?: string } = {}
): Promise<{ width: number; height: number }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-ov-"));
  try {
    const inp = path.join(dir, "in.bin");
    await writeFile(inp, data);
    await run(
      o.ffmpeg ?? "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        inp,
        "-frames:v",
        "1",
        "-vf",
        "scale=900:900:force_original_aspect_ratio=decrease",
        "-pix_fmt",
        "rgba",
        outPath
      ],
      { timeout: 60_000, windowsHide: true }
    );
    const info = await probeMedia(outPath, o.ffprobe ?? "ffprobe");
    if (!info.width || !info.height) throw new Error("Imagen no válida");
    return { width: info.width, height: info.height };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Re-codifica la imagen descargada a JPEG con FFmpeg (limita tamaño, descarta metadatos y formatos raros)
 * y comprueba que decodifica y tiene resolución suficiente. Lanza si no es utilizable.
 */
export async function normalizeImage(
  data: Buffer,
  outPath: string,
  o: { ffmpeg?: string; ffprobe?: string; minSide?: number } = {}
): Promise<{ width: number; height: number }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-img-"));
  try {
    const inp = path.join(dir, "in.bin");
    await writeFile(inp, data);
    await run(
      o.ffmpeg ?? "ffmpeg",
      ["-v", "error", "-y", "-i", inp, "-frames:v", "1", "-vf", "scale='min(2160,iw)':-2", "-q:v", "3", outPath],
      { timeout: 60_000, windowsHide: true }
    );
    const info = await probeMedia(outPath, o.ffprobe ?? "ffprobe");
    if (!info.width || !info.height) throw new Error("Imagen no válida");
    if (Math.min(info.width, info.height) < (o.minSide ?? 720))
      throw new Error(`Imagen demasiado pequeña (${info.width}x${info.height})`);
    return { width: info.width, height: info.height };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
