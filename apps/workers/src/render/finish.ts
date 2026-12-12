import { rename, rm } from "node:fs/promises";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { addReviewFlags, saveRender, type VisualRecord } from "@cms/database";
import { TEMPLATE_VERSION, validateVideo, type BuildResult, type probeMedia } from "@cms/renderer";
import { sha256File } from "@cms/storage";
import type { EngineResult } from "./engine.js";
import type { Analysis, DataScenes } from "./shared.js";

type Article = Parameters<typeof saveRender>[1];
type MediaInfo = Awaited<ReturnType<typeof probeMedia>>;

export interface ValidateInput {
  probe: typeof probeMedia;
  ffprobePath: string;
  /** Archivos temporales y definitivos: solo se sustituyen los definitivos si el vídeo nuevo es válido. */
  video: string;
  audio: string;
  videoFinal: string;
  audioFinal: string;
  proj: BuildResult;
}

/**
 * Valida el vídeo recién renderizado y, solo si es bueno, sustituye los archivos definitivos (un regenerado fallido deja intacto el
 * vídeo ya revisado y su sha256). Devuelve la información del vídeo.
 */
export async function validateAndPromote(o: ValidateInput): Promise<MediaInfo> {
  const info = await o.probe(o.video, o.ffprobePath);
  const problems = validateVideo(info, {
    width: o.proj.width,
    height: o.proj.height,
    minDurationSec: 3,
    maxDurationSec: 180,
    requireAudio: true,
    videoCodec: "h264"
  });
  if (problems.length) {
    await Promise.all([rm(o.video, { force: true }), rm(o.audio, { force: true })]);
    throw new Error(`Vídeo no válido: ${problems.join("; ")}`);
  }
  await rename(o.audio, o.audioFinal);
  await rename(o.video, o.videoFinal);
  return info;
}

export interface PersistInput {
  pool: Pool;
  article: Article;
  id: string;
  config: Pick<Config, "EDITORIAL_MODE">;
  a: Analysis;
  data: Pick<DataScenes, "reasons" | "notes">;
  audioFinal: string;
  videoFinal: string;
  audioDurationSec: number;
  videoDurationSec: number;
  proj: BuildResult;
  /** Licencias de todo lo que lleva el vídeo (fotos, sticker, clips). */
  records: VisualRecord[];
  startedAt: number;
}

export interface PersistResult {
  publicationJobs: number;
  requireVideoApproval: boolean;
}

/** Guarda el render (audio + vídeo con su huella y su línea de tiempo) y deja los avisos de datos para la revisión humana. */
export async function persistRender(o: PersistInput): Promise<PersistResult> {
  const pj = o.proj;
  const data = o.data;
  const mode = o.config.EDITORIAL_MODE;
  const requireVideoApproval =
    mode === "review_all" || data.reasons.length > 0 || (mode === "review_flagged" && (o.a?.needsHumanReview ?? true));
  // lo que la persona revisora debe saber de los datos reales (se ve en Revisión y en el editor de vídeos)
  await addReviewFlags(o.pool, o.id, { reasons: data.reasons, notes: data.notes });
  const jobs = await saveRender(
    o.pool,
    o.article,
    [
      {
        kind: "audio",
        path: o.audioFinal,
        sha256: await sha256File(o.audioFinal),
        durationMs: Math.round(o.audioDurationSec * 1000)
      },
      {
        kind: "video",
        path: o.videoFinal,
        sha256: await sha256File(o.videoFinal),
        durationMs: Math.round(o.videoDurationSec * 1000),
        // se guarda para cruzar la curva de retención real de cada red con lo que se veía y decía en cada momento
        ...(pj.timeline ? { timeline: { scenes: pj.timeline, captions: pj.captionTimes ?? [] } } : {})
      }
    ],
    Date.now() - o.startedAt,
    { template: "news-vertical", templateVersion: TEMPLATE_VERSION, visuals: o.records, requireVideoApproval }
  );
  return { publicationJobs: jobs.length, requireVideoApproval };
}

export interface LogInput {
  log: { info(o: object, m?: string): void };
  id: string;
  correlationId: string;
  startedAt: number;
  persisted: PersistResult;
  engine: EngineResult;
  data: Pick<DataScenes, "reasons" | "notes">;
  ttsSource: unknown;
  voice: string;
  art: (string | undefined)[];
  artMs: number;
}

/** Línea de registro del render completado (métricas para el panel y la depuración). */
export function logRender(o: LogInput): void {
  const pj = o.engine.proj;
  o.log.info(
    {
      id: o.id,
      correlationId: o.correlationId,
      renderMs: Date.now() - o.startedAt,
      publicationJobs: o.persisted.publicationJobs,
      awaitingVideoReview: o.persisted.requireVideoApproval,
      engine: o.engine.engine,
      images: pj.images,
      chart: pj.chart,
      dataScene: o.data.notes[0],
      contrastFlags: o.data.reasons.length,
      breaking: pj.breaking,
      captions: pj.captions,
      cuesUsed: pj.cuesUsed,
      ttsTimings: o.ttsSource,
      voice: o.voice,
      wordLevel: pj.wordLevel,
      scenes: pj.scenes,
      sceneLayouts: pj.sceneLayouts,
      artScenes: o.art.filter(Boolean).length,
      artMs: o.artMs,
      scenesInferred: pj.scenesInferred,
      palette: pj.palette,
      mood: pj.mood,
      backdrop: pj.backdrop,
      transition: pj.transition,
      lintErrors: o.engine.lint?.errors,
      lintWarnings: o.engine.lint?.warnings,
      lintFallback: o.engine.lintFallback
    },
    "render: completado y validado"
  );
}
