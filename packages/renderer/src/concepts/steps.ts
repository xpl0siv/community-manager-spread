/** Pasos visuales de un concepto y revisión del guion visual. */
import { LINE_WORDS, RING_WORDS, escRx, sNorm, splitSentences } from "./narration.js";
import { CONCEPT_BY_ID } from "./catalog.js";
import { patternCandles } from "./patterns.js";
import type { BuildResult } from "../project.js";

// ───────────────────────── guion visual por frase (tiempos ABSOLUTOS de la voz) ─────────────────────────
/** Instantes (s) en los que entra cada elemento del dibujo de un concepto, sacados de cuándo dice la voz cada frase. */
export interface ConceptSteps {
  /** Rectas, niveles, medias o el indicador (lo que «se ve»). */
  lines?: number;
  /** La vela o la señal clave rodeada. */
  ring?: number;
  /** Los puntos donde el precio toca la recta (cuando se habla de «toques» o de «al menos tres mínimos»). */
  touches?: number;
  /** La escalera de máximos y mínimos de una tendencia (cuando la definición habla de ellos). */
  swings?: number;
  /** Segunda mención de los toques («con solo dos puntos no confirma nada; cuantos más toques…»): los puntos laten otra vez. */
  touchesAgain?: number;
  /** La vela siguiente que confirma un patrón de velas. */
  confirm?: number;
  /** Un nivel nombrado por la voz en un patrón de velas («coincide con una resistencia»): se dibuja en el máximo o el mínimo de la vela clave. */
  level?: { t: number; word: string; side: "high" | "low" };
}

const TOUCH_KINDS = new Set(["uptrend", "downtrend", "channel", "support", "resistance"]);

/**
 * Guion visual de un bloque: qué elemento entra con qué frase. `times[k]` es el instante en que la voz EMPIEZA la frase k del bloque. Con el plan
 * de clase manda el papel de la frase (`se_ve` → líneas, `se_lee` → señal); si no, las palabras. En los patrones de velas la vela clave se rodea
 * cuando se DESCRIBE (en la definición), y la vela siguiente cuando se habla de confirmarla.
 */
export function conceptSteps(kind: string, sents: { role?: string; text: string }[], times: number[]): ConceptSteps {
  if (!sents.length || times.length !== sents.length) return {};
  const n = sents.map((s) => sNorm(s.text));
  const fam = CONCEPT_BY_ID.get(kind)?.family;
  const shape = patternCandles(kind);
  const out: ConceptSteps = {};
  const role = (r: string) => sents.findIndex((s) => s.role === r);
  let li = role("se_ve");
  if (li < 0) {
    const see = n.findIndex((s, k) => k >= 1 && /se ve|grafico|veras|ves /.test(s));
    li = see >= 1 ? see : n.findIndex((s, k) => k >= 1 && LINE_WORDS.test(s));
  }
  const hasLines =
    shape.segs.length + shape.hlines.length + shape.series.length + shape.zones.length > 0 ||
    shape.panel !== "volume" ||
    kind === "volume";
  if (li >= 0 && hasLines) out.lines = times[li]! + 0.3;
  // la definición de una tendencia («máximos y mínimos cada vez más altos»): se une la escalera mientras se dice
  if (shape.swings?.length && /maximos|minimos/.test(n[0]!)) {
    const span = (times[1] ?? times[0]! + 5) - times[0]!;
    out.swings = times[0]! + Math.min(3, span * 0.5);
  }
  if (fam === "velas") {
    // la forma de la vela se describe en la definición: se rodea mientras se describe (no al final del bloque)
    const span = (times[1] ?? times[0]! + 4) - times[0]!;
    out.ring = times[0]! + Math.min(2.2, span * 0.45);
    const ci = n.findIndex((s, k) => k >= 1 && /confirm|vela siguiente|siguiente vela|la siguiente/.test(s));
    if (ci >= 0) out.confirm = times[ci]! + 0.3;
    const lv = n.findIndex((s) => /resistencia|soporte/.test(s));
    if (lv >= 0) {
      const m = /resistencia|soporte/i.exec(sents[lv]!.text.normalize("NFC"));
      const w = m ? m[0] : "";
      if (w) {
        out.level = {
          t: times[lv]! + 0.3,
          word: w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
          side: /resist/i.test(w) ? "high" : "low"
        };
      }
    }
  } else {
    let ri = role("se_lee");
    if (ri < 0) ri = n.findIndex((s, k) => k > Math.max(0, li) && RING_WORDS.test(s));
    if (ri >= 0 && (shape.rings.length || shape.panelMark >= 0)) out.ring = times[ri]! + 0.3;
  }
  if (TOUCH_KINDS.has(kind)) {
    const ti = n.findIndex(
      (s, k) => k >= 1 && k !== li && /toque|toca|tres minimos|tres maximos|minimos|maximos|puntos/.test(s)
    );
    if (ti >= 0) {
      out.touches = times[ti]! + 0.3;
      const t2 = n.findIndex((s, k) => k > ti && /toque|puntos|toca/.test(s));
      if (t2 > ti) out.touchesAgain = times[t2]! + 0.3;
    }
  }
  return out;
}

