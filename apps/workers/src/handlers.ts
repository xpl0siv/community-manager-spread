import { access, copyFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { UnrecoverableError } from "bullmq";
import type { Pool } from "pg";
import {
  AiError,
  ensureDataScenes,
  literalScript,
  makeEmbedder,
  type analyzeArticle,
  type fixScriptWithOllama
} from "@cms/ai";
import { reviewScript } from "./script-review.js";
import { INSTRUMENTS, exampleInstruments, fetchOhlc, fetchSeries, type Instrument, type SeriesFull } from "@cms/market";
import {
  contrastArticle,
  refreshDossier,
  scriptProblems,
  verifiedDatesOfDossier,
  verifiedTextOf,
  verifiedTextOfDossier,
  type Dossier,
  type Check
} from "@cms/dossier";
import { splitSentences } from "@cms/icons";
import { creditLine, pickClipConcepts, GIPHY_CREDIT, type fetchIllustrations } from "@cms/media-search";
import type { Config } from "@cms/config";
import { DossierData, EditorialAnalysis, type Platform } from "@cms/contracts";
import {
  addReviewFlags,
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
  saveRender,
  setArticleStatus,
  setPublicationStatus,
  updateAccountCredentials,
  publicationsDueForMetrics,
  saveMetrics,
  type VisualRecord
} from "@cms/database";
import type { Publisher, PublishResult } from "@cms/publisher-core";
import {
  lintVideo,
  loadWatermark,
  buildCoverPlan,
  renderCover,
  COVER_SIZE,
  type CoverFormat,
  buildNativePlan,
  buildProject,
  depthAvailable,
  depthModelPath,
  estimateDepth,
  hyperframesReady,
  normalizeImage,
  normalizeOverlay,
  type BuildProjectInput,
  type BuildResult,
  type renderNative,
  TEMPLATE_VERSION,
  type lintProject,
  type probeMedia,
  type renderProject,
  parseTutorial,
  validateVideo,
  type VisualInput
} from "@cms/renderer";
import { resolveDataScenes } from "./data-scenes.js";
import { decrypt, encrypt } from "@cms/secrets";
import { assertUuid, resolveInside, sha256File } from "@cms/storage";
import { defaultVoice, pickVoice, type SynthesizeOptions, type SynthesizeResult } from "@cms/tts";
import { createTracker, Gate, recordAverage } from "./phases.js";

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
  downloadImage?: typeof import("@cms/media-search").downloadImage;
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

import { illustrateScenes } from "./illustrate.js";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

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
    if (ds.success) analysis.dossier = ds.data;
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

/** Semáforo del render (CPU): una sola generación de vídeo a la vez por proceso; la voz y los recursos de las demás se preparan mientras tanto. */
export const renderGate = new Gate();

export async function renderHandler(d0: Deps, data: { articleId: string }): Promise<void> {
  const id = assertUuid(data.articleId);
  // motor elegido para ESTE vídeo (Telegram/API: nativo o HyperFrames); sin elección, el del sistema. HyperFrames sin Chrome en la imagen → nativo.
  const pick = (await getSetting<{ engine?: string }>(d0.pool, `engine:${id}`).catch(() => undefined))?.engine;
  let want: "native" | "hyperframes" | undefined = pick === "native" || pick === "hyperframes" ? pick : undefined;
  if (want === "hyperframes" && !hyperframesReady()) {
    d0.log.warn({ id }, "motor HyperFrames pedido pero la imagen no trae Chrome (HYPERFRAMES=true): se usa el nativo");
    want = "native";
  }
  const d: Deps = want ? { ...d0, config: { ...d0.config, RENDER_ENGINE: want } } : d0;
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
    // HyperFrames con escenas RECREADAS por el LLM: el modelo dibuja cada escena (SVG saneado) mientras se prepara la voz; el nativo no lo usa
    const sceneList = ensureDataScenes(a?.scenes ?? [], a?.dataPoints ?? [], input.script);
    let artMs = 0;
    const artT0 = Date.now();
    const artTask: Promise<(string | undefined)[]> =
      d.config.RENDER_ENGINE === "hyperframes" && d.config.HYPERFRAMES_ART && sceneList.length
        ? illustrateScenes({
            baseUrl: d.config.OLLAMA_BASE_URL,
            model: d.config.OLLAMA_MODEL,
            api: d.config.LLM_API,
            title: input.title,
            script: input.script,
            scenes: sceneList,
            mood: a?.direction?.mood,
            max: d.config.HYPERFRAMES_ART_MAX,
            embed: makeEmbedder({
              baseUrl: d.config.EMBED_URL,
              model: d.config.EMBED_MODEL,
              api: d.config.EMBED_API,
              cpu: d.config.EMBED_CPU
            }),
            log: (m) => d.log.warn({ id }, m)
          }).catch((e) => {
            d.log.warn({ id }, `ilustrador no disponible (${msg(e)}); escenas con plantilla`);
            return [];
          })
        : Promise.resolve([]);
    void artTask.then(() => (artMs = Date.now() - artT0));
    // las «dos cargas» del panel: la voz y el vídeo, con su estado y su duración
    const track = createTracker(d.pool, id);
    // se renderiza a archivos TEMPORALES y solo se sustituyen los definitivos cuando el vídeo nuevo pasa la validación: si un regenerado
    // falla a mitad, el vídeo ya revisado (y su registro con su sha256) sigue intacto
    const audioFinal = resolveInside(root, "audio", `${id}.mp3`);
    const videoFinal = resolveInside(root, "renders", `${id}.mp4`);
    const audio = resolveInside(root, "audio", `${id}.tmp.mp3`);
    const video = resolveInside(root, "renders", `${id}.tmp.mp4`);
    await mkdir(path.dirname(audio), { recursive: true });
    await mkdir(path.dirname(video), { recursive: true });
    // Formato de bolsa: solo con el motor nativo. Las fotos y las escenas de datos genéricas no se usan (el dossier ya trae sus datos).
    const dossierWanted = !!a?.dossier && d.config.RENDER_ENGINE !== "hyperframes" && !!d.nativeAvailable?.();
    if (a?.dossier && !dossierWanted)
      d.log.warn({ id }, "formato de bolsa omitido: requiere el motor de render nativo (cms-render)");
    // Tutorial de conceptos de bolsa (tema libre): las escenas son ilustraciones del registro; sin fotos de fondo, sin sticker y sin datos de mercado ni de otro tipo
    const tutorial = parseTutorial(input.content ?? "");
    // Limpieza previa (una sola vez, ANTES de lanzar las tareas en paralelo: comparten la carpeta de imágenes)
    await rm(projectDir, { recursive: true, force: true });
    await rm(imageDir, { recursive: true, force: true });
    await mkdir(imageDir, { recursive: true });

    // Voz, fotos (con su profundidad), logotipo, sticker y datos reales NO dependen unos de otros y casi todo es red o CPU independiente:
    // se lanzan a la vez y el render espera al más lento en vez de sumar todos (cuello de botella de latencia).
    const ttsTask = (async () => {
      // La voz elegida en la revisión del guion (elvira/alvaro) tiene prioridad; si no, la de configuración o el idioma
      const VOICE_ALIAS: Record<string, string> = { elvira: "es-ES-ElviraNeural", alvaro: "es-ES-AlvaroNeural" };
      const duo = input.voice === "duo"; // Álvaro y Elvira se intercalan frase a frase
      const usedVoice = pickVoice(
        input.language,
        (input.voice && !duo ? VOICE_ALIAS[input.voice] : "") || (duo ? VOICE_ALIAS.alvaro! : d.config.TTS_VOICE)
      );
      void track.set("voice", { state: "running" });
      // si la voz falla, la fase queda en «error» (el panel no se queda en «Sintetizando» hasta el reintento)
      const {
        cues,
        source: ttsSource,
        parts
      } = await d
        .tts({
          onProgress: (done, total) => void track.set("voice", { state: "running", done, total }),
          text: input.script,
          outPath: audio,
          voice: usedVoice,
          ...(duo ? { voices: [VOICE_ALIAS.alvaro!, VOICE_ALIAS.elvira!] } : {}),
          rate: d.config.TTS_RATE,
          pitch: d.config.TTS_PITCH,
          fallbackVoice: defaultVoice(input.language),
          command: d.config.TTS_COMMAND,
          wordTimings: d.config.TTS_WORDS,
          python: d.config.TTS_PYTHON || undefined
        })
        .catch(async (e: unknown) => {
          await track.finish("voice", "error").catch(() => undefined);
          throw e;
        });
      // el dúo solo existe si el guion se partió en ≥ 2 trozos; si se cayó a una sola petición (fallo de una parte, sin ffmpeg…) sale todo con Álvaro
      if (duo && parts === 1)
        d.log.warn(
          { id, duoFallback: true },
          "voz dúo: se sintetizó en una sola parte; el vídeo sale con una sola voz (Álvaro)"
        );
      const audioInfo = await d.probe(audio, d.config.FFPROBE_PATH);
      void track.finish("voice").then((ms) => recordAverage(d.pool, "voice", ms));
      return { cues, ttsSource, audioInfo, voice: usedVoice };
    })();

    // Imágenes libres: opcionales. Cualquier fallo (red, licencia, formato) se ignora y se usa el fondo animado.
    const visuals: VisualInput[] = [];
    const records: VisualRecord[] = [];
    const visualsTask = (async () => {
      // Fondos de la edición manual (se guardan una copia en renders/<id>-bgN.jpg para la vista previa del panel)
      const bgDir = path.dirname(video);
      for (let n = 0; n < 3; n++) await rm(path.join(bgDir, `${id}-bg${n}.jpg`), { force: true });
      const imgMode = a?.imagesMode ?? "auto";
      if (
        d.config.IMAGES_ENABLED &&
        !dossierWanted &&
        !tutorial &&
        imgMode !== "none" &&
        ((imgMode === "pinned" && a?.pinnedImages?.length) || a?.imageQueries.length)
      ) {
        let found: Awaited<ReturnType<typeof d.fetchImages>> = [];
        if (imgMode === "pinned" && a?.pinnedImages?.length && d.downloadImage) {
          for (const p of a.pinnedImages) {
            try {
              if (p.file) {
                // imagen propia subida desde el panel: se lee del disco (nombre validado por el esquema; nunca una ruta)
                const data = await readFile(resolveInside(root, "uploads", id, p.file));
                found.push({
                  query: "imagen propia",
                  candidate: {
                    url: `upload://${p.file}`,
                    license: "propia",
                    creator: "Imagen propia",
                    provider: "own"
                  },
                  data,
                  contentType: "image/*"
                });
              } else if (p.url) {
                const dl = await d.downloadImage(p.url);
                found.push({
                  query: "elegida a mano",
                  candidate: {
                    url: p.url,
                    license: p.license,
                    licenseVersion: p.licenseVersion,
                    creator: p.creator,
                    title: p.title,
                    landingUrl: p.landingUrl,
                    provider: p.provider
                  },
                  data: dl.data,
                  contentType: dl.contentType
                });
              }
            } catch (e) {
              d.log.warn({ id }, `fondo elegido no disponible (${msg(e)})`);
            }
          }
        }
        if (!found.length) {
          found = await d
            .fetchImages(a?.imageQueries ?? [], {
              licenses: d.config.IMAGE_LICENSES,
              seed: id,
              pixabay:
                d.config.PIXABAY_ENABLED && d.config.PIXABAY_API_KEY
                  ? { apiKey: d.config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") }
                  : undefined,
              onWarn: (m) => d.log.warn({ id }, `imágenes: ${m}`)
            })
            .catch((e) => {
              d.log.warn({ id }, `imágenes: búsqueda omitida (${msg(e)})`);
              return [];
            });
        }
        for (const ill of found) {
          if (visuals.length >= 3) break;
          // el índice es el de las fotos VÁLIDAS: bg{k} del panel ↔ visuals[k] ↔ records[k] (una foto que falla no desalinea la licencia)
          const k = visuals.length;
          const out = path.join(imageDir, `img${k}.jpg`);
          try {
            await normalizeImage(ill.data, out, { ffmpeg: d.config.FFMPEG_PATH, ffprobe: d.config.FFPROBE_PATH });
            visuals.push({ path: out, credit: creditLine(ill.candidate) });
            await copyFile(out, path.join(bgDir, `${id}-bg${k}.jpg`)).catch(() => undefined);
            records.push({
              query: ill.query,
              provider: ill.candidate.provider,
              sourceUrl: ill.candidate.url,
              landingUrl: ill.candidate.landingUrl,
              license: ill.candidate.license,
              licenseVersion: ill.candidate.licenseVersion,
              creator: ill.candidate.creator
            });
          } catch (e) {
            d.log.warn({ id }, `imágenes: descartada (${msg(e)})`);
          }
        }
      }

      // «Parallax»: mapa de profundidad de cada foto (CPU, ≈ 0,6 s por foto). Solo el motor nativo lo dibuja; si falta el modelo o la librería,
      // o una foto falla, esa foto va plana y se avisa (nunca se rompe el vídeo).
      if ((a?.parallax ?? d.config.PARALLAX_DEFAULT) && visuals.length) {
        if (d.config.RENDER_ENGINE === "hyperframes" || !d.nativeAvailable?.())
          d.log.warn({ id }, "parallax omitido: requiere el motor de render nativo (cms-render)");
        else {
          const model = depthModelPath(d.config);
          const dep = d.depth ?? { available: depthAvailable, estimate: estimateDepth };
          const ok = await dep.available(model);
          if (!ok.ok) d.log.warn({ id }, `parallax omitido: ${ok.reason}`);
          else
            for (const v of visuals) {
              const out = `${v.path}.depth.png`;
              try {
                await dep.estimate(v.path, out, { model, ffmpeg: d.config.FFMPEG_PATH });
                v.depthPath = out;
              } catch (e) {
                d.log.warn({ id }, `parallax: profundidad no disponible para una foto (${msg(e)})`);
              }
            }
        }
      }
    })();

    let overlay: BuildProjectInput["overlay"];
    // Apertura épica (motor nativo): la portada ELEGIDA en el panel si la hay (al regenerar); si no, una portada «bold» con el título y la primera
    // foto, RASTERIZADA UNA VEZ (≈ 0,4 s, en paralelo con la voz) en vez de componerla en cada fotograma (medido: +1,1 s → +0,35 s de render en
    // un vídeo de 20 s). Si la rasterización falla, se compone en el plan; cualquier otro fallo: apertura de siempre.
    const openerTask = (async (): Promise<BuildProjectInput["opener"]> => {
      if (!d.config.RENDER_OPENER || !d.config.VIRAL_HOOK || d.config.RENDER_ENGINE === "hyperframes") return undefined;
      try {
        const dir = path.dirname(video);
        const thumb = path.join(dir, `${id}-thumb.jpg`);
        if (
          await access(thumb).then(
            () => true,
            () => false
          )
        ) {
          const meta = await readFile(path.join(dir, `${id}-thumb.json`), "utf8")
            .then((s) => JSON.parse(s) as { format?: CoverFormat })
            .catch(() => undefined);
          const sz = COVER_SIZE[meta?.format === "tall" ? "tall" : "wide"];
          return { image: { path: thumb, width: sz.w, height: sz.h } };
        }
        await visualsTask.catch(() => undefined); // la foto de fondo de la portada (si la hay)
        const cover = {
          variant: "bold" as const,
          format: "tall" as const,
          title: input.title,
          category: a?.category,
          language: input.language,
          bgPath: visuals[0]?.path
        };
        if (d.nativeAvailable?.())
          try {
            const f = await renderCover(cover, { dir: projectDir, basename: "opener", ffmpeg: d.config.FFMPEG_PATH });
            return { image: { path: f, width: COVER_SIZE.tall.w, height: COVER_SIZE.tall.h } };
          } catch (e) {
            d.log.warn({ id }, `apertura: portada no rasterizada, se compone en el plan (${msg(e)})`);
          }
        return { plan: buildCoverPlan(cover).root };
      } catch (e) {
        d.log.warn({ id }, `apertura con miniatura omitida (${msg(e)})`);
        return undefined;
      }
    })();
    const overlayTask = (async () => {
      // Imagen propia superpuesta (logotipo/marca): solo el motor nativo la dibuja
      if (a?.overlay) {
        if (d.config.RENDER_ENGINE === "hyperframes" || !d.nativeAvailable?.())
          d.log.warn({ id }, "imagen superpuesta omitida: requiere el motor de render nativo (cms-render)");
        else {
          try {
            await mkdir(imageDir, { recursive: true });
            const out = path.join(imageDir, "overlay.png");
            const dim = await normalizeOverlay(
              await readFile(resolveInside(root, "uploads", id, a.overlay.file)),
              out,
              {
                ffmpeg: d.config.FFMPEG_PATH,
                ffprobe: d.config.FFPROBE_PATH
              }
            );
            overlay = {
              path: out,
              width: dim.width,
              height: dim.height,
              position: a.overlay.position,
              size: a.overlay.size,
              opacity: a.overlay.opacity
            };
          } catch (e) {
            d.log.warn({ id }, `imagen superpuesta omitida (${msg(e)})`);
          }
        }
      }
    })();

    let sticker: BuildProjectInput["sticker"];
    let stickerRecord: VisualRecord | undefined;
    const stickerTask = (async () => {
      // GIPHY: opcional, solo con motor nativo; cualquier fallo se ignora (el vídeo sale igual, sin sticker)
      if (
        !tutorial &&
        d.config.GIPHY_ENABLED &&
        d.fetchGif &&
        d.config.RENDER_ENGINE !== "hyperframes" &&
        d.nativeAvailable?.()
      ) {
        const g = await d
          .fetchGif({ category: a?.category ?? "other", urgency: a?.urgency ?? 0, seed: id, dir: imageDir })
          .catch((e) => {
            d.log.warn({ id }, `giphy: omitido (${msg(e)})`);
            return undefined;
          });
        if (g) {
          sticker = { path: g.path, width: g.width, height: g.height, credit: GIPHY_CREDIT };
          stickerRecord = g.record;
        }
      }
    })();

    let clips: BuildProjectInput["clips"];
    const clipRecords: VisualRecord[] = [];
    const clipTask = (async () => {
      // clips de vídeo: opcional, solo motor nativo; hasta 4 distintos (biblioteca primero, luego stock). Cualquier fallo se ignora:
      // el vídeo sale con los iconos de siempre. Con vídeo se cubre más tiempo con menos iconos.
      if (
        !tutorial &&
        d.config.CLIPS_ENABLED &&
        d.fetchClip &&
        d.config.RENDER_ENGINE !== "hyperframes" &&
        d.nativeAvailable?.()
      ) {
        const got: NonNullable<BuildProjectInput["clips"]> = [];
        // conceptos visuales del catálogo cerrado que el guion dice, de categorías distintas y en orden: cada clip se ancla a su frase
        const wanted = pickClipConcepts(splitSentences(input.script), 4);
        for (let k = 0; k < Math.max(3, wanted.length); k++) {
          const w = wanted[k];
          const g = await d
            .fetchClip({ category: a?.category ?? "other", seed: `${id}:${k}`, dir: imageDir, query: w?.query })
            .catch((e) => {
              d.log.warn({ id }, `clips: omitido (${msg(e)})`);
              return undefined;
            });
          if (!g || got.some((x) => x.path === g.path)) continue;
          got.push({
            path: g.path,
            width: g.width,
            height: g.height,
            credit: g.credit,
            ...(w ? { concept: w.name, terms: w.terms } : {})
          });
          clipRecords.push(g.record);
        }
        if (got.length) clips = got;
      }
    })();

    // Tutorial con «ejemplo real»: velas diarias de verdad del valor elegido (solo motor nativo). Si no llegan, se ilustra como siempre y se avisa.
    const exampleTask = (async (): Promise<BuildProjectInput["realExample"]> => {
      const ins = tutorial?.example ? exampleInstruments().find((x) => x.id === tutorial.example) : undefined;
      if (!ins) return undefined;
      try {
        const s = await fetchOhlc(ins, 120, { fetch: d.marketFetch, cacheDir: resolveInside(root, "market") });
        return {
          ticker: s.ticker,
          name: s.name,
          source: s.source,
          asOf: s.asOf,
          candles: s.candles.map(({ o, h, l, c, v }) => ({ o, h, l, c, v }))
        };
      } catch (e) {
        d.log.warn({ id }, `ejemplo real omitido (${msg(e)}): se usan velas de ilustración`);
        return undefined;
      }
    })();

    // Datos del día del render para el dossier: se recalculan precios, cambio desde el primer hecho, balance y veredicto con la serie de hoy
    let dossier: Dossier | undefined;
    const dossierTask = (async () => {
      if (!dossierWanted || !a?.dossier) return;
      const base = a.dossier as unknown as Dossier;
      const get =
        d.dossierSeries ??
        ((i: Instrument, days: number) =>
          fetchSeries(i, days, {
            twelveDataKey: d.config.TWELVEDATA_API_KEY || undefined,
            cacheDir: resolveInside(root, "market"),
            cacheMinutes: 60
          }));
      const fresh = new Map<string, SeriesFull>();
      await Promise.all(
        base.tickers.map(async (t) => {
          const ins: Instrument | undefined =
            INSTRUMENTS.find((x) => x.id === t.id) ??
            // valor hallado por búsqueda al crear el dossier: se reconstruye desde lo guardado (símbolo validado por el contrato)
            (t.symbol && t.provider
              ? {
                  id: t.id,
                  ticker: t.ticker,
                  name: t.name,
                  kind: "stock",
                  provider: t.provider,
                  symbol: t.symbol,
                  currency: t.currency,
                  aliases: [],
                  mark: { glyph: t.ticker }
                }
              : undefined);
          if (!ins) return;
          try {
            fresh.set(t.id, await get(ins, 400));
          } catch (e) {
            d.log.warn({ id }, `bolsa: se usan los precios guardados de ${t.ticker} (${msg(e)})`);
          }
        })
      );
      dossier = refreshDossier(base, fresh);
    })();
    const dataTask = (async () => {
      if (tutorial) return { reasons: [], notes: [] } as Awaited<ReturnType<typeof resolveDataScenes>>;
      if (dossierWanted && a?.dossier) {
        const bad = a.dossier.tickers.flatMap((t) =>
          t.events.filter((e) => !e.verified).map((e) => `${t.ticker} ${e.date}: ${e.note ?? "hecho sin verificar"}`)
        );
        return {
          reasons: bad.map((x) => `Hecho de bolsa sin verificar (${x})`),
          notes: [
            `Formato de bolsa: ${a.dossier.tickers.map((t) => `${t.ticker} (${t.source})`).join(", ")}; datos al ${a.dossier.asOf} recalculados el día del render.`,
            ...a.dossier.warnings.slice(0, 3)
          ]
        } as Awaited<ReturnType<typeof resolveDataScenes>>;
      }
      // escena de datos reales (bolsa, marcador, indicador o terremoto): inferida de la noticia; si el texto la contradice se pide revisión
      return resolveDataScenes({
        config: d.config,
        log: d.log,
        id,
        root,
        imageDir,
        nativeReady: !!d.nativeAvailable?.(),
        fetch: d.marketFetch,
        category: a?.category,
        title: input.title,
        script: input.script,
        description: a?.description,
        place: a?.location?.name
      });
    })();
    const settle = async <T extends unknown[]>(...ps: { [K in keyof T]: Promise<T[K]> }): Promise<T> => {
      const r = await Promise.allSettled(ps);
      const bad = r.find((x) => x.status === "rejected");
      if (bad) throw (bad as PromiseRejectedResult).reason;
      return r.map((x) => (x as PromiseFulfilledResult<unknown>).value) as T;
    };
    const [tts, , , , , data] = await settle(
      ttsTask,
      visualsTask,
      overlayTask,
      stickerTask,
      clipTask,
      dataTask,
      dossierTask
    ).then((r) => r as unknown as [Awaited<typeof ttsTask>, void, void, void, void, Awaited<typeof dataTask>]);
    const { cues, ttsSource, audioInfo, voice } = tts;
    const realExample = await exampleTask;
    const {
      market,
      score,
      indicator,
      quake,
      map,
      local,
      person,
      rank,
      table,
      round,
      moves,
      crests,
      venue,
      recap,
      preview,
      fact,
      code
    } = data;
    const art = await artTask;
    const baseInput = (planned: boolean): Omit<BuildProjectInput, "projectDir"> => ({
      template: "news-vertical",
      title: input.title,
      script: input.script,
      audioPath: audio,
      audioDurationSec: audioInfo.durationSec,
      cues,
      language: input.language,
      category: a?.category,
      urgency: a?.urgency,
      location: a?.location?.name,
      dataPoints: a?.dataPoints.map((p) => ({ label: p.label, value: p.value, unit: p.unit, period: p.period })),
      sourceLabel: sourceLabel(input.url),
      images: visuals,
      sourceText: input.content ?? undefined,
      concepts: tutorial?.ids.length ? tutorial.ids : undefined,
      lesson: a?.lesson,
      tutorial: tutorial ? true : undefined,
      realExample,
      sticker,
      clips,
      overlay,
      progressBar: d.config.PROGRESS_BAR,
      grain: d.config.RENDER_GRAIN,
      camera: d.config.RENDER_CAMERA,
      transitions: d.config.RENDER_TRANSITIONS,
      dossier: dossier as BuildProjectInput["dossier"],
      brand: d.config.CHANNEL_BRAND || undefined,
      dataLine: dossier
        ? `Datos: ${[...new Set(dossier.tickers.map((t) => t.source))].join(" · ") || "mercado"} · No es asesoramiento financiero`
        : undefined,
      watermark: d.config.WATERMARK ? loadWatermark(d.config.WATERMARK_PATH || undefined) : undefined,
      market,
      score,
      indicator,
      quake,
      map,
      local,
      person,
      rank,
      table,
      round,
      moves,
      crests,
      venue,
      recap,
      preview,
      fact,
      code,
      viral: {
        hook: d.config.VIRAL_HOOK,
        punch: d.config.VIRAL_PUNCH,
        sfx: d.config.VIRAL_SFX,
        cta: d.config.VIRAL_CTA
      },
      // plan de escenas y dirección de arte de la IA (ya verificados); en el respaldo se infieren del guion.
      // ensureDataScenes garantiza que cada cifra dicha en el guion tenga su escena (vídeos viejos se arreglan al re-renderizar)
      scenes: planned ? sceneList.map((s, k) => (art[k] ? { ...s, art: art[k] } : s)) : undefined,
      direction: planned ? a?.direction : undefined
    });
    const build = (planned: boolean) => buildProject({ ...baseInput(planned), projectDir });
    /**
     * Apertura épica (motor nativo): la portada ELEGIDA en el panel si la hay (al regenerar); si no, una portada «bold» compuesta al vuelo
     * con el título y la primera foto (mismo plan IR que las portadas, sin rasterizar aparte). Cualquier fallo: apertura de siempre.
     */
    let proj: BuildResult | undefined;
    let engine: "native" | "hyperframes" = "hyperframes";
    let lint: Awaited<ReturnType<typeof lintProject>> | undefined;
    let lintFallback = false;
    // el dibujo y la codificación usan toda la CPU: de uno en uno (la voz y los recursos del siguiente vídeo ya se están preparando mientras)
    void track.set("video", { state: renderGate.busy ? "waiting" : "running" });
    const releaseGate = await renderGate.acquire();
    void track.set("video", { state: "running" });
    try {
      // motor nativo (Rust): mucho más rápido; en «auto» cualquier fallo cae a HyperFrames
      if (d.config.RENDER_ENGINE !== "hyperframes" && d.renderNative && d.nativeAvailable?.()) {
        try {
          const nb = buildNativePlan({ ...baseInput(true), opener: await openerTask, projectDir });
          // revisión del vídeo con la línea de tiempo real del plan (cualquier formato): avisos para la persona que lo revisa
          const vlint = lintVideo({ script: input.script, duration: audioInfo.durationSec, result: nb.result });
          await (
            vlint.length
              ? setSetting(d.pool, `visual_lint:${id}`, { at: new Date().toISOString(), warnings: vlint })
              : d.pool.query("DELETE FROM system_settings WHERE key=$1", [`visual_lint:${id}`])
          ).catch(() => undefined);
          if (vlint.length)
            d.log.warn({ id, n: vlint.length }, `revisión del vídeo: ${vlint.join(" | ").slice(0, 600)}`);
          await mkdir(projectDir, { recursive: true });
          await d.renderNative({
            plan: { ...nb.plan, fps: d.config.RENDER_FPS },
            output: video,
            planPath: path.join(projectDir, "plan.json"),
            ffmpeg: d.config.FFMPEG_PATH,
            encoder: d.config.RENDER_NATIVE_ENCODER,
            gpu: d.config.RENDER_NATIVE_GPU
          });
          proj = nb.result;
          engine = "native";
          if (stickerRecord) records.push(stickerRecord);
          if (clips) records.push(...clipRecords);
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
        lint =
          d.config.AI_MODE !== "full"
            ? undefined
            : await d.lint(projectDir, d.config.HYPERFRAMES_CLI).catch((e) => {
                d.log.warn({ id }, `lint no disponible (${msg(e)})`);
                return undefined;
              });
        if (lint && lint.errors > 0) {
          d.log.warn(
            { id, errors: lint.findings.filter((f) => f.severity === "error").map((f) => f.code) },
            "lint: la composición del modelo tiene errores; se usa el respaldo"
          );
          await rm(projectDir, { recursive: true, force: true });
          proj = await build(false);
          lintFallback = true;
        }
        await d.render({
          ffmpeg: d.config.FFMPEG_PATH,
          fastCapture: d.config.RENDER_FAST_CAPTURE,
          projectDir,
          output: video,
          cli: d.config.HYPERFRAMES_CLI,
          workers: d.config.RENDER_WORKERS === "auto" ? "auto" : Number(d.config.RENDER_WORKERS),
          quality: d.config.RENDER_QUALITY,
          fps: d.config.RENDER_FPS,
          gpu: d.config.RENDER_GPU,
          browserGpu: d.config.RENDER_BROWSER_GPU === "auto" ? "auto" : d.config.RENDER_BROWSER_GPU === "true"
        });
      }
    } catch (e) {
      void track.finish("video", "error");
      throw e;
    } finally {
      releaseGate();
    }
    void track.finish("video").then((ms) => recordAverage(d.pool, "video", ms));
    const pj = proj!;
    const info = await d.probe(video, d.config.FFPROBE_PATH);
    const problems = validateVideo(info, {
      width: pj.width,
      height: pj.height,
      minDurationSec: 3,
      maxDurationSec: 180,
      requireAudio: true,
      videoCodec: "h264"
    });
    if (problems.length) {
      await Promise.all([rm(video, { force: true }), rm(audio, { force: true })]);
      throw new Error(`Vídeo no válido: ${problems.join("; ")}`);
    }
    await rename(audio, audioFinal);
    await rename(video, videoFinal);

    const mode = d.config.EDITORIAL_MODE;
    const requireVideoApproval =
      mode === "review_all" || data.reasons.length > 0 || (mode === "review_flagged" && (a?.needsHumanReview ?? true));
    // lo que la persona revisora debe saber de los datos reales (se ve en Revisión y en el editor de vídeos)
    await addReviewFlags(d.pool, id, { reasons: data.reasons, notes: data.notes });
    const jobs = await saveRender(
      d.pool,
      article,
      [
        {
          kind: "audio",
          path: audioFinal,
          sha256: await sha256File(audioFinal),
          durationMs: Math.round(audioInfo.durationSec * 1000)
        },
        {
          kind: "video",
          path: videoFinal,
          sha256: await sha256File(videoFinal),
          durationMs: Math.round(info.durationSec * 1000),
          // se guarda para cruzar la curva de retención real de cada red con lo que se veía y decía en cada momento
          ...(pj.timeline ? { timeline: { scenes: pj.timeline, captions: pj.captionTimes ?? [] } } : {})
        }
      ],
      Date.now() - t0,
      { template: "news-vertical", templateVersion: TEMPLATE_VERSION, visuals: records, requireVideoApproval }
    );
    d.log.info(
      {
        id,
        correlationId: article.correlation_id,
        renderMs: Date.now() - t0,
        publicationJobs: jobs.length,
        awaitingVideoReview: requireVideoApproval,
        engine,
        images: pj.images,
        chart: pj.chart,
        dataScene: data.notes[0],
        contrastFlags: data.reasons.length,
        breaking: pj.breaking,
        captions: pj.captions,
        cuesUsed: pj.cuesUsed,
        ttsTimings: ttsSource,
        voice,
        wordLevel: pj.wordLevel,
        scenes: pj.scenes,
        sceneLayouts: pj.sceneLayouts,
        artScenes: art.filter(Boolean).length,
        artMs,
        scenesInferred: pj.scenesInferred,
        palette: pj.palette,
        mood: pj.mood,
        backdrop: pj.backdrop,
        transition: pj.transition,
        lintErrors: lint?.errors,
        lintWarnings: lint?.warnings,
        lintFallback
      },
      "render: completado y validado"
    );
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
