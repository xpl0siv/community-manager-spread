import { rm } from "node:fs/promises";
import { UnrecoverableError } from "bullmq";
import type { Pool } from "pg";
import { AiError, ensureDataScenes, literalScript, type analyzeArticle, type fixScriptWithOllama } from "@cms/ai";
import { reviewScript } from "./script-review.js";
import { fetchSeries, type Instrument, type SeriesFull } from "@cms/market";
import {
  contrastArticle,
  scriptProblems,
  verifiedDatesOfDossier,
  verifiedTextOf,
  verifiedTextOfDossier,
  type Check
} from "@cms/dossier";
import type { fetchIllustrations } from "@cms/media-search";
import type { Config } from "@cms/config";
import { DossierData, EditorialAnalysis, type Platform } from "@cms/contracts";
import {
  claimArticle,
  claimPublication,
  loadAccountCredentials,
  withAccountLock,
  completePublication,
  getArticle,
  resolveArticleContext,
  getRenderInput,
  getSetting,
  decideReview,
  getArticleVisuals,
  setSetting,
  loadPublicationJob,
  saveAnalysis,
  setArticleStatus,
  setPublicationStatus,
  updateAccountCredentials,
  publicationsDueForMetrics,
  saveMetrics,
  type VisualRecord
} from "@cms/database";
import type { Publisher, PublishResult } from "@cms/publisher-core";
import {
  type depthAvailable,
  type estimateDepth,
  hyperframesReady,
  type renderNative,
  type lintProject,
  type probeMedia,
  type renderProject,
  parseTutorial
} from "@cms/renderer";
import { decrypt, encrypt } from "@cms/secrets";
import { assertUuid, resolveInside } from "@cms/storage";
import { type SynthesizeOptions, type SynthesizeResult } from "@cms/tts";
import { Gate } from "./phases.js";

export interface Logger {
  info(o: object, m?: string): void;
  warn(o: object, m?: string): void;
  error(o: object, m?: string): void;
}

export interface Deps {
  pool: Pool;
  config: Config;
  log: Logger;
  encryptionKey: Buffer | null;
  /** Solo tests: sustituyen la estimación de profundidad (por defecto, Depth Anything V2 Small en CPU). */
  depth?: { available: typeof depthAvailable; estimate: typeof estimateDepth };
  analyze: typeof analyzeArticle;
  /** Reescribe un guion según una lista de avisos (Ollama local). Opcional: sin él la revisión solo omite lo no contrastable. */
  fixScript?: typeof fixScriptWithOllama;
  tts: (
    o: SynthesizeOptions & { onProgress?: (done: number, total: number) => void; voices?: string[] }
  ) => Promise<SynthesizeResult & { parts?: number }>;
  render: typeof renderProject;
  probe: typeof probeMedia;
  fetchImages: typeof fetchIllustrations;
  lint: typeof lintProject;
  renderNative?: typeof renderNative;
  nativeAvailable?: () => boolean;
  /** Solo tests: sustituye `fetch` en la descarga de series de mercado. */
  marketFetch?: typeof fetch;
  /** Series de precios del día del render para el formato de bolsa (por defecto, Binance/Twelve Data con caché). Solo tests la sustituyen. */
  dossierSeries?: (i: Instrument, days: number) => Promise<SeriesFull>;
  /** Descarga un fondo elegido a mano en el panel (con las protecciones SSRF). */
  downloadImage?: typeof downloadImage;
  /** Busca y descarga un sticker de GIPHY (opcional). Devuelve el archivo local y su ficha de licencia. */
  fetchGif?: (o: {
    category: string;
    urgency: number;
    seed: string;
    dir: string;
  }) => Promise<{ path: string; width: number; height: number; record: VisualRecord } | undefined>;
  /** Busca, descarga y convierte a GIF un clip ilustrativo (opcional). */
  fetchClip?: (o: {
    /** Consulta de un concepto del catálogo cerrado (en inglés); sin ella, la de la categoría. */
    query?: string;
    category: string;
    seed: string;
    dir: string;
  }) => Promise<{ path: string; width: number; height: number; credit: string; record: VisualRecord } | undefined>;
  publisherFor(
    platform: Platform,
    config: Record<string, unknown>,
    credentials: Record<string, string>,
    onRotate?: (patch: Record<string, string>) => Promise<void>
  ): Publisher | undefined;
  /** Sube el vídeo y devuelve una URL pública temporal (solo si hay S3/R2 configurado). */
  uploadPublic?(file: string, key: string): Promise<{ url: string; remove: () => Promise<void> }>;
  /** Borra un objeto temporal del almacén público (vídeo de un UNKNOWN ya resuelto). */
  removePublic?(key: string): Promise<void>;
}

