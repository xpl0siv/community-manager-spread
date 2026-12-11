/** Carpetas y URL firmadas de subidas y fondos (ayudantes compartidos por las rutas). */
import path from "node:path";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { UploadName } from "@cms/contracts";
import { resolveInside } from "@cms/storage";

export function uploadKit(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: object
) {
  const root = config.DATA_ROOT;
  const upDir = (id: string) => resolveInside(root, "uploads", id);
  const upUrl = (id: string, file: string) => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    return `/media/upload/${id}/${file}?exp=${exp}&sig=${signUrl(`up:${id}/${file}`, exp)}`;
  };
  /** Borra los archivos subidos que ya no usa ningún fondo ni la imagen superpuesta. */
  const sweepUploads = async (id: string, a: { pinnedImages?: { file?: string }[]; overlay?: { file: string } }) => {
    const keep = new Set([...(a.pinnedImages ?? []).map((p) => p.file), a.overlay?.file].filter(Boolean) as string[]);
    try {
      for (const f of await readdir(upDir(id))) if (!keep.has(f)) await rm(path.join(upDir(id), f), { force: true });
    } catch {
      /* aún no hay carpeta */
    }
  };
  const uploadsOf = async (id: string) => {
    try {
      return (await readdir(upDir(id))).filter((f) => UploadName.safeParse(f).success);
    } catch {
      return [];
    }
  };
  const signed = (name: string, id: string) => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    return `/media/${name}?exp=${exp}&sig=${signUrl(id, exp)}`;
  };
  const bg = (id: string, n: number) =>
    existsSync(path.join(root, "renders", `${id}-bg${n}.jpg`)) ? signed(`${id}-bg${n}.jpg`, `${id}-bg${n}`) : null;
  return { root, upDir, upUrl, sweepUploads, uploadsOf, signed, bg };
}
