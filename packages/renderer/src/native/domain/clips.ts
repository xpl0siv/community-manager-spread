/** Reglas de los clips de vídeo: qué escenas los admiten y cómo se reparten. */
import { R, r3 } from "./plan.js";
import type { PlannedScene } from "../../scenes.js";

/** Zona del vídeo reservada a los clips (marcada a mano por la persona sobre un vídeo de 1080×1920: x 105–957, y 363–1142), proporcional al tamaño. */
export const CLIP_ASPECT = 852 / 779;

export const CLIP_RECT = (w: number, h: number) => ({
  x: R(w * (105 / 1080)),
  y: R(h * (363 / 1920)),
  w: R(w * (852 / 1080)),
  h: R(h * (779 / 1920))
});

/** Escenas de solo icono que un clip de vídeo puede sustituir (las demás llevan datos o significado propio). */
export const CLIPABLE = new Set(["hero", "duo", "crowd", "orbit"]);

/** Escenas sobre las que un clip anclado a un concepto puede superponerse un tramo: ninguna lleva cifras, datos ni un esquema que el clip taparía. */
export const CLIP_OVERLAY = new Set(["hero", "duo", "crowd", "orbit", "travel", "place"]);

/**
 * Reparte los clips entre las escenas de solo icono (≥ 3 s; ni la primera ni la última): primero las más largas, hasta cubrir `share` de la
 * duración del vídeo, y luego los alterna en orden temporal para que dos escenas seguidas no lleven el mismo clip. Devuelve cuántas cubrió.
 */
export function assignClips(
  planned: PlannedScene[],
  clips: { path: string; width: number; height: number; at?: number; ats?: number[] }[],
  duration: number,
  share = 0.6
): number {
  if (!clips.length || duration <= 0) return 0;
  const inner = (n: number) => n > 0 && n < planned.length - 1;
  const eligible = planned
    .map((s, n) => ({ n, d: s.end - s.start }))
    .filter(({ n, d }) => inner(n) && d >= 3 && CLIPABLE.has(planned[n]!.layout))
    .sort((a, b) => b.d - a.d);
  let covered = 0,
    placed = 0;
  const used = new Set<number>();
  // 1) clips con concepto: se prueban, en orden, los instantes en que la voz lo dice; va a la primera escena (sin cifras ni esquema) donde cabe
  //    un tramo de ≥ 1,8 s que no pise otro clip de la misma escena. Si no cabe en ninguna, no se fuerza en otra.
  for (const c of clips) {
    const ats = c.ats ?? (c.at === undefined ? [] : [c.at]);
    for (const at of ats) {
      // la escena que suena cuando se dice; si esa no admite clip (portada, esquema, cifras), la siguiente si empieza ≤ 2,5 s después (el instante es el del inicio del subtítulo, no de la palabra)
      const here = planned.findIndex((x) => x.start - 0.3 <= at && at < x.end);
      const n = [here, here + 1].find(
        (k) =>
          k >= 0 &&
          inner(k) &&
          CLIP_OVERLAY.has(planned[k]!.layout) &&
          (k === here || planned[k]!.start - at <= 2.5) &&
          (planned[k]!.overlays?.length ?? 0) < 2
      );
      if (n === undefined) continue;
      const sc = planned[n]!;
      // si el clip anterior de la escena aún se ve cuando la voz llega a este concepto, este entra justo después (≤ 1,2 s de retraso)
      const prev = Math.max(-Infinity, ...(sc.overlays ?? []).filter((o) => o.win[0] < at).map((o) => o.win[1] + 0.3));
      const w0 = Math.max(sc.start, at - 0.1, prev),
        w1 = Math.min(sc.end, w0 + 4.5);
      if (prev > at && w0 - at > 1.2) continue;
      if (w1 - w0 < 1.8 || w0 - at > 2.6 || (sc.overlays ?? []).some((o) => w0 < o.win[1] + 0.3 && o.win[0] < w1 + 0.3))
        continue;
      (sc.overlays ??= []).push({ path: c.path, width: c.width, height: c.height, win: [r3(w0), r3(w1)] });
      used.add(n);
      covered += w1 - w0;
      placed++;
      break;
    }
  }
  // 2) los clips genéricos (sin concepto) completan hasta `share`, alternados, en escenas de solo icono que aún no llevan clip
  const generic = clips.filter((c) => c.at === undefined && !c.ats);
  const rest: number[] = [];
  for (const e of eligible) {
    if (used.has(e.n)) continue;
    if (!generic.length || covered / duration >= share || placed + rest.length >= 6) break;
    rest.push(e.n);
    covered += e.d;
  }
  rest
    .sort((a, b) => a - b)
    .forEach((n, k) => {
      const c = generic[k % generic.length]!;
      planned[n]!.clip = { path: c.path, width: c.width, height: c.height };
    });
  return placed + rest.length;
}