import { msg } from "./render/shared.js";
import { launchTasks, prepareScope, settle } from "./render/launch.js";
import { prepareArt } from "./render/tasks/art.js";
import { finishRender } from "./render/complete.js";
import { sourceLabel } from "./render/plan-input.js";
import type { downloadImage } from "@cms/media-search";

export async function editorialHandler(d: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  if (!(await claimArticle(d.pool, id, ["RECEIVED", "ANALYZING"], "ANALYZING"))) {
    d.log.info({ id }, "editorial: omitido (ya procesado)");
    return;
  }
  const article = (await getArticle(d.pool, id))!;
  try {
    // contexto predeterminado de la cuenta marcada (p. ej. «porquecae»): instrucción fija y duración objetivo para el guion
    const ctx = await resolveArticleContext(d.pool, id).catch(() => undefined);
    // qué contexto se aplicó (para mostrarlo en el editor del vídeo: no cambia si luego se marca otra cuenta como predeterminada)
    await (
      ctx
        ? setSetting(d.pool, `context_used:${id}`, {
            label: ctx.label,
            seconds: ctx.seconds,
            origin: ctx.origin,
            accountId: ctx.accountId
          })
        : d.pool.query("DELETE FROM system_settings WHERE key=$1", [`context_used:${id}`])
    ).catch(() => undefined);
    // CONTRASTE: si la noticia nombra valores o índices se comprueban sus cifras con series reales ANTES de escribir el guion; el modelo recibe
    // las correcciones y los datos propios y reescribe con ellos (una cifra de prensa no es verdad por salir en prensa)
    let forAi = article;
    let contrasted: { checks: Check[]; own: string[]; aliases: string[] } | undefined;
    if (
      d.config.MARKET_DATA &&
      !parseTutorial(article.content) && // tutorial de conceptos (tema libre): sin contraste, no hay noticia que comprobar
      !literalScript(article.content) && // guion literal: se locuta tal cual lo escribió la persona (nada lo reescribe)
      !article.content.includes("CONTRASTE DE DATOS") && // ya lo trae (dossier o texto base del formato de bolsa)
      !(await getSetting<unknown>(d.pool, `dossier:${id}`).catch(() => undefined))
    ) {
      const c = await contrastArticle(
        { title: article.title, content: article.content, url: article.url },
        {
          series: (i, days) =>
            fetchSeries(i, days, {
              twelveDataKey: d.config.TWELVEDATA_API_KEY || undefined,
              cacheDir: resolveInside(d.config.DATA_ROOT, "market"),
              cacheMinutes: 60,
              fetch: d.marketFetch
            })
        }
      );
      if (c.block) {
        contrasted = { checks: c.checks, own: c.own, aliases: c.aliases };
        forAi = { ...article, content: `${c.block}\n\nNOTICIA ORIGINAL:\n${article.content}` };
        await setSetting(d.pool, `contrast:${id}`, {
          at: new Date().toISOString(),
          checks: c.checks,
          block: c.block
        }).catch(() => undefined);
        d.log.info(
          { id, wrong: c.checks.filter((x) => x.verdict === "wrong").length },
          "contraste: datos añadidos al prompt"
        );
      }
    }
    const { analysis, droppedFacts } = await d.analyze(forAi, {
      channelContext: ctx ? { text: ctx.text, seconds: ctx.seconds } : undefined,
      baseUrl: d.config.OLLAMA_BASE_URL,
      model: d.config.OLLAMA_MODEL,
      numCtx: d.config.OLLAMA_NUM_CTX,
      allowRemote: d.config.ALLOW_REMOTE_OLLAMA,
      mode: d.config.AI_MODE,
      targetLanguage: d.config.CONTENT_LANGUAGE
    });
    // formato de bolsa: el dossier verificado (creado desde un tema) se adjunta al análisis; el modelo solo escribió el guion
    const ds = DossierData.safeParse(await getSetting<unknown>(d.pool, `dossier:${id}`).catch(() => undefined));
    if (ds.success) {
      analysis.dossier = ds.data;
      // un dossier es SIEMPRE de mercado: el modelo clasificaba «Roblox vs GTA 6» como deportes (insignia y datos equivocados)
      analysis.category = "economy";
    }
    // casillas de la creación: «sin imágenes de fondo» (marcada por defecto en el panel) y «parallax»; el editor puede cambiarlas después
    const vis = await getArticleVisuals(d.pool, id).catch(() => undefined);
    if (vis && analysis.imagesMode === undefined) {
      if (!vis.images) analysis.imagesMode = "none";
      analysis.parallax = vis.parallax;
    }
    // REVISIÓN: el guion vuelve al modelo con lo que no cuadra (cifras/fechas fuera del informe, frases sin respaldo); lo que siga sin poder
    // contrastarse se omite y se sigue. Nunca bloquea: sin modelo o si falla, solo se omite.
    const prune = ds.success
      ? {
          verifiedText: verifiedTextOfDossier(ds.data),
          refuted: ds.data.checks.filter((c) => c.verdict === "wrong").map((c) => c.said),
          aliases: [
            ...ds.data.tickers.flatMap((t) => [t.ticker, t.name]),
            ...(ds.data.comparison ? [ds.data.comparison.ticker, ds.data.comparison.name] : [])
          ],
          anyFigure: true, // un guion de dossier es todo de mercado: cualquier cifra tiene que figurar en el informe
          allowedDates: verifiedDatesOfDossier(ds.data),
          year: Number(ds.data.asOf.slice(0, 4))
        }
      : contrasted
        ? {
            verifiedText: verifiedTextOf(contrasted.checks, contrasted.own),
            refuted: contrasted.checks.filter((c) => c.verdict === "wrong").map((c) => c.said),
            aliases: contrasted.aliases
          }
        : undefined;
    const fix = d.fixScript;
    const secs = ctx?.seconds;
    const literal = !!literalScript(article.content);
    const rev = literal
      ? { rounds: 0, rewritten: false, omitted: [] as string[] }
      : await reviewScript(analysis, {
          source: forAi,
          prune,
          problems: prune ? (sc) => scriptProblems(sc, prune) : undefined,
          rewrite:
            fix && d.config.OLLAMA_MODEL
              ? async (sc, warnings) =>
                  (
                    await fix(forAi, sc, warnings, {
                      baseUrl: d.config.OLLAMA_BASE_URL,
                      model: d.config.OLLAMA_MODEL,
                      numCtx: d.config.OLLAMA_NUM_CTX,
                      allowRemote: d.config.ALLOW_REMOTE_OLLAMA,
                      targetLanguage: d.config.CONTENT_LANGUAGE,
                      hint: `Usa SOLO las cifras y fechas del informe (bloques de datos verificados y contraste); si una frase señalada no se puede respaldar, quítala. No añadas datos nuevos.${secs ? ` Duración objetivo ≈ ${Math.round(secs)} s.` : ""}`
                    })
                  ).script
              : undefined,
          log: (m) => d.log.warn({ id }, m)
        }).catch((e) => {
          d.log.warn({ id }, `revisión del guion omitida (${msg(e)})`);
          return { rounds: 0, rewritten: false, omitted: [] as string[] };
        });
    if (rev.rewritten || rev.omitted.length)
      d.log.info(
        { id, rounds: rev.rounds, omitted: rev.omitted.length },
        "guion revisado: corregido por el modelo y/o frases omitidas"
      );
    let next = await saveAnalysis(d.pool, article, d.config.OLLAMA_MODEL, analysis, d.config.EDITORIAL_MODE);
    // vídeo automático (n8n/Telegram): el guion ya lo aprobó quien lo mandó; la aprobación humana es la del VÍDEO
    if (
      next === "AWAITING_REVIEW" &&
      (await getSetting<boolean>(d.pool, `auto_approve_script:${id}`).catch(() => false))
    )
      if (await decideReview(d.pool, id, "approve", "n8n")) next = "APPROVED";
    d.log.info(
      { id, correlationId: article.correlation_id, next, droppedFacts, flagged: analysis.needsHumanReview },
      "editorial: análisis guardado"
    );
  } catch (e) {
    if (e instanceof AiError && !e.retryable) {
      await setArticleStatus(d.pool, id, "FAILED", msg(e));
      throw new UnrecoverableError(msg(e));
    }
    await setArticleStatus(d.pool, id, "RECEIVED", msg(e));
    throw e;
  }
}

