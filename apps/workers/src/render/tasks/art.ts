import type { Config } from "@cms/config";
import { makeEmbedder } from "@cms/ai";
import { illustrateScenes } from "../../illustrate.js";
import { msg, type Analysis, type RenderInput, type WarnLog } from "../shared.js";

type Scenes = Parameters<typeof illustrateScenes>[0]["scenes"];

export interface ArtTaskInput {
  id: string;
  a: Analysis;
  input: Pick<RenderInput, "title" | "script">;
  sceneList: Scenes;
  config: Config;
  log: WarnLog;
}

export interface ArtResult {
  /** Dibujo SVG (saneado) de cada escena, por índice; `undefined` = plantilla. */
  art: (string | undefined)[];
  /** Lo que tardó el ilustrador (0 si no se usa). */
  ms: number;
}

/**
 * HyperFrames con escenas RECREADAS por el LLM: el modelo dibuja cada escena (SVG saneado) mientras se prepara la voz; el nativo no lo usa.
 * Nunca rechaza: si el ilustrador falla, las escenas usan su plantilla.
 */
export async function prepareArt(o: ArtTaskInput): Promise<ArtResult> {
  const { id, config, input, sceneList } = o;
  if (!(config.RENDER_ENGINE === "hyperframes" && config.HYPERFRAMES_ART && sceneList.length))
    return { art: [], ms: 0 };
  const t0 = Date.now();
  const art = await illustrateScenes({
    baseUrl: config.OLLAMA_BASE_URL,
    model: config.OLLAMA_MODEL,
    api: config.LLM_API,
    title: input.title,
    script: input.script,
    scenes: sceneList,
    mood: o.a?.direction?.mood,
    max: config.HYPERFRAMES_ART_MAX,
    embed: makeEmbedder({
      baseUrl: config.EMBED_URL,
      model: config.EMBED_MODEL,
      api: config.EMBED_API,
      cpu: config.EMBED_CPU
    }),
    log: (m) => o.log.warn({ id }, m)
  }).catch((e) => {
    o.log.warn({ id }, `ilustrador no disponible (${msg(e)}); escenas con plantilla`);
    return [];
  });
  return { art, ms: Date.now() - t0 };
}
