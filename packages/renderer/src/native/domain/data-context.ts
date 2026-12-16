/**
 * DATOS ↔ CONTEXTO en los vídeos con gráfico de bolsa: mientras la voz habla de datos (cifras, el índice, las empresas) se ve el
 * GRÁFICO; cuando deja los datos y da CONTEXTO (la causa, lo que dice un analista…) entran escenas de iconos sacadas de sus palabras, y
 * al volver a los datos vuelve el gráfico. Antes el gráfico se quedaba quieto todo el vídeo (Shorts de bolsa) o caía justo en la frase
 * de contexto (noticias). Solo reparte escenas: nada nuevo se escribe en pantalla.
 */
import { numOf } from "./format.js";
import { r3 } from "./plan.js";
import { clauses } from "./editorial.js";
import { ideas, isDataSentence } from "./data-sentence.js";
import type { ChartFacts } from "./data-sentence.js";
import type { PlannedScene } from "../../scenes.js";

/** Escenas del cierre (no se tocan). */
const CLOSING = new Set(["summary", "compare", "databars", "cta", "change"]);
/** Un tramo de contexto necesita al menos esto para merecer escena propia (si no, se queda el gráfico). */
export const MIN_CONTEXT = 3;
/** Cada escena de iconos dura al menos esto (las ideas se agrupan hasta llegar): una idea, una escena. */
const MIN_ICON_SCENE = 2.2;
/** Con dos menciones en un tramo, cada una tiene al menos esto. */
const MIN_SPLIT = 1.7;

type Timeline = { startOf(fragment: string, from?: number): { t: number; pos: number } | undefined };

/**
 * Cuándo empieza cada cláusula hablada (s) con su texto. `per` (opcional) clasifica cada frase y dice cómo partir sus cláusulas.
 */
export function spokenClauses(
  sentences: string[],
  timeline: Timeline,
  per?: (sentence: string) => { data: boolean; split: (clause: string) => string[] }
): { t: number; text: string; data: boolean; pos: number }[] {
  const out: { t: number; text: string; data: boolean; pos: number }[] = [];
  let from = 0;
  for (const sentence of sentences) {
    const p = per?.(sentence) ?? { data: false, split: (c: string) => [c] };
    for (const text of clauses(sentence).flatMap((c) => p.split(c))) {
      const h = timeline.startOf(text, from);
      if (!h) continue;
      from = h.pos + 1;
      out.push({ t: h.t, text, data: p.data, pos: h.pos });
    }
  }
  return out;
}

/** Escenas del plan que solo ilustran con iconos (las que se pueden reutilizar como contexto junto al gráfico). */
const PLAN_ICONS = new Set(["hero", "duo", "travel", "crowd", "orbit", "rise", "fall"]);
const PLAN_FIGURES = new Set(["stat", "compare"]);

type Infer = (text: string) => Omit<PlannedScene, "start" | "end"> | undefined;

/**
 * Reparte el cuerpo del vídeo (de la primera escena al cierre) entre el gráfico y escenas de contexto. `timeline.startOf` da cuándo
 * empieza cada frase; `infer` propone una escena de iconos para un texto (sin ella, ese tramo se queda con el gráfico).
 */
