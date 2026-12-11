/**
 * REVISIÓN DEL VÍDEO antes de darlo por bueno (cualquier formato: noticia, guion literal o clase). Simula lo que verá una persona con la línea
 * de tiempo REAL del plan (escenas y subtítulos) y avisa de lo que no acompaña a la voz: escenas que no se llegan a leer, tramos largos sin que
 * cambie nada, huecos sin escena, subtítulos demasiado rápidos, un cierre sin tiempo y, en las clases, el guion visual de cada concepto.
 * Son avisos para la persona que revisa (no bloquean): el render ya ha corregido lo que podía corregir solo.
 */
import { lintVisualScript } from "./concepts.js";
import type { BuildResult } from "./project.js";

/** Lectura cómoda de subtítulos (normas de subtitulado para público adulto: ≈ 17 caracteres por segundo; 21 ya cuesta). */
const MAX_CPS = 21;

const STOP = new Set(
  "para pero como esto esta este estos estas esos esas sobre entre desde hasta cuando donde porque aunque también tambien muy más mas menos todo toda todos todas cada otro otra otros otras ser son era fue han has hay sin con por una unos unas del los las que qué cual cuál quien quién ahora luego así asi mismo solo sólo puede pueden tiene tienen hace hacen va van sido está están".split(
    " "
  )
);
const stems = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w))
      .map((w) => w.slice(0, 5))
  );
const SHOWS =
  /\b(como (ves|veis|veras)|mira(d)? (aqu[ií]|esto|la)|en (esta|la) (imagen|foto|pantalla)|en el (gr[aá]fico|mapa|v[ií]deo)|en la tabla)\b/i;
const DATA_LAYOUTS = new Set([
  "stat",
  "compare",
  "databars",
  "chart",
  "score",
  "table",
  "round",
  "recap",
  "preview",
  "map",
  "rank"
]);

/**
 * COHESIÓN del guion con lo que se ve (revisión final, sin modelo): el guion debe leerse como UNA historia y las imágenes deben acompañar lo
 * que se dice. Avisa de frases sin relación con el resto, de remisiones a imágenes que no hay, de clips genéricos sobre afirmaciones concretas
 * y de escenas de datos sin ningún dato en lo que se dice. Es una heurística de palabras (raíces de 5 letras): señala dónde mirar, no juzga.
 */
export function lintCoherence(o: { script: string; result: BuildResult }): string[] {
  const w: string[] = [];
  const r = o.result;
  const sentences = o.script.split(/(?<=[.!?…])\s+/).filter((x) => x.trim().length > 20);
  // hilo: cada frase (salvo la primera y la última, que cierran) debe compartir alguna raíz con la anterior, la siguiente o el comienzo
  if (sentences.length >= 5) {
    const sets = sentences.map(stems);
    const head = sets[0] ?? new Set<string>();
    const lonely: number[] = [];
    for (let k = 1; k < sentences.length - 1; k++) {
      const near = [sets[k - 1]!, sets[k + 1]!, head];
      if (sets[k]!.size >= 2 && !near.some((n) => [...sets[k]!].some((x) => n.has(x)))) lonely.push(k);
    }
    const share = lonely.length / Math.max(1, sentences.length - 2);
    if (lonely.length >= 3 && share >= 0.6)
      w.push(
        `${lonely.length} frases no conectan con las de al lado ni con el principio (p. ej. «${sentences[lonely[0]!]!.slice(0, 60)}…»): el guion parece un montón de frases sueltas; dales un hilo`
      );
    const last = sets[sets.length - 1]!;
    const body = new Set(sets.slice(0, -1).flatMap((x) => [...x]));
    if (lonely.length >= 3 && share >= 0.6 && last.size >= 3 && ![...last].some((x) => body.has(x)))
      w.push("el cierre no retoma nada de lo que se ha contado: debería volver al hilo del principio");
  }
  const tl = r.timeline ?? [];
  const caps = r.captionTimes ?? [];
  const spoken = (a: number, b: number) =>
    caps
      .filter((c) => c.start < b && c.start + c.duration > a)
      .map((c) => c.text ?? "")
      .join(" ");
  // remisiones a imágenes que no hay
  if (SHOWS.test(o.script) && !tl.some((s) => DATA_LAYOUTS.has(s.layout) || s.clip) && !(r.images > 0))
    w.push("el guion manda mirar una imagen, gráfico o mapa («como ves…») pero el vídeo no enseña ninguno");
  if (caps.some((c) => c.text)) {
    for (const s of tl) {
      const t = spoken(s.start, s.end);
      if (!t) continue;
      // clip de stock (genérico) sobre una frase con cifras o nombres propios: el espectador lo tomará por la prueba de lo que se dice
      if (
        s.clip &&
        (/\d/.test(t) || /(?<![.!?¿¡]\s)(?<!^)\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{3,}\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{3,}/.test(t))
      )
        w.push(
          `el clip de ${s.start.toFixed(0)} s es material genérico y acompaña a «${t.slice(0, 60)}…», que habla de algo concreto (cifra o nombre propio): puede parecer la prueba de lo dicho`
        );
      // escena de datos sin dato en la voz
      if (["stat", "compare"].includes(s.layout) && !/\d/.test(t))
        w.push(
          `la escena de cifras de ${s.start.toFixed(0)} s no coincide con lo que se dice (sin ningún número en esa frase)`
        );
    }
  }
  return w;
}

