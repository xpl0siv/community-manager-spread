import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { UnrecoverableError } from "bullmq";
import type { Pool } from "pg";
import { AiError, type analyzeArticle } from "@cms/ai";
import { creditLine, GIPHY_CREDIT, type fetchIllustrations } from "@cms/media-search";
import type { Config } from "@cms/config";
import { EditorialAnalysis, type Platform } from "@cms/contracts";
import {
  claimArticle, claimPublication, completePublication, getArticle, getRenderInput, loadPublicationJob,
  saveAnalysis, saveRender, setArticleStatus, setPublicationStatus, updateAccountCredentials, type VisualRecord
} from "@cms/database";
import type { Publisher, PublishResult } from "@cms/publisher-core";
import { buildNativePlan, buildProject, normalizeImage, normalizeOverlay, type BuildProjectInput, type BuildResult, type renderNative, TEMPLATE_VERSION, type lintProject, type probeMedia, type renderProject, validateVideo, type VisualInput } from "@cms/renderer";
import { resolveMarketChart } from "@cms/market";
import { resolveIndicator } from "@cms/indicators";
import { LAND_PATH, resolveQuake } from "@cms/quakes";
import { contrastScore, resolveMatch, withBadges } from "@cms/sports";
import { decrypt, encrypt } from "@cms/secrets";
import { assertUuid, resolveInside, sha256File } from "@cms/storage";
import { pickVoice, type synthesize } from "@cms/tts";

export interface Logger { info(o: object, m?: string): void; warn(o: object, m?: string): void; error(o: object, m?: string): void }