export function alternateDataContext(
  planned: PlannedScene[],
  o: {
    sentences: string[];
    timeline: Timeline;
    names: string[];
    infer: Infer;
    /** Escenas propias de lo que menciona el texto (fuente, fecha, porcentaje…), por orden; ver mentions.ts. */
    mentions?: (text: string) => { at: number; scene: Omit<PlannedScene, "start" | "end"> }[];
    /** Escenas del plan original (antes del director): sus iconos mandan en el tramo que cubren. Si falta, las de `planned`. */
    plan?: PlannedScene[];
    /** Lo graficado (rango y variación): las cifras ajenas a él son contexto. */
    chart?: ChartFacts;
  }
): PlannedScene[] {
  const chart = planned.find((s) => s.layout === "chart");
  // el cierre es el BLOQUE FINAL de escenas de cierre: una comparativa del cuerpo (dos cifras de una frase) no corta el reparto ahí
  let closeAt = planned.length;
  while (closeAt > 0 && CLOSING.has(planned[closeAt - 1]!.layout)) closeAt--;
  if (closeAt === planned.length) closeAt = -1;
  const body = closeAt < 0 ? planned : planned.slice(0, closeAt);
  if (!chart || !body.length) return planned;
  const t0 = body[0]!.start,
    t1 = closeAt < 0 ? planned.at(-1)!.end : planned[closeAt]!.start;
  // cuándo empieza cada cláusula (con su frase, para saber si es de datos o de contexto); el contexto, partido en ideas
  const marks = spokenClauses(o.sentences, o.timeline, (sentence) => {
    const data = isDataSentence(sentence, o.names, o.chart);
    return { data, split: data ? (c: string) => [c] : ideas };
  });
  const inBody = marks.filter((m) => m.t < t1 - 0.5);
  // tramos seguidos del mismo tipo
  type Seg = { start: number; end: number; data: boolean; parts: { t: number; text: string }[] };
  const segs: Seg[] = [];
  inBody.forEach((m, k) => {
    const end = Math.min(t1, inBody[k + 1]?.t ?? t1);
    const last = segs.at(-1);
    if (last && last.data === m.data) {
      last.end = end;
      last.parts.push(m);
    } else segs.push({ start: Math.max(t0, m.t), end, data: m.data, parts: [m] });
  });
  if (segs[0]) segs[0].start = t0;
  const out: PlannedScene[] = [];
  // los iconos que el PLAN (director o analista) puso en ese tramo mandan sobre los que se deducen por palabras («millones» → hucha);
  // la escena de iconos del plan que más se solapa con el tramo, si no repite la anterior
  // (o su escena de cifra, si el tramo dice un número: «con unos 172.000 millones» se ve como la cifra del plan, con su rótulo)
  const planIcons = (a: number, b: number, text: string): Omit<PlannedScene, "start" | "end"> | undefined => {
    const over = (x: PlannedScene) => Math.min(b, x.end) - Math.max(a, x.start);
    // la cifra de una escena «stat» tiene que decirse en el tramo (172000 ↔ «172.000»; 2.5 ↔ «2,5»)
    const said = text.replace(/(?<=\d)\.(?=\d{3})/g, "").replace(/(?<=\d),(?=\d)/g, ".");
    const fits = (x: PlannedScene) =>
      PLAN_ICONS.has(x.layout)
        ? x.icons.length > 0
        : x.layout === "stat"
          ? x.value !== undefined && said.includes(String(x.value))
          : PLAN_FIGURES.has(x.layout) &&
            (x.items ?? []).some((it) => {
              const v = numOf(it.value);
              return v !== undefined && said.includes(String(v));
            });
    const best = (o.plan ?? body).filter((x) => fits(x) && over(x) > 0).sort((x, y) => over(y) - over(x))[0];
    if (!best || best === lastPlan) return undefined;
    lastPlan = best;
    const { start: _s, end: _e, ...rest } = best;
    return rest;
  };
  let lastPlan: PlannedScene | undefined;
  const add = (sc: Omit<PlannedScene, "start" | "end">, a: number, b: number) => {
    const prev = out.at(-1);
    // el gráfico que sigue al gráfico se alarga (no se vuelve a dibujar)
    if (prev && prev.layout === "chart" && sc.layout === "chart") prev.end = r3(b);
    else out.push({ ...sc, start: r3(a), end: r3(b) } as PlannedScene);
  };
  for (const s of segs) {
    if (s.end <= s.start) continue;
    if (s.data || s.end - s.start < MIN_CONTEXT) {
      add(chart, s.start, s.end);
      continue;
    }
    // contexto: ideas agrupadas en escenas de ≥ 2,2 s, cada una con los iconos de lo que se dice
    let acc: { start: number; text: string } | undefined;
    s.parts.forEach((p, k) => {
      const a = acc ?? { start: Math.max(s.start, p.t), text: "" };
      acc = { start: a.start, text: `${a.text} ${p.text}`.trim() };
      const next = s.parts[k + 1]?.t ?? s.end;
      const long = next - acc.start >= MIN_ICON_SCENE && s.end - next >= MIN_ICON_SCENE * 0.6;
      if (long || k === s.parts.length - 1) {
        const end = k === s.parts.length - 1 ? s.end : next;
        // lo que se MENCIONA manda (una o dos escenas, repartiendo el tramo por dónde se dice cada cosa); si no, los iconos
        const ms = o.mentions?.(acc.text) ?? [];
        const cut = ms[1]
          ? Math.max(acc.start + MIN_SPLIT, Math.min(end - MIN_SPLIT, acc.start + (end - acc.start) * ms[1].at))
          : 0;
        if (ms[1] && end - acc.start >= 2 * MIN_SPLIT) {
          add(ms[0]!.scene, acc.start, cut);
          add(ms[1].scene, cut, end);
        } else add(ms[0]?.scene ?? planIcons(acc.start, end, acc.text) ?? o.infer(acc.text) ?? chart, acc.start, end);
        acc = undefined;
      }
    });
  }
  // nada que cambiar, o el reparto se quedaría sin gráfico (la voz no lo nombra ni da cifras): se deja como estaba
  if (!out.some((s) => s.layout !== "chart") || !out.some((s) => s.layout === "chart")) return planned;
  keepPinned(out, body);
  // pequeño solape entre escenas (como el director): la siguiente entra antes de que la anterior se vaya
  out.forEach((s, k) => {
    if (out[k + 1]) s.end = r3(out[k + 1]!.start + 0.25);
  });
  return closeAt < 0 ? out : [...out, ...planned.slice(closeAt)];
}

/** Escenas propias que el reparto gráfico/contexto no puede tapar: se quedan en su sitio y lo de alrededor se recorta. */
const PINNED = new Set(["deposit"]);
function keepPinned(out: PlannedScene[], body: PlannedScene[]) {
  for (const p of body.filter((x) => PINNED.has(x.layout))) {
    for (let k = out.length - 1; k >= 0; k--) {
      const s = out[k]!;
      if (s.end <= p.start || s.start >= p.end) continue;
      // lo que queda antes y después de la escena fija (si dura algo) sigue; lo que cae dentro se va
      const before = s.start < p.start - 1 ? { ...s, end: p.start } : undefined;
      const after = s.end > p.end + 1 ? { ...s, start: p.end } : undefined;
      out.splice(k, 1, ...[before, after].filter((x): x is PlannedScene => !!x));
    }
    const at = out.findIndex((s) => s.start >= p.start);
    out.splice(at < 0 ? out.length : at, 0, { ...p });
  }
}
