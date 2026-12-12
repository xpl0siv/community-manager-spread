import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { parseTutorial } from "@cms/renderer";
import { resolveInside } from "@cms/storage";
import { createTracker } from "../phases.js";
import type { Deps } from "../handlers.js";
import type { Analysis, RenderInput, Tracker, Tutorial } from "./shared.js";
import { prepareClips } from "./tasks/clips.js";
import { prepareData } from "./tasks/data.js";
import { prepareDossier } from "./tasks/dossier.js";
import { prepareExample } from "./tasks/example.js";
import { prepareOpener } from "./tasks/opener.js";
import { prepareOverlay } from "./tasks/overlay.js";
import { prepareSticker } from "./tasks/sticker.js";
import { synthesizeVoice } from "./tasks/tts.js";
import { prepareVisuals } from "./tasks/visuals.js";

/** Lo que comparten las tareas de un render: identidad, carpetas y qué formato toca. */
export interface RenderScope {
  id: string;
  root: string;
  projectDir: string;
  imageDir: string;
  /** Archivos temporales de audio y vídeo, y los definitivos que solo se sustituyen si el vídeo nuevo es válido. */
  audio: string;
  video: string;
  audioFinal: string;
  videoFinal: string;
  input: RenderInput;
  a: Analysis;
  tutorial: Tutorial;
  dossierWanted: boolean;
  track: Tracker;
}

/**
 * Rutas, fase del panel y limpieza previa de un render. Se renderiza a archivos TEMPORALES y solo se sustituyen los definitivos cuando el
 * vídeo nuevo pasa la validación: si un regenerado falla a mitad, el vídeo ya revisado (y su sha256) sigue intacto.
 */
export async function prepareScope(
  d: Deps,
  id: string,
  input: RenderInput,
  a: Analysis,
  dirs: { projectDir: string; imageDir: string }
): Promise<RenderScope> {
  const root = d.config.DATA_ROOT;
  // las «dos cargas» del panel: la voz y el vídeo, con su estado y su duración
  const track = createTracker(d.pool, id);
  const audio = resolveInside(root, "audio", `${id}.tmp.mp3`);
  const video = resolveInside(root, "renders", `${id}.tmp.mp4`);
  await mkdir(path.dirname(audio), { recursive: true });
  await mkdir(path.dirname(video), { recursive: true });
  // Formato de bolsa: solo con el motor nativo. Las fotos y las escenas de datos genéricas no se usan (el dossier ya trae sus datos).
  const dossierWanted = !!a?.dossier && d.config.RENDER_ENGINE !== "hyperframes" && !!d.nativeAvailable?.();
  if (a?.dossier && !dossierWanted)
    d.log.warn({ id }, "formato de bolsa omitido: requiere el motor de render nativo (cms-render)");
  // Tutorial de conceptos de bolsa (tema libre): escenas ilustradas del registro; sin fotos, sticker ni datos de mercado
  const tutorial = parseTutorial(input.content ?? "");
  // Limpieza previa (una sola vez, ANTES de lanzar las tareas en paralelo: comparten la carpeta de imágenes)
  await rm(dirs.projectDir, { recursive: true, force: true });
  await rm(dirs.imageDir, { recursive: true, force: true });
  await mkdir(dirs.imageDir, { recursive: true });
  return {
    id,
    root,
    ...dirs,
    audio,
    video,
    audioFinal: resolveInside(root, "audio", `${id}.mp3`),
    videoFinal: resolveInside(root, "renders", `${id}.mp4`),
    input,
    a,
    tutorial,
    dossierWanted,
    track
  };
}

/**
 * Lanza TODAS las tareas a la vez (voz, fotos con su profundidad, apertura, logotipo, sticker, clips, ejemplo, dossier y datos): no
 * dependen unas de otras y casi todo es red o CPU independiente, así que el render espera al más lento en vez de sumar todos
 * (cuello de botella de latencia). El orden de arranque es el de siempre; cada tarea devuelve su resultado, no toca variables externas.
 */
export function launchTasks(d: Deps, s: RenderScope) {
  const { id, root, imageDir, input, a, tutorial, dossierWanted } = s;
  const { config, log, nativeAvailable } = d;
  const renderDir = path.dirname(s.video);
  // lo que casi todas las tareas usan; cada una toma solo lo suyo
  const base = { id, a, config, log, root, imageDir, tutorial, nativeAvailable };
  const ttsTask = synthesizeVoice({
    id,
    input,
    config,
    tts: d.tts,
    probe: d.probe,
    log,
    track: s.track,
    pool: d.pool,
    audio: s.audio
  });
  const visualsTask = prepareVisuals({
    ...base,
    bgDir: renderDir,
    dossierWanted,
    fetchImages: d.fetchImages,
    downloadImage: d.downloadImage,
    depth: d.depth
  });
  const openerTask = prepareOpener({ ...base, input, renderDir, projectDir: s.projectDir, visualsTask });
  const overlayTask = prepareOverlay(base);
  const stickerTask = prepareSticker({ ...base, fetchGif: d.fetchGif });
  const clipTask = prepareClips({ ...base, script: input.script, fetchClip: d.fetchClip });
  const exampleTask = prepareExample({ id, tutorial, log, root, marketFetch: d.marketFetch });
  const dossierTask = prepareDossier({ ...base, dossierWanted, dossierSeries: d.dossierSeries });
  const dataTask = prepareData({ ...base, input, dossierWanted, marketFetch: d.marketFetch });
  return { ttsTask, visualsTask, openerTask, overlayTask, stickerTask, clipTask, exampleTask, dossierTask, dataTask };
}

/** Espera a todas las tareas (aunque una falle, para no dejar promesas sueltas) y relanza el primer error. */
export async function settle<T extends unknown[]>(...ps: { [K in keyof T]: Promise<T[K]> }): Promise<T> {
  const r = await Promise.allSettled(ps);
  const bad = r.find((x) => x.status === "rejected");
  if (bad) throw (bad as PromiseRejectedResult).reason;
  return r.map((x) => (x as PromiseFulfilledResult<unknown>).value) as T;
}
