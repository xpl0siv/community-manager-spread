import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Config } from "@cms/config";
import { normalizeOverlay, type BuildProjectInput } from "@cms/renderer";
import { resolveInside } from "@cms/storage";
import { msg, type Analysis, type WarnLog } from "../shared.js";

export interface OverlayTaskInput {
  id: string;
  a: Analysis;
  config: Pick<Config, "RENDER_ENGINE" | "FFMPEG_PATH" | "FFPROBE_PATH">;
  log: WarnLog;
  root: string;
  imageDir: string;
  nativeAvailable?: () => boolean;
}

/** Imagen propia superpuesta (logotipo/marca): solo el motor nativo la dibuja; cualquier fallo se avisa y el vídeo sale sin ella. */
export async function prepareOverlay(o: OverlayTaskInput): Promise<BuildProjectInput["overlay"]> {
  const { id, a, config } = o;
  if (!a?.overlay) return undefined;
  if (config.RENDER_ENGINE === "hyperframes" || !o.nativeAvailable?.()) {
    o.log.warn({ id }, "imagen superpuesta omitida: requiere el motor de render nativo (cms-render)");
    return undefined;
  }
  try {
    await mkdir(o.imageDir, { recursive: true });
    const out = path.join(o.imageDir, "overlay.png");
    const dim = await normalizeOverlay(await readFile(resolveInside(o.root, "uploads", id, a.overlay.file)), out, {
      ffmpeg: config.FFMPEG_PATH,
      ffprobe: config.FFPROBE_PATH
    });
    return {
      path: out,
      width: dim.width,
      height: dim.height,
      position: a.overlay.position,
      size: a.overlay.size,
      opacity: a.overlay.opacity
    };
  } catch (e) {
    o.log.warn({ id }, `imagen superpuesta omitida (${msg(e)})`);
    return undefined;
  }
}
