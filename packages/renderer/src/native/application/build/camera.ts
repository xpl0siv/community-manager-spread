/** Cámara, clips de vídeo, transiciones especiales y escenario con las escenas. */
import type { N } from "../../domain/plan.js";
import { CLIP_RECT, assignClips } from "../../domain/clips.js";
import { planCamera, planTransitions } from "../../../camera.js";
import { scenesToNodes } from "../scenes.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { alignVoice } from "./captions.js";
import type { planTimeline } from "./timeline.js";

export function frameScenes(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof planTimeline>
) {
  const { height, width, chunks, planned, duration, P, pal, mood, tr, lang } = c;
  // el camarógrafo decide plano, ángulo y movimiento de cada escena (ver camera.ts); `camera:false` lo desactiva
  // clips de vídeo: sustituyen a los iconos de las escenas de solo icono (ver assignClips); así se cubre más tiempo con menos iconos
  if (!i.tutorial && height > width) {
    // un clip con `terms` (concepto del catálogo cerrado) se ancla al instante en que la voz lo dice; sin coincidencia, no se fuerza en ninguna escena
    const norm = (t: string) =>
      ` ${t
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zñ0-9]+/g, " ")
        .replace(/\b([a-zñ0-9]{3,}?)(es|s)\b/g, "$1")} `;
    const resolved = (i.clips ?? (i.clip ? [i.clip] : [])).flatMap((c) => {
      const terms = (c as { terms?: string[] }).terms;
      if (!terms?.length) return [c];
      const ats = chunks.filter((k) => terms.some((t) => norm(k.text).includes(norm(t)))).map((k) => k.start + 0.05);
      return ats.length ? [{ ...c, ats }] : [];
    });
    assignClips(planned, resolved, duration);
  }
  const shots = i.camera === false ? undefined : planCamera(planned);
  const clipLayer = planned.some((x) => x.clip || x.overlays?.length)
    ? { rect: CLIP_RECT(width, height), nodes: [] as N[] }
    : undefined;
  // en una clase (tutorial) no hay transiciones especiales: solo fundidos lentos entre conceptos
  const fxs = shots && i.transitions !== false && !i.tutorial ? planTransitions(planned, shots) : undefined;
  const stage: N = {
    k: "group",
    x: P.stage.left,
    y: P.stage.top,
    w: P.stage.width,
    h: P.stage.height,
    ox: P.squeeze.origin.startsWith("100") ? 1 : P.squeeze.origin.startsWith("0") ? 0 : 0.5,
    oy: P.squeeze.origin.endsWith("0%") ? 0 : P.squeeze.origin.endsWith("100%") ? 1 : 0.5,
    st: { clip: true },
    kids: scenesToNodes(
      planned,
      { w: P.stage.width, h: P.stage.height },
      pal,
      mood,
      tr,
      lang,
      P.caption,
      shots,
      fxs,
      clipLayer
    )
  };
  return { shots, clipLayer, fxs, stage };
}
