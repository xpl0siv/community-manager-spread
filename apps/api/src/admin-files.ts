import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Carpeta del panel /admin (HTML, CSS y módulos ES por dominio: core/, shell/, features/ y main.js). */
export const ADMIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "admin");

/** Módulos JS del panel, rutas relativas con «/», en orden estable. Se listan al arrancar: nunca se sirve una ruta pedida por el cliente. */
export function panelScripts(dir = ADMIN_DIR): string[] {
  const walk = (d: string): string[] =>
    readdirSync(d)
      .sort()
      .flatMap((f) => {
        const p = path.join(d, f);
        return statSync(p).isDirectory()
          ? walk(p)
          : f.endsWith(".js")
            ? [path.relative(dir, p).split(path.sep).join("/")]
            : [];
      });
  return walk(dir);
}

/** Todo el JS del panel concatenado (para las comprobaciones estáticas de los tests). */
export const panelSource = (dir = ADMIN_DIR) =>
  panelScripts(dir)
    .map((f) => readFileSync(path.join(dir, f), "utf8"))
    .join("\n");
