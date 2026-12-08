import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Mosaico de grano fino de 256×256 (gris medio ± ruido sin costuras, ~30 KB, generado por `tools/make-grain.py`). `cms-render` lo repite por
 * todo el lienzo y lo SUMA al fotograma (el gris medio no cambia nada de media: textura sin teñir ni oscurecer).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BUILTIN_GRAIN = path.resolve(HERE, "../assets/grain.jpg");
export const grainFile = (): string | undefined => (existsSync(BUILTIN_GRAIN) ? BUILTIN_GRAIN : undefined);
