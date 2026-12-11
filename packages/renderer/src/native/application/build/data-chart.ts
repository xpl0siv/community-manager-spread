/** Gráfico de datos en su hueco del cierre y capa de clips. */
import { r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { chartNode } from "../../composition/chart.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { planTimeline } from "./timeline.js";
import type { planSound } from "./sound.js";
import type { frameScenes } from "./camera.js";

export function placeDataChart(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof planTimeline> &
    ReturnType<typeof planSound> &
    ReturnType<typeof frameScenes>
) {
  const { directed, L, lang, P, pal, height, width, sfx, K, stage, clipLayer } = c;
  // gráfico de barras de datos: solo ocupa SU hueco del cierre (la comparación con 3 o más cifras); ninguna otra escena convive con él
  const points = (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value));
  let chartMode: "bars" | "stat" | null = null;
  let chartN: N | undefined;
  const barsSlot = directed.closing.databars;
  if (points.length && barsSlot) {
    // la tarjeta se centra en la zona ESCENA (nunca invade la SUBESCENA de los subtítulos)
    const c = chartNode(
      points,
      L,
      lang,
      i.sourceLabel ?? "",
      P,
      pal,
      barsSlot[0],
      r3(barsSlot[1] - barsSlot[0]),
      height > width ? height : 0,
      {
        top: P.stage.top,
        height: P.stage.height
      }
    );
    chartN = c.node;
    chartMode = c.mode;
    sfx.push({ t: barsSlot[0], k: "pop" });
  }
  K.push(stage);
  if (clipLayer) K.push(...clipLayer.nodes);
  return { chartMode, chartN };
}
