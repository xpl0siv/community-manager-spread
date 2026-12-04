import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export const DATA_DIRS = [
  "incoming",
  "articles",
  "scripts",
  "audio",
  "renders",
  "thumbnails",
  "published",
  "temporary",
  "logs"
] as const;

export async function ensureDataDirs(root: string): Promise<void> {
  for (const d of DATA_DIRS) await mkdir(path.join(root, d), { recursive: true });
}

/** Resuelve una ruta garantizando que queda dentro de `root` (sin traversal). */
export function resolveInside(root: string, ...segments: string[]): string {
  const base = path.resolve(root);
  for (const s of segments) {
    if (s.includes("\0")) throw new Error("Ruta no válida");
    if (path.isAbsolute(s)) throw new Error("Segmento de ruta absoluto no permitido");
  }
  const full = path.resolve(base, ...segments);
  const rel = path.relative(base, full);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Ruta fuera de DATA_ROOT");
  return full;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Los identificadores usados como nombre de archivo deben ser UUID. */
export function assertUuid(id: string): string {
  if (!UUID.test(id)) throw new Error("Identificador no válido");
  return id.toLowerCase();
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (c) => h.update(c))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}
export * from "./s3.js";
