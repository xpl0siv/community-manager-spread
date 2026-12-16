import type { PlannedItem, PlannedScene } from "./scenes.js";
import { round3 as r3 } from "@cms/domain/num";

/**
 * DIRECTOR DE ESCENAS (formato noticias vertical). Reglas de composición del canal, deterministas y sin IA:
 *
 *  Lienzo vertical por zonas (ver `ZONES`): TOP (barra de progreso) · SUBTOP (etiqueta de categoría a la izquierda, narrador a la
 *  derecha) · ESCENA (centro) · SUBESCENA (subtítulos centrados que siguen la palabra; nunca pisan la escena) · FOOTER (fuentes).
 *
 *  1. Una sola escena activa a la vez en la zona ESCENA: nada se superpone; todo lo representable ocupa la escena y la sustituye.
 *  2. La escena cambia con el texto: cada porcentaje pronunciado tiene su escena cuando se dice.
 *  3. Varios porcentajes seguidos → comparativa (la segunda cifra convierte la escena en «A frente a B»; si se dicen casi a la vez,
 *     la comparativa aparece directamente).
 *  4. Cierre: RESUMEN → COMPARACIÓN → LLAMADA A LA ACCIÓN (en ese orden), siempre dentro de la zona ESCENA.
 *
 *  Los textos que se muestran salen del guion o de los datos ya verificados; el director no inventa cifras ni etiquetas.
 */

/** Geometría del lienzo 1080×1920 de `news-vertical` (las zonas no se pisan: cada una empieza donde acaba la anterior). */
export const ZONES = {
  top: { y: 0, h: 12 },
  subtop: { y: 56, h: 96 },
  scene: { y: 470, h: 870 },
  subscene: { y: 1348, h: 132 },
  footer: { y: 1850, h: 44 }
} as const;

export interface DirChunk {
  start: number;
  duration: number;
  words: { text: string; start: number; end: number }[];
}
export interface DirFigure {
  value: number;
  unit: string;
  label: string;
  /** Segundo en que se pronuncia. */
  t: number;
  /** Palabras que preceden a la cifra (para detectar «frente a», «respecto a»…). */
  pre?: string[];
}
/** «pasó de 503.000 a más de 766.000»: una magnitud que cambia de un valor a otro. */
export interface DirChange {
  from: number;
  to: number;
  unit: string;
  /** Qué cambia («Gasto público»), con palabras literales del guion. */
  subject: string;
  tFrom: number;
  tTo: number;
}
export interface DirectorInput {
  planned: PlannedScene[];
  chunks: DirChunk[];
  dataPoints: { label: string; value: number; unit?: string | undefined }[];
  duration: number;
  /** Segundo en que se despeja la portada (0 = sin portada). */
  introEnd: number;
  cta: boolean;
  lang: string;
  /** Texto de la noticia: de ahí sale la unidad (€, puntos…) cuando el guion dice la cifra sin ella. */
  sourceText?: string;
  /** false = sin escenas de cifras (tutorial de conceptos). Por defecto sí. */
  figures?: boolean;
  /** Textos del cierre ya resueltos por idioma/categoría. */
  text: { summary: string; question: string; save: string; datum: string };
}
export interface DirectorOutput {
  scenes: PlannedScene[];
  /** Cifras (porcentajes) detectadas en el guion, en orden de aparición. */
  figures: DirFigure[];
  /** Ventanas del cierre, para pruebas y registro. */
  closing: {
    summary?: [number, number];
    compare?: [number, number];
    databars?: [number, number];
    cta?: [number, number];
  };
}
/**
 * Una cifra dicha mientras está la portada del titular (los primeros ≈ 3 s) no se pierde: su escena entra en cuanto la portada se despeja,
 * si se dijo en los últimos 4 s de la portada (lo que la persona acaba de oír). Lo dicho antes ya no se asocia a la imagen.
 */
