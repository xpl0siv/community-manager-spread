import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { iconAsset, inferScenes, resolveIcon } from "@cms/icons";
import { sanitizeArt } from "./art.js";
import { buildBackdrop } from "./backgrounds.js";
import { pickBackdrop, pickMood, pickPalette, pickTransition } from "./design.js";
import {
  buildScenes,
  type ChartSeries,
  type IndicatorScene,
  type LocalScene,
  type PersonScene,
  type RankScene,
  type TableScene,
  type RoundScene,
  type MovesScene,
  type CrestsScene,
  type VenueScene,
  type RecapScene,
  type PreviewScene,
  type FactScene,
  type QuakeScene,
  type MapScene,
  type ScoreData,
  type Layout,
  type PlannedItem,
  type PlannedScene
} from "./scenes.js";
import { alignCaptions, type Cue } from "./speech.js";
import { esc } from "./util.js";

const require = createRequire(import.meta.url);

export const TEMPLATE_VERSION = "0.4.0";
export const TEMPLATE_VARIANTS = {
  "news-vertical": { width: 1080, height: 1920 },
  "news-horizontal": { width: 1920, height: 1080 }
} as const;
export type TemplateId = keyof typeof TEMPLATE_VARIANTS;

export { esc };

type Cat =
  "economy" | "politics" | "society" | "local" | "sports" | "technology" | "world" | "culture" | "science" | "other";
const CATS = new Set<string>([
  "economy",
  "politics",
  "society",
  "local",
  "sports",
  "technology",
  "world",
  "culture",
  "science",
  "other"
]);

export const LABELS: Record<string, Record<string, string>> = {
  es: {
    economy: "ECONOMÍA",
    politics: "POLÍTICA",
    society: "SOCIEDAD",
    local: "LOCAL",
    sports: "DEPORTES",
    technology: "TECNOLOGÍA",
    world: "MUNDO",
    culture: "CULTURA",
    science: "CIENCIA",
    other: "NOTICIAS",
    breaking: "ÚLTIMA HORA",
    source: "Fuente",
    illustrative: "Imagen ilustrativa",
    data: "DATOS"
  },
  ca: {
    economy: "ECONOMIA",
    politics: "POLÍTICA",
    society: "SOCIETAT",
    local: "LOCAL",
    sports: "ESPORTS",
    technology: "TECNOLOGIA",
    world: "MÓN",
    culture: "CULTURA",
    science: "CIÈNCIA",
    other: "NOTÍCIES",
    breaking: "ÚLTIMA HORA",
    source: "Font",
    illustrative: "Imatge il·lustrativa",
    data: "DADES"
  },
  en: {
    economy: "ECONOMY",
    politics: "POLITICS",
    society: "SOCIETY",
    local: "LOCAL",
    sports: "SPORTS",
    technology: "TECH",
    world: "WORLD",
    culture: "CULTURE",
    science: "SCIENCE",
    other: "NEWS",
    breaking: "BREAKING",
    source: "Source",
    illustrative: "Illustrative image",
    data: "DATA"
  }
};

export interface ChartPoint {
  label: string;
  value: number;
  unit?: string;
  period?: string;
}
export interface VisualInput {
  path: string;
  credit?: string;
  /** Mapa de profundidad (PNG gris, blanco = cerca) para el efecto «parallax». Solo lo dibuja el motor nativo; con HyperFrames la foto va plana. */
  depthPath?: string;
}

/** Escena tal como la entrega la IA (ya verificada en @cms/ai); aquí se vuelve a normalizar por seguridad. */
export interface SceneInput {
  anchor?: string | null;
  layout: string;
  /** SVG dibujado por el LLM para esta escena (solo HyperFrames). Se sanea; si no vale, la escena sigue con su plantilla. */
  art?: string | null;
  icons?: string[];
  keyword?: string | null;
  text?: string | null;
  by?: string | null;
  value?: number | null;
  unit?: string | null;
  label?: string | null;
  context?: string | null;
  items?: { label: string; icon?: string | null; value?: string | null; unit?: string | null }[] | null;
}
export interface DirectionInput {
  palette?: string;
  mood?: string;
  background?: string;
  transition?: string;
}