export { sourceLabel };

/** Semáforo del render (CPU): una sola generación de vídeo a la vez por proceso; la voz y los recursos de las demás se preparan mientras tanto. */
export const renderGate = new Gate();

/** Motor elegido para ESTE vídeo (Telegram/API: nativo o HyperFrames); sin elección, el del sistema. HyperFrames sin Chrome en la imagen → nativo. */
async function withChosenEngine(d0: Deps, id: string): Promise<Deps> {
  const pick = (await getSetting<{ engine?: string }>(d0.pool, `engine:${id}`).catch(() => undefined))?.engine;
  let want: "native" | "hyperframes" | undefined = pick === "native" || pick === "hyperframes" ? pick : undefined;
  if (want === "hyperframes" && !hyperframesReady()) {
    d0.log.warn({ id }, "motor HyperFrames pedido pero la imagen no trae Chrome (HYPERFRAMES=true): se usa el nativo");
    want = "native";
  }
  return want ? { ...d0, config: { ...d0.config, RENDER_ENGINE: want } } : d0;
}

/**
 * Orquesta el render de un artículo: voz, fotos, datos… se preparan a la vez (`render/launch.ts`), después se genera el vídeo con el
 * motor elegido (`render/engine.ts`) y se valida y guarda (`render/finish.ts`). Si algo falla el artículo vuelve a APPROVED.
 */
