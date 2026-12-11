import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «place». */
export const scenePlace: SceneLayout = (x) => {
  const { pal, W, H, S, d, c, K, K2, cx } = x;
  {
 {
        const cy = H * 0.6,
          pin = S * 0.3;
        const g = c.add({
          k: "pattern",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: {
            kind: "grid",
            color: alpha(pal.a, "30"),
            tile: 72,
            lw: 1,
            bake: true,
            mask: {
              cx: W * 0.5,
              cy: H * 0.58,
              rx: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              ry: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              stop: 0.68
            }
          }
        });
        const rip: N[] = [];
        for (let k = 0; k < 3; k++)
          rip.push(
            c.add({
              k: "rect",
              x: cx - S * 0.25,
              y: cy - S * 0.25,
              w: S * 0.5,
              h: S * 0.5,
              st: { radp: 50, bw: 5, bc: pal.a }
            })
          );
        const m = c.bare(cx, cy, pin, K ?? "pin", "cb", true);
        c.from(g, { opacity: 0 }, { opacity: 0.5, duration: c.du(0.6), ease: "none" }, 0);
        c.from(m, { y: -S * 0.7, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "bounce.out" }, 0.2);
        for (let k = 0; k < 3; k++) {
          const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
          anim(
            rip[k]!,
            { scale: 0.15, opacity: 0.8 },
            { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: rep },
            c.at(1.0 + k * 0.45)
          );
        }
        if (K2 && K2 !== "pin") c.plate(W * 0.82, cy - S * 0.1, S * 0.28, c.plateIcon(K2, "cb"), "b", 0.9);
        return;
      }
  }
};
