/**
 * Huella de los planes generados (SOLO para verificar refactorizaciones sin cambio de comportamiento): con CMS_GOLDEN_DIR definida,
 * cada plan se guarda como hash, en orden, en un fichero por fichero de test. Sin la variable no hace nada.
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export function goldenTap<T>(fn: string, value: T): T {
  const dir = process.env.CMS_GOLDEN_DIR;
  if (!dir) return value;
  const w = (globalThis as { __vitest_worker__?: { filepath?: string } }).__vitest_worker__;
  const file = (w?.filepath ?? `pid-${process.pid}`).replace(/[^\w.-]+/g, "_");
  mkdirSync(dir, { recursive: true });
  // las carpetas temporales (mkdtemp) cambian en cada ejecución: no forman parte del comportamiento
  const json = JSON.stringify(value)
    .replace(/\/tmp\/[^/"]+/g, "/tmp/X")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "UUID");
  const h = createHash("sha1").update(json).digest("hex");
  appendFileSync(path.join(dir, `${file}.jsonl`), `${fn} ${h}\n`);
  return value;
}