export interface BuildProjectInput {
  template: TemplateId;
  projectDir: string;
  title: string;
  script: string;
  language?: string | null;
  audioPath: string;
  audioDurationSec: number;
  cues?: Cue[];
  category?: Cat;
  urgency?: number;
  location?: string;
  dataPoints?: ChartPoint[];
  sourceLabel?: string;
  images?: VisualInput[];
  /** El camarógrafo (plano, ángulo y movimiento por escena). Por defecto sí; `false` lo quita. */
  camera?: boolean;
  /** Transiciones especiales entre escenas que elige el camarógrafo (necesita la cámara). Por defecto sí; `false` las quita. */
  transitions?: boolean;
  /** Grano fino sobre el fondo y las escenas (por defecto sí; `false` lo quita). */
  grain?: boolean;
  /**
   * Apertura «épica»: la MINIATURA es el primer fotograma y la primera escena (irrumpe y la cámara la atraviesa hacia el titular).
   * `image`: la portada elegida en el panel (JPEG); `plan`: una portada compuesta al vuelo (IR de `buildCoverPlan`) si aún no hay elegida.
   * Solo motor nativo y formato vertical; sin ella, la apertura es la de siempre.
   */
  opener?: { image?: { path: string; width: number; height: number }; plan?: unknown };
  /** Tutorial: velas diarias REALES de un valor para el «ejemplo real» de los indicadores (ver `REAL_KINDS`). */
  realExample?: import("./concepts.js").RealCandles;
  /** Texto de la noticia: de ahí sale la unidad de las cifras (€, puntos…) cuando el guion no la dice. */
  sourceText?: string;
  /** false: sin esquemas genéricos de tecnología («Cómo viaja una petición», «login con token»…); se quedan los iconos. */
  flows?: boolean;
  /** Escenas y dirección de arte propuestas por la IA. Si faltan o no son válidas, las escenas se infieren del guion. */
  scenes?: SceneInput[];
  direction?: DirectionInput;
  /** Serie de precios real (instrumento inferido de la noticia): añade una escena de gráfico animado. Solo motor nativo. */
  market?: ChartSeries;
  /** Marcador real de un partido (clubes inferidos de la noticia): añade una escena de marcador. Solo motor nativo. */
  score?: ScoreData;
  /** Indicador real (paro, inflación, PIB) del país de la noticia frente a referencias: añade una escena de barras. Solo motor nativo. */
  indicator?: IndicatorScene;
  /** Terremoto real (USGS) inferido de la noticia: añade una escena con mapa. Solo motor nativo. */
  quake?: QuakeScene;
  /** Conceptos de bolsa a explicar (ids del registro de conceptos); si no se dan, se detectan en el guion (hasta 3). */
  concepts?: string[];
  /** Plan de clase del guionista: papel de cada frase (se_ve, se_lee…); solo se usa si sus frases son el guion. */
  lesson?: {
    parts: {
      kind: "hook" | "block" | "outro";
      concept?: string;
      label?: string;
      sentences: { role: string; text: string }[];
    }[];
  };
  /** Vídeo tutorial (tema libre sin contraste): no se crean escenas de cifras ni de ubicación a partir del texto. */
  tutorial?: boolean;
  /** Mapa de localización del lugar que nombra la noticia (la escena de datos de menor prioridad). */
  map?: MapScene;
  /** Tiempo o calidad del aire real de la ciudad de la noticia: añade una tarjeta. Solo motor nativo. */
  local?: LocalScene;
  /** Persona pública de la noticia (cargo y partido, de Wikidata): añade una ficha sin foto. Solo motor nativo. */
  person?: PersonScene;
  /** Portada de Hacker News con la historia de la noticia resaltada. Solo motor nativo. */
  rank?: RankScene;
  /** Clasificación real de la liga con el club de la noticia resaltado (con escudos). Solo motor nativo. */
  table?: TableScene;
  round?: RoundScene;
  moves?: MovesScene;
  crests?: CrestsScene;
  venue?: VenueScene;
  recap?: RecapScene;
  preview?: PreviewScene;
  /** Dato contrastado (resumen de Wikipedia con su fuente). Solo motor nativo. */
  fact?: FactScene;
  /** Código literal de la documentación oficial de una herramienta (ver @cms/docs), con su atribución. Solo motor nativo. */
  code?: import("./code.js").CodeScene;
  /** Logotipo pequeño como marca de propiedad (esquina inferior derecha). Solo motor nativo. */
  watermark?: { path: string; width: number; height: number };
  /** Barra de progreso arriba (color principal): por defecto sí. */
  progressBar?: boolean;
  /** Formato de bolsa («porquecae»): escenas con datos verificados (gancho, gráfico con hechos, balance, ranking, veredicto). Solo motor nativo vertical. */
  dossier?: import("./dossier-plan.js").DossierIn;
  /** Nombre del canal para el aviso del cierre del dossier. */
  brand?: string;
  /** Línea de datos del pie (p. ej. «Datos: Twelve Data · No es asesoramiento financiero»). */
  dataLine?: string;
  /** Sticker/GIF animado opcional (solo lo dibuja el motor nativo). `credit` aparece en el pie del vídeo. */
  sticker?: { path: string; width: number; height: number; credit?: string };
  /** Clip de vídeo ilustrativo ya convertido a GIF (solo motor nativo): sustituye al icono de la escena «hero» más larga. */
  clip?: { path: string; width: number; height: number; credit?: string };
  /** Varios clips (se alternan entre las escenas de solo icono). Sustituye a `clip` si ambos vienen. */
  clips?: {
    path: string;
    width: number;
    height: number;
    credit?: string;
    at?: number;
    concept?: string;
    terms?: string[];
  }[];
  /** Imagen propia superpuesta (logotipo/marca). Solo la dibuja el motor nativo; `path` es un PNG ya normalizado. */
  overlay?: {
    path: string;
    width: number;
    height: number;
    position: "tl" | "tr" | "center";
    size: "s" | "m" | "l";
    opacity?: number;
  };
  /** Recursos de retención (solo motor nativo): gancho cinético inicial, zoom punch, efectos de sonido y tarjeta final con pregunta. Por defecto todos activos. */
  viral?: {
    hook?: boolean;
    punch?: boolean;
    sfx?: boolean;
    cta?: boolean;
    /**
     * Cierre propio («Envíaselo a quien…»): sustituye a la pregunta genérica del CTA. Solo si figura LITERALMENTE en el guion.
     * Un cierre que invita a compartir con alguien concreto cierra el bucle viral (ver docs/VIRALIDAD.md).
     */
    ask?: string;
    /** Siguiente capítulo de la serie: sustituye a «Guárdalo · Compártelo» por «Siguiente: …». Solo si figura literalmente en el guion. */
    next?: string;
  };
}