const LOOKBACK = 4;
const MIN_SCENE = 1.6;
const MIN_CLOSE = 1.8; // duración mínima de cada pieza del cierre (s)
const MAX_CLOSE = 2.4; // y máxima
const OVERLAP = 0.25; // fundido entre escenas consecutivas (transición, no superposición de contenido)
const DATA_LAYOUTS = new Set(["stat", "compare", "rank", "databars", "summary", "change", "deposit"]);

const LEAD = new Set([
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "en",
  "un",
  "una",
  "y",
  "que",
  "se",
  "al",
  "a",
  "of",
  "the",
  "in",
  "and",
  "d'",
  "els",
  "les"
]);
const numOf = (s?: string) => {
  const m = s?.match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};
const fmt = (v: number, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(v);

/** Porcentajes pronunciados («11,9 %», o «11,9» y «%» en dos palabras) con el instante en que se dicen. */
export function percentFigures(
  chunks: DirChunk[],
  afterSec: number,
  known: DirectorInput["dataPoints"] = []
): DirFigure[] {
  const out: DirFigure[] = [];
  for (const ch of chunks) {
    if (ch.start + ch.duration < afterSec - LOOKBACK) continue;
    for (let k = 0; k < ch.words.length; k++) {
      const txt = ch.words[k]!.text;
      let m = /(-?\d+(?:[.,]\d+)?)\s?%/.exec(txt);
      if (!m && /%/.test(txt) && !/\d/.test(txt)) m = /(-?\d+(?:[.,]\d+)?)\s*$/.exec(ch.words[k - 1]?.text ?? "");
      // «52 por ciento» / «52 por cien» (como lo escribe un guion pensado para la voz): el mismo porcentaje
      let kn = k; // palabra de la cifra (el instante en que se dice)
      if (!m && /^(ciento|cien)[.,;:!?]*$/i.test(txt) && /^por$/i.test(ch.words[k - 1]?.text ?? "")) {
        m = /^(-?\d+(?:[.,]\d+)?)$/.exec(stripP(ch.words[k - 2]?.text ?? ""));
        kn = k - 2;
      }
      if (!m) continue;
      const value = parseFloat(m[1]!.replace(",", "."));
      if (!Number.isFinite(value)) continue;
      const chEnd = ch.start + ch.duration;
      const t = r3(Math.min(Math.max(ch.words[kn]!.start, ch.start, afterSec), chEnd - 0.2));
      // etiqueta: la de un dato verificado con ese valor; si no, hasta 2 palabras literales que siguen al «%» (sin artículos ni
      // preposiciones iniciales y sin pasar de la puntuación): «el 56 % de los jóvenes» → «Jóvenes»
      let label = known.find((p) => Math.abs(p.value - value) < 1e-6)?.label ?? "";
      if (!label) {
        const after: string[] = [];
        for (let j = k + 1; j < ch.words.length && after.length < 2; j++) {
          const raw = ch.words[j]!.text;
          const w = raw.replace(/[.,;:!?]+$/, "");
          if (!after.length && LEAD.has(w.toLowerCase())) {
            if (/[.,;:!?]$/.test(raw)) break;
            continue;
          }
          after.push(w);
          if (/[.,;:!?]$/.test(raw)) break;
        }
        label = cleanLabel(after.join(" "));
      }
      out.push({
        value,
        unit: "%",
        label: label.slice(0, 40),
        t,
        pre: ch.words.slice(Math.max(0, kn - 4), kn).map((w) => stripP(w.text).toLowerCase())
      });
    }
  }
  return out;
}

const FN_WORDS = new Set(
  "en de del con para por que y a al la el los las un una unos unas se su sus lo le les o u ni como más menos pero sobre entre hasta desde sin según tras ante bajo es son fue ha han hay muy ya qué cómo cuál cuáles cuánto cuánta cuántos cuántas dónde cuándo quién quiénes".split(
    " "
  )
);
/** Quita preposiciones/artículos del final (y del principio) de una etiqueta; si no queda ninguna palabra con contenido, devuelve «». */
export function cleanLabel(raw: string): string {
  const ws = raw
    .replace(/[.,;:!?]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  // adverbios en -mente («respectivamente», «aproximadamente») y relleno no son una etiqueta
  const filler = (w: string) =>
    FN_WORDS.has(w.toLowerCase()) || /^\p{L}{5,}mente$/u.test(w) || /^(casi|cerca|unos)$/i.test(w);
  while (ws.length && filler(ws[ws.length - 1]!)) ws.pop();
  while (ws.length && filler(ws[0]!)) ws.shift();
  if (!ws.some((w) => w.length >= 4 && !filler(w))) return "";
  const out = ws.join(" ").slice(0, 40);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const NUM_RE = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/;
const stripP = (w: string) => w.replace(/^[("«¿¡"“]+/, "").replace(/[.,;:!?)»"”]+$/, "");
/** «503.000» → 503000, «1,602» → 1.602, «11,9» → 11.9 (formato español). */
export function parseEsNumber(w: string): number | undefined {
  const m = NUM_RE.exec(stripP(w));
  if (!m) return undefined;
  const v = parseFloat(m[2] ? `${m[1]!.replace(/\./g, "")}.${m[2]}` : m[1]!.replace(/\./g, ""));
  return Number.isFinite(v) ? v : undefined;
}
const CURRENCY: Record<string, string> = {
  euro: "€",
  euros: "€",
  "€": "€",
  dólar: "$",
  dólares: "$",
  dolar: "$",
  dolares: "$",
  $: "$",
  libra: "£",
  libras: "£",
  "£": "£"
};
const MAGNITUDE = new Set(["mil", "millón", "millones", "billón", "billones", "miles"]);
const NOUN_UNIT = new Set(
  "puntos punto personas habitantes empleos viviendas años casos muertos víctimas trabajadores parados afiliados toneladas kilómetros km metros grados barriles unidades".split(
    " "
  )
);
/** Unidad que sigue a la cifra en `toks[k]`: «euros» → «€», «millones de euros» → «millones de €», «puntos» → «puntos». */
function unitAfter(toks: string[], k: number): { unit: string; used: number } {
  const t1 = (toks[k + 1] ?? "").toLowerCase();
  const sym = (x: string) => CURRENCY[stripP(x).toLowerCase()];
  if (sym(t1)) return { unit: sym(t1)!, used: 1 };
  if (MAGNITUDE.has(stripP(t1))) {
    const t2 = (toks[k + 2] ?? "").toLowerCase(),
      t3 = toks[k + 3] ?? "";
    if (t2 === "de" && sym(t3)) return { unit: `${stripP(t1)} de ${sym(t3)}`, used: 3 };
    if (sym(t2)) return { unit: `${stripP(t1)} ${sym(t2)}`, used: 2 };
    if (t2 === "de" && NOUN_UNIT.has(stripP(t3).toLowerCase()))
      return { unit: `${stripP(t1)} de ${stripP(t3)}`, used: 3 };
    return { unit: stripP(t1), used: 1 };
  }
  if (NOUN_UNIT.has(stripP(t1))) return { unit: stripP(t1), used: 1 };
  return { unit: "", used: 0 };
}
const isYear = (v: number, unit: string) => !unit && Number.isInteger(v) && v >= 1900 && v <= 2100;
const VERB_RE = /(ó|aron|ieron|ió|a|an|e|en)$/i;

/** Mapa «cifra → unidad» leído del texto de la noticia (para poner «€» cuando el guion dice «766.000» y la fuente «766.000 euros»). */
export function unitsFromText(text: string): Map<number, string> {
  const toks = text.split(/\s+/).filter(Boolean);
  const out = new Map<number, string>();
  for (let k = 0; k < toks.length; k++) {
    const v = parseEsNumber(toks[k]!);
    if (v === undefined || /%/.test(toks[k + 1] ?? "")) continue;
    const u = unitAfter(toks, k).unit;
    if (u && !out.has(v)) out.set(v, u);
  }
  return out;
}

/**
 * Cifras que NO son porcentajes (dinero, cantidades, puntos…) y cambios «de X a Y», con el instante en que se dicen.
 * Una cifra suelta cuenta si lleva unidad o es grande (≥ 1.000); los años no cuentan. La unidad sale del propio guion o, si falta,
 * de la noticia (`units`): nunca se inventa una moneda.
 */
export function quantityFigures(
  chunks: DirChunk[],
  afterSec: number,
  known: DirectorInput["dataPoints"] = [],
  units: Map<number, string> = new Map()
): { figures: DirFigure[]; changes: DirChange[] } {
  const figures: DirFigure[] = [];
  const changes: DirChange[] = [];
  // ventana de 2 trozos: «pasó de 503.000 a más de / 766.000…» puede partirse entre dos subtítulos; cada palabra se trata una sola vez
  const seen = new Set<string>();
  for (let ci = 0; ci < chunks.length; ci++) {
    const ch0 = chunks[ci]!;
    if (ch0.start + ch0.duration < afterSec - LOOKBACK) continue;
    const nxt = chunks[ci + 1];
    const ch: DirChunk = {
      start: ch0.start,
      duration: (nxt ? nxt.start + nxt.duration : ch0.start + ch0.duration) - ch0.start,
      words: [...ch0.words, ...(nxt?.words ?? [])]
    };
    const lim = ch0.words.length;
    const gid = (k: number) => (k < lim ? `${ci}:${k}` : `${ci + 1}:${k - lim}`);
    const toks = ch.words.map((w) => w.text);
    const chEnd = ch.start + ch.duration;
    const when = (k: number) => r3(Math.min(Math.max(ch.words[k]!.start, ch.start, afterSec), chEnd - 0.2));
    const nums: { k: number; v: number; unit: string; used: number }[] = [];
    for (let k = 0; k < toks.length; k++) {
      if (
        /%/.test(toks[k]!) ||
        /%/.test(toks[k + 1] ?? "") ||
        (/^por$/i.test(toks[k + 1] ?? "") && /^(ciento|cien)/i.test(toks[k + 2] ?? ""))
      )
        continue;
      const v = parseEsNumber(toks[k]!);
      if (v === undefined) continue;
      const u = unitAfter(toks, k);
      if (isYear(v, u.unit) || seen.has(gid(k))) continue;
      nums.push({ k, v, unit: u.unit, used: u.used });
    }
    const used = new Set<number>();
    // cambios: «de X a Y», «desde X hasta Y» (con «más de / menos de / unos» opcionales entre medias)
    for (let n = 0; n + 1 < nums.length; n++) {
      const a = nums[n]!,
        b = nums[n + 1]!;
      const before = stripP(toks[a.k - 1] ?? "").toLowerCase();
      const between = toks.slice(a.k + 1 + a.used, b.k).map((x) => stripP(x).toLowerCase());
      const linkOk =
        between.length >= 1 &&
        between.length <= 4 &&
        /^(a|hasta)$/.test(between[0]!) &&
        between.slice(1).every((x) => /^(más|menos|de|unos|casi|cerca|alrededor|unas)$/.test(x));
      if (!/^(de|desde)$/.test(before) || !linkOk || a.v === b.v) continue;
      const unit = b.unit || a.unit || units.get(b.v) || units.get(a.v) || "";
      // sujeto: palabras que preceden al verbo que antecede a «de» («El gasto público pasó de …» → «Gasto público»)
      let j = a.k - 2;
      const subj: string[] = [];
      if (j >= 0 && VERB_RE.test(stripP(toks[j]!)) && !FN_WORDS.has(stripP(toks[j]!).toLowerCase())) j--;
      for (; j >= 0 && subj.length < 4; j--) {
        if (/[.,;:!?]$/.test(toks[j]!)) break;
        subj.unshift(stripP(toks[j]!));
      }
      changes.push({ from: a.v, to: b.v, unit, subject: cleanLabel(subj.join(" ")), tFrom: when(a.k), tTo: when(b.k) });
      used.add(a.k);
      used.add(b.k);
      seen.add(gid(a.k));
      seen.add(gid(b.k));
      n++;
    }
    for (const x of nums) {
      if (used.has(x.k) || x.k >= lim) continue;
      seen.add(gid(x.k));
      const unit = x.unit || units.get(x.v) || "";
      // una cifra suelta cuenta si es grande o lleva una unidad de peso (dinero, magnitudes, puntos); «3 casos» no merece una escena
      const strong = /[€$£]|mil|millon|billon|puntos/.test(unit);
      if (!strong && x.v < (unit ? 100 : 1000)) continue;
      let label = known.find((p) => Math.abs(p.value - x.v) < 1e-6)?.label ?? "";
      // etiqueta: el sujeto que precede a la cifra («La deuda pública alcanza ya 1,6 billones» → «Deuda pública»); si no lo hay, las
      // palabras que la siguen. Todo literal del guion.
      if (!label) label = subjectBefore(toks, x.k);
      if (!label) label = cleanLabel(toks.slice(x.k + 1 + x.used, x.k + 4 + x.used).join(" "));
      figures.push({
        value: x.v,
        unit,
        label,
        t: when(x.k),
        pre: toks.slice(Math.max(0, x.k - 4), x.k).map((w) => stripP(w).toLowerCase())
      });
    }
  }
  return { figures, changes };
}

const SKIP_BEFORE = new Set(
  "ya hoy casi unos unas más menos de en a hasta un una el la los las cerca alrededor sólo solo".split(" ")
);
/** Sujeto literal de la frase antes de la cifra en `k`: se saltan adverbios/artículos y UN verbo; hasta 3 palabras sin cruzar puntuación. */
function subjectBefore(toks: string[], k: number): string {
  let j = k - 1;
  while (j >= 0 && SKIP_BEFORE.has(stripP(toks[j]!).toLowerCase()) && !/[.,;:!?]$/.test(toks[j]!)) j--;
  if (j < 0 || /[.,;:!?]$/.test(toks[j]!)) return "";
  const w = stripP(toks[j]!);
  if (!VERB_RE.test(w) || FN_WORDS.has(w.toLowerCase())) return "";
  j--;
  const subj: string[] = [];
  for (; j >= 0 && subj.length < 3; j--) {
    if (/[.,;:!?]$/.test(toks[j]!)) break;
    subj.unshift(stripP(toks[j]!));
  }
  return cleanLabel(subj.join(" "));
}

interface Cue {
  start: number;
  sc: PlannedScene;
  data: boolean;
  /** Cifra (porcentaje) a la que responde, si la hay. */
  fig?: DirFigure;
  /** Segunda cifra, si la escena es una comparativa. */
  cmpB?: DirFigure;
}

const hasValue = (sc: PlannedScene, v: number) =>
  // la recreación de un depósito ya enseña su capital, su tipo, su interés y cada cobro: esas cifras no tienen escena aparte
  (!!sc.deposit &&
    [sc.deposit.capital, sc.deposit.rate, sc.deposit.interest, sc.deposit.per].some(
      (d) => d !== undefined && Math.abs(d - v) < 1e-6
    )) ||
  (sc.layout === "stat" && sc.value !== undefined && Math.abs(sc.value - v) < 1e-6) ||
  (sc.layout === "compare" && (sc.items ?? []).some((it) => numOf(it.value) === v));

const changeScene = (c: DirChange, start: number): PlannedScene => ({
  layout: "change",
  icons: [],
  value: c.to,
  from: c.from,
  ...(c.unit ? { unit: c.unit } : {}),
  ...(c.subject ? { label: c.subject } : {}),
  // segundo (dentro de la escena) en que se dice el valor final: ahí empieza a crecer
  delay: r3(Math.max(0.5, c.tTo - start)),
  start: 0,
  end: 0
});
const statScene = (f: DirFigure): PlannedScene => ({
  layout: "stat",
  icons: [],
  value: f.value,
  unit: f.unit,
  ...(f.label ? { label: f.label } : {}),
  start: 0,
  end: 0
});
const PRE_STOP = new Set(
  "de del la el los las en a al un una unos unas y e o u que se su sus por con para sobre entre hasta desde como más menos es son fue ha han hay ya muy solo sólo the of in to a an and for on at by is are".split(
    " "
  )
);
/** Etiqueta de una cifra sin etiqueta propia: las últimas palabras (literales del guion) que la preceden, sin conectores; si no hay, «Dato n». */
export const figureLabel = (f: { label?: string; pre?: string[] }, datum: string, n: number): string => {
  if (f.label) return f.label;
  const w = (f.pre ?? []).map((x) => x.replace(/[^\p{L}\p{N}%-]/gu, "")).filter(Boolean);
  while (w.length && PRE_STOP.has(w[w.length - 1]!.toLowerCase())) w.pop();
  const tail = w.slice(-2).filter((x) => !PRE_STOP.has(x.toLowerCase()) && /\p{L}{3,}/u.test(x));
  const t = tail.join(" ");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : `${datum} ${n}`;
};
const compareScene = (a: DirFigure, b: DirFigure, lang: string, datum: string): PlannedScene => {
  const item = (f: DirFigure, k: number): PlannedItem => ({
    label: figureLabel(f, datum, k),
    value: fmt(f.value, lang),
    unit: f.unit
  });
  return { layout: "compare", icons: [], items: [item(a, 1), item(b, 2)], start: 0, end: 0 };
};

export function directScenes(inp: DirectorInput): DirectorOutput {
  const { duration, introEnd, lang } = inp;
  const units = inp.sourceText ? unitsFromText(inp.sourceText) : new Map<number, string>();
  // en un tutorial (conceptos de bolsa) los números del texto son parámetros («12 días», «70») y no datos: no se crean escenas de cifras
  const noFig = inp.figures === false;
  const pct = noFig ? [] : percentFigures(inp.chunks, introEnd, inp.dataPoints);
  const qty = noFig ? { figures: [], changes: [] } : quantityFigures(inp.chunks, introEnd, inp.dataPoints, units);
  const figures = [...pct, ...qty.figures].sort((a, b) => a.t - b.t);

  // ───────── 1. cuerpo: escenas del plan + una escena por cada porcentaje dicho ─────────
  let cues: Cue[] = inp.planned.map((sc) => ({ start: sc.start, sc: { ...sc }, data: DATA_LAYOUTS.has(sc.layout) }));
  const figCue = new Map<DirFigure, Cue>();
  for (const f of figures) {
    const cov = cues.find((c) => c.sc.start <= f.t + 2 && c.sc.end >= f.t - 0.5 && hasValue(c.sc, f.value));
    if (cov) {
      cov.fig = f;
      figCue.set(f, cov);
      continue;
    }
    const cue: Cue = { start: r3(Math.max(introEnd, f.t - 0.3)), sc: statScene(f), data: true, fig: f };
    cues.push(cue);
    figCue.set(f, cue);
  }
  // «pasó de 503.000 a más de 766.000»: la magnitud que cambia, con su unidad (€ si la dice el guion o la noticia)
  for (const ch of qty.changes)
    cues.push({
      start: r3(Math.max(introEnd, ch.tFrom - 0.3)),
      sc: changeScene(ch, r3(Math.max(introEnd, ch.tFrom - 0.3))),
      data: true
    });
  cues.sort((a, b) => a.start - b.start);

  // varios porcentajes seguidos → comparativa (A frente a B)
  for (let k = 1; k < figures.length; k++) {
    const a = figures[k - 1]!,
      b = figures[k]!;
    if (b.t - a.t > 5.5 || a.unit !== b.unit) continue;
    // solo se comparan cifras que se relacionan: casi a la vez, o con un enlace («frente a», «respecto a»…) y etiquetas con contenido
    const linked = (b.pre ?? []).some((w) =>
      /^(frente|respecto|contra|vs|mientras|comparado|comparada|aunque|pero)$/.test(w)
    );
    if (!(b.t - a.t < 2.2 || (linked && a.label && b.label))) continue;
    const ca = figCue.get(a),
      cb = figCue.get(b);
    // una escena propia que ya enseña la cifra (la recreación de un depósito) no se convierte en comparativa
    if (!ca || !cb || ca === cb || ca.sc.deposit || cb.sc.deposit) continue;
    const cmp = compareScene(a, b, lang, inp.text.datum);
    if (b.t - a.t < 2.2) {
      // casi a la vez: la comparativa entra ya con la primera cifra
      ca.sc = cmp;
      ca.cmpB = b;
      ca.data = true;
      cues = cues.filter((c) => c !== cb);
      figCue.set(b, ca);
    } else {
      cb.sc = cmp;
      cb.cmpB = b;
      cb.data = true;
    }
  }
  cues.sort((a, b) => a.start - b.start);
  // como mucho 2 comparativas seguidas: encadenar más cansa y mezcla asuntos distintos; la tercera pasa a cifra suelta
  let run = 0;
  for (const c of cues) {
    if (c.sc.layout !== "compare" || !c.cmpB) {
      run = 0;
      continue;
    }
    if (++run > 2 && c.fig) c.sc = statScene(c.cmpB);
  }

  // separación mínima: gana la escena que responde al texto (dato) sobre la de relleno; entre iguales se retrasa la posterior
  const body: Cue[] = [];
  for (const c of cues) {
    const prev = body[body.length - 1];
    if (prev && c.start - prev.start < MIN_SCENE) {
      if (c.data && !prev.data) {
        body.pop();
        const pp = body[body.length - 1];
        if (pp && c.start - pp.start < MIN_SCENE) c.start = r3(pp.start + MIN_SCENE);
      } else if (!c.data && prev.data) {
        continue;
      } else c.start = r3(prev.start + MIN_SCENE);
    }
    body.push(c);
  }

  // ───────── 2. cierre: resumen → comparación → llamada a la acción ─────────
  const pts = inp.dataPoints.filter((p) => Number.isFinite(p.value));
  const key: { label: string; value: number; unit: string }[] = [];
  const seen = new Set<string>();
  for (const p of pts) {
    const id = `${p.value}|${p.unit ?? ""}`;
    if (!seen.has(id)) {
      seen.add(id);
      key.push({ label: p.label, value: p.value, unit: p.unit ?? "" });
    }
  }
  for (const c of qty.changes) {
    const id = `${c.to}|${c.unit}`;
    if (!seen.has(id)) {
      seen.add(id);
      key.push({ label: c.subject || `${inp.text.datum} ${key.length + 1}`, value: c.to, unit: c.unit });
    }
  }
  for (const f of figures) {
    const id = `${f.value}|${f.unit}`;
    if (!seen.has(id)) {
      seen.add(id);
      key.push({ label: figureLabel(f, inp.text.datum, key.length + 1), value: f.value, unit: f.unit });
    }
  }
  const wantSummary = key.length >= 2;
  const comparable = (() => {
    const byUnit = new Map<string, typeof key>();
    // sin unidad no se sabe si dos cifras miden lo mismo («100.000 rublos al día» y «12.000 veces» salían enfrentadas): no se comparan
    for (const k of key) if (k.unit.trim()) byUnit.set(k.unit, [...(byUnit.get(k.unit) ?? []), k]);
    return [...byUnit.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length)[0];
  })();
  // si el cuerpo ya terminó con una comparativa de esas mismas cifras, la comparación del cierre no la repite
  const lastCompare = [...cues].reverse().find((c) => c.data && c.sc.layout === "compare");
  const pair = (sc?: PlannedScene) =>
    (sc?.items ?? [])
      .map((it) => numOf(it.value))
      .sort((a, b) => Number(a) - Number(b))
      .join("|");
  const closingPair = comparable
    ? pair({
        layout: "compare",
        icons: [],
        items: [...comparable]
          .sort((a, b) => b.value - a.value)
          .filter((_, k, arr) => k === 0 || k === arr.length - 1)
          .map((k) => ({ label: k.label, value: String(k.value) })),
        start: 0,
        end: 0
      })
    : "";
  const wantCompare = !!comparable && !(comparable.length === 2 && lastCompare && pair(lastCompare.sc) === closingPair);
  const useBars = (comparable?.length ?? 0) >= 3;

  // El cierre se reparte el tiempo que deja libre el cuerpo: nunca se come la escena de una cifra que aún se está diciendo
  // (la última escena de datos del cuerpo conserva ≥ 1,6 s) y cada pieza dura entre 1,8 y 2,4 s; si no caben, se descartan de
  // dentro hacia fuera: primero el resumen, luego la comparación; la llamada a la acción es lo último que se quita.
  const lastData = cues.reduce((m, c) => (c.data ? Math.max(m, c.start) : m), 0);
  const room = duration - Math.max(Math.max(introEnd, 0.5) + 3.0, lastData + 1.6);
  const plan = { summary: wantSummary, compare: wantCompare, cta: inp.cta };
  const count = () => Number(plan.summary) + Number(plan.compare) + Number(plan.cta);
  while (count() > 0 && room / count() < MIN_CLOSE) {
    if (plan.summary) plan.summary = false;
    else if (plan.compare) plan.compare = false;
    else plan.cta = false;
  }
  const len = count() ? r3(Math.min(MAX_CLOSE, room / count())) : 0;
  const endStart = r3(duration - len * count());
  const closing: DirectorOutput["closing"] = {};
  const tail: PlannedScene[] = [];
  let t = endStart;
  const push = (sc: PlannedScene, len: number, tag: keyof DirectorOutput["closing"]) => {
    tail.push({ ...sc, start: r3(t), end: r3(t + len) });
    closing[tag] = [r3(t), r3(t + len)];
    t = r3(t + len);
  };
  if (plan.summary)
    push(
      {
        layout: "summary",
        icons: [],
        text: inp.text.summary,
        items: key.slice(0, 3).map((k) => ({ label: k.label, value: fmt(k.value, lang), unit: k.unit })),
        start: 0,
        end: 0
      },
      len,
      "summary"
    );
  if (plan.compare && comparable) {
    if (useBars) push({ layout: "databars", icons: [], start: 0, end: 0 }, len, "databars");
    else {
      const sorted = [...comparable].sort((a, b) => b.value - a.value);
      const hi = sorted[0]!,
        lo = sorted[sorted.length - 1]!;
      const f = (k: typeof hi): DirFigure => ({ value: k.value, unit: k.unit, label: k.label, t: 0 });
      push(compareScene(f(hi), f(lo), lang, inp.text.datum), len, "compare");
    }
  }
  if (plan.cta)
    push({ layout: "cta", icons: [], text: inp.text.question, label: inp.text.save, start: 0, end: 0 }, len, "cta");

  // el cuerpo termina donde empieza el cierre; una escena que quedaría con < 1,2 s se descarta
  const head = body.filter((c) => c.start <= endStart - 1.2);
  const scenes: PlannedScene[] = [...head.map((c) => ({ ...c.sc, start: r3(c.start), end: 0 })), ...tail];
  scenes.forEach((sc, k) => {
    const next = scenes[k + 1];
    const lap = sc.layout === "concept" ? 0.9 : OVERLAP; // tras un concepto el fundido es lento (clase)
    if (k < head.length) sc.end = r3(next ? next.start + lap : duration);
    else sc.end = k === scenes.length - 1 ? r3(duration) : r3(sc.end + OVERLAP);
  });
  // si no hay cierre, la última escena llega hasta el final
  if (scenes.length && !tail.length) scenes[scenes.length - 1]!.end = r3(duration);
  return { scenes, figures, closing };
}
