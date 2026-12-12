import path from "node:path";
import { fileURLToPath } from "node:url";

/** Raíz del repositorio (este fichero vive en apps/cli/src/commands). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
export const MIGRATIONS = path.join(ROOT, "infra", "migrations");
