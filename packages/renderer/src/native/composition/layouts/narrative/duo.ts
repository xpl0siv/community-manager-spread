import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim, pulse } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «duo». */
export const sceneDuo: SceneLayout = (x) => {
  const { pal, W, H, wide, S, c, K, K2 } = x;
  {
 {
        const ico = S * 0.38,
          cy = H * 0.45,
          x0 = W * (wide ? 0.3 : 0.27),
          x1 = W * (wide ? 0.7 : 0.73);
        const link = c.add({
          k: "pattern",
          x: x0 + ico / 2,
          y: cy - 2,
          w: x1 - x0 - ico,
          h: 4,
          ox: 0,
          oy: 0.5,
          st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
        });
        const pulse = c.add({
          k: "rect",
          x: x0 + ico / 2,
          y: cy - S * 0.012,
          w: S * 0.024,
          h: S * 0.024,
          st: { fill: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 18, c: pal.a }] }
        });
        c.from(link, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.7), ease: "power2.inOut" }, 0.6);
        anim(
          pulse,
          { x: 0, opacity: 0 },
          {
            x: R(x1 - x0 - ico),
            opacity: 1,
            duration: c.du(1.2),
            ease: "power1.inOut",
            repeat: Math.max(0, Math.floor(c.d / 1.4) - 1)
          },
          c.at(1.0)
        );
        let p0: N | undefined;
        if (K) p0 = c.plate(x0, cy, ico, c.plateIcon(K), "", 0.1);
        const p1 = c.plate(x1, cy, ico, c.plateIcon(K2 ?? K ?? "star", "cb"), "b", 0.45);
        if (p0) c.idle(p0, 1.2, 10, 1.0);
        c.idle(p1, 1.5, 10, 1.0);
        return;
      }
  }
};
