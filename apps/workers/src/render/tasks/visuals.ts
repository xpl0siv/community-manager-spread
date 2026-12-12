import { copyFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { Config } from "@cms/config";
import type { VisualRecord } from "@cms/database";
import { creditLine, type fetchIllustrations } from "@cms/media-search";
import { depthAvailable, depthModelPath, estimateDepth, normalizeImage, type VisualInput } from "@cms/renderer";
import { resolveInside } from "@cms/storage";
import { msg, type Analysis, type Tutorial, type WarnLog } from "../shared.js";

type Found = Awaited<ReturnType<typeof fetchIllustrations>>;

export interface VisualsTaskInput {
  id: string;
  a: Analysis;
  config: Config;
  log: WarnLog;
  root: string;
  imageDir: string;
  /** Carpeta de los renders: ahí se guarda la copia `<id>-bgN.jpg` que usa la vista previa del panel. */
  bgDir: string;
  dossierWanted: boolean;
  tutorial: Tutorial;
  fetchImages: (...a: Parameters<typeof fetchIllustrations>) => ReturnType<typeof fetchIllustrations>;
  downloadImage?: typeof import("@cms/media-search").downloadImage;
  depth?: { available: typeof depthAvailable; estimate: typeof estimateDepth };
  nativeAvailable?: () => boolean;
}

export interface VisualsResult {
  visuals: VisualInput[];
  /** `records[k]` es la licencia de `visuals[k]` (el mismo índice). */
  records: VisualRecord[];
}

/** Fondos elegidos a mano en el panel: imagen propia subida o URL descargada con las protecciones SSRF. */
async function pinnedBackgrounds(o: VisualsTaskInput, a: NonNullable<Analysis>): Promise<Found> {
  const found: Found = [];
  for (const p of a.pinnedImages ?? []) {
    try {
      if (p.file) {
        // imagen propia subida desde el panel: se lee del disco (nombre validado por el esquema; nunca una ruta)
        const data = await readFile(resolveInside(o.root, "uploads", o.id, p.file));
        found.push({
          query: "imagen propia",
          candidate: { url: `upload://${p.file}`, license: "propia", creator: "Imagen propia", provider: "own" },
          data,
          contentType: "image/*"
        });
      } else if (p.url) {
        const dl = await o.downloadImage!(p.url);
        found.push({
          query: "elegida a mano",
          candidate: {
            url: p.url,
            license: p.license,
            licenseVersion: p.licenseVersion,
            creator: p.creator,
            title: p.title,
            landingUrl: p.landingUrl,
            provider: p.provider
          },
          data: dl.data,
          contentType: dl.contentType
        });
      }
    } catch (e) {
      o.log.warn({ id: o.id }, `fondo elegido no disponible (${msg(e)})`);
    }
  }
  return found;
}

/** Búsqueda de imágenes libres; cualquier fallo de red deja la lista vacía (fondo animado). */
function searchBackgrounds(o: VisualsTaskInput): Promise<Found> {
  const { config, id, root } = o;
  return o
    .fetchImages(o.a?.imageQueries ?? [], {
      licenses: config.IMAGE_LICENSES,
      seed: id,
      pixabay:
        config.PIXABAY_ENABLED && config.PIXABAY_API_KEY
          ? { apiKey: config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") }
          : undefined,
      onWarn: (m) => o.log.warn({ id }, `imágenes: ${m}`)
    })
    .catch((e) => {
      o.log.warn({ id }, `imágenes: búsqueda omitida (${msg(e)})`);
      return [];
    });
}

/** Normaliza hasta 3 fotos y arma las licencias con el mismo índice que las fotos VÁLIDAS (bg{k} ↔ visuals[k] ↔ records[k]). */
async function normalizeBackgrounds(o: VisualsTaskInput, found: Found, out: VisualsResult): Promise<void> {
  const { visuals, records } = out;
  for (const ill of found) {
    if (visuals.length >= 3) break;
    // una foto que falla no desalinea la licencia: el índice es el de las fotos válidas
    const k = visuals.length;
    const file = path.join(o.imageDir, `img${k}.jpg`);
    try {
      await normalizeImage(ill.data, file, { ffmpeg: o.config.FFMPEG_PATH, ffprobe: o.config.FFPROBE_PATH });
      visuals.push({ path: file, credit: creditLine(ill.candidate) });
      await copyFile(file, path.join(o.bgDir, `${o.id}-bg${k}.jpg`)).catch(() => undefined);
      records.push({
        query: ill.query,
        provider: ill.candidate.provider,
        sourceUrl: ill.candidate.url,
        landingUrl: ill.candidate.landingUrl,
        license: ill.candidate.license,
        licenseVersion: ill.candidate.licenseVersion,
        creator: ill.candidate.creator
      });
    } catch (e) {
      o.log.warn({ id: o.id }, `imágenes: descartada (${msg(e)})`);
    }
  }
}

/**
 * «Parallax»: mapa de profundidad de cada foto (CPU, ≈ 0,6 s por foto). Solo el motor nativo lo dibuja; si falta el modelo o la librería,
 * o una foto falla, esa foto va plana y se avisa (nunca se rompe el vídeo). Muta `visuals[i].depthPath` (objetos propios de esta tarea).
 */
async function addDepthMaps(o: VisualsTaskInput, visuals: VisualInput[]): Promise<void> {
  const { config, id } = o;
  if (!((o.a?.parallax ?? config.PARALLAX_DEFAULT) && visuals.length)) return;
  if (config.RENDER_ENGINE === "hyperframes" || !o.nativeAvailable?.()) {
    o.log.warn({ id }, "parallax omitido: requiere el motor de render nativo (cms-render)");
    return;
  }
  const model = depthModelPath(config);
  const dep = o.depth ?? { available: depthAvailable, estimate: estimateDepth };
  const ok = await dep.available(model);
  if (!ok.ok) {
    o.log.warn({ id }, `parallax omitido: ${ok.reason}`);
    return;
  }
  for (const v of visuals) {
    const out = `${v.path}.depth.png`;
    try {
      await dep.estimate(v.path, out, { model, ffmpeg: config.FFMPEG_PATH });
      v.depthPath = out;
    } catch (e) {
      o.log.warn({ id }, `parallax: profundidad no disponible para una foto (${msg(e)})`);
    }
  }
}

/**
 * Imágenes libres: opcionales. Cualquier fallo (red, licencia, formato) se ignora y se usa el fondo animado.
 * Devuelve las fotos y sus licencias (no muta nada fuera de sí misma).
 */
export async function prepareVisuals(o: VisualsTaskInput): Promise<VisualsResult> {
  const { a, config, id } = o;
  const out: VisualsResult = { visuals: [], records: [] };
  // Fondos de la edición manual (se guardan una copia en renders/<id>-bgN.jpg para la vista previa del panel)
  for (let n = 0; n < 3; n++) await rm(path.join(o.bgDir, `${id}-bg${n}.jpg`), { force: true });
  const imgMode = a?.imagesMode ?? "auto";
  if (
    config.IMAGES_ENABLED &&
    !o.dossierWanted &&
    !o.tutorial &&
    imgMode !== "none" &&
    ((imgMode === "pinned" && a?.pinnedImages?.length) || a?.imageQueries.length)
  ) {
    let found: Found = [];
    if (imgMode === "pinned" && a?.pinnedImages?.length && o.downloadImage) found = await pinnedBackgrounds(o, a);
    if (!found.length) found = await searchBackgrounds(o);
    await normalizeBackgrounds(o, found, out);
  }
  await addDepthMaps(o, out.visuals);
  return out;
}
