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
      if (!/^dura /.test(x) && !w.includes(x)) w.push(x);
  return w;
}
