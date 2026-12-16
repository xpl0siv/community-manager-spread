/** Reglas editoriales puras: palabras clave, gancho, literalidad, densificado y reparto de escenas. */
import type { ChartSeries, PlannedScene } from "../../scenes.js";
import { fold } from "@cms/domain/text";
import { r3 } from "./plan.js";
import type { SceneBase } from "../../project.js";

/** Escena sin cambios más de este tiempo → se parte (cita) o recibe «cambios de la voz» (resto). */
export const HOLD_MAX = 9;

export const DENSIFY_SKIP = new Set([
  "concept",
  "deposit",
  "cta",
  "summary",
  "databars",
  "chart",
  "score",
  "indic",
  "quake",
  "map",
  "local",
  "person",
  "fact",
  "table",
  "round",
  "moves",
  "crests",
  "venue",
  "recap",
  "preview",
  "rank",
  "compare"
]);

/** Parte una frase en cláusulas de ≥ 3 palabras por comas, punto y coma o dos puntos (la primera cláusula es la frase entera si no hay ninguna). */
export function clauses(sentence: string): string[] {
  const raw = sentence
    .split(/(?<=[,;:])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const out: string[] = [];
  let acc = "";
  for (const part of raw) {
    acc = acc ? `${acc} ${part}` : part;
    if (acc.split(/\s+/).length >= 3) {
      out.push(acc);
      acc = "";
    }
  }
  if (acc) {
    if (out.length) out[out.length - 1] += ` ${acc}`;
    else out.push(acc);
  }
  // la frase completa va primero: marca el inicio de la frase; las cláusulas siguientes (salvo la primera, que coincide) marcan sus propios cambios
  return out.length > 1 ? [out[0]!, ...out.slice(1)] : [sentence];
}

/** Layouts que se pueden repartir en tramos sin datos nuevos (los demás llevan datos reales propios y no se tocan). */
export const SPLIT_OK = new Set([
  "hero",
  "travel",
  "stat",
  "alert",
  "crowd",
  "rise",
  "fall",
  "duo",
  "steps",
  "change",
  "place"
]);

/** Una escena que dura más de esto se reparte por frases (tramos de ~2,5-5 s con una idea cada uno). */
export const SPLIT_MIN = 5;

/**
 * PLAN DE ESCENAS DETERMINISTA para escenas largas: se corta en las frases que la voz pronuncia (≥ 2,2 s entre cortes) y cada tramo recibe la escena que
 * sugiere SU frase (cifra, icono, alerta…) o, si no sugiere nada, los iconos de la escena madre en otra composición. Nunca dos tramos seguidos con la
 * misma composición e iconos. Solo usa el texto del guion (literal) y tiempos: no cuesta nada al render.
 */
export function relayout(
  sc: PlannedScene,
  starts: { t: number; text: string }[],
  infer?: (sentence: string, span: number) => Omit<PlannedScene, "start" | "end"> | undefined
): PlannedScene[] {
  if (sc.end - sc.start <= SPLIT_MIN || !SPLIT_OK.has(sc.layout) || !infer) return [sc];
  const cuts: { t: number; text: string }[] = [];
  for (const m of starts) {
    const last = cuts.at(-1)?.t ?? sc.start;
    if (m.t >= sc.start + 2 && m.t <= sc.end - 2 && m.t - last >= 2.2) cuts.push(m);
  }
  if (!cuts.length) return [sc];
  const out: PlannedScene[] = [{ ...sc, end: r3(cuts[0]!.t - 0.15) }];
  const alt = ["hero", "duo", "alert"];
  cuts.forEach((m, k) => {
    const next = cuts[k + 1];
    const base = { start: r3(m.t - 0.15), end: next ? r3(next.t - 0.15) : sc.end };
    const prev = out[out.length - 1]!;
    let seg: PlannedScene | undefined;
    const got = infer(m.text, r3((next?.t ?? sc.end) - m.t));
    // los esquemas y ejemplos de código del catálogo también valen como tramo (el que decide si caben es `infer`, con la duración del tramo)
    if (
      got &&
      (SPLIT_OK.has(got.layout) || got.layout === "flow" || got.layout === "code") &&
      !(got.layout === prev.layout && got.icons?.join() === prev.icons.join())
    )
      seg = { ...got, icons: got.icons ?? [], ...base } as PlannedScene;
    if (!seg && !sc.icons.length) {
      // sin idea propia y la escena madre no tiene iconos (una cifra, una alerta): una tarjeta de icono vacía no dice nada; sigue el tramo anterior
      prev.end = base.end;
      return;
    }
    if (!seg) {
      // sin idea propia: mismos iconos de la escena madre con otra composición, rotando
      const layout = alt.find((l) => l !== prev.layout) ?? "hero";
      seg = { layout, icons: sc.icons.length ? [...sc.icons].reverse() : [], ...base } as PlannedScene;
    }
    out.push(seg);
  });
  return out;
}

/**
 * Escenas largas con dinamismo: una cita se parte en una cita por frase (cada una entra cuando la voz llega a ella) y las demás reciben «cambios»
 * (la frase corta, literal, que aparece cuando la voz llega a ella). Solo mira tiempos y texto del guion: no cuesta nada al render.
 */
export function densifyScenes(
  scenes: PlannedScene[],
  sentences: string[],
  timeline: { startOf(fragment: string, from?: number): { t: number; pos: number } | undefined },
  /** Escena que sugiere el texto de UNA frase (icono, cifra…; `span` = segundos del tramo); si falta, el tramo nuevo repite los iconos de la escena madre. */
  infer?: (sentence: string, span: number) => Omit<PlannedScene, "start" | "end"> | undefined
): PlannedScene[] {
  const starts: { t: number; text: string }[] = [];
  let from = 0;
  // frases y, dentro de ellas, cláusulas (tras coma, punto y coma o dos puntos): así una escena de una sola frase larga también puede cambiar
  for (const text of sentences.flatMap(clauses)) {
    const h = timeline.startOf(text, from);
    if (!h) continue;
    from = h.pos + 1;
    starts.push({ t: h.t, text });
  }
  const out: PlannedScene[] = [];
  for (const sc0 of scenes) {
    for (const sc of relayout(sc0, starts, infer)) {
      if (sc.end - sc.start <= HOLD_MAX || DENSIFY_SKIP.has(sc.layout)) {
        out.push(sc);
        continue;
      }
      const marks: { t: number; text: string }[] = [];
      for (const m of starts) {
        const last = marks.at(-1)?.t ?? sc.start;
        if (m.t > sc.start + 2.5 && m.t < sc.end - 2 && m.t - last >= 3.5) marks.push(m);
      }
      if (!marks.length) {
        out.push(sc);
        continue;
      }
      if (sc.layout === "quote") {
        const cut = [sc.start, ...marks.map((m) => r3(m.t - 0.2))];
        cut.forEach((a, k) => {
          const b = cut[k + 1];
          const part: PlannedScene = { ...sc, start: a, end: b !== undefined ? r3(b + 0.25) : sc.end };
          if (k > 0) {
            part.text = marks[k - 1]!.text.slice(0, 150);
            delete part.by;
          }
          out.push(part);
        });
      } else {
        out.push({
          ...sc,
          beats: marks.slice(0, 3).map((m) => ({
            t: r3(m.t),
            text: m.text
              .replace(/[.!?…¿¡]+/g, "")
              .split(/\s+/)
              .slice(0, 7)
              .join(" ")
          }))
        });
      }
    }
  }
  return out;
}

/** Construye el plan nativo. Misma entrada y misma salida informativa que `buildProject`. */

export const COVER_STOP = new Set(
  "el la los las un una unos unas de del al a en y e o u que se su sus por para con sin sobre entre tras como más mas pero si no ya es son fue ha han hay lo le les me te nos este esta estos estas ese esa eso aquel desde hasta ante bajo según cada todo toda todos todas muy ni ser the of to in on at and or for with from by is are was be it its this that as an els les dels amb per un una i o explicado explicada explicados fácil facil qué cómo".split(
    " "
  )
);

export interface CoverKey {
  /** Texto a mostrar (p. ej. «11,9 %»). */
  text: string;
  /** Posición (índices de palabra del titular, ambos incluidos). */
  from: number;
  to: number;
}

/**
 * Palabras principales del titular para la portada «por fases»: primero las cifras (con su «%» o unidad pegada), luego los nombres
 * propios y, si no hay, la palabra con más peso. Máximo 2, la de más peso primero. Todo es literal del titular.
 */
export function keyWords(title: string): CoverKey[] {
  const ws = title.split(/\s+/).filter(Boolean);
  const cand: (CoverKey & { score: number })[] = [];
  for (let k = 0; k < ws.length; k++) {
    const w = ws[k]!.replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
    if (!w) continue;
    if (/\d/.test(w)) {
      // «11,9 %» / «11,9 millones» / «3.000 €»: la unidad se queda con su cifra
      const next = ws[k + 1]?.replace(/[.,;:!?)"”»]+$/g, "") ?? "";
      const unit = /^(%|€|\$|£|millones|millón|mil|euros|dólares|puntos|años|meses|días)$/i.test(next) ? next : "";
      // «IBEX 35», «COVID 19»: una sigla en mayúsculas pegada a la cifra es su nombre, no una cifra suelta
      const prev = (ws[k - 1] ?? "").replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
      const tag = !unit && /^[A-ZÁÉÍÓÚÑÜ]{2,}$/.test(prev) ? prev : "";
      cand.push({
        text: `${tag ? `${tag} ` : ""}${w}${unit ? ` ${unit}` : ""}`,
        from: tag ? k - 1 : k,
        to: unit ? k + 1 : k,
        score: 100 + w.length
      });
      if (unit) k++;
      continue;
    }
    if (COVER_STOP.has(w.toLowerCase()) || w.length < 3) continue;
    if (/^[A-ZÁÉÍÓÚÑÜ]{2,}$/.test(w) && /\d/.test(ws[k + 1] ?? "")) continue; // la sigla va con su cifra
    // mayúscula tras «:», «.», «!», «?» o «·» = inicio de frase, no nombre propio («Serie 4: Deja de usar enum»)
    const sentenceStart = k === 0 || /[:.!?…·]$/.test(ws[k - 1]!);
    const proper = !sentenceStart && /^[A-ZÁÉÍÓÚÑÜ]/.test(w);
    cand.push({ text: w, from: k, to: k, score: (proper ? 40 : 0) + w.length });
  }
  if (!cand.length) return [];
  // una palabra repetida en el titular («Envolvente alcista y Envolvente bajista») no ocupa los dos golpes, y cuenta
  // donde aparece PRIMERO (así la portada sabe que abre el titular)
  const first = new Map<string, CoverKey>();
  for (const c of cand) if (!first.has(fold(c.text))) first.set(fold(c.text), c);
  const seen = new Set<string>();
  const best = [...cand]
    .sort((a, b) => b.score - a.score)
    .filter((c) => !seen.has(fold(c.text)) && seen.add(fold(c.text)))
    .map((c) => ({ ...c, from: first.get(fold(c.text))!.from, to: first.get(fold(c.text))!.to }))
    .slice(0, 2);
  // la 2.ª solo si merece un golpe propio (cifra, nombre propio o palabra larga)
  const picked = best.filter((c, k) => k === 0 || c.score >= 7);
  // la de más peso (la cifra, si la hay) va primera y es la más grande
  return picked.map(({ text, from, to }) => ({ text, from, to }));
}

export function hookPhrase(script: string): string {
  const first = (
    script
      .replace(/\s+/g, " ")
      .trim()
      .match(/[^.!?…]+/) ?? [""]
  )[0]!.trim();
  const w = first.split(" ").filter(Boolean);
  return (w.length <= 14 ? w : w.slice(0, 12)).join(" ");
}

/** Devuelve `t` (recortado) solo si aparece literalmente en el guion (sin distinguir mayúsculas ni espacios repetidos). */
export function literalIn(script: string, t: string | undefined): string | undefined {
  const n = (x: string) => x.replace(/\s+/g, " ").trim().toLowerCase();
  return t && n(t) && n(script).includes(n(t)) ? t.replace(/\s+/g, " ").trim() : undefined;
}

/** Inserta una escena de datos reales: sustituye una ilustración de subida/bajada o se añade tras la primera escena (máx. 8). */
/** Capas de «solo un icono con su placa»: lo contrario de las escenas que enseñan algo (esquemas, código, datos, gráficos, conceptos). */
export const ICON_ONLY = new Set([
  "hero",
  "duo",
  "crowd",
  "orbit",
  "travel",
  "place",
  "alert",
  "rise",
  "fall",
  "quote",
  "headline"
]);

/** Fracción (0-1) del tiempo de escenas que es solo icono: la métrica para saber cuánto del vídeo es animación con contenido. */
export function iconShare(planned: { layout: string; start: number; end: number }[]): number {
  const total = planned.reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
  if (!total) return 0;
  const icon = planned.filter((s) => ICON_ONLY.has(s.layout)).reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
  return Math.round((icon / total) * 100) / 100;
}

export function withScene(specs: SceneBase[], base: SceneBase): SceneBase[] {
  const k = specs.findIndex((x) => x.layout === "rise" || x.layout === "fall");
  if (k >= 0)
    return specs.map((x, j) =>
      j === k ? { ...base, anchor: base.anchor ?? x.anchor, keyword: base.keyword ?? x.keyword } : x
    );
  if (specs.length < 8) return [...specs.slice(0, 1), base, ...specs.slice(1)];
  const h = specs.findIndex((x) => x.layout === "hero" || x.layout === "duo");
  return specs.map((x, j) => (j === (h >= 0 ? h : 1) ? base : x));
}

export function withChart(specs: SceneBase[], market: ChartSeries): SceneBase[] {
  return withScene(specs, { layout: "chart", icons: [], chart: market });
}

export const DATA_SCENES = [
  "chart",
  "score",
  "indic",
  "quake",
  "map",
  "concept",
  "local",
  "person",
  "rank",
  "table",
  "round",
  "moves",
  "crests",
  "venue",
  "recap",
  "preview",
  "fact"
] as const;

export const DATA_SCENE_RESULT = {
  chart: "line",
  score: "score",
  indic: "indic",
  quake: "quake",
  map: "map",
  concept: "concept",
  local: "local",
  person: "person",
  rank: "rank",
  table: "table",
  round: "round",
  moves: "moves",
  crests: "crests",
  venue: "venue",
  recap: "recap",
  preview: "preview",
  fact: "fact"
} as const;
