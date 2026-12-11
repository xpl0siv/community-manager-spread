import { Worker, type Job } from "bullmq";
import pino from "pino";
import { analyzeArticle, fixScriptWithOllama } from "@cms/ai";
import {
  downloadGif,
  downloadImage,
  fetchClip,
  pickLibraryClip,
  fetchIllustrations,
  reactionQuery,
  searchGiphy
} from "@cms/media-search";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { loadConfig, loadDotEnv } from "@cms/config";
import { createPool, dispatchOutbox, setArticleStatus } from "@cms/database";
import { createConnection, createQueues } from "@cms/queue";
import { warmUpModel } from "@cms/ai";
import { createPublisher } from "@cms/publishers";
import { nativeBinary, renderNative } from "@cms/renderer";
import { deleteObject, uploadForPublicUrl } from "@cms/storage";
import { lintProject, probeMedia, renderProject } from "@cms/renderer";
import { parseKey } from "@cms/secrets";
import { ensureDataDirs } from "@cms/storage";
import { synthesizeParallel } from "@cms/tts";
import { collectMetrics, editorialHandler, publishHandler, renderHandler, type Deps } from "./handlers.js";

loadDotEnv();
const config = loadConfig();
const log = pino({ level: process.env.LOG_LEVEL ?? "info", redact: ["*.token", "*.botToken", "*.credentials"] });
if (!config.OLLAMA_MODEL) log.warn("OLLAMA_MODEL vacío: el análisis editorial fallará hasta configurarlo");
await ensureDataDirs(config.DATA_ROOT);

const pool = createPool(config.DATABASE_URL);
const connection = createConnection(config.REDIS_URL);
const q = createQueues(connection);

const deps: Deps = {
  pool,
  config,
  log,
  encryptionKey: config.CREDENTIALS_ENCRYPTION_KEY ? parseKey(config.CREDENTIALS_ENCRYPTION_KEY) : null,
  analyze: analyzeArticle,
  fixScript: fixScriptWithOllama,
  tts: (o) =>
    synthesizeParallel({
      ...o,
      ffmpeg: config.FFMPEG_PATH,
      ffprobe: config.FFPROBE_PATH,
      maxParts: config.TTS_PARALLEL
    }),
  render: renderProject,
  probe: probeMedia,
  fetchImages: fetchIllustrations,
  downloadImage,
  lint: lintProject,
  renderNative,
  nativeAvailable: () => !!nativeBinary(),
  fetchGif:
    config.GIPHY_ENABLED && config.GIPHY_API_KEY
      ? async ({ category, urgency, seed, dir }) => {
          const pick = [...seed].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
          const query = reactionQuery(category, urgency, pick);
          const found = await searchGiphy(query, {
            apiKey: config.GIPHY_API_KEY,
            kind: config.GIPHY_KIND,
            rating: config.GIPHY_RATING
          });
          const g = found[pick % Math.max(1, found.length)];
          if (!g) return undefined;
          const data = await downloadGif(g);
          await mkdir(dir, { recursive: true });
          const file = path.join(dir, "giphy.gif");
          await writeFile(file, data);
          return {
            path: file,
            width: g.width,
            height: g.height,
            record: {
              query,
              provider: "giphy",
              sourceUrl: g.gifUrl,
              landingUrl: g.pageUrl,
              license: "giphy",
              creator: g.username
            }
          };
        }
      : undefined,
  fetchClip: config.CLIPS_ENABLED
    ? async (o) =>
        // primero lo que la persona usuaria ha subido con su licencia; si no hay, stock (Pixabay/NASA)
        // un clip pedido por concepto (query) no se sustituye por uno de la biblioteca que solo coincide en categoría
        (o.query ? undefined : await pickLibraryClip(config.DATA_ROOT, o.category, o.seed)) ??
        fetchClip({
          ...o,
          pixabayKey: config.PIXABAY_ENABLED ? config.PIXABAY_API_KEY : "",
          ffmpeg: config.FFMPEG_PATH
        })
    : undefined,
  publisherFor: (platform, cfg, creds, onRotate) => createPublisher(platform, cfg, creds, onRotate),
  uploadPublic:
    config.S3_ENDPOINT && config.S3_BUCKET && config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
      ? (file, key) =>
          uploadForPublicUrl(
            {
              endpoint: config.S3_ENDPOINT,
              region: config.S3_REGION,
              bucket: config.S3_BUCKET,
              accessKeyId: config.S3_ACCESS_KEY_ID,
              secretAccessKey: config.S3_SECRET_ACCESS_KEY,
              virtualHost: config.S3_VIRTUAL_HOST
            },
            file,
            key
          )
      : undefined,
  removePublic:
    config.S3_ENDPOINT && config.S3_BUCKET && config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
      ? (key) =>
          deleteObject(
            {
              endpoint: config.S3_ENDPOINT,
              region: config.S3_REGION,
              bucket: config.S3_BUCKET,
              accessKeyId: config.S3_ACCESS_KEY_ID,
              secretAccessKey: config.S3_SECRET_ACCESS_KEY,
              virtualHost: config.S3_VIRTUAL_HOST
            },
            key
          )
      : undefined
};

