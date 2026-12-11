import { R, r3 } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { iconFacing } from "@cms/icons";
import { alpha, grad, radial } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «travel». */
export const sceneTravel: SceneLayout = (x) => {
  const { pal, mood, W, H, S, c, K, K2, cx } = x;
  {
 {
        const size = S * 0.44,
          road = H * 0.76,
          face = K ? iconFacing(K) : "front";
        const roadN = c.add({
          k: "pattern",
          x: 0,
          y: road,
          w: W,
          h: 10,
          st: { kind: "stripe", color: pal.a, tile: 88, on: 44 }
        });
        c.from(
          roadN,
          { scx: 0, opacity: 0 },
          { scx: face === "front" ? 0 : 264, opacity: 0.55, duration: c.d, ease: "none" },
          0
        );
        if (K && face === "front") {
          const glow = c.add({
            k: "radial",
            x: cx - size * 0.5,
            y: road - size * 0.06,
            w: size,
            h: size * 0.16,
            st: { fill: radial([0, alpha(pal.a, "77")], [0.7, "rgba(0,0,0,0)"]) }
          });
          c.from(glow, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: c.du(0.9), ease: mood.ease }, 0.1);
          const m = c.bare(cx, road + size * 0.04, size, K, "", true);
          c.from(
            m,
            { scale: 0.22, y: -size * 0.1, opacity: 0 },
            { scale: 1, y: 0, opacity: 1, duration: c.du(1.2), ease: mood.ease },
            0.1
          );
          c.idle(m, 1.4, 8, 0.5);
        } else if (K) {
          for (let k = 0; k < 3; k++) {
            const l = c.add({
              k: "rect",
              x: W * 0.05,
              y: road - size * (0.2 + k * 0.22),
              w: size * (0.5 - k * 0.08),
              h: 6,
              st: { fill: grad(90, [0, "rgba(0,0,0,0)"], [1, pal.a]), rad: 3 }
            });
            c.from(
              l,
              { x: -W * 0.1, opacity: 0 },
              { x: W * (0.28 + k * 0.03), opacity: 0.55, duration: c.du(1.4), ease: "power2.out" },
              0.15 + k * 0.1
            );
            c.to(l, { opacity: 0, duration: c.du(0.4) }, 1.7 + k * 0.1);
          }
          const m = c.bare(0, road + size * 0.06, size, K, "", true, face === "left");
          const target = W * (K2 ? 0.46 : 0.54) - size / 2,
            run = Math.min(c.d - 0.5, 3.4);
          anim(m, { x: R(-size * 1.3) }, { x: R(target), duration: r3(run), ease: "power2.out" }, c.at(0.1));
          anim(
            m,
            undefined,
            { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(run / 0.28) - 1) },
            c.at(0.1)
          );
        }
        if (K2) c.plate(W * 0.82, road - size * 0.32, size * 0.6, c.plateIcon(K2), "", 1.0);
        return;
      }
  }
};
