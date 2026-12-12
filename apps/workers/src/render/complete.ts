import type { BuildProjectInput } from "@cms/renderer";
import type { Dossier } from "@cms/dossier";
import type { saveRender } from "@cms/database";
import type { Deps } from "../handlers.js";
import type { Gate } from "../phases.js";
import { renderVideo } from "./engine.js";
import { logRender, persistRender, validateAndPromote } from "./finish.js";
import type { RenderScope } from "./launch.js";
import { buildPlanInput, type PlanParts } from "./plan-input.js";
import type { DataScenes } from "./shared.js";
import type { ClipsResult } from "./tasks/clips.js";
import type { StickerResult } from "./tasks/sticker.js";
import type { TtsResult } from "./tasks/tts.js";
import type { VisualsResult } from "./tasks/visuals.js";

/** Resultados de las tareas paralelas ya esperadas, más lo que el render necesita de la entrada. */
export interface RenderOutputs {
  article: Parameters<typeof saveRender>[1];
  startedAt: number;
  sceneList: PlanParts["sceneList"];
  art: (string | undefined)[];
  artMs: number;
  realExample: BuildProjectInput["realExample"];
  overlay: BuildProjectInput["overlay"];
  dossier: Dossier | undefined;
  scenes: DataScenes;
  tts: TtsResult;
  vis: VisualsResult;
  stk: StickerResult;
  clp: ClipsResult;
  openerTask: Promise<BuildProjectInput["opener"]>;
}

/**
 * Fase final: genera el vídeo con el motor elegido, lo valida, sustituye los archivos definitivos, guarda el render y deja constancia.
 * Las licencias del sticker y de los clips solo cuentan si el vídeo nativo los lleva (el respaldo HyperFrames no los dibuja).
 */
export async function finishRender(d: Deps, s: RenderScope, gate: Gate, r: RenderOutputs): Promise<void> {
  const { id, input, a } = s;
  const { tts, vis, stk, clp } = r;
  const parts: PlanParts = {
    input,
    a,
    config: d.config,
    tutorial: s.tutorial,
    audio: s.audio,
    audioDurationSec: tts.audioInfo.durationSec,
    cues: tts.cues,
    visuals: vis.visuals,
    realExample: r.realExample,
    sticker: stk.sticker,
    clips: clp.clips,
    overlay: r.overlay,
    dossier: r.dossier,
    data: r.scenes,
    sceneList: r.sceneList,
    art: r.art
  };
  const res = await renderVideo({
    id,
    pool: d.pool,
    config: d.config,
    log: d.log,
    track: s.track,
    gate,
    script: input.script,
    audioDurationSec: tts.audioInfo.durationSec,
    projectDir: s.projectDir,
    video: s.video,
    planInput: (planned) => buildPlanInput(parts, planned),
    openerTask: r.openerTask,
    renderNative: d.renderNative,
    nativeAvailable: d.nativeAvailable,
    render: d.render,
    lint: d.lint
  });
  const info = await validateAndPromote({
    probe: d.probe,
    ffprobePath: d.config.FFPROBE_PATH,
    video: s.video,
    audio: s.audio,
    videoFinal: s.videoFinal,
    audioFinal: s.audioFinal,
    proj: res.proj
  });
  const records = [...vis.records];
  if (res.engine === "native") {
    if (stk.record) records.push(stk.record);
    if (clp.clips) records.push(...clp.records);
  }
  const persisted = await persistRender({
    pool: d.pool,
    article: r.article,
    id,
    config: d.config,
    a,
    data: r.scenes,
    audioFinal: s.audioFinal,
    videoFinal: s.videoFinal,
    audioDurationSec: tts.audioInfo.durationSec,
    videoDurationSec: info.durationSec,
    proj: res.proj,
    records,
    startedAt: r.startedAt
  });
  logRender({
    log: d.log,
    id,
    correlationId: r.article.correlation_id,
    startedAt: r.startedAt,
    persisted,
    engine: res,
    data: r.scenes,
    ttsSource: tts.ttsSource,
    voice: tts.voice,
    art: r.art,
    artMs: r.artMs
  });
}