export interface BuildResult {
  durationSec: number;
  width: number;
  height: number;
  captions: number;
  images: number;
  chart:
    | "bars"
    | "stat"
    | "line"
    | "score"
    | "indic"
    | "quake"
    | "map"
    | "concept"
    | "local"
    | "person"
    | "rank"
    | "table"
    | "round"
    | "moves"
    | "crests"
    | "venue"
    | "recap"
    | "preview"
    | "fact"
    | null;
  breaking: boolean;
  cuesUsed: boolean;
  scenes: number;
  sceneLayouts: string[];
  /** Fracción (0-1) del tiempo de escenas que es solo un icono (sin esquema, código ni datos). Solo motor nativo. */
  iconShare?: number;
  /** Línea de tiempo de todas las escenas (motor nativo, formato de noticias). */
  timeline?: { layout: string; start: number; end: number; clip?: boolean }[];
  /** Subtítulos: inicio, duración y caracteres (para medir la velocidad de lectura). */
  captionTimes?: { start: number; duration: number; chars: number; text?: string }[];
  /** Fin de la portada del titular (s). */
  introEnd?: number;
  /** Guion visual de las escenas de concepto (tutoriales): ventana de cada escena e instante en que la voz pide cada elemento. */
  visual?: {
    label: string;
    kind: string;
    start: number;
    end: number;
    steps?: import("./concepts.js").ConceptSteps;
  }[];
  /** Plano de cada escena según el camarógrafo («PG · normal · pull-out»); ausente si no hay cámara. */
  shots?: string[];
  /** Transición especial con la que entra cada escena (undefined = la de siempre). */
  transitions?: (string | undefined)[];
  wordLevel: boolean;
  scenesInferred: boolean;
  palette: string;
  mood: string;
  backdrop: string;
  transition: string;
  icons: number;
}

export interface Layout_ {
  stage: { top: number; left: number; width: number; height: number };
  squeeze: { scale: number; origin: string };
  pad: number;
  badge: number;
  title: number;
  titleTop: number;
  caption: number;
  capBottom: number;
  capWidth: number;
  chart: { top: number; height: number; left: number; width: number };
  footer: number;
  footerBottom: number;
  chip: number;
}
export const LAYOUT: Record<TemplateId, Layout_> = {
  "news-vertical": {
    // la escena acaba en y = 1340 y los subtítulos empiezan en ≈ 1348: nunca se pisan (el gráfico de datos se coloca aparte, ver chartNode)
    stage: { top: 470, left: 72, width: 936, height: 870 },
    squeeze: { scale: 0.46, origin: "50% 0%" },
    pad: 72,
    badge: 38,
    title: 72,
    titleTop: 190,
    caption: 54,
    // zona segura: las redes (TikTok, Reels, Shorts) tapan la parte inferior con el título/descripción fijos; los subtítulos acaban a 1480 px de 1920
    capBottom: 440,
    capWidth: 936,
    chart: { top: 900, height: 430, left: 72, width: 936 },
    footer: 26,
    footerBottom: 70,
    chip: 30
  },
  "news-horizontal": {
    stage: { top: 310, left: 96, width: 1728, height: 480 },
    squeeze: { scale: 0.46, origin: "100% 50%" },
    pad: 96,
    badge: 30,
    title: 60,
    titleTop: 178,
    caption: 46,
    capBottom: 150,
    capWidth: 1728,
    chart: { top: 330, height: 420, left: 96, width: 880 },
    footer: 24,
    footerBottom: 48,
    chip: 26
  }
};

