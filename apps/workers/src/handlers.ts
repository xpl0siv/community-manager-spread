import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { UnrecoverableError } from "bullmq";
import type { Pool } from "pg";
import { AiError, type analyzeArticle } from "@cms/ai";
import type { Config } from "@cms/config";
import type { Platform } from "@cms/contracts";
import {
  claimArticle, claimPublication, completePublication, getArticle, getRenderInput, loadPublicationJob,
  saveAnalysis, saveRender, setArticleStatus, setPublicationStatus
} from "@cms/database";
import type { Publisher } from "@cms/publisher-core";
import { buildProject, type probeMedia, type renderProject, validateVideo } from "@cms/renderer";
import { decrypt } from "@cms/secrets";
import { assertUuid, resolveInside, sha256File } from "@cms/storage";
import { pickVoice, type synthesize } from "@cms/tts";

export interface Logger { info(o: object, m?: string): void; warn(o: object, m?: string): void; error(o: object, m?: string): void }

export interface Deps {
  pool: Pool; config: Config; log: Logger; encryptionKey: Buffer | null;
  analyze: typeof analyzeArticle; tts: typeof synthesize; render: typeof renderProject; probe: typeof probeMedia;
  publisherFor(platform: Platform, config: Record<string, unknown>, credentials: Record<string, string>): Publisher | undefined;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function editorialHandler(d: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  if (!(await claimArticle(d.pool, id, ["RECEIVED", "ANALYZING"], "ANALYZING"))) { d.log.info({ id }, "editorial: omitido (ya procesado)"); return; }
  const article = (await getArticle(d.pool, id))!;
  try {
    const { analysis, droppedFacts } = await d.analyze(article, {
      baseUrl: d.config.OLLAMA_BASE_URL, model: d.config.OLLAMA_MODEL, numCtx: d.config.OLLAMA_NUM_CTX, allowRemote: d.config.ALLOW_REMOTE_OLLAMA
    });
    const next = await saveAnalysis(d.pool, article, d.config.OLLAMA_MODEL, analysis, d.config.EDITORIAL_MODE);
    d.log.info({ id, correlationId: article.correlation_id, next, droppedFacts, flagged: analysis.needsHumanReview }, "editorial: análisis guardado");
  } catch (e) {
    if (e instanceof AiError && !e.retryable) {
      await setArticleStatus(d.pool, id, "FAILED", msg(e));
      throw new UnrecoverableError(msg(e));
    }
    await setArticleStatus(d.pool, id, "RECEIVED", msg(e));
    throw e;
  }
}

export async function renderHandler(d: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  if (!(await claimArticle(d.pool, id, ["APPROVED", "RENDERING"], "RENDERING"))) { d.log.info({ id }, "render: omitido (ya procesado)"); return; }
  const article = (await getArticle(d.pool, id))!;
  const input = await getRenderInput(d.pool, id);
  const root = d.config.DATA_ROOT;
  const projectDir = resolveInside(root, "temporary", id);
  try {
    if (!input) throw new Error("Falta el guion del artículo");
    const t0 = Date.now();
    const audio = resolveInside(root, "audio", `${id}.mp3`);
    const video = resolveInside(root, "renders", `${id}.mp4`);
    await mkdir(path.dirname(audio), { recursive: true });
    await mkdir(path.dirname(video), { recursive: true });
    await d.tts({ text: input.script, outPath: audio, voice: pickVoice(input.language, d.config.TTS_VOICE), command: d.config.TTS_COMMAND });
    const audioInfo = await d.probe(audio, d.config.FFPROBE_PATH);
    await rm(projectDir, { recursive: true, force: true });
    const proj = await buildProject({ template: "news-vertical", projectDir, title: input.title, script: input.script, audioPath: audio, audioDurationSec: audioInfo.durationSec, language: input.language });
    await d.render({ projectDir, output: video, cli: d.config.HYPERFRAMES_CLI, workers: 1 });
    const info = await d.probe(video, d.config.FFPROBE_PATH);
    const problems = validateVideo(info, { width: proj.width, height: proj.height, minDurationSec: 3, maxDurationSec: 180, requireAudio: true, videoCodec: "h264" });
    if (problems.length) throw new Error(`Vídeo no válido: ${problems.join("; ")}`);
    const jobs = await saveRender(d.pool, article, [
      { kind: "audio", path: audio, sha256: await sha256File(audio), durationMs: Math.round(audioInfo.durationSec * 1000) },
      { kind: "video", path: video, sha256: await sha256File(video), durationMs: Math.round(info.durationSec * 1000) }
    ], Date.now() - t0);
    d.log.info({ id, correlationId: article.correlation_id, renderMs: Date.now() - t0, publicationJobs: jobs.length }, "render: completado y validado");
  } catch (e) {
    await setArticleStatus(d.pool, id, "APPROVED", msg(e));
    throw e;
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
}

export async function publishHandler(d: Deps, data: { jobId: string }): Promise<void> {
  const id = assertUuid(data.jobId);
  const job = await loadPublicationJob(d.pool, id);
  if (!job) { d.log.warn({ id }, "publish: trabajo inexistente"); return; }
  const ctx = { jobId: id, correlationId: job.correlation_id, platform: job.platform };
  if (job.status === "PUBLISHED" || job.status === "CANCELLED" || job.status === "FAILED") return;
  if (job.status === "PROCESSING") {
    // Redelivery tras caída: pudo publicarse. Nunca reintentar a ciegas.
    await setPublicationStatus(d.pool, id, ["PROCESSING"], "UNKNOWN", "Interrumpido durante la publicación; reconciliar manualmente");
    d.log.warn(ctx, "publish: estado desconocido, requiere reconciliación manual");
    return;
  }
  if (job.status === "UNKNOWN") { d.log.warn(ctx, "publish: UNKNOWN, resolver con POST /v1/publications/:id/resolve"); return; }
  if (!(await claimPublication(d.pool, id))) return;
  try {
    if (!d.encryptionKey) throw new Error("CREDENTIALS_ENCRYPTION_KEY no configurada");
    const creds = JSON.parse(decrypt(d.encryptionKey, job.credentials_encrypted)) as Record<string, string>;
    const publisher = d.publisherFor(job.platform, job.config, creds);
    if (!publisher) { await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", `Plataforma no implementada: ${job.platform}`); return; }
    const r = await publisher.publish({ videoPath: job.media_path, title: job.article_title, description: job.description, hashtags: job.hashtags, idempotencyKey: job.idempotency_key });
    if (r.status === "PUBLISHED") { await completePublication(d.pool, id, r.remoteId, r.remoteUrl, job.correlation_id); d.log.info({ ...ctx, remoteId: r.remoteId }, "publish: publicado"); }
    else { await setPublicationStatus(d.pool, id, ["PROCESSING"], r.status, r.error); d.log.warn({ ...ctx, status: r.status, error: r.error }, "publish: no publicado"); }
  } catch (e) {
    // Error inesperado tras reclamar el trabajo: el resultado remoto es ambiguo.
    await setPublicationStatus(d.pool, id, ["PROCESSING"], "UNKNOWN", msg(e));
    d.log.error({ ...ctx, error: msg(e) }, "publish: error inesperado, marcado UNKNOWN");
  }
}