export interface Deps {
  pool: Pool; config: Config; log: Logger; encryptionKey: Buffer | null;
  analyze: typeof analyzeArticle; tts: typeof synthesize; render: typeof renderProject; probe: typeof probeMedia; fetchImages: typeof fetchIllustrations; lint: typeof lintProject;
  renderNative?: typeof renderNative; nativeAvailable?: () => boolean;
  /** Solo tests: sustituye `fetch` en la descarga de series de mercado. */
  marketFetch?: typeof fetch;
  /** Descarga un fondo elegido a mano en el panel (con las protecciones SSRF). */
  downloadImage?: typeof import("@cms/media-search").downloadImage;
  /** Busca y descarga un sticker de GIPHY (opcional). Devuelve el archivo local y su ficha de licencia. */
  fetchGif?: (o: { category: string; urgency: number; seed: string; dir: string }) => Promise<{ path: string; width: number; height: number; record: VisualRecord } | undefined>;
  publisherFor(platform: Platform, config: Record<string, unknown>, credentials: Record<string, string>, onRotate?: (patch: Record<string, string>) => Promise<void>): Publisher | undefined;
  /** Sube el vídeo y devuelve una URL pública temporal (solo si hay S3/R2 configurado). */
  uploadPublic?(file: string, key: string): Promise<{ url: string; remove: () => Promise<void> }>;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function editorialHandler(d: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  if (!(await claimArticle(d.pool, id, ["RECEIVED", "ANALYZING"], "ANALYZING"))) { d.log.info({ id }, "editorial: omitido (ya procesado)"); return; }
  const article = (await getArticle(d.pool, id))!;
  try {
    const { analysis, droppedFacts } = await d.analyze(article, {
      baseUrl: d.config.OLLAMA_BASE_URL, model: d.config.OLLAMA_MODEL, numCtx: d.config.OLLAMA_NUM_CTX, allowRemote: d.config.ALLOW_REMOTE_OLLAMA, mode: d.config.AI_MODE, targetLanguage: d.config.CONTENT_LANGUAGE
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

/** Hostname legible de la fuente (sin "www."). */
export function sourceLabel(url: string): string {
  // texto propio (sin web de origen): no se cita una fuente inexistente en el pie del vídeo
  try { const h = new URL(url).hostname.replace(/^www\./, ""); return h === "manual.local" ? "" : h; } catch { return ""; }
}

export async function renderHandler(d: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  if (!(await claimArticle(d.pool, id, ["APPROVED", "RENDERING"], "RENDERING"))) { d.log.info({ id }, "render: omitido (ya procesado)"); return; }
  const article = (await getArticle(d.pool, id))!;
  const input = await getRenderInput(d.pool, id);
  const root = d.config.DATA_ROOT;
  const projectDir = resolveInside(root, "temporary", id);
  const imageDir = resolveInside(root, "temporary", `${id}-img`);
  try {
    if (!input) throw new Error("Falta el guion del artículo");
    const analysis = EditorialAnalysis.safeParse(input.analysis);
    const a = analysis.success ? analysis.data : undefined; // análisis antiguos sin los campos nuevos siguen siendo válidos
    const t0 = Date.now();
    const audio = resolveInside(root, "audio", `${id}.mp3`);
    const video = resolveInside(root, "renders", `${id}.mp4`);
    await mkdir(path.dirname(audio), { recursive: true });
    await mkdir(path.dirname(video), { recursive: true });
    const { cues, source: ttsSource } = await d.tts({ text: input.script, outPath: audio, voice: pickVoice(input.language, d.config.TTS_VOICE), command: d.config.TTS_COMMAND, wordTimings: d.config.TTS_WORDS, python: d.config.TTS_PYTHON || undefined });
    const audioInfo = await d.probe(audio, d.config.FFPROBE_PATH);

    // Imágenes libres: opcionales. Cualquier fallo (red, licencia, formato) se ignora y se usa el fondo animado.
    const visuals: VisualInput[] = []; const records: VisualRecord[] = [];
    // Fondos de la edición manual (se guardan una copia en renders/<id>-bgN.jpg para la vista previa del panel)
    const bgDir = path.dirname(video);
    for (let n = 0; n < 3; n++) await rm(path.join(bgDir, `${id}-bg${n}.jpg`), { force: true });
    const imgMode = a?.imagesMode ?? "auto";
    if (d.config.IMAGES_ENABLED && imgMode !== "none" && ((imgMode === "pinned" && a?.pinnedImages?.length) || a?.imageQueries.length)) {
      await rm(imageDir, { recursive: true, force: true });
      await mkdir(imageDir, { recursive: true });
      let found: Awaited<ReturnType<typeof d.fetchImages>> = [];
      if (imgMode === "pinned" && a?.pinnedImages?.length && d.downloadImage) {
        for (const p of a.pinnedImages) {
          try {
            if (p.file) { // imagen propia subida desde el panel: se lee del disco (nombre validado por el esquema; nunca una ruta)
              const data = await readFile(resolveInside(root, "uploads", id, p.file));
              found.push({ query: "imagen propia", candidate: { url: `upload://${p.file}`, license: "propia", creator: "Imagen propia", provider: "own" }, data, contentType: "image/*" });
            } else if (p.url) {
              const dl = await d.downloadImage(p.url);
              found.push({ query: "elegida a mano", candidate: { url: p.url, license: p.license, licenseVersion: p.licenseVersion, creator: p.creator, title: p.title, landingUrl: p.landingUrl, provider: p.provider }, data: dl.data, contentType: dl.contentType });
            }
          } catch (e) { d.log.warn({ id }, `fondo elegido no disponible (${msg(e)})`); }
        }
      }
      if (!found.length) {
        found = await d.fetchImages(a?.imageQueries ?? [], { licenses: d.config.IMAGE_LICENSES, seed: id,
          pixabay: d.config.PIXABAY_ENABLED && d.config.PIXABAY_API_KEY ? { apiKey: d.config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") } : undefined, onWarn: (m) => d.log.warn({ id }, `imágenes: ${m}`) })
          .catch((e) => { d.log.warn({ id }, `imágenes: búsqueda omitida (${msg(e)})`); return []; });
      }
      for (const [n, ill] of found.entries()) {
        const out = path.join(imageDir, `img${n}.jpg`);
        try {
          await normalizeImage(ill.data, out, { ffmpeg: d.config.FFMPEG_PATH, ffprobe: d.config.FFPROBE_PATH });
          visuals.push({ path: out, credit: creditLine(ill.candidate) });
          await copyFile(out, path.join(bgDir, `${id}-bg${n}.jpg`)).catch(() => undefined);
          records.push({ query: ill.query, provider: ill.candidate.provider, sourceUrl: ill.candidate.url, landingUrl: ill.candidate.landingUrl, license: ill.candidate.license, licenseVersion: ill.candidate.licenseVersion, creator: ill.candidate.creator });
        } catch (e) { d.log.warn({ id }, `imágenes: descartada (${msg(e)})`); }
      }
    }

    // Imagen propia superpuesta (logotipo/marca): solo el motor nativo la dibuja
    let overlay: BuildProjectInput["overlay"];
    if (a?.overlay) {
      if (d.config.RENDER_ENGINE === "hyperframes" || !d.nativeAvailable?.()) d.log.warn({ id }, "imagen superpuesta omitida: requiere el motor de render nativo (cms-render)");
      else {
        try {
          await mkdir(imageDir, { recursive: true });
          const out = path.join(imageDir, "overlay.png");
          const dim = await normalizeOverlay(await readFile(resolveInside(root, "uploads", id, a.overlay.file)), out, { ffmpeg: d.config.FFMPEG_PATH, ffprobe: d.config.FFPROBE_PATH });
          overlay = { path: out, width: dim.width, height: dim.height, position: a.overlay.position, size: a.overlay.size, opacity: a.overlay.opacity };
        } catch (e) { d.log.warn({ id }, `imagen superpuesta omitida (${msg(e)})`); }
      }
    }

    await rm(projectDir, { recursive: true, force: true });
    // GIPHY: opcional, solo con motor nativo; cualquier fallo se ignora (el vídeo sale igual, sin sticker)
    let sticker: BuildProjectInput["sticker"]; let stickerRecord: VisualRecord | undefined;
    if (d.config.GIPHY_ENABLED && d.fetchGif && d.config.RENDER_ENGINE !== "hyperframes" && d.nativeAvailable?.()) {
      const g = await d.fetchGif({ category: a?.category ?? "other", urgency: a?.urgency ?? 0, seed: id, dir: imageDir }).catch((e) => { d.log.warn({ id }, `giphy: omitido (${msg(e)})`); return undefined; });
      if (g) { sticker = { path: g.path, width: g.width, height: g.height, credit: GIPHY_CREDIT }; stickerRecord = g.record; }
    }
    // gráfico de bolsa/cripto con datos REALES: instrumento inferido de la noticia (catálogo cerrado); si algo falla, el vídeo sale igual sin él
    let market: BuildProjectInput["market"];
    if (d.config.MARKET_DATA && d.config.RENDER_ENGINE !== "hyperframes" && d.nativeAvailable?.()) {
      market = await resolveMarketChart(input.title, `${input.script} ${a?.description ?? ""}`, { twelveDataKey: d.config.TWELVEDATA_API_KEY || undefined, cacheDir: resolveInside(root, "market"), fetch: d.marketFetch, log: (m) => d.log.warn({ id }, m) }).catch(() => undefined);
    }
    // marcador real (deportes): clubes inferidos de la noticia; si el marcador del texto CONTRADICE a la API, no se muestra ninguno de los dos
    let score: BuildProjectInput["score"];
    if (d.config.SPORTS_DATA && a?.category === "sports" && !market && d.config.RENDER_ENGINE !== "hyperframes" && d.nativeAvailable?.()) {
      const match = await resolveMatch(input.title, input.script, { apiKey: d.config.SPORTSDB_API_KEY, cacheDir: resolveInside(root, "sports"), fetch: d.marketFetch, log: (m) => d.log.warn({ id }, m) }).catch(() => undefined);
      if (match) {
        const said = contrastScore(`${input.title} ${input.script}`, match);
        if (said && !said.ok) d.log.warn({ id, said: said.said, api: `${match.homeScore}-${match.awayScore}` }, `contraste: el texto dice ${said.said} pero ${match.source} indica ${match.homeScore}-${match.awayScore} (${match.home} – ${match.away}); no se muestra marcador`);
        else score = await withBadges(match, imageDir, { fetch: d.marketFetch, log: (m) => d.log.warn({ id }, m) });
      }
    }
    // indicador real (economía/sociedad): país + paro/inflación/PIB inferidos de la noticia; si la cifra del texto CONTRADICE al dato real, no se muestra
    let indicator: BuildProjectInput["indicator"];
    if (d.config.INDICATORS_DATA && (a?.category === "economy" || a?.category === "society") && !market && !score && d.config.RENDER_ENGINE !== "hyperframes" && d.nativeAvailable?.()) {
      const r = await resolveIndicator(input.title, `${input.script} ${a?.description ?? ""}`, { cacheDir: resolveInside(root, "indicators"), fetch: d.marketFetch, log: (m) => d.log.warn({ id }, m) }).catch(() => undefined);
      if (r) {
        const main = r.data.rows.find((x) => x.main)!;
        if (r.contrast && !r.contrast.ok) d.log.warn({ id, said: r.contrast.said, api: main.value }, `contraste: el texto dice ${r.contrast.said} % pero ${r.data.source} indica ${main.value} % (${r.data.label}, ${r.data.country}); no se muestra el indicador`);
        else indicator = r.data;
      }
    }
    // terremoto real (mundo/ciencia): sismo de USGS que coincide con la noticia; si la magnitud del texto CONTRADICE a USGS, no se muestra
    let quake: BuildProjectInput["quake"];
    if (d.config.QUAKES_DATA && (a?.category === "world" || a?.category === "science") && !market && !score && !indicator && d.config.RENDER_ENGINE !== "hyperframes" && d.nativeAvailable?.()) {
      const r = await resolveQuake(input.title, `${input.script} ${a?.description ?? ""}`, { cacheDir: resolveInside(root, "quakes"), fetch: d.marketFetch, log: (m) => d.log.warn({ id }, m) }).catch(() => undefined);
      if (r) {
        if (r.contrast && !r.contrast.ok) d.log.warn({ id, said: r.contrast.said, api: r.data.mag }, `contraste: el texto dice magnitud ${r.contrast.said} pero USGS indica ${r.data.mag} (${r.data.place}); no se muestra el mapa`);
        else quake = { ...r.data, landPath: LAND_PATH };
      }
    }
    const baseInput = (planned: boolean): Omit<BuildProjectInput, "projectDir"> => ({
      template: "news-vertical", title: input.title, script: input.script, audioPath: audio, audioDurationSec: audioInfo.durationSec, cues,
      language: input.language, category: a?.category, urgency: a?.urgency, location: a?.location?.name,
      dataPoints: a?.dataPoints.map((p) => ({ label: p.label, value: p.value, unit: p.unit, period: p.period })),
      sourceLabel: sourceLabel(input.url), images: visuals, sticker, overlay, market, score, indicator, quake,
      viral: { hook: d.config.VIRAL_HOOK, punch: d.config.VIRAL_PUNCH, sfx: d.config.VIRAL_SFX, cta: d.config.VIRAL_CTA },
      // plan de escenas y dirección de arte de la IA (ya verificados); en el respaldo se infieren del guion
      scenes: planned ? a?.scenes : undefined, direction: planned ? a?.direction : undefined
    });
    const build = (planned: boolean) => buildProject({ ...baseInput(planned), projectDir });
    let proj: BuildResult | undefined;
    let engine: "native" | "hyperframes" = "hyperframes";
    let lint: Awaited<ReturnType<typeof lintProject>> | undefined;
    let lintFallback = false;
    // motor nativo (Rust): mucho más rápido; en «auto» cualquier fallo cae a HyperFrames
    if (d.config.RENDER_ENGINE !== "hyperframes" && d.renderNative && d.nativeAvailable?.()) {
      try {
        const nb = buildNativePlan({ ...baseInput(true), projectDir });
        await mkdir(projectDir, { recursive: true });
        await d.renderNative({ plan: { ...nb.plan, fps: d.config.RENDER_FPS }, output: video, planPath: path.join(projectDir, "plan.json"), ffmpeg: d.config.FFMPEG_PATH, encoder: d.config.RENDER_NATIVE_ENCODER });
        proj = nb.result; engine = "native";
        if (stickerRecord) records.push(stickerRecord);
      } catch (e) {
        if (d.config.RENDER_ENGINE === "native") throw e;
        d.log.warn({ id }, `render nativo falló; se usa HyperFrames (${msg(e)})`);
        await rm(projectDir, { recursive: true, force: true });
      }
    }
    if (engine === "hyperframes") {
      proj = await build(true);
      // control de calidad con el linter de HyperFrames: si la composición propuesta tiene errores, se usa el respaldo determinista
      // En modo rápido las escenas las compone el código (plantillas probadas): el linter (~6 s) solo se ejecuta cuando las propone el modelo.
      lint = d.config.AI_MODE !== "full" ? undefined : await d.lint(projectDir, d.config.HYPERFRAMES_CLI).catch((e) => { d.log.warn({ id }, `lint no disponible (${msg(e)})`); return undefined; });
      if (lint && lint.errors > 0) {
        d.log.warn({ id, errors: lint.findings.filter((f) => f.severity === "error").map((f) => f.code) }, "lint: la composición del modelo tiene errores; se usa el respaldo");
        await rm(projectDir, { recursive: true, force: true });
        proj = await build(false);
        lintFallback = true;
      }
      await d.render({ ffmpeg: d.config.FFMPEG_PATH, fastCapture: d.config.RENDER_FAST_CAPTURE, projectDir, output: video, cli: d.config.HYPERFRAMES_CLI, workers: d.config.RENDER_WORKERS === "auto" ? "auto" : Number(d.config.RENDER_WORKERS), quality: d.config.RENDER_QUALITY, fps: d.config.RENDER_FPS, gpu: d.config.RENDER_GPU, browserGpu: d.config.RENDER_BROWSER_GPU === "auto" ? "auto" : d.config.RENDER_BROWSER_GPU === "true" });
    }
    const pj = proj!;
    const info = await d.probe(video, d.config.FFPROBE_PATH);
    const problems = validateVideo(info, { width: pj.width, height: pj.height, minDurationSec: 3, maxDurationSec: 180, requireAudio: true, videoCodec: "h264" });
    if (problems.length) throw new Error(`Vídeo no válido: ${problems.join("; ")}`);

    const mode = d.config.EDITORIAL_MODE;
    const requireVideoApproval = mode === "review_all" || (mode === "review_flagged" && (a?.needsHumanReview ?? true));
    const jobs = await saveRender(d.pool, article, [
      { kind: "audio", path: audio, sha256: await sha256File(audio), durationMs: Math.round(audioInfo.durationSec * 1000) },
      { kind: "video", path: video, sha256: await sha256File(video), durationMs: Math.round(info.durationSec * 1000) }
    ], Date.now() - t0, { template: "news-vertical", templateVersion: TEMPLATE_VERSION, visuals: records, requireVideoApproval });
    d.log.info({
      id, correlationId: article.correlation_id, renderMs: Date.now() - t0, publicationJobs: jobs.length, awaitingVideoReview: requireVideoApproval,
      engine, images: pj.images, chart: pj.chart, market: market?.ticker, quake: quake ? `M${quake.mag} ${quake.place}` : undefined, indicator: indicator ? `${indicator.label} · ${indicator.country}` : undefined, score: score ? `${score.home} ${score.homeScore}-${score.awayScore} ${score.away}` : undefined, breaking: pj.breaking, captions: pj.captions, cuesUsed: pj.cuesUsed,
      ttsTimings: ttsSource, wordLevel: pj.wordLevel, scenes: pj.scenes, sceneLayouts: pj.sceneLayouts, scenesInferred: pj.scenesInferred,
      palette: pj.palette, mood: pj.mood, backdrop: pj.backdrop, transition: pj.transition, lintErrors: lint?.errors, lintWarnings: lint?.warnings, lintFallback
    }, "render: completado y validado");
  } catch (e) {
    await setArticleStatus(d.pool, id, "APPROVED", msg(e));
    throw e;
  } finally {
    await rm(projectDir, { recursive: true, force: true });
    await rm(imageDir, { recursive: true, force: true });
  }
}

export async function publishHandler(d: Deps, data: { jobId: string; reconcile?: boolean }): Promise<void> {
  const id = assertUuid(data.jobId);
  const job = await loadPublicationJob(d.pool, id);
  if (!job) { d.log.warn({ id }, "publish: trabajo inexistente"); return; }
  const ctx = { jobId: id, correlationId: job.correlation_id, platform: job.platform };
  if (data.reconcile) { await reconcileHandler(d, job, ctx); return; }
  if (job.status === "PENDING" && !job.account_enabled) { await setPublicationStatus(d.pool, id, ["PENDING"], "CANCELLED", "Cuenta desactivada"); d.log.warn(ctx, "publish: cuenta desactivada, trabajo cancelado"); return; }
  if (job.status === "PUBLISHED" || job.status === "CANCELLED" || job.status === "FAILED") return;
  if (job.status === "PROCESSING") {
    // Redelivery tras caída: pudo publicarse. Nunca reintentar a ciegas.
    await setPublicationStatus(d.pool, id, ["PROCESSING"], "UNKNOWN", "Interrumpido durante la publicación; reconciliar manualmente");
    d.log.warn(ctx, "publish: estado desconocido, requiere reconciliación manual");
    return;
  }
  if (job.status === "UNKNOWN") { d.log.warn(ctx, "publish: UNKNOWN, resolver con POST /v1/publications/:id/reconcile o /resolve"); return; }
  if (!(await claimPublication(d.pool, id))) return;
  let cleanup: (() => Promise<void>) | undefined;
  try {
    const publisher = await buildPublisher(d, job);
    if (!publisher) { await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", `Plataforma no implementada: ${job.platform}`); return; }
    let publicUrl: string | undefined;
    if (publisher.needsPublicUrl) {
      if (!d.uploadPublic) { await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", `${job.platform} exige una URL pública del vídeo: configura S3_ENDPOINT, S3_BUCKET y las claves S3_*`); return; }
      try { const up = await d.uploadPublic(job.media_path, `cms/${id}.mp4`); publicUrl = up.url; cleanup = up.remove; }
      catch (e) { await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", msg(e)); return; }
    }
    const r = await publisher.publish({ videoPath: job.media_path, title: job.article_title, description: job.description, hashtags: job.hashtags, sourceUrl: job.source_url, idempotencyKey: job.idempotency_key, publicUrl, thumbnailPath: job.thumbnail_path ?? undefined });
    if (r.status === "PUBLISHED") { await completePublication(d.pool, id, r.remoteId, r.remoteUrl, job.correlation_id); d.log.info({ ...ctx, remoteId: r.remoteId }, "publish: publicado"); if (r.note) d.log.warn({ ...ctx }, `publish: ${r.note}`); }
    else { await setPublicationStatus(d.pool, id, ["PROCESSING"], r.status, r.error, r.status === "UNKNOWN" ? r.hint : undefined); d.log.warn({ ...ctx, status: r.status, error: r.error }, "publish: no publicado"); }
  } catch (e) {
    // Error inesperado tras reclamar el trabajo: el resultado remoto es ambiguo.
    await setPublicationStatus(d.pool, id, ["PROCESSING"], "UNKNOWN", msg(e));
    d.log.error({ ...ctx, error: msg(e) }, "publish: error inesperado, marcado UNKNOWN");
  } finally {
    // El vídeo temporal solo se borra si el resultado ya no depende de él (no UNKNOWN: Instagram aún podría estar descargándolo).
    const after = await loadPublicationJob(d.pool, id).catch(() => undefined);
    if (cleanup && after && after.status !== "UNKNOWN" && after.status !== "PROCESSING") await cleanup().catch(() => undefined);
  }
}

async function buildPublisher(d: Deps, job: NonNullable<Awaited<ReturnType<typeof loadPublicationJob>>>): Promise<Publisher | undefined> {
  if (!d.encryptionKey) throw new Error("CREDENTIALS_ENCRYPTION_KEY no configurada");
  const key = d.encryptionKey;
  const creds = JSON.parse(decrypt(key, job.credentials_encrypted)) as Record<string, string>;
  const save = (patch: Record<string, string>) => updateAccountCredentials(d.pool, job.account_id, (cur) => ({ ...cur, ...patch }), { decrypt: (b) => decrypt(key, b), encrypt: (s) => encrypt(key, s) });
  // El refresh token nuevo es de un solo uso y el anterior ya no sirve: si guardar falla, se reintenta y, si sigue fallando, se grita.
  const onRotate = async (patch: Record<string, string>) => {
    for (let i = 0; ; i++) {
      try { return await save(patch); }
      catch (e) { if (i >= 2) { d.log.error({ account: job.account_label }, `CRÍTICO: no se pudo guardar el token rotado; hay que reautorizar la cuenta (${msg(e)})`); throw e; } await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
    }
  };
  return d.publisherFor(job.platform, job.config, creds, onRotate);
}

/** Resuelve un UNKNOWN consultando a la plataforma con la pista guardada. Reclama el trabajo de forma atómica: dos reconciliaciones a la vez no pueden publicar dos veces. */
async function reconcileHandler(d: Deps, job: NonNullable<Awaited<ReturnType<typeof loadPublicationJob>>>, ctx: Record<string, unknown>): Promise<void> {
  if (job.status !== "UNKNOWN") { d.log.info(ctx, "reconcile: el trabajo no está UNKNOWN"); return; }
  if (!job.remote_hint) { d.log.warn(ctx, "reconcile: sin pista; resolver a mano"); return; }
  if (!(await setPublicationStatus(d.pool, job.id, ["UNKNOWN"], "PROCESSING", "Reconciliando"))) { d.log.info(ctx, "reconcile: otro proceso ya lo está reconciliando"); return; }
  let r: PublishResult = { status: "UNKNOWN", error: "Reconciliación interrumpida" };
  try {
    const publisher = await buildPublisher(d, job);
    if (!publisher?.reconcile) r = { status: "UNKNOWN", error: "La plataforma no admite reconciliación" };
    else r = await publisher.reconcile(job.remote_hint);
  } catch (e) { r = { status: "UNKNOWN", error: `Reconciliación fallida: ${msg(e)}` }; }
  if (r.status === "PUBLISHED") await completePublication(d.pool, job.id, r.remoteId, r.remoteUrl, job.correlation_id);
  else if (r.status === "FAILED") await setPublicationStatus(d.pool, job.id, ["PROCESSING"], "FAILED", `Reconciliado: no se publicó (${r.error})`);
  else { await setPublicationStatus(d.pool, job.id, ["PROCESSING"], "UNKNOWN", r.error); d.log.info({ ...ctx, error: r.error }, "reconcile: sigue sin poder saberse"); }
}