const num = (n: number, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
const r3 = (n: number) => +n.toFixed(3);

function chartHtml(
  points: ChartPoint[],
  L: Record<string, string>,
  lang: string,
  source: string
): { html: string; mode: "bars" | "stat"; ids: string[]; pct: number[] } {
  const pts = points.slice(0, 4);
  const comparable = pts.length >= 2 && new Set(pts.map((p) => (p.unit ?? "").toLowerCase())).size === 1;
  const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
  const foot = source ? `<div class="chart-src">${esc(L.source!)}: ${esc(source)}</div>` : "";
  if (pts.length === 1) {
    const p = pts[0]!;
    return {
      mode: "stat",
      ids: [],
      pct: [],
      html: `<div class="chart-head">${esc(L.data!)}</div><div class="stat-label">${esc(p.label)}${p.period ? ` · ${esc(p.period)}` : ""}</div><div class="stat-num">${esc(num(p.value, lang))}<span class="stat-unit">${esc(p.unit ?? "")}</span></div>${foot}`
    };
  }
  const rows = pts
    .map((p, i) => {
      const bar = comparable
        ? `<div class="track"><div class="bar${p.value < 0 ? " neg" : ""}" id="bar${i}"></div></div>`
        : `<div class="track"></div>`;
      return `<div class="row"><div class="rl">${esc(p.label)}${p.period ? ` <span class="per">${esc(p.period)}</span>` : ""}</div>${bar}<div class="rv">${esc(num(p.value, lang))} <span class="ru">${esc(p.unit ?? "")}</span></div></div>`;
    })
    .join("");
  return {
    mode: "bars",
    ids: comparable ? pts.map((_, i) => `bar${i}`) : [],
    pct: pts.map((p) => Math.max(3, (Math.abs(p.value) / max) * 100)),
    html: `<div class="chart-head">${esc(L.data!)}</div>${rows}${foot}`
  };
}

/** Genera un proyecto HyperFrames autocontenido (sin CDN) adaptado al contenido. */
export async function buildProject(i: BuildProjectInput): Promise<BuildResult> {
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const P = LAYOUT[i.template];
  const lang = (i.language ?? "es").slice(0, 2).toLowerCase();
  const L = LABELS[lang] ?? LABELS.es!;
  const cat: Cat = i.category && CATS.has(i.category) ? i.category : "other";
  const breaking = (i.urgency ?? 0) >= 0.8;
  const pal = pickPalette(i.direction?.palette, cat, breaking);
  const mood = pickMood(i.direction?.mood, cat, i.urgency ?? 0);
  const transition = pickTransition(i.direction?.transition, mood);
  const backdropName = pickBackdrop(i.direction?.background, mood);
  const duration = r3(i.audioDurationSec + 1);

  await mkdir(path.join(i.projectDir, "assets"), { recursive: true });
  await copyFile(i.audioPath, path.join(i.projectDir, "assets", "narration.mp3"));
  await copyFile(require.resolve("gsap/dist/gsap.min.js"), path.join(i.projectDir, "assets", "gsap.min.js"));
  await writeFile(
    path.join(i.projectDir, "hyperframes.json"),
    JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } })
  );

  // ---- subtítulos anclados al audio ----
  const { chunks, timeline } = alignCaptions(
    i.script,
    i.cues ?? [],
    i.audioDurationSec,
    i.template === "news-vertical" ? 70 : 110
  );
  const captions = chunks
    .map(
      (c, n) =>
        `    <div id="cap${n}" class="caption clip" data-start="${c.start}" data-duration="${c.duration}" data-track-index="${60 + n}">${c.words.map((w, k) => `<span id="w${n}_${k}" class="w">${esc(w.text)}</span>`).join(" ")}</div>`
    )
    .join("\n");
  // Palabra activa: la que se está pronunciando se tiñe sutilmente; las dichas quedan nítidas y las pendientes atenuadas.
  const capAnim = chunks
    .map((c, n) =>
      [
        `      tl.fromTo("#cap${n}", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, ${c.start});`,
        ...c.words.flatMap((w, k) => [
          `      tl.to("#w${n}_${k}", { color: "${pal.a}", opacity: 1, duration: 0.07, ease: "none" }, ${w.start});`,
          `      tl.to("#w${n}_${k}", { color: "#ffffff", duration: 0.2, ease: "none" }, ${Math.max(w.start + 0.08, w.end)});`
        ])
      ].join("\n")
    )
    .join("\n");

  // ---- fondo: fotos con movimiento (o fondo animado) ----
  const imgs = (i.images ?? []).slice(0, 3);
  const slot = imgs.length ? duration / imgs.length : duration;
  const imgHtml: string[] = [];
  const imgAnim: string[] = [];
  for (let n = 0; n < imgs.length; n++) {
    const file = `img${n}.jpg`;
    await copyFile(imgs[n]!.path, path.join(i.projectDir, "assets", file));
    const start = r3(n * slot),
      dur = r3(n === imgs.length - 1 ? duration - start : slot + 0.6);
    imgHtml.push(
      `    <div id="photo${n}" class="photo clip" data-start="${start}" data-duration="${dur}" data-track-index="${2 + n}"><img id="pic${n}" src="assets/${file}" alt=""></div>`
    );
    const dir = n % 2 === 0 ? 1 : -1;
    imgAnim.push(
      `      tl.fromTo("#photo${n}", { opacity: 0 }, { opacity: 1, duration: ${n === 0 ? 0.01 : 0.6}, ease: "none" }, ${start});`
    );
    imgAnim.push(
      `      tl.fromTo("#pic${n}", { scale: 1.02, x: ${-20 * dir}, y: 0 }, { scale: 1.16, x: ${28 * dir}, y: -18, duration: ${dur}, ease: "none" }, ${start});`
    );
  }

  // ---- gráfico / cifra destacada, en el momento en que se dice el dato ----
  const points = (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value));
  let chartBlock = "",
    chartAnim = "";
  let chartMode: "bars" | "stat" | null = null;
  let squeezeAt: [number, number] | undefined;
  if (points.length) {
    const c = chartHtml(points, L, lang, i.sourceLabel ?? "");
    chartMode = c.mode;
    const spoken = timeline.find(
      points.flatMap((p) => [num(p.value, lang), String(p.value).replace(".", ","), String(p.value)])
    );
    const tData = r3(Math.max(2.0, Math.min(duration - 4.5, (spoken ?? duration * 0.3) - 0.4)));
    const dData = r3(Math.max(3.5, Math.min(7, duration - tData - 0.6)));
    chartBlock = `    <div id="chart" class="clip" data-start="${tData}" data-duration="${dData}" data-track-index="10">${c.html}</div>`;
    squeezeAt = [r3(tData - 0.1), r3(tData + dData)];
    chartAnim = `      tl.fromTo("#chart", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, ${tData});\n      tl.to("#chart", { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, ${r3(tData + dData - 0.4)});`;
    c.ids.forEach((id, k) => {
      chartAnim += `\n      tl.fromTo("#${id}", { width: "0%" }, { width: "${r3(c.pct[k]!)}%", duration: 0.9, ease: "power3.out" }, ${r3(tData + 0.35 + k * 0.14)});`;
    });
  }

  // ---- escenas (dirigidas por la IA, o inferidas del guion si no hay suficientes válidas) ----
  const given = (i.scenes ?? [])
    .map((x) => {
      if (x.art) {
        const r = sanitizeArt(x.art, i.script);
        if (r.ok) return { layout: "art", icons: [], art: r.art, anchor: x.anchor ?? undefined } as SceneBase;
      }
      return normalizeScene(x);
    })
    .filter((x): x is SceneBase => !!x);
  const scenesInferred = given.length < 2;
  const specs: SceneBase[] = (
    scenesInferred
      ? inferScenes(i.script, { language: lang, category: cat, location: i.location })
          .map((x) => normalizeScene(x))
          .filter((x): x is SceneBase => !!x)
      : given
  ).slice(0, 8);
  const planned = planScenes(specs, timeline, i.audioDurationSec, duration);
  // la animación del arte sigue a la voz: un elemento con data-at="palabra" entra justo cuando se dice (la primera vez que suena dentro de su escena)
  const spokenAt = (w: string, lo: number, hi: number): number | undefined => {
    let from = 0;
    for (let n = 0; n < 14; n++) {
      const r = timeline.startOf(w, from);
      if (!r) return undefined;
      if (r.t >= lo - 0.2 && r.t <= hi) return r.t;
      from = r.pos + 1;
    }
    return undefined;
  };
  for (const sc of planned)
    if (sc.art)
      sc.art = {
        ...sc.art,
        anims: ((list) => {
          // gancho: la tarjeta nunca está vacía al empezar la escena; si menos de 3 elementos entran en los 2,5 s iniciales (porque sus palabras
          // se dicen más tarde), los primeros del dibujo (fondo y sujeto) entran escalonados al principio y el resto sigue a la voz
          const early = list.filter((an) => an.delay <= 2.5).length;
          let fix = Math.max(0, 3 - early);
          return list.map((an, k) => {
            if (fix > 0 && an.delay > 2.5 && k < 6) {
              fix--;
              return { ...an, delay: +(0.5 + 0.45 * (3 - fix - 1)).toFixed(2) };
            }
            return an;
          });
        })(
          sc.art.anims.map((an) => {
            const t = an.at ? spokenAt(an.at, sc.start, sc.end) : undefined;
            return t === undefined ? an : { ...an, delay: Math.max(0, +(t - sc.start - 0.45).toFixed(2)) };
          })
        )
      };
  const stageBox = { w: P.stage.width, h: P.stage.height };
  const built = buildScenes({ scenes: planned, stage: stageBox, pal, mood, transition, lang });
  // sprite de iconos pro (un símbolo por icono) y copia de los emoji usados
  await mkdir(path.join(i.projectDir, "assets", "icons"), { recursive: true });
  const symbols: string[] = [];
  for (const k of built.icons) {
    const ia = iconAsset(k);
    if (ia.style === "pro") symbols.push(`<symbol id="i-${ia.key}" viewBox="${ia.viewBox}">${ia.body}</symbol>`);
    else await copyFile(ia.file, path.join(i.projectDir, "assets", "icons", `emoji-${ia.key}.svg`));
  }
  const backdrop = buildBackdrop(backdropName, pal, width, height, duration);

  // ---- etiquetas, lugar y pie ----
  const badgeText = breaking ? L.breaking! : L[cat]!;
  const badgeColor = breaking ? pal.bad : pal.a;
  const credits = [...new Set(imgs.map((x) => x.credit).filter(Boolean))].slice(0, 3).join(" / ");
  const footerParts = [
    i.sourceLabel ? `${esc(L.source!)}: ${esc(i.sourceLabel)}` : "",
    imgs.length ? `${esc(L.illustrative!)}${credits ? ` · ${esc(credits)}` : ""}` : ""
  ].filter(Boolean);
  const loc = i.location
    ? `    <div id="loc" class="clip" data-start="0" data-duration="${duration}" data-track-index="6"><svg viewBox="0 0 24 24" width="${P.chip}" height="${P.chip}" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg><span>${esc(i.location)}</span></div>`
    : "";

  const titleSize =
    i.title.length > 80 ? Math.round(P.title * 0.8) : i.title.length > 55 ? Math.round(P.title * 0.9) : P.title;
  const css = `
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${pal.bg0}; }
      #root { --a: ${pal.a}; --b: ${pal.b}; --dim: ${pal.dim}; --bad: ${pal.bad}; position: relative; width: ${width}px; height: ${height}px; overflow: hidden; font-family: "Segoe UI", Inter, Arial, sans-serif; color: ${pal.ink}; background: ${pal.bg0}; }
      ${backdrop.css}
      .photo { position: absolute; inset: 0; overflow: hidden; }
      .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
      #shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.10) 34%, rgba(0,0,0,.10) 52%, rgba(0,0,0,.72) 100%); }
      #badge { position: absolute; top: ${P.pad}px; left: ${P.pad}px; display: flex; align-items: center; gap: 12px; padding: 12px 26px; background: ${badgeColor}; color: ${breaking ? "#fff" : "#04110d"}; font-size: ${P.badge}px; font-weight: 800; letter-spacing: .08em; border-radius: 6px; }
      #dot { width: 14px; height: 14px; border-radius: 50%; background: ${breaking ? "#fff" : "#04110d"}; display: ${breaking ? "block" : "none"}; }
      #loc { position: absolute; top: ${P.pad}px; right: ${P.pad}px; max-width: ${Math.round(width * 0.46)}px; display: flex; align-items: center; gap: 10px; padding: 10px 22px; background: rgba(0,0,0,.45); border: 2px solid ${pal.a}; border-radius: 999px; font-size: ${P.chip}px; font-weight: 700; color: #fff; }
      #loc svg { color: ${pal.a}; flex: none; }
      #loc span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      #title { position: absolute; top: ${P.titleTop}px; left: ${P.pad}px; right: ${P.pad}px; font-size: ${titleSize}px; font-weight: 800; line-height: 1.12; text-shadow: 0 3px 18px rgba(0,0,0,.7); }
      #stage { transform-origin: ${P.squeeze.origin}; position: absolute; left: ${P.stage.left}px; top: ${P.stage.top}px; width: ${P.stage.width}px; height: ${P.stage.height}px; overflow: hidden; }
      .scene { position: absolute; inset: 0; }
      .plate { position: absolute; border-radius: 30%; background: linear-gradient(150deg, rgba(255,255,255,.17), rgba(255,255,255,.05)); border: 2px solid rgba(255,255,255,.22); box-shadow: 0 30px 70px rgba(0,0,0,.45), inset 0 2px 0 rgba(255,255,255,.3); overflow: hidden; transform-origin: 50% 50%; }
      .plate.b { border-color: ${pal.b}66; }
      .plate.bad { border-color: ${pal.bad}99; background: linear-gradient(150deg, ${pal.bad}33, rgba(255,255,255,.04)); }
      .plate-in { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
      .ic { width: 62%; height: 62%; color: var(--a); display: block; filter: drop-shadow(0 6px 14px rgba(0,0,0,.35)); }
      .ic.cb { color: var(--b); } .ic.cw { color: #fff; } .ic.cbad { color: var(--bad); }
      .shine { position: absolute; top: -30%; bottom: -30%; width: 36%; left: 0; background: linear-gradient(100deg, transparent, rgba(255,255,255,.42), transparent); transform: skewX(-18deg); pointer-events: none; }
      .bare { position: absolute; transform-origin: 50% 50%; }
      .bare-in { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
      .bare .ic { width: 100%; height: 100%; filter: drop-shadow(0 18px 24px rgba(0,0,0,.5)) drop-shadow(0 0 30px ${pal.a}66); }
      .ring { position: absolute; border-radius: 50%; border: 2px solid ${pal.a}; } .ring.dashed { border-style: dashed; border-color: ${pal.b}; }
      .dot2 { position: absolute; border-radius: 50%; background: ${pal.a}; } .dot2.big { background: #fff; box-shadow: 0 0 18px ${pal.a}; }
      .road { position: absolute; left: 0; height: 10px; border-radius: 5px; background: repeating-linear-gradient(90deg, ${pal.a} 0 44px, transparent 44px 88px); }
      .ground { position: absolute; border-radius: 50%; background: radial-gradient(ellipse, ${pal.a}77, transparent 70%); }
      .speed { position: absolute; height: 6px; border-radius: 3px; background: linear-gradient(90deg, transparent, ${pal.a}); }
      .link { position: absolute; height: 4px; border-radius: 2px; background: repeating-linear-gradient(90deg, ${pal.a} 0 14px, transparent 14px 26px); transform-origin: 0 50%; }
      .link.v { width: 4px; height: auto; background: repeating-linear-gradient(180deg, ${pal.a} 0 14px, transparent 14px 26px); transform-origin: 50% 0; }
      .grid { position: absolute; inset: 0; background-image: linear-gradient(${pal.a}30 1px, transparent 1px), linear-gradient(90deg, ${pal.a}30 1px, transparent 1px); background-size: 72px 72px; -webkit-mask-image: radial-gradient(circle at 50% 58%, #000 0, transparent 68%); mask-image: radial-gradient(circle at 50% 58%, #000 0, transparent 68%); }
      .ripple { position: absolute; border-radius: 50%; border: 5px solid ${pal.a}; } .ripple.bad { border-color: ${pal.bad}; }
      .arrow { position: absolute; overflow: visible; }
      .kwwrap { position: absolute; left: 0; right: 0; bottom: 14px; display: flex; justify-content: center; padding: 0 24px; }
      .kwwrap.big { bottom: 6px; }
      .kw { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 10px 30px; border-radius: 999px; background: rgba(6,12,24,.78); border: 3px solid ${pal.a}; font-size: ${Math.round(P.caption * 0.78)}px; font-weight: 800; color: #fff; }
      .kwwrap.big .kw { font-size: ${Math.round(P.caption * 0.95)}px; }
      .statbox { position: absolute; display: flex; flex-direction: column; align-items: center; text-align: center; }
      .statrow { display: flex; align-items: baseline; justify-content: center; gap: 16px; }
      .statnum { font-weight: 900; line-height: 1; color: #fff; font-variant-numeric: tabular-nums; letter-spacing: -.03em; text-shadow: 0 0 40px ${pal.a}77; }
      .statunit { font-weight: 700; color: ${pal.a}; } .statlabel { margin-top: 14px; font-weight: 600; color: ${pal.dim}; }
      .statbar { height: 10px; border-radius: 5px; margin-top: 26px; background: linear-gradient(90deg, ${pal.a}, ${pal.b}); transform-origin: 0 50%; }
      .card { position: absolute; border-radius: 36px; padding: 5%; background: linear-gradient(160deg, rgba(255,255,255,.14), rgba(255,255,255,.04)); border: 2px solid rgba(255,255,255,.2); box-shadow: 0 30px 70px rgba(0,0,0,.45); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3%; text-align: center; }
      .cardic { width: 26%; aspect-ratio: 1; } .cardic .ic { width: 100%; height: 100%; } .cardic.b .ic { color: ${pal.b}; }
      .cardlabel { font-weight: 700; color: ${pal.dim}; } .cardval { font-weight: 900; color: ${pal.a}; } .cardval.b { color: ${pal.b}; }
      .cardtrack { width: 100%; height: 16px; border-radius: 8px; background: rgba(255,255,255,.12); overflow: hidden; margin-top: 3%; }
      .cardbar { height: 100%; border-radius: 8px; background: ${pal.a}; } .cardbar.b { background: ${pal.b}; }
      .vs { position: absolute; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 900; background: #fff; color: #0b1220; box-shadow: 0 10px 30px rgba(0,0,0,.45); }
      .stepnum { font-weight: 900; color: ${pal.a}; }
      .steptext { position: absolute; font-weight: 700; color: #fff; line-height: 1.15; text-shadow: 0 2px 12px rgba(0,0,0,.6); }
      .qmark { position: absolute; font-family: Georgia, serif; font-weight: 900; line-height: .8; color: ${pal.a}; }
      .qwrap { position: absolute; } .qtext { font-weight: 700; line-height: 1.2; color: #fff; text-shadow: 0 3px 18px rgba(0,0,0,.6); }
      .qby { position: absolute; font-weight: 700; color: ${pal.a}; }
      .headline { position: absolute; font-weight: 900; line-height: 1.02; letter-spacing: -.02em; text-transform: uppercase; text-shadow: 0 4px 24px rgba(0,0,0,.5); }
      .wm { display: inline-block; overflow: hidden; vertical-align: top; padding-bottom: .08em; } .wd { display: inline-block; } .wd.acc { color: ${pal.a}; }
      .orb { position: absolute; }
      .banner { position: absolute; padding: 18px 28px; border-radius: 18px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: .04em; background: repeating-linear-gradient(135deg, ${pal.bad}ee 0 28px, ${pal.bad}b0 28px 56px); color: #fff; box-shadow: 0 20px 50px rgba(0,0,0,.4); }
      #chart { position: absolute; top: ${P.chart.top}px; left: ${P.chart.left}px; width: ${P.chart.width}px; min-height: 0; padding: 36px 40px; background: rgba(6,12,24,.82); border-left: 8px solid ${pal.a}; border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.45); }
      .chart-head { font-size: ${Math.round(P.badge * 0.7)}px; font-weight: 800; letter-spacing: .14em; color: ${pal.a}; margin-bottom: 22px; }
      .row { display: grid; grid-template-columns: 30% 1fr auto; align-items: center; gap: 22px; margin: 18px 0; font-size: ${Math.round(P.caption * 0.62)}px; }
      .rl { font-weight: 700; line-height: 1.1; } .per { font-weight: 400; opacity: .7; font-size: .8em; }
      .track { height: 34px; background: rgba(255,255,255,.1); border-radius: 17px; overflow: hidden; }
      .bar { height: 100%; width: 0; background: ${pal.a}; border-radius: 17px; } .bar.neg { background: ${pal.bad}; }
      .rv { font-weight: 800; white-space: nowrap; } .ru { font-weight: 500; opacity: .8; font-size: .75em; }
      .stat-label { font-size: ${Math.round(P.caption * 0.7)}px; font-weight: 600; opacity: .9; }
      .stat-num { font-size: ${Math.round(P.title * 1.9)}px; font-weight: 900; line-height: 1.05; color: ${pal.a}; margin-top: 8px; }
      .stat-unit { font-size: .32em; font-weight: 600; color: #fff; margin-left: 16px; }
      .chart-src { margin-top: 18px; font-size: ${P.footer}px; opacity: .65; }
      .w { opacity: .72; color: #fff; }
      .caption { text-wrap: balance; position: absolute; left: ${P.pad}px; width: ${P.capWidth}px; bottom: ${P.capBottom}px; font-size: ${P.caption}px; font-weight: 700; line-height: 1.22; text-shadow: 0 3px 14px rgba(0,0,0,.85); opacity: 0; }
      #progress { position: absolute; left: 0; top: 0; width: 100%; height: ${i.template === "news-vertical" ? 12 : 8}px; background: rgba(255,255,255,.18); }
      #progressFill { display: block; height: 100%; width: 100%; background: ${pal.a}; transform-origin: 0 50%; transform: scaleX(0); }
      #footer { position: absolute; left: ${P.pad}px; right: ${P.pad}px; bottom: ${P.footerBottom}px; font-size: ${P.footer}px; opacity: .8; display: flex; gap: 28px; flex-wrap: wrap; text-shadow: 0 2px 8px rgba(0,0,0,.8); }`;

  const html = `<!doctype html>
<html lang="${esc(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <script src="assets/gsap.min.js"></script>
    <style>${css}
    </style>
  </head>
  <body>
    <svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols.join("")}</svg>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">${backdrop.html}
${imgHtml.join("\n")}
    <div id="shade"></div>
    <div id="stage">${built.html}</div>
    ${i.progressBar === false ? "" : '<div id="progress"><i id="progressFill"></i></div>'}
    <div id="badge" class="clip" data-start="0" data-duration="${duration}" data-track-index="4"><span id="dot"></span>${esc(badgeText)}</div>
${loc}
    <h1 id="title" class="clip" data-start="0" data-duration="${duration}" data-track-index="5">${esc(i.title)}</h1>
${chartBlock}
${captions}
    <div id="footer" class="clip" data-start="0" data-duration="${duration}" data-track-index="8">${footerParts.map((t) => `<span>${t}</span>`).join("")}</div>
    <audio id="voice" src="assets/narration.mp3" data-start="0" data-duration="${r3(i.audioDurationSec)}" data-track-index="30" data-volume="1"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
${i.progressBar === false ? "" : `      tl.fromTo("#progressFill", { scaleX: 0 }, { scaleX: 1, duration: ${duration}, ease: "none" }, 0);\n`}      tl.fromTo("#title", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
      tl.fromTo("#badge", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, 0);
${i.location ? '      tl.fromTo("#loc", { opacity: 0, x: 30 }, { opacity: 1, x: 0, duration: 0.45, ease: "power2.out" }, 0.4);' : ""}
${breaking ? `      tl.to("#dot", { opacity: 0.2, duration: 0.45, yoyo: true, repeat: ${Math.max(1, Math.floor(duration / 0.45) - 1)}, ease: "none" }, 0);` : ""}
${backdrop.anim}
${imgAnim.join("\n")}
${built.anim}
${squeezeAt ? `      tl.to("#stage", { scale: ${P.squeeze.scale}, duration: 0.4, ease: "power2.inOut" }, ${squeezeAt[0]});\n      tl.to("#stage", { scale: 1, duration: 0.4, ease: "power2.inOut" }, ${squeezeAt[1]});` : ""}
${chartAnim}
${capAnim}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
  await writeFile(path.join(i.projectDir, "index.html"), html);
  return {
    durationSec: duration,
    width,
    height,
    captions: chunks.length,
    images: imgs.length,
    chart: chartMode,
    breaking,
    cuesUsed: timeline.usesCues,
    scenes: planned.length,
    sceneLayouts: planned.map((x) => x.layout),
    wordLevel: timeline.wordLevel,
    scenesInferred,
    palette: pal.name,
    mood: mood.name,
    backdrop: backdropName,
    transition,
    icons: built.icons.length
  };
}

/** Escena normalizada: layout válido, iconos del catálogo (vía el resolutor) y los campos que su layout exige. */
export type SceneBase = Omit<PlannedScene, "start" | "end"> & { anchor?: string };
const LAYOUTS = new Set<string>([
  "hero",
  "travel",
  "duo",
  "crowd",
  "rise",
  "fall",
  "place",
  "stat",
  "compare",
  "steps",
  "quote",
  "headline",
  "orbit",
  "alert"
]);

export function normalizeScene(x: SceneInput): SceneBase | undefined {
  if (!LAYOUTS.has(x.layout)) return undefined;
  let layout = x.layout as Layout;
  const icons = [
    ...new Set(
      (x.icons ?? []).flatMap((n) => {
        const k = resolveIcon(n);
        return k ? [k] : [];
      })
    )
  ];
  const items: PlannedItem[] | undefined = x.items
    ?.map((it) => ({
      label: it.label,
      value: it.value ?? undefined,
      icon: it.icon ? resolveIcon(it.icon) : undefined,
      unit: it.unit ?? undefined
    }))
    .filter((it) => it.label);
  const base = { anchor: x.anchor ?? undefined, keyword: x.keyword ?? undefined };
  switch (layout) {
    case "hero":
    case "rise":
    case "fall":
    case "crowd":
      return icons.length ? { layout, icons: icons.slice(0, 1), ...base } : undefined;
    case "travel":
      return icons.length ? { layout, icons: icons.slice(0, 2), ...base } : undefined;
    case "duo":
      if (icons.length >= 2) return { layout, icons: icons.slice(0, 2), ...base };
      return icons.length ? { layout: "hero", icons: icons.slice(0, 1), ...base } : undefined;
    case "place":
      return { layout, icons: ["pin", ...icons.filter((k) => k !== "pin").slice(0, 1)], ...base };
    case "orbit":
      if (icons.length >= 3) return { layout, icons: icons.slice(0, 5), ...base };
      layout = icons.length >= 2 ? "duo" : "hero";
      return icons.length ? { layout, icons: icons.slice(0, layout === "duo" ? 2 : 1), ...base } : undefined;
    case "alert":
      return { layout, icons: icons.length ? icons.slice(0, 1) : ["siren"], text: x.text ?? undefined, ...base };
    case "stat":
      return typeof x.value === "number" && Number.isFinite(x.value)
        ? {
            layout,
            icons: icons.slice(0, 1),
            value: x.value,
            unit: x.unit ?? undefined,
            label: x.label ?? undefined,
            context: x.context ?? undefined,
            ...base
          }
        : undefined;
    case "compare":
      return items && items.length >= 2
        ? { layout, icons: [], items: items.slice(0, 2), context: x.context ?? undefined, ...base }
        : undefined;
    case "steps":
      return items && items.length >= 2 ? { layout, icons: [], items: items.slice(0, 4), ...base } : undefined;
    case "quote":
      return x.text ? { layout, icons: [], text: x.text, by: x.by ?? undefined, ...base } : undefined;
    case "headline":
      return x.text ? { layout, icons: [], text: x.text, ...base } : undefined;
  }
  return undefined;
}

/** Reparte las escenas en el tiempo: cada una empieza cuando se pronuncia su frase ancla (si existe) y dura hasta la siguiente. */
export function planScenes(
  specs: SceneBase[],
  timeline: { find(n: string[]): number | undefined },
  audioSec: number,
  totalSec: number
): PlannedScene[] {
  const n = specs.length;
  if (!n) return [];
  const starts: number[] = [];
  specs.forEach((sp, k) => {
    const anchored = sp.anchor ? timeline.find([sp.anchor]) : undefined;
    let t = anchored !== undefined ? Math.max(0, anchored - 0.3) : (k / n) * audioSec;
    if (k === 0) t = 0.5;
    if (k > 0) t = Math.max(t, starts[k - 1]! + 1.8);
    starts.push(t);
  });
  const out: PlannedScene[] = [];
  specs.forEach((sp, k) => {
    if (starts[k]! > totalSec - 1.4) return;
    const { anchor: _anchor, ...rest } = sp;
    out.push({ ...rest, start: r3(starts[k]!), end: 0 });
  });
  out.forEach((sc, k) => {
    // tras un concepto el fundido es lento (clase): se solapa ≈ 0,9 s con la siguiente escena en vez de 0,25 s
    const lap = sc.layout === "concept" ? 0.9 : 0.25;
    sc.end = r3(k < out.length - 1 ? out[k + 1]!.start + lap : totalSec);
  });
  return out;
}