function start<T>(
  name: "editorial" | "render" | "publish",
  concurrency: number,
  handler: (d: Deps, data: T) => Promise<void>,
  lockDuration = 60_000
) {
  const w = new Worker(name, async (job: Job<T>) => handler(deps, job.data), { connection, concurrency, lockDuration });
  w.on("failed", async (job, err) => {
    log.error({ queue: name, jobId: job?.id, attempts: job?.attemptsMade, error: err.message }, "trabajo fallido");
    const final = job && job.attemptsMade >= (job.opts.attempts ?? 1);
    const articleId = (job?.data as { articleId?: string } | undefined)?.articleId;
    if (final && articleId && name !== "publish")
      await setArticleStatus(
        pool,
        articleId,
        "FAILED",
        job.attemptsMade > 1 && !/\(tras \d+ intentos\)$/.test(err.message)
          ? `${err.message} (tras ${job.attemptsMade} intentos)`
          : err.message
      ).catch(() => undefined);
  });
  return w;
}
const workers = [
  start("editorial", 1, editorialHandler, 10 * 60_000),
  start("render", config.RENDER_CONCURRENCY, renderHandler, 15 * 60_000),
  start("publish", 3, publishHandler, 10 * 60_000)
];

// precarga el modelo en segundo plano: la primera noticia no paga la carga en frío
void warmUpModel({
  baseUrl: config.OLLAMA_BASE_URL,
  model: config.OLLAMA_MODEL,
  numCtx: config.OLLAMA_NUM_CTX,
  allowRemote: config.ALLOW_REMOTE_OLLAMA
}).then(
  (ms) => log.info({ ms }, "modelo precargado"),
  (e: Error) => log.warn({ error: e.message }, "no se pudo precargar el modelo")
);

let busy = false;
const tick = async () => {
  if (busy) return;
  busy = true;
  try {
    const n = await dispatchOutbox(pool, q.send);
    if (n) log.info({ n }, "outbox despachado");
  } catch (e) {
    log.error({ error: (e as Error).message }, "fallo al despachar el outbox");
  } finally {
    busy = false;
  }
};
const timer = setInterval(tick, 1000);
// métricas de audiencia (retención real): cada METRICS_INTERVAL_MIN minutos; cada publicación se mide como mucho cada 6 h, 30 días
const metricsTimer =
  config.METRICS_INTERVAL_MIN > 0
    ? setInterval(
        () => void collectMetrics(deps).catch((e: Error) => log.warn({ error: e.message }, "métricas: fallo general")),
        config.METRICS_INTERVAL_MIN * 60_000
      )
    : undefined;
await tick();
log.info({ mode: config.EDITORIAL_MODE, renderConcurrency: config.RENDER_CONCURRENCY }, "workers en marcha");

const stop = async () => {
  clearInterval(timer);
  if (metricsTimer) clearInterval(metricsTimer);
  await Promise.all(workers.map((w) => w.close()));
  await q.close();
  await connection.quit();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