const STEP_NAME: Record<string, string> = {
  swings: "la escalera",
  touchesAgain: "el repaso de los toques",
  lines: "la recta/el indicador",
  ring: "la señal",
  touches: "los toques",
  confirm: "la confirmación",
  level: "el nivel"
};

type StepKey = "swings" | "touchesAgain" | "lines" | "ring" | "touches" | "confirm" | "level";

/** Barrido de las velas: con guion visual, 2,2 s (la vela clave tiene que estar dibujada cuando la voz la describe); sin él, más lento en escenas largas. */
export function revealSec(a: number, b: number, steps: boolean): number {
  const dur = b - a;
  return steps ? Math.min(2.2, Math.max(1.2, dur * 0.3)) : Math.max(1.2, Math.min(dur > 9 ? 4 : 2.8, dur * 0.3));
}

/** Primer instante en que puede entrar un elemento: con las velas ya dibujadas y ≈ 2,5 s para entender qué son. */
export function firstStepAt(a: number, b: number, steps = true): number {
  return a + 0.45 + Math.max(revealSec(a, b, steps), 2.5);
}

/**
 * Programa el guion visual dentro de la escena [a, b]: cada elemento 0,4 s antes de que la voz lo nombre, nunca antes de `firstStepAt`, con ≥ 1,5 s
 * entre uno y otro (lo que una persona necesita para mirarlo) y sin quedar en el último segundo y medio (se adelanta para que se vea).
 */
export function scheduleSteps(st: ConceptSteps, a: number, b: number): Partial<Record<StepKey, number>> {
  const out: Partial<Record<StepKey, number>> = {};
  const ev = (
    [
      ["swings", st.swings],
      ["touchesAgain", st.touchesAgain],
      ["lines", st.lines],
      ["ring", st.ring],
      ["touches", st.touches],
      ["confirm", st.confirm],
      ["level", st.level?.t]
    ] as const
  )
    .filter((e): e is readonly [(typeof e)[0], number] => e[1] !== undefined)
    .sort((x, y) => x[1] - y[1]);
  const min = firstStepAt(a, b, true);
  let prev = min - 1.5;
  for (const [k, t0] of ev) {
    const tt = +Math.min(Math.max(t0 - 0.4, min, prev + 1.5), b - 1.6).toFixed(2);
    out[k] = tt;
    prev = tt;
  }
  return out;
}

const PANEL_TXT: Record<string, string> = {
  macd: "un panel inferior con las dos líneas del MACD y su histograma",
  rsi: "un panel inferior con el RSI entre 0 y 100 y las líneas de 70 y 30",
  stoch: "un panel inferior con las dos líneas del estocástico y las de 80 y 20",
  volume: "las barras de volumen debajo"
};

/**
 * Qué se VE en la escena de un concepto, en el orden en que aparece: se lo damos al guionista para que la voz hable de lo que hay en pantalla
 * (y no de una resistencia, un volumen o una media que no se dibuja) y en el mismo orden en que entra cada cosa.
 */
