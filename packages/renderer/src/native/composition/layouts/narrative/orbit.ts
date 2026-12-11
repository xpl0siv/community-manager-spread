import type { N } from "../../../domain/plan.js";
import { alpha, grad } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «orbit». */
export const sceneOrbit: SceneLayout = (x) => {
  const { pal, mood, H, wide, S, sc, c, K, cx } = x;
  {
 {
        const cy = H * 0.47,
          Rr = wide ? H * 0.36 : S * 0.34,
          sat = sc.icons.slice(1, 5),
          center = S * (wide ? 0.34 : 0.3),
          ps = S * (wide ? 0.22 : 0.19);
        const orb: N = {
          k: "group",
          x: cx - Rr,
          y: cy - Rr,
          w: Rr * 2,
          h: Rr * 2,
          kids: [{ k: "rect", x: 0, y: 0, w: Rr * 2, h: Rr * 2, st: { radp: 50, bw: 2, bc: pal.b, bdash: [6, 6] } }]
        };
        sat.forEach((key, k) => {
          const ang = (k / sat.length) * Math.PI * 2 - Math.PI / 2,
            x = Rr + Math.cos(ang) * Rr,
            y = Rr + Math.sin(ang) * Rr;
          const border = alpha(pal.b, "66");
          const s: N = {
            k: "rect",
            x: x - ps / 2,
            y: y - ps / 2,
            w: ps,
            h: ps,
            st: {
              fill: grad(150, [0, "rgba(255,255,255,.17)"], [1, "rgba(255,255,255,.05)"]),
              radp: 30,
              bw: 2,
              bc: border,
              sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }],
              hl: "rgba(255,255,255,.3)",
              clip: true
            },
            kids: c.plateIcon(key, k % 2 ? "cb" : "")(ps)
          };
          c.from(
            s,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop },
            0.5 + k * 0.15
          );
          c.to(s, { rotation: -60, duration: c.d, ease: "none" }, 0);
          orb.kids!.push(s);
        });
        c.add(orb);
        c.from(orb, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.7), ease: mood.ease }, 0.2);
        c.to(orb, { rotation: 60, duration: c.d, ease: "none" }, 0);
        c.plate(cx, cy, center, c.plateIcon(K), "", 0.05);
        return;
      }
  }
};
