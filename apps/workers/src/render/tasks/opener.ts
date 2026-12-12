import { access, readFile } from "node:fs/promises";
import path from "node:path";
import type { Config } from "@cms/config";
import {
  buildCoverPlan,
  COVER_SIZE,
  renderCover,
  thesisHighlight,
  type BuildProjectInput,
  type CoverFormat
} from "@cms/renderer";
import { msg, type Analysis, type RenderInput, type WarnLog } from "../shared.js";
import type { VisualsResult } from "./visuals.js";

export interface OpenerTaskInput {
  id: string;
  a: Analysis;
  input: Pick<RenderInput, "title" | "language" | "script">;
  config: Pick<Config, "RENDER_OPENER" | "VIRAL_HOOK" | "RENDER_ENGINE" | "FFMPEG_PATH">;
  log: WarnLog;
  /** Carpeta de los renders (ahí vive la portada elegida `<id>-thumb.jpg`). */
  renderDir: string;
  projectDir: string;
  nativeAvailable?: () => boolean;
  /** Las fotos (la primera es el fondo de la portada); solo se espera si hay que componerla. */
  visualsTask: Promise<VisualsResult>;
}

/**
 * Apertura épica (motor nativo): la portada ELEGIDA en el panel si la hay (al regenerar); si no, una portada «bold» con el título y la primera
 * foto, RASTERIZADA UNA VEZ (≈ 0,4 s, en paralelo con la voz) en vez de componerla en cada fotograma (medido: +1,1 s → +0,35 s de render en
 * un vídeo de 20 s). Si la rasterización falla, se compone en el plan; cualquier otro fallo: apertura de siempre.
 */
export async function prepareOpener(o: OpenerTaskInput): Promise<BuildProjectInput["opener"]> {
  const { id, a, input, config } = o;
  if (!config.RENDER_OPENER || !config.VIRAL_HOOK || config.RENDER_ENGINE === "hyperframes") return undefined;
  try {
    const thumb = path.join(o.renderDir, `${id}-thumb.jpg`);
    if (
      await access(thumb).then(
        () => true,
        () => false
      )
    ) {
      const meta = await readFile(path.join(o.renderDir, `${id}-thumb.json`), "utf8")
        .then((s) => JSON.parse(s) as { format?: CoverFormat })
        .catch(() => undefined);
      const sz = COVER_SIZE[meta?.format === "tall" ? "tall" : "wide"];
      return { image: { path: thumb, width: sz.w, height: sz.h } };
    }
    const bg = (await o.visualsTask.catch(() => undefined))?.visuals[0]?.path; // la foto de fondo de la portada (si la hay)
    const cover = {
      variant: "bold" as const,
      format: "tall" as const,
      title: input.title,
      highlight: thesisHighlight(input.title, input.script),
      category: a?.category,
      language: input.language,
      bgPath: bg
    };
    if (o.nativeAvailable?.())
      try {
        const f = await renderCover(cover, { dir: o.projectDir, basename: "opener", ffmpeg: config.FFMPEG_PATH });
        return { image: { path: f, width: COVER_SIZE.tall.w, height: COVER_SIZE.tall.h } };
      } catch (e) {
        o.log.warn({ id }, `apertura: portada no rasterizada, se compone en el plan (${msg(e)})`);
      }
    return { plan: buildCoverPlan(cover).root };
  } catch (e) {
    o.log.warn({ id }, `apertura con miniatura omitida (${msg(e)})`);
    return undefined;
  }
}
