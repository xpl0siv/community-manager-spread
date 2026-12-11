/** Dirección de arte: paleta, estado de ánimo, transición, fondo, duración y nodo raíz. */
import { r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { pickBackdrop, pickMood, pickPalette, pickTransition } from "../../../design.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";

export function artDirection(i: BuildProjectInput, c: ReturnType<typeof resolveContext>) {
  const { cat, width, height } = c;
  const breaking = (i.urgency ?? 0) >= 0.8;
  const pal = pickPalette(i.direction?.palette, cat, breaking);
  const mood = pickMood(i.direction?.mood, cat, i.urgency ?? 0);
  const tr = pickTransition(i.direction?.transition, mood);
  const backdropName = pickBackdrop(i.direction?.background, mood);
  const duration = r3(i.audioDurationSec + 1);
  const root: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  const K = root.kids!;
  const viral = { hook: true, punch: true, sfx: true, cta: true, ...(i.viral ?? {}) };
  return { breaking, pal, mood, tr, backdropName, duration, root, K, viral };
}
