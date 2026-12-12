import type { Config } from "@cms/config";
import { resolveDataScenes } from "../../data-scenes.js";
import type { Analysis, DataScenes, RenderInput, Tutorial, WarnLog } from "../shared.js";

export interface DataTaskInput {
  id: string;
  a: Analysis;
  input: Pick<RenderInput, "title" | "script">;
  tutorial: Tutorial;
  dossierWanted: boolean;
  config: Config;
  log: WarnLog;
  root: string;
  imageDir: string;
  marketFetch?: typeof fetch;
  nativeAvailable?: () => boolean;
}

/** Escena de datos reales y avisos de revisión: un tutorial no lleva datos; el dossier trae los suyos; el resto se infiere de la noticia. */
export async function prepareData(o: DataTaskInput): Promise<DataScenes> {
  const { a, input } = o;
  if (o.tutorial) return { reasons: [], notes: [] } as DataScenes;
  if (o.dossierWanted && a?.dossier) {
    const bad = a.dossier.tickers.flatMap((t) =>
      t.events.filter((e) => !e.verified).map((e) => `${t.ticker} ${e.date}: ${e.note ?? "hecho sin verificar"}`)
    );
    return {
      reasons: bad.map((x) => `Hecho de bolsa sin verificar (${x})`),
      notes: [
        `Formato de bolsa: ${a.dossier.tickers.map((t) => `${t.ticker} (${t.source})`).join(", ")}; datos al ${a.dossier.asOf} recalculados el día del render.`,
        ...a.dossier.warnings.slice(0, 3)
      ]
    } as DataScenes;
  }
  // escena de datos reales (bolsa, marcador, indicador o terremoto): inferida de la noticia; si el texto la contradice se pide revisión
  return resolveDataScenes({
    config: o.config,
    log: o.log,
    id: o.id,
    root: o.root,
    imageDir: o.imageDir,
    nativeReady: !!o.nativeAvailable?.(),
    fetch: o.marketFetch,
    category: a?.category,
    title: input.title,
    script: input.script,
    description: a?.description,
    place: a?.location?.name
  });
}
