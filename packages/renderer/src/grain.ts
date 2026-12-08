import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Textura de grano fino (gris medio ± ruido, generada por `tools/make-grain.py`) que se superpone con el modo de mezcla «soft-light»:
 * da textura a fondos y escenas sin teñirlos ni oscurecerlos de media (el gris medio no cambia nada).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BUILTIN_GRAIN = path.resolve(HERE, "../assets/grain.jpg");
export const grainFile = (): string | undefined => (existsSync(BUILTIN_GRAIN) ? BUILTIN_GRAIN : undefined);