export function conceptScreen(id: string): string {
  const c = CONCEPT_BY_ID.get(id);
  if (!c) return "";
  const s = patternCandles(id);
  if (c.family === "velas")
    return [
      "velas de ejemplo con el movimiento previo",
      `la vela «${c.label}» rodeada mientras describes su forma (en la primera frase)`,
      "la vela siguiente rodeada si hablas de confirmarla",
      "una línea de resistencia o de soporte en su máximo o mínimo solo si la nombras"
    ].join("; ");
  const out = ["velas de ejemplo"];
  if (s.touches?.length)
    out.push(
      "una recta que toca varios mínimos o máximos (cuando digas cómo se traza)",
      "los puntos de contacto marcados (cuando hables de los toques)"
    );
  else {
    if (s.hlines.length) out.push(`${s.hlines.length > 1 ? "líneas horizontales" : "una línea horizontal"} de nivel`);
    if (s.segs.length) out.push(s.segs.length > 1 ? "las rectas de la figura" : "una recta");
    if (s.series.length)
      out.push(
        s.series.length > 2
          ? "las bandas sobre el precio"
          : s.series.length > 1
            ? "dos medias sobre el precio"
            : "una media sobre el precio"
      );
    if (s.zones.length) out.push("zonas sombreadas de riesgo y beneficio");
  }
  if (s.panel !== "volume" || id === "volume") out.push(PANEL_TXT[s.panel] ?? "");
  if (s.rings.length || s.panelMark >= 0) out.push("la señal o la vela clave rodeada cuando expliques cómo se lee");
  return out.filter(Boolean).join("; ");
}

/**
 * Revisión del GUION VISUAL de un tutorial (simulación antes de renderizar): avisos de lo que hará que el vídeo no acompañe a la voz.
 * `visual` es el que devuelve `buildNativePlan` (`result.visual`).
 */
export function lintVisualScript(o: {
  script: string;
  duration: number;
  visual: NonNullable<BuildResult["visual"]>;
  lessonUsed?: boolean;
}): string[] {
  const w: string[] = [];
  const sents = splitSentences(o.script);
  for (const v of o.visual) {
    const d = v.end - v.start;
    const st = v.steps ?? {};
    const sch = scheduleSteps(st, v.start, v.end);
    const changes = 1 + Object.keys(sch).length; // velas + cada elemento
    if (!v.steps) w.push(`«${v.label}»: no se pudo alinear con la voz (se usan tiempos aproximados)`);
    if (d > 24 && changes < 3)
      w.push(
        `«${v.label}»: ${d.toFixed(0)} s en pantalla con solo ${changes} cambio(s); acorta el bloque o di cómo se ve / cómo se lee`
      );
    const evs = [v.start + 0.45, ...Object.values(sch).filter((x): x is number => x !== undefined), v.end].sort(
      (x, y) => x - y
    );
    const gap = Math.max(...evs.slice(1).map((x, k) => x - evs[k]!));
    if (gap > 14)
      w.push(
        `«${v.label}»: ${gap.toFixed(0)} s seguidos sin que cambie nada en el gráfico (conviene acortar ese tramo)`
      );
    if (d / changes > 12)
      w.push(`«${v.label}»: un cambio cada ${(d / changes).toFixed(0)} s (lo cómodo es cada 5-10 s)`);
    for (const [k, t0] of Object.entries({
      swings: st.swings,
      lines: st.lines,
      ring: st.ring,
      touches: st.touches,
      confirm: st.confirm,
      level: st.level?.t
    }))
      if (
        t0 !== undefined &&
        sch[k as keyof typeof sch] !== undefined &&
        Math.abs(sch[k as keyof typeof sch]! - (t0 - 0.4)) > 1.5
      )
        w.push(
          `«${v.label}»: ${STEP_NAME[k] ?? k} se pide a ${t0.toFixed(1)} s pero entra a ${sch[k as keyof typeof sch]!.toFixed(1)} s (frases muy seguidas o al final de la escena)`
        );
    const c = CONCEPT_BY_ID.get(v.kind);
    if (c) {
      const first = sents.find(
        (s) => sNorm(s).includes(sNorm(c.label)) && !s.trim().endsWith("?") && sents.indexOf(s) > 0
      );
      if (
        first &&
        !new RegExp(`^(?:[¿¡"«\\s]*)(?:(?:el|la|los|las|un|una)\\s+)?${escRx(sNorm(c.label))}`).test(sNorm(first))
      )
        w.push(
          `«${v.label}»: la explicación no empieza por su nombre («${first.slice(0, 40)}…»); el ancla de la escena es menos fiable`
        );
    }
  }
  if (!/\?\s*$/.test(o.script.trim())) w.push("el guion no termina con una pregunta a la audiencia (falta el cierre)");
  if (o.duration > 90)
    w.push(
      `dura ${o.duration.toFixed(0)} s: para un vídeo corto conviene ≤ 90 s (menos conceptos o bloques más cortos)`
    );
  return w;
}
