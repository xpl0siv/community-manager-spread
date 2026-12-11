/** Montaje final: el plan nativo y el resumen del resultado. */
import type { NativePlan } from "../../domain/plan.js";
import { DATA_SCENES, DATA_SCENE_RESULT, iconShare } from "../../domain/editorial.js";
import { shotLabel } from "../../../camera.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { paintBackdrop } from "./backdrop.js";
import type { alignVoice } from "./captions.js";
import type { chooseScenes } from "./scene-specs.js";
import type { planTimeline } from "./timeline.js";
import type { planSound } from "./sound.js";
import type { frameScenes } from "./camera.js";
import type { placeDataChart } from "./data-chart.js";

export function assemble(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof paintBackdrop> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof chooseScenes> &
    ReturnType<typeof planTimeline> &
    ReturnType<typeof planSound> &
    ReturnType<typeof frameScenes> &
    ReturnType<typeof placeDataChart>
) {
  const {
    planned,
    width,
    height,
    duration,
    viral,
    sfx,
    root,
    chunks,
    imgs,
    chartMode,
    breaking,
    timeline,
    shots,
    fxs,
    INTRO,
    scenesInferred,
    pal,
    mood,
    backdropName,
    tr
  } = c;
  const dataScene = DATA_SCENES.find((l) => planned.some((x) => x.layout === l));
  const plan: NativePlan = {
    version: 1,
    width,
    height,
    fps: 24,
    duration,
    audio: i.audioPath,
    sfx: viral.sfx ? sfx.sort((a, b) => a.t - b.t) : [],
    root
  };
  return {
    plan,
    result: {
      durationSec: duration,
      width,
      height,
      captions: chunks.length,
      images: imgs.length,
      chart: chartMode ?? (dataScene ? DATA_SCENE_RESULT[dataScene] : null),
      breaking,
      cuesUsed: timeline.usesCues,
      scenes: planned.length,
      sceneLayouts: planned.map((x) => x.layout),
      iconShare: iconShare(planned),
      // guion visual de cada concepto (para la simulación y el registro): ventana de la escena e instante de cada elemento según la voz
      visual: planned
        .filter((x) => x.layout === "concept" && x.concept)
        .map((x) => ({
          label: x.concept!.label,
          kind: x.concept!.kind,
          start: x.start,
          end: x.end,
          steps: x.concept!.steps
        })),
      shots: shots?.map(shotLabel),
      transitions: fxs,
      // línea de tiempo de TODAS las escenas y de los subtítulos (para la revisión genérica del vídeo: lintVideo)
      timeline: planned.map((x) => ({
        layout: x.layout,
        start: x.start,
        end: x.end,
        ...(x.clip || x.overlays?.length ? { clip: true } : {}),
        ...(x.overlays?.length ? { overlays: x.overlays.map((o) => o.win) } : {})
      })),
      captionTimes: chunks.map((c) => ({ start: c.start, duration: c.duration, chars: c.text.length, text: c.text })),
      introEnd: INTRO,
      wordLevel: timeline.wordLevel,
      scenesInferred,
      palette: pal.name,
      mood: mood.name,
      backdrop: backdropName,
      transition: tr,
      icons: 0
    }
  };
}
