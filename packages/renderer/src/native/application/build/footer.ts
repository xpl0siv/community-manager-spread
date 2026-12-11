/** Marca de propiedad, pie de créditos y barra de progreso. */
import { R } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { paintBackdrop } from "./backdrop.js";
import type { planTimeline } from "./timeline.js";

export function paintFooter(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof paintBackdrop> &
    ReturnType<typeof planTimeline>
) {
  const { width, P, height, K, imgs, L, planned, pal, duration } = c;
  // (la llamada a la acción es la última ESCENA del cierre; ver director.ts)

  // marca de propiedad: el logotipo en pequeño, abajo a la derecha y por encima del pie
  if (i.watermark) {
    const wmW = R(width * 0.17);
    const wmH = R((wmW * i.watermark.height) / i.watermark.width);
    const wm: N = {
      k: "img",
      x: width - P.pad - wmW,
      y: height - P.footerBottom - wmH - R(P.footer * 2.2),
      w: wmW,
      h: wmH,
      st: { path: i.watermark.path, op: 0.85 }
    };
    anim(wm, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, 0.4);
    K.push(wm);
  }
  // pie
  const credits = [...new Set(imgs.map((x) => x.credit).filter(Boolean))].slice(0, 3).join(" / ");
  const footer = [
    i.sourceLabel ? `${L.source}: ${i.sourceLabel}` : "",
    imgs.length ? `${L.illustrative}${credits ? ` · ${credits}` : ""}` : "",
    i.sticker?.credit ?? "",
    [
      ...new Set(
        (i.clips ?? (i.clip ? [i.clip] : []))
          .filter((c) => planned.some((x) => x.clip?.path === c.path || x.overlays?.some((o) => o.path === c.path)))
          .map((c) => c.credit ?? "")
      )
    ].join(" · ")
  ]
    .filter(Boolean)
    .join("      ");
  if (footer)
    K.push({
      k: "text",
      x: P.pad,
      y: height - P.footerBottom,
      w: width - 2 * P.pad,
      st: {
        text: footer,
        fs: P.footer,
        fw: 400,
        lh: 1.21,
        color: pal.ink,
        va: "bottom",
        op: 0.8,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 2, b: 8, c: "rgba(0,0,0,.8)" }
      }
    });
  // barra de progreso arriba, con el color principal de la paleta: se llena a lo largo de todo el vídeo (encima de todo, también del gancho)
  if (i.progressBar !== false) {
    const bh = width > height ? 8 : 12;
    K.push({ k: "rect", x: 0, y: 0, w: width, h: bh, st: { fill: "rgba(255,255,255,.18)" } });
    const fill: N = { k: "rect", x: 0, y: 0, w: width, h: bh, ox: 0, oy: 0.5, st: { fill: pal.a } };
    anim(fill, { scaleX: 0 }, { scaleX: 1, duration, ease: "none" }, 0);
    K.push(fill);
  }
  return {};
}
