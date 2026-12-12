/** Tiempos de aparición de cada elemento de la escena de concepto. */
import type { ConceptShape } from "../shapes.js";
import { firstStepAt, revealSec, scheduleSteps } from "../steps.js";
import type { ConceptSteps } from "../steps.js";

/** Instantes (s absolutos) en que entran las capas, y lo que va por guion visual. */
export interface SceneTiming {
  /** Duración del barrido de las velas. */
  reveal: number;
  /** Entra la capa de líneas (niveles, rectas, medias, indicador). */
  tdone: number;
  /** Entran las señales rodeadas (anillos). */
  tring: number;
  /** Instante de cada paso del guion visual (vacío sin guion). */
  tAt: ReturnType<typeof scheduleSteps>;
}

/** Hilo de una clase: 1) las velas (qué es), 2) las líneas o el indicador (cómo se construye) y 3) el anillo sobre la señal (cómo se lee). */
export function sceneTiming(
  shape: ConceptShape,
  a: number,
  b: number,
  beats: { lines: number; ring: number } | undefined,
  st: ConceptSteps | undefined
): SceneTiming {
  // en una escena larga se reparten a lo largo de ella (así cambia algo mientras la voz explica) y en una corta entran pronto
  const dur = b - a;
  const reveal = revealSec(a, b, !!st);
  // tiempos humanos: tras ver las velas hacen falta ≈ 2,5 s para entender qué es antes de que aparezca el siguiente elemento, y otros ≈ 2,5 s hasta la señal;
  // con el texto de la narración (beats) los elementos entran un poco ANTES de que la voz los nombre (0,4 s)
  const lead = 0.4;
  const minLines = firstStepAt(a, b, !!st);
  let tdone = beats
    ? Math.max(minLines, a + beats.lines * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.28, 6)
      : a + 0.45 + reveal * 0.85; // líneas, niveles, medias e indicador
  let tring = beats
    ? Math.max(tdone + 2.5, a + beats.ring * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.5, 10)
      : tdone + 0.2; // señal que se rodea
  // guion visual con los tiempos REALES de la voz: cada elemento entra con su frase (0,4 s antes), nunca antes de que se vean las velas y con
  // ≥ 1,5 s entre uno y otro (lo que una persona necesita para mirarlo); lo que caería al final de la escena se adelanta para que se vea
  const tAt = st ? scheduleSteps(st, a, b) : {};
  if (st) {
    if (tAt.lines !== undefined) tdone = tAt.lines;
    else if (!shape.ma && !shape.segs.length && !shape.hlines.length && !shape.series.length) tdone = minLines;
    if (tAt.ring !== undefined) tring = tAt.ring;
    else tring = Math.max(tring, tdone + 1.5);
  }
  return { reveal, tdone, tring, tAt };
}
