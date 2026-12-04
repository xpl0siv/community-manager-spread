import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Marca de agua (logotipo en pequeño) que se dibuja en los vídeos y las portadas como marca de propiedad. PNG con transparencia. */
export interface Watermark {
  path: string;
  width: number;
  height: number;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Logotipo del proyecto incluido en el repositorio. */
export const BUILTIN_WATERMARK = path.resolve(HERE, "../assets/watermark.png");

/** Lee las dimensiones de un PNG (cabecera IHDR). undefined si no es un PNG válido. */
export function pngSize(file: string): { width: number; height: number } | undefined {
  try {
    const b = readFileSync(file);
    const isPng =
      b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!isPng) return undefined;
    const width = b.readUInt32BE(16);
    const height = b.readUInt32BE(20);
    return width > 0 && height > 0 && width <= 8192 && height <= 8192 ? { width, height } : undefined;
  } catch {
    return undefined;
  }
}

/** Marca de agua a usar: `custom` (PNG propio) o, si no hay, el logotipo del proyecto. undefined si no se puede leer. */
export function loadWatermark(custom?: string): Watermark | undefined {
  for (const file of [custom, BUILTIN_WATERMARK]) {
    if (!file || !existsSync(file)) continue;
    const size = pngSize(file);
    if (size) return { path: file, ...size };
  }
  return undefined;
}