export async function renderHandler(d0: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  const d = await withChosenEngine(d0, id);
  if (!(await claimArticle(d.pool, id, ["APPROVED", "RENDERING"], "RENDERING"))) {
    d.log.info({ id }, "render: omitido (ya procesado)");
    return;
  }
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
    // HyperFrames con escenas RECREADAS por el LLM: el modelo dibuja cada escena mientras se prepara la voz (arranca el primero)
    const sceneList = ensureDataScenes(a?.scenes ?? [], a?.dataPoints ?? [], input.script);
    const artTask = prepareArt({ id, a, input, sceneList, config: d.config, log: d.log });
    const scope = await prepareScope(d, id, input, a, { projectDir, imageDir });
    const tasks = launchTasks(d, scope);
    const [tts, vis, overlay, stk, clp, scenes, dossier] = await settle(
      tasks.ttsTask,
      tasks.visualsTask,
      tasks.overlayTask,
      tasks.stickerTask,
      tasks.clipTask,
      tasks.dataTask,
      tasks.dossierTask
    );
    const realExample = await tasks.exampleTask;
    const { art, ms: artMs } = await artTask;
    await finishRender(d, scope, renderGate, {
      article,
      startedAt: t0,
      sceneList,
      art,
      artMs,
      realExample,
      overlay,
      dossier,
      scenes,
      tts,
      vis,
      stk,
      clp,
      openerTask: tasks.openerTask
    });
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
  if (!job) {
    d.log.warn({ id }, "publish: trabajo inexistente");
    return;
  }
  const ctx = { jobId: id, correlationId: job.correlation_id, platform: job.platform };
  if (data.reconcile) {
    await reconcileHandler(d, job, ctx);
    return;
  }
  if (job.status === "PENDING" && !job.account_enabled) {
    await setPublicationStatus(d.pool, id, ["PENDING"], "CANCELLED", "Cuenta desactivada");
    d.log.warn(ctx, "publish: cuenta desactivada, trabajo cancelado");
    return;
  }
  if (job.status === "PUBLISHED" || job.status === "CANCELLED" || job.status === "FAILED") return;
  if (job.status === "PROCESSING") {
    // Redelivery tras caída: pudo publicarse. Nunca reintentar a ciegas.
    await setPublicationStatus(
      d.pool,
      id,
      ["PROCESSING"],
      "UNKNOWN",
      "Interrumpido durante la publicación; reconciliar manualmente"
    );
    d.log.warn(ctx, "publish: estado desconocido, requiere reconciliación manual");
    return;
  }
  if (job.status === "UNKNOWN") {
    d.log.warn(ctx, "publish: UNKNOWN, resolver con POST /v1/publications/:id/reconcile o /resolve");
    return;
  }
  // un candado por cuenta: dos publicaciones a la vez en la misma cuenta renovarían el mismo refresh token de un solo uso
  await withAccountLock(d.pool, job.account_id, async () => {
    if (!(await claimPublication(d.pool, id))) return;
    // el publicador se construye ANTES de la zona «ambigua»: si falla (sin clave de cifrado, credenciales ilegibles…) no se ha enviado nada a
    // la plataforma, así que es un FAILED reintentable y no un UNKNOWN que exigiría reconciliar a mano
    let publisher: Awaited<ReturnType<typeof buildPublisher>>;
    try {
      publisher = await buildPublisher(d, job);
    } catch (e) {
      await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", `No se pudo preparar la publicación: ${msg(e)}`);
      d.log.warn(ctx, `publish: preparación fallida (${msg(e)})`);
      return;
    }
    let cleanup: (() => Promise<void>) | undefined;
    try {
      if (!publisher) {
        await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", `Plataforma no implementada: ${job.platform}`);
        return;
      }
      let publicUrl: string | undefined;
      if (publisher.needsPublicUrl) {
        if (!d.uploadPublic) {
          await setPublicationStatus(
            d.pool,
            id,
            ["PROCESSING"],
            "FAILED",
            `${job.platform} exige una URL pública del vídeo: configura S3_ENDPOINT, S3_BUCKET y las claves S3_*`
          );
          return;
        }
        try {
          const up = await d.uploadPublic(job.media_path, `cms/${id}.mp4`);
          publicUrl = up.url;
          cleanup = up.remove;
        } catch (e) {
          await setPublicationStatus(d.pool, id, ["PROCESSING"], "FAILED", msg(e));
          return;
        }
      }
      const r = await publisher.publish({
        videoPath: job.media_path,
        title: job.article_title,
        description: job.description,
        hashtags: job.hashtags,
        sourceUrl: job.source_url,
        idempotencyKey: job.idempotency_key,
        publicUrl,
        thumbnailPath: job.thumbnail_path ?? undefined,
        platformOptions: job.options ?? undefined
      });
      if (r.status === "PUBLISHED") {
        await completePublication(d.pool, id, r.remoteId, r.remoteUrl, job.correlation_id);
        d.log.info({ ...ctx, remoteId: r.remoteId }, "publish: publicado");
        if (r.note) d.log.warn({ ...ctx }, `publish: ${r.note}`);
      } else {
        await setPublicationStatus(
          d.pool,
          id,
          ["PROCESSING"],
          r.status,
          r.error,
          r.status === "UNKNOWN" ? r.hint : undefined
        );
        d.log.warn({ ...ctx, status: r.status, error: r.error }, "publish: no publicado");
      }
    } catch (e) {
      // Error inesperado tras reclamar el trabajo: el resultado remoto es ambiguo.
      await setPublicationStatus(d.pool, id, ["PROCESSING"], "UNKNOWN", msg(e));
      d.log.error({ ...ctx, error: msg(e) }, "publish: error inesperado, marcado UNKNOWN");
    } finally {
      // El vídeo temporal solo se borra si el resultado ya no depende de él (no UNKNOWN: Instagram aún podría estar descargándolo).
      const after = await loadPublicationJob(d.pool, id).catch(() => undefined);
      if (cleanup && after && after.status !== "UNKNOWN" && after.status !== "PROCESSING")
        await cleanup().catch(() => undefined);
    }
  });
}

