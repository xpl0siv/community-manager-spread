import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { setSetting } from "@cms/database";
import {
  buildNativePlan,
  buildProject,
  lintVideo,
  type BuildProjectInput,
  type BuildResult,
  type lintProject,
  type renderNative,
  type renderProject
} from "@cms/renderer";
import { recordAverage, type Gate } from "../phases.js";
import { msg, type Tracker, type WarnLog } from "./shared.js";

type PlanInput = Omit<BuildProjectInput, "projectDir">;

export interface EngineInput {
  id: string;
  pool: Pool;
  config: Config;
  log: WarnLog;
  track: Tracker;
  /** Semáforo del render: una sola generación de vídeo a la vez por proceso. */
  gate: Gate;
  script: string;
  audioDurationSec: number;
  projectDir: string;
  /** Archivo temporal de salida del vídeo. */
  video: string;
  /** Entrada del plan: con (`true`) o sin (`false`) el plan de escenas de la IA. */
  planInput: (planned: boolean) => PlanInput;
  /** Apertura épica ya preparada (se espera justo antes de planificar, como siempre). */
  openerTask: Promise<BuildProjectInput["opener"]>;
  renderNative?: typeof renderNative;
  nativeAvailable?: () => boolean;
  render: typeof renderProject;
  lint: typeof lintProject;
}

export interface EngineResult {
  proj: BuildResult;
  engine: "native" | "hyperframes";
  lint?: Awaited<ReturnType<typeof lintProject>>;
  lintFallback: boolean;
}

/** Revisión del vídeo con la línea de tiempo real del plan (cualquier formato): avisos para la persona que lo revisa. */
async function reviewTimeline(o: EngineInput, result: BuildResult): Promise<void> {
  const { id } = o;
  const vlint = lintVideo({ script: o.script, duration: o.audioDurationSec, result });
  await (
    vlint.length
      ? setSetting(o.pool, `visual_lint:${id}`, { at: new Date().toISOString(), warnings: vlint })
      : o.pool.query("DELETE FROM system_settings WHERE key=$1", [`visual_lint:${id}`])
  ).catch(() => undefined);
  if (vlint.length) o.log.warn({ id, n: vlint.length }, `revisión del vídeo: ${vlint.join(" | ").slice(0, 600)}`);
}

/** Motor nativo (Rust): mucho más rápido. En «auto» un fallo devuelve `undefined` (cae a HyperFrames); en «native» se propaga. */
async function tryNative(o: EngineInput): Promise<BuildResult | undefined> {
  const { config, id, projectDir } = o;
  try {
    const nb = buildNativePlan({ ...o.planInput(true), opener: await o.openerTask, projectDir });
    await reviewTimeline(o, nb.result);
    await mkdir(projectDir, { recursive: true });
    await o.renderNative!({
      plan: { ...nb.plan, fps: config.RENDER_FPS },
      output: o.video,
      planPath: path.join(projectDir, "plan.json"),
      ffmpeg: config.FFMPEG_PATH,
      encoder: config.RENDER_NATIVE_ENCODER,
      gpu: config.RENDER_NATIVE_GPU
    });
    return nb.result;
  } catch (e) {
    if (config.RENDER_ENGINE === "native") throw e;
    o.log.warn({ id }, `render nativo falló; se usa HyperFrames (${msg(e)})`);
    await rm(projectDir, { recursive: true, force: true });
    return undefined;
  }
}

/** HyperFrames: compone el proyecto, lo pasa por el linter (si procede) y lo renderiza; con errores de lint usa el respaldo determinista. */
async function renderHyperframes(o: EngineInput): Promise<Omit<EngineResult, "engine">> {
  const { config, id, projectDir } = o;
  const build = (planned: boolean) => buildProject({ ...o.planInput(planned), projectDir });
  let proj = await build(true);
  // control de calidad con el linter de HyperFrames: si la composición propuesta tiene errores, se usa el respaldo determinista
  // En modo rápido las escenas las compone el código (plantillas probadas): el linter (~6 s) solo se ejecuta cuando las propone el modelo.
  const lint =
    config.AI_MODE !== "full"
      ? undefined
      : await o.lint(projectDir, config.HYPERFRAMES_CLI).catch((e) => {
          o.log.warn({ id }, `lint no disponible (${msg(e)})`);
          return undefined;
        });
  let lintFallback = false;
  if (lint && lint.errors > 0) {
    o.log.warn(
      { id, errors: lint.findings.filter((f) => f.severity === "error").map((f) => f.code) },
      "lint: la composición del modelo tiene errores; se usa el respaldo"
    );
    await rm(projectDir, { recursive: true, force: true });
    proj = await build(false);
    lintFallback = true;
  }
  await o.render({
    ffmpeg: config.FFMPEG_PATH,
    fastCapture: config.RENDER_FAST_CAPTURE,
    projectDir,
    output: o.video,
    cli: config.HYPERFRAMES_CLI,
    workers: config.RENDER_WORKERS === "auto" ? "auto" : Number(config.RENDER_WORKERS),
    quality: config.RENDER_QUALITY,
    fps: config.RENDER_FPS,
    gpu: config.RENDER_GPU,
    browserGpu: config.RENDER_BROWSER_GPU === "auto" ? "auto" : config.RENDER_BROWSER_GPU === "true"
  });
  return { proj, lint, lintFallback };
}

/** Genera el vídeo con el motor elegido, de uno en uno (semáforo) y registrando la fase «vídeo» del panel. */
export async function renderVideo(o: EngineInput): Promise<EngineResult> {
  const { config, track } = o;
  let res: EngineResult | undefined;
  // el dibujo y la codificación usan toda la CPU: de uno en uno (la voz y los recursos del siguiente vídeo ya se están preparando mientras)
  void track.set("video", { state: o.gate.busy ? "waiting" : "running" });
  const releaseGate = await o.gate.acquire();
  void track.set("video", { state: "running" });
  try {
    if (config.RENDER_ENGINE !== "hyperframes" && o.renderNative && o.nativeAvailable?.()) {
      const proj = await tryNative(o);
      if (proj) res = { proj, engine: "native", lintFallback: false };
    }
    res ??= { ...(await renderHyperframes(o)), engine: "hyperframes" };
  } catch (e) {
    void track.finish("video", "error");
    throw e;
  } finally {
    releaseGate();
  }
  void track.finish("video").then((ms) => recordAverage(o.pool, "video", ms));
  return res;
}
