/** Grano, insignia de categoría, imagen superpuesta y aviso de última hora. */
import { R } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { grainNode } from "../../composition/effects.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";

export function paintBadge(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> & ReturnType<typeof artDirection>
) {
  const { width, height, K, breaking, L, cat, P, pal, duration } = c;
  // grano fino sobre el fondo y las escenas (los subtítulos, la etiqueta y el narrador van después, nítidos)
  const grain = i.grain === false ? undefined : grainNode(width, height);
  if (grain) K.push(grain);
  // marca de categoría, lugar, título
  const badgeText = breaking ? L.breaking! : L[cat]!;
  // imagen propia superpuesta: en las esquinas ocupa el hueco de la insignia (arriba izq.) o de la ubicación (arriba der.), que se desplazan
  const ov =
    i.overlay && i.overlay.width > 0 && i.overlay.height > 0
      ? (() => {
          const o = i.overlay!,
            corner = o.position !== "center";
          const maxW = (corner ? { s: 150, m: 230, l: 330 } : { s: 360, m: 560, l: 760 })[o.size],
            maxH = corner ? 112 : 760;
          const sc = Math.min(maxW / o.width, maxH / o.height),
            w = R(o.width * sc),
            h = R(o.height * sc);
          const x = o.position === "tl" ? P.pad : o.position === "tr" ? width - P.pad - w : R((width - w) / 2);
          const y = corner ? P.pad : R(P.stage.top + (P.stage.height - h) / 2);
          return {
            node: { k: "img", x, y, w, h, st: { path: o.path } } as N,
            w,
            opacity: o.opacity ?? (corner ? 1 : 0.4),
            shiftBadge: o.position === "tl" ? w + 20 : 0,
            shiftLoc: o.position === "tr" ? w + 20 : 0
          };
        })()
      : undefined;
  const badgeColor = breaking ? pal.bad : pal.a;
  const bPy = 12,
    bPx = 26,
    lead = breaking ? 26 : 0;
  const badge: N = {
    k: "label",
    x: P.pad + (ov?.shiftBadge ?? 0),
    y: P.pad,
    w: 0,
    st: {
      text: badgeText,
      fs: P.badge,
      fw: 800,
      ls: 0.08,
      color: breaking ? "#ffffff" : "#04110d",
      py: bPy,
      px: bPx,
      rad: 6,
      fill: badgeColor,
      lead
    }
  };
  anim(badge, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, 0);
  K.push(badge);
  if (breaking) {
    const bh = P.badge * 1.21 + 2 * bPy;
    const dot: N = {
      k: "rect",
      x: P.pad + (ov?.shiftBadge ?? 0) + bPx,
      y: P.pad + bh / 2 - 7,
      w: 14,
      h: 14,
      st: { fill: "#ffffff", radp: 50 }
    };
    anim(dot, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0);
    anim(
      dot,
      { opacity: 1 },
      { opacity: 0.2, duration: 0.45, ease: "none", yoyo: true, repeat: Math.max(1, Math.floor(duration / 0.45) - 1) },
      0.4
    );
    K.push(dot);
  }
  return { ov };
}
