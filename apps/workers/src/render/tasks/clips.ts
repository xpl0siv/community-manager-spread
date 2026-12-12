import type { Config } from "@cms/config";
import type { VisualRecord } from "@cms/database";
import { splitSentences } from "@cms/icons";
import { pickClipConcepts } from "@cms/media-search";
import type { BuildProjectInput } from "@cms/renderer";
import { msg, type Analysis, type RenderInput, type Tutorial, type WarnLog } from "../shared.js";

export type FetchClip = (o: {
  /** Consulta de un concepto del catálogo cerrado (en inglés); sin ella, la de la categoría. */
  query?: string;
  category: string;
  seed: string;
  dir: string;
}) => Promise<{ path: string; width: number; height: number; credit: string; record: VisualRecord } | undefined>;

export interface ClipsTaskInput {
  id: string;
  a: Analysis;
  tutorial: Tutorial;
  script: RenderInput["script"];
  config: Pick<Config, "CLIPS_ENABLED" | "RENDER_ENGINE">;
  log: WarnLog;
  imageDir: string;
  fetchClip?: FetchClip;
  nativeAvailable?: () => boolean;
}

export interface ClipsResult {
  clips?: BuildProjectInput["clips"];
  /** Licencias de los clips (en el mismo orden); vacío si no hay clips. */
  records: VisualRecord[];
}

/**
 * Clips de vídeo: opcional, solo motor nativo; hasta 4 distintos (biblioteca primero, luego stock). Cualquier fallo se ignora:
 * el vídeo sale con los iconos de siempre. Con vídeo se cubre más tiempo con menos iconos.
 */
export async function prepareClips(o: ClipsTaskInput): Promise<ClipsResult> {
  const { id, a, config } = o;
  const records: VisualRecord[] = [];
  if (!(
    !o.tutorial &&
    config.CLIPS_ENABLED &&
    o.fetchClip &&
    config.RENDER_ENGINE !== "hyperframes" &&
    o.nativeAvailable?.()
  ))
    return { records };
  const got: NonNullable<BuildProjectInput["clips"]> = [];
  // conceptos visuales del catálogo cerrado que el guion dice, de categorías distintas y en orden: cada clip se ancla a su frase
  const wanted = pickClipConcepts(splitSentences(o.script), 4);
  for (let k = 0; k < Math.max(3, wanted.length); k++) {
    const w = wanted[k];
    const g = await o
      .fetchClip({ category: a?.category ?? "other", seed: `${id}:${k}`, dir: o.imageDir, query: w?.query })
      .catch((e) => {
        o.log.warn({ id }, `clips: omitido (${msg(e)})`);
        return undefined;
      });
    if (!g || got.some((x) => x.path === g.path)) continue;
    got.push({
      path: g.path,
      width: g.width,
      height: g.height,
      credit: g.credit,
      ...(w ? { concept: w.name, terms: w.terms } : {})
    });
    records.push(g.record);
  }
  return { clips: got.length ? got : undefined, records };
}
