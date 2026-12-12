import type { Config } from "@cms/config";
import type { VisualRecord } from "@cms/database";
import { GIPHY_CREDIT } from "@cms/media-search";
import type { BuildProjectInput } from "@cms/renderer";
import { msg, type Analysis, type Tutorial, type WarnLog } from "../shared.js";

export type FetchGif = (o: {
  category: string;
  urgency: number;
  seed: string;
  dir: string;
}) => Promise<{ path: string; width: number; height: number; record: VisualRecord } | undefined>;

export interface StickerTaskInput {
  id: string;
  a: Analysis;
  tutorial: Tutorial;
  config: Pick<Config, "GIPHY_ENABLED" | "RENDER_ENGINE">;
  log: WarnLog;
  imageDir: string;
  fetchGif?: FetchGif;
  nativeAvailable?: () => boolean;
}

export interface StickerResult {
  sticker?: BuildProjectInput["sticker"];
  /** Ficha de licencia del sticker; solo se guarda si el vídeo acaba con él (motor nativo). */
  record?: VisualRecord;
}

/** GIPHY: opcional, solo con motor nativo; cualquier fallo se ignora (el vídeo sale igual, sin sticker). */
export async function prepareSticker(o: StickerTaskInput): Promise<StickerResult> {
  const { id, a, config } = o;
  if (!(
    !o.tutorial &&
    config.GIPHY_ENABLED &&
    o.fetchGif &&
    config.RENDER_ENGINE !== "hyperframes" &&
    o.nativeAvailable?.()
  ))
    return {};
  const g = await o
    .fetchGif({ category: a?.category ?? "other", urgency: a?.urgency ?? 0, seed: id, dir: o.imageDir })
    .catch((e) => {
      o.log.warn({ id }, `giphy: omitido (${msg(e)})`);
      return undefined;
    });
  if (!g) return {};
  return { sticker: { path: g.path, width: g.width, height: g.height, credit: GIPHY_CREDIT }, record: g.record };
}
