import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { CLIP_H, CLIP_QUERIES, CLIP_W, clipToMp4, type FetchedClip } from "./clips.js";

/**
 * Biblioteca de clips AUTORIZADOS: vídeos que sube la persona usuaria (panel o bot de Telegram) con su origen y su licencia.
 * El sistema nunca descarga clips de redes sociales: solo usa lo que alguien con derechos ha subido y declarado.
 * Cada clip se normaliza (cuadrado, ≤ 6 s, sin audio) y se guarda con una ficha JSON; el worker los prefiere sobre el stock.
 */
export const CLIP_LICENSES = ["propio", "autorizado", "cc0", "cc-by", "dominio-publico"] as const;
export type ClipLicense = (typeof CLIP_LICENSES)[number];
/** Función (no constante): clips.ts y el índice se importan en círculo y el catálogo aún no existe al evaluar este módulo. */
export const clipCategories = (): string[] => [...Object.keys(CLIP_QUERIES), "any"];
export const MAX_LIBRARY_BYTES = 40 * 1024 * 1024;
export const MAX_LIBRARY_CLIPS = 300;

export interface LibraryClip {
  id: string;
  origin: string;
  license: ClipLicense;
  category: string;
  addedAt: string;
  via: "panel" | "telegram";
  bytes: number;
}
export class ClipLibraryError extends Error {
  constructor(
    public code: string,
    message: string
  ) {
    super(message);
  }
}

const ID = /^[0-9a-f]{16}$/;
const dirOf = (root: string) => path.join(root, "clip-library");

/** Contenedores admitidos, por sus bytes (no por la extensión ni el tipo declarado): MP4/MOV (`ftyp`) y WebM/Matroska (EBML). */
export function sniffVideo(b: Buffer): "mp4" | "webm" | undefined {
  if (b.length > 12 && b.subarray(4, 8).toString("latin1") === "ftyp") return "mp4";
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  return undefined;
}

export function cleanOrigin(v: unknown): string {
  return typeof v === "string"
    ? v
        .replace(/[\u0000-\u001f\u007f<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80)
    : "";
}

export async function listLibrary(root: string): Promise<LibraryClip[]> {
  let names: string[];
  try {
    names = await readdir(dirOf(root));
  } catch {
    return [];
  }
  const out: LibraryClip[] = [];
  for (const n of names.filter((x) => x.endsWith(".json"))) {
    try {
      const j = JSON.parse(await readFile(path.join(dirOf(root), n), "utf8")) as LibraryClip;
      if (ID.test(j.id) && (CLIP_LICENSES as readonly string[]).includes(j.license)) out.push(j);
    } catch {
      /* ficha dañada: se ignora */
    }
  }
  return out.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function addLibraryClip(
  root: string,
  data: Buffer,
  meta: { origin: unknown; license: unknown; category?: unknown; via: "panel" | "telegram" },
  o: { ffmpeg?: string; now?: () => Date } = {}
): Promise<LibraryClip> {
  const origin = cleanOrigin(meta.origin);
  if (origin.length < 3)
    throw new ClipLibraryError("origin_required", "Indica el origen del clip (autor o fuente), al menos 3 caracteres.");
  const license = meta.license as ClipLicense;
  if (!CLIP_LICENSES.includes(license))
    throw new ClipLibraryError("license_required", `Indica la licencia: ${CLIP_LICENSES.join(", ")}.`);
  const category =
    typeof meta.category === "string" && clipCategories().includes(meta.category) ? meta.category : "any";
  if (!data.length || data.length > MAX_LIBRARY_BYTES)
    throw new ClipLibraryError("size", `El clip debe pesar entre 1 B y ${MAX_LIBRARY_BYTES / 1024 / 1024} MB.`);
  if (!sniffVideo(data))
    throw new ClipLibraryError("unsupported", "Solo MP4/MOV o WebM (se comprueba por el contenido).");
  if ((await listLibrary(root)).length >= MAX_LIBRARY_CLIPS)
    throw new ClipLibraryError("library_full", `La biblioteca admite ${MAX_LIBRARY_CLIPS} clips: borra alguno antes.`);
  const id = createHash("sha256").update(data).digest("hex").slice(0, 16);
  const dir = dirOf(root);
  await mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `${id}.src`);
  const dst = path.join(dir, `${id}.mp4`);
  try {
    await writeFile(tmp, data);
    // ffmpeg decide si es un vídeo legible de verdad: si falla, el archivo no entra
    await clipToMp4(tmp, dst, { ffmpeg: o.ffmpeg }).catch(() => {
      throw new ClipLibraryError("unreadable", "No se pudo leer el vídeo (archivo dañado o códec no admitido).");
    });
  } finally {
    await rm(tmp, { force: true });
  }
  const rec: LibraryClip = {
    id,
    origin,
    license,
    category,
    addedAt: (o.now?.() ?? new Date()).toISOString(),
    via: meta.via,
    bytes: data.length
  };
  await writeFile(path.join(dir, `${id}.json`), JSON.stringify(rec, null, 2));
  return rec;
}

export async function removeLibraryClip(root: string, id: string): Promise<boolean> {
  if (!ID.test(id)) return false;
  const have = (await listLibrary(root)).some((c) => c.id === id);
  await Promise.all([
    rm(path.join(dirOf(root), `${id}.mp4`), { force: true }),
    rm(path.join(dirOf(root), `${id}.json`), { force: true })
  ]);
  return have;
}

/** Elige un clip de la biblioteca para la categoría (los de «any» valen para todas); determinista por `seed`. */
export async function pickLibraryClip(root: string, category: string, seed: string): Promise<FetchedClip | undefined> {
  const all = await listLibrary(root);
  const exact = all.filter((c) => c.category === category);
  const pool = exact.length ? exact : all.filter((c) => c.category === "any");
  if (!pool.length) return undefined;
  const pick = [...seed].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 13);
  const c = pool[pick % pool.length]!;
  return {
    path: path.join(dirOf(root), `${c.id}.mp4`),
    width: CLIP_W,
    height: CLIP_H,
    credit: `Vídeo: ${c.origin}`,
    record: {
      query: `biblioteca:${c.category}`,
      provider: "biblioteca",
      sourceUrl: `clip-library/${c.id}`,
      license: c.license,
      creator: c.origin
    }
  };
}