async function buildPublisher(
  d: Deps,
  job: Pick<
    NonNullable<Awaited<ReturnType<typeof loadPublicationJob>>>,
    "credentials_encrypted" | "account_id" | "account_label" | "platform" | "config"
  >
): Promise<Publisher | undefined> {
  if (!d.encryptionKey) throw new Error("CREDENTIALS_ENCRYPTION_KEY no configurada");
  const key = d.encryptionKey;
  // se leen de nuevo: otro trabajo de la misma cuenta pudo rotar el refresh token mientras este esperaba el candado
  const current = (await loadAccountCredentials(d.pool, job.account_id)) ?? job.credentials_encrypted;
  const creds = JSON.parse(decrypt(key, current)) as Record<string, string>;
  const save = (patch: Record<string, string>) =>
    updateAccountCredentials(d.pool, job.account_id, (cur) => ({ ...cur, ...patch }), {
      decrypt: (b) => decrypt(key, b),
      encrypt: (s) => encrypt(key, s)
    });
  // El refresh token nuevo es de un solo uso y el anterior ya no sirve: si guardar falla, se reintenta y, si sigue fallando, se grita.
  const onRotate = async (patch: Record<string, string>) => {
    for (let i = 0; ; i++) {
      try {
        return await save(patch);
      } catch (e) {
        if (i >= 2) {
          d.log.error(
            { account: job.account_label },
            `CRÍTICO: no se pudo guardar el token rotado; hay que reautorizar la cuenta (${msg(e)})`
          );
          throw e;
        }
        await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
  };
  return d.publisherFor(job.platform, job.config, creds, onRotate);
}

/** Resuelve un UNKNOWN consultando a la plataforma con la pista guardada. Reclama el trabajo de forma atómica: dos reconciliaciones a la vez no pueden publicar dos veces. */
async function reconcileHandler(
  d: Deps,
  job: NonNullable<Awaited<ReturnType<typeof loadPublicationJob>>>,
  ctx: Record<string, unknown>
): Promise<void> {
  if (job.status !== "UNKNOWN") {
    d.log.info(ctx, "reconcile: el trabajo no está UNKNOWN");
    return;
  }
  if (!job.remote_hint) {
    d.log.warn(ctx, "reconcile: sin pista; resolver a mano");
    return;
  }
  if (!(await setPublicationStatus(d.pool, job.id, ["UNKNOWN"], "PROCESSING", "Reconciliando"))) {
    d.log.info(ctx, "reconcile: otro proceso ya lo está reconciliando");
    return;
  }
  let r: PublishResult = { status: "UNKNOWN", error: "Reconciliación interrumpida" };
  try {
    r = await withAccountLock(d.pool, job.account_id, async () => {
      const publisher = await buildPublisher(d, job);
      if (!publisher?.reconcile)
        return { status: "UNKNOWN", error: "La plataforma no admite reconciliación" } as PublishResult;
      return publisher.reconcile(job.remote_hint!);
    });
  } catch (e) {
    r = { status: "UNKNOWN", error: `Reconciliación fallida: ${msg(e)}` };
  }
  // resuelto (publicado o no): el vídeo temporal que se dejó en S3/R2 por si la plataforma aún lo descargaba ya no hace falta
  if ((r.status === "PUBLISHED" || r.status === "FAILED") && d.removePublic)
    await d
      .removePublic(`cms/${job.id}.mp4`)
      .catch((e) =>
        d.log.warn({ ...ctx, error: msg(e) }, "reconcile: no se pudo borrar el vídeo temporal del almacén")
      );
  if (r.status === "PUBLISHED") await completePublication(d.pool, job.id, r.remoteId, r.remoteUrl, job.correlation_id);
  else if (r.status === "FAILED")
    await setPublicationStatus(d.pool, job.id, ["PROCESSING"], "FAILED", `Reconciliado: no se publicó (${r.error})`);
  else {
    await setPublicationStatus(d.pool, job.id, ["PROCESSING"], "UNKNOWN", r.error);
    d.log.info({ ...ctx, error: r.error }, "reconcile: sigue sin poder saberse");
  }
}

/** Redes cuyo publicador sabe leer métricas de audiencia (ver getMetrics en cada adaptador). */
export const METRICS_PLATFORMS = ["youtube", "facebook", "instagram", "tiktok"];

/**
 * Recoge las métricas de audiencia de las publicaciones recientes (una foto por publicación cada `minGapHours`). Un candado de Postgres
 * evita que dos workers lo hagan a la vez. Un fallo de una red se guarda como error de esa publicación y no para a las demás.
 */
export async function collectMetrics(
  d: Deps,
  o: { maxAgeDays?: number; minGapHours?: number; limit?: number } = {}
): Promise<{ measured: number; failed: number; skipped: boolean }> {
  const lock = await d.pool.connect();
  try {
    const got = (await lock.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(7310001) AS ok")).rows[0]?.ok;
    if (!got) return { measured: 0, failed: 0, skipped: true };
    try {
      const rows = await publicationsDueForMetrics(d.pool, { platforms: METRICS_PLATFORMS, ...o });
      let measured = 0,
        failed = 0;
      for (const row of rows) {
        try {
          const m = await withAccountLock(
            d.pool,
            row.account_id,
            async () => {
              const pub = await buildPublisher(d, row);
              return pub?.getMetrics ? pub.getMetrics(row.remote_id, new Date(row.published_at)) : undefined;
            },
            30_000
          );
          if (!m) continue;
          await saveMetrics(d.pool, row.publication_id, m);
          measured++;
        } catch (e) {
          failed++;
          await saveMetrics(d.pool, row.publication_id, { error: msg(e) }).catch(() => undefined);
          d.log.warn({ publication: row.publication_id, platform: row.platform }, `métricas: ${msg(e)}`);
        }
      }
      if (rows.length) d.log.info({ measured, failed }, "métricas de audiencia recogidas");
      return { measured, failed, skipped: false };
    } finally {
      await lock.query("SELECT pg_advisory_unlock(7310001)");
    }
  } finally {
    lock.release();
  }
}
