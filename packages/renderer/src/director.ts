import type { PlannedItem, PlannedScene } from "./scenes.js";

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

const r3 = (n: number) => +n.toFixed(3);
const MIN_SCENE = 1.6;
const MIN_CLOSE = 1.8; // duración mínima de cada pieza del cierre (s)
const MAX_CLOSE = 2.4; // y máxima
const OVERLAP = 0.25; // fundido entre escenas consecutivas (transición, no superposición de contenido)
const DATA_LAYOUTS = new Set(["stat", "compare", "rank", "databars", "summary"]);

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
    if (ch.start + ch.duration < afterSec + 0.6) continue;
    for (let k = 0; k < ch.words.length; k++) {
      const txt = ch.words[k]!.text;
      let m = /(-?\d+(?:[.,]\d+)?)\s?%/.exec(txt);
      if (!m && /%/.test(txt) && !/\d/.test(txt)) m = /(-?\d+(?:[.,]\d+)?)\s*$/.exec(ch.words[k - 1]?.text ?? "");
      if (!m) continue;
      const value = parseFloat(m[1]!.replace(",", "."));
      if (!Number.isFinite(value)) continue;
      const chEnd = ch.start + ch.duration;
      const t = r3(Math.min(Math.max(ch.words[k]!.start, ch.start, afterSec), chEnd - 0.2));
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
        label = after.join(" ").trim();
        if (label) label = label.charAt(0).toUpperCase() + label.slice(1);
      }
      out.push({ value, unit: "%", label: label.slice(0, 40), t });
    }
  }
  return out;
}

interface Cue {
  start: number;
  sc: PlannedScene;
  data: boolean;
  /** Cifra (porcentaje) a la que responde, si la hay. */
  fig?: DirFigure;
}

const hasValue = (sc: PlannedScene, v: number) =>
  (sc.layout === "stat" && sc.value !== undefined && Math.abs(sc.value - v) < 1e-6) ||
  (sc.layout === "compare" && (sc.items ?? []).some((it) => numOf(it.value) === v));

const statScene = (f: DirFigure): PlannedScene => ({
  layout: "stat",
  icons: [],
  value: f.value,
  unit: f.unit,
  ...(f.label ? { label: f.label } : {}),
  start: 0,
  end: 0
});
const compareScene = (a: DirFigure, b: DirFigure, lang: string, datum: string): PlannedScene => {
  const item = (f: DirFigure, k: number): PlannedItem => ({
    label: f.label || `${datum} ${k}`,
    value: fmt(f.value, lang),
    unit: f.unit
  });
  return { layout: "compare", icons: [], items: [item(a, 1), item(b, 2)], start: 0, end: 0 };
};

export function directScenes(inp: DirectorInput): DirectorOutput {
  const { duration, introEnd, lang } = inp;
  const figures = percentFigures(inp.chunks, introEnd, inp.dataPoints);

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
  cues.sort((a, b) => a.start - b.start);

  // varios porcentajes seguidos → comparativa (A frente a B)
  for (let k = 1; k < figures.length; k++) {
    const a = figures[k - 1]!,
      b = figures[k]!;
    if (b.t - a.t > 5.5) continue;
    const ca = figCue.get(a),
      cb = figCue.get(b);
    if (!ca || !cb || ca === cb) continue;
    const cmp = compareScene(a, b, lang, inp.text.datum);
    if (b.t - a.t < 2.2) {
      // casi a la vez: la comparativa entra ya con la primera cifra
      ca.sc = cmp;
      ca.data = true;
      cues = cues.filter((c) => c !== cb);
      figCue.set(b, ca);
    } else {
      cb.sc = cmp;
      cb.data = true;
    }
  }
  cues.sort((a, b) => a.start - b.start);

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
  for (const f of figures) {
    const id = `${f.value}|${f.unit}`;
    if (!seen.has(id)) {
      seen.add(id);
      key.push({ label: f.label || `${inp.text.datum} ${key.length + 1}`, value: f.value, unit: f.unit });
    }
  }
  const wantSummary = key.length >= 2;
  const comparable = (() => {
    const byUnit = new Map<string, typeof key>();
    for (const k of key) byUnit.set(k.unit, [...(byUnit.get(k.unit) ?? []), k]);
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
    if (k < head.length) sc.end = r3(next ? next.start + OVERLAP : duration);
    else sc.end = k === scenes.length - 1 ? r3(duration) : r3(sc.end + OVERLAP);
  });
  // si no hay cierre, la última escena llega hasta el final
  if (scenes.length && !tail.length) scenes[scenes.length - 1]!.end = r3(duration);
  return { scenes, figures, closing };
}