export function lintVideo(o: { script: string; duration: number; result: BuildResult }): string[] {
  const r = o.result;
  const w: string[] = [];
  const tl = r.timeline ?? [];
  const intro = r.introEnd ?? 0;
  const body = tl.filter((s) => s.layout !== "cta");
  for (const s of body) {
    const d = s.end - s.start;
    // una escena con menos de 1,6 s no se llega a leer (el cierre tiene su propio mínimo)
    if (d < 1.6 && !["summary", "compare", "databars"].includes(s.layout))
      w.push(`la escena «${s.layout}» de ${s.start.toFixed(1)} s dura ${d.toFixed(1)} s: no da tiempo a leerla`);
    if (s.layout !== "concept" && d > 14)
      w.push(
        `la escena «${s.layout}» se queda ${d.toFixed(0)} s sin cambiar (${s.start.toFixed(0)}-${s.end.toFixed(0)} s): falta una cifra, un lugar o una idea nueva en ese tramo del guion`
      );
  }
  // huecos: tramos con voz y sin ninguna escena (después de la portada)
  const sorted = [...tl].sort((a, b) => a.start - b.start);
  let cur = Math.max(intro, sorted[0]?.start ?? intro);
  for (const s of sorted) {
    if (s.start - cur > 2.5)
      w.push(`de ${cur.toFixed(1)} a ${s.start.toFixed(1)} s no hay escena (solo fondo y subtítulos)`);
    cur = Math.max(cur, s.end);
  }
  if (o.duration - 0.5 - cur > 2.5) w.push(`los últimos ${(o.duration - cur).toFixed(0)} s no tienen escena`);
  const cta = tl.find((s) => s.layout === "cta");
  if (cta && cta.end - cta.start < 1.8)
    w.push("la llamada a la acción apenas se ve: el guion termina en seco (añade una frase de cierre o una pregunta)");
  // subtítulos demasiado rápidos para leerlos (la voz va más deprisa de lo que se lee)
  const fast = (r.captionTimes ?? []).filter((c) => c.duration > 0 && c.chars / c.duration > MAX_CPS);
  if (fast.length)
    w.push(
      `${fast.length} subtítulo(s) a más de ${MAX_CPS} caracteres por segundo (desde ${fast[0]!.start.toFixed(1)} s): frases muy densas para leerlas a esa velocidad`
    );
  if (o.duration > 100)
    w.push(
      `dura ${o.duration.toFixed(0)} s: para un vídeo corto conviene ≤ 90 s de voz (≈ 100 s con portada y cierre)`
    );
  if (o.duration < 8) w.push(`dura ${o.duration.toFixed(1)} s: demasiado corto para contar algo`);
  // clases: el guion visual de cada concepto (lo que ya revisa la simulación de tutoriales), sin repetir los avisos de duración
  if (r.visual?.length)
    for (const x of lintVisualScript({ script: o.script, duration: o.duration, visual: r.visual }))
      if (!x.startsWith("dura ") && !w.includes(x)) w.push(x);
  for (const x of lintCoherence({ script: o.script, result: r })) if (!w.includes(x)) w.push(x);
  return w;
}
