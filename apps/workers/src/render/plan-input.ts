import type { Config } from "@cms/config";
import type { Dossier } from "@cms/dossier";
import { loadWatermark, type BuildProjectInput } from "@cms/renderer";
import type { SynthesizeResult } from "@cms/tts";
import type { Analysis, DataScenes, RenderInput, Tutorial } from "./shared.js";

/** Hostname legible de la fuente (sin "www."). */
export function sourceLabel(url: string): string {
  // texto propio (sin web de origen): no se cita una fuente inexistente en el pie del vídeo
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return h === "manual.local" ? "" : h;
  } catch {
    return "";
  }
}

/** Todo lo que las tareas paralelas preparan y el plan del vídeo necesita (ya resuelto: aquí no se espera nada). */
export interface PlanParts {
  input: RenderInput;
  a: Analysis;
  config: Config;
  tutorial: Tutorial;
  audio: string;
  audioDurationSec: number;
  cues: SynthesizeResult["cues"];
  visuals: NonNullable<BuildProjectInput["images"]>;
  realExample: BuildProjectInput["realExample"];
  sticker: BuildProjectInput["sticker"];
  clips: BuildProjectInput["clips"];
  overlay: BuildProjectInput["overlay"];
  dossier: Dossier | undefined;
  data: DataScenes;
  sceneList: NonNullable<BuildProjectInput["scenes"]>;
  /** Dibujo de cada escena por índice (HyperFrames con ilustrador). */
  art: (string | undefined)[];
}

/**
 * Entrada común de los dos motores. `planned` = con el plan de escenas y la dirección de arte de la IA (ya verificados); sin él (respaldo
 * tras un error del linter) se infieren del guion. ensureDataScenes garantiza que cada cifra dicha en el guion tenga su escena.
 */
export function buildPlanInput(p: PlanParts, planned: boolean): Omit<BuildProjectInput, "projectDir"> {
  const { input, a, config, tutorial, dossier, data } = p;
  return {
    template: "news-vertical",
    title: input.title,
    script: input.script,
    audioPath: p.audio,
    audioDurationSec: p.audioDurationSec,
    cues: p.cues,
    language: input.language,
    category: a?.category,
    urgency: a?.urgency,
    location: a?.location?.name,
    dataPoints: a?.dataPoints.map((x) => ({ label: x.label, value: x.value, unit: x.unit, period: x.period })),
    sourceLabel: sourceLabel(input.url),
    images: p.visuals,
    sourceText: input.content ?? undefined,
    concepts: tutorial?.ids.length ? tutorial.ids : undefined,
    lesson: a?.lesson,
    tutorial: tutorial ? true : undefined,
    realExample: p.realExample,
    sticker: p.sticker,
    clips: p.clips,
    overlay: p.overlay,
    progressBar: config.PROGRESS_BAR,
    grain: config.RENDER_GRAIN,
    camera: config.RENDER_CAMERA,
    transitions: config.RENDER_TRANSITIONS,
    dossier: dossier as BuildProjectInput["dossier"],
    brand: config.CHANNEL_BRAND || undefined,
    dataLine: dossier
      ? `Datos: ${[...new Set(dossier.tickers.map((t) => t.source))].join(" · ") || "mercado"} · No es asesoramiento financiero`
      : undefined,
    watermark: config.WATERMARK ? loadWatermark(config.WATERMARK_PATH || undefined) : undefined,
    market: data.market,
    score: data.score,
    indicator: data.indicator,
    quake: data.quake,
    map: data.map,
    local: data.local,
    person: data.person,
    rank: data.rank,
    table: data.table,
    round: data.round,
    moves: data.moves,
    crests: data.crests,
    venue: data.venue,
    recap: data.recap,
    preview: data.preview,
    fact: data.fact,
    code: data.code,
    viral: { hook: config.VIRAL_HOOK, punch: config.VIRAL_PUNCH, sfx: config.VIRAL_SFX, cta: config.VIRAL_CTA },
    scenes: planned ? p.sceneList.map((s, k) => (p.art[k] ? { ...s, art: p.art[k] } : s)) : undefined,
    direction: planned ? a?.direction : undefined
  };
}
