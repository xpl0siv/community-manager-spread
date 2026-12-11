import { anim } from "../../../../motion.js";
import { alpha, grad } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «alert». */
export const sceneAlert: SceneLayout = (x) => {
  const { pal, mood, W, H, S, sc, d, c, K, cx } = x;
  {
 {
        const cy = H * (sc.text ? 0.38 : 0.46),
          size = S * 0.38;
        for (let k = 0; k < 3; k++) {
          const rp = c.add({
            k: "rect",
            x: cx - size * 0.9,
            y: cy - size * 0.9,
            w: size * 1.8,
            h: size * 1.8,
            st: { radp: 50, bw: 5, bc: pal.bad }
          });
          const rep = Math.max(0, Math.floor((d - 0.3 - k * 0.35) / 1.1) - 1);
          anim(
            rp,
            { scale: 0.4, opacity: 0.8 },
            { scale: 1.2, opacity: 0, duration: 1.1, ease: "power1.out", repeat: rep },
            c.at(0.2 + k * 0.35)
          );
        }
        const p = c.plate(cx, cy, size, c.plateIcon(K ?? "siren", "cbad"), "bad", 0.05);
        anim(
          p,
          undefined,
          {
            scale: 1.06,
            duration: 0.3,
            ease: "sine.inOut",
            yoyo: true,
            repeat: Math.max(1, Math.floor((d - 0.8) / 0.3) - 1)
          },
          c.at(0.7)
        );
        if (sc.text) {
          const bf = c.fs(0.062);
          const bn = c.add({
            k: "label",
            x: W * 0.06,
            y: H * 0.92,
            w: W * 0.88,
            st: {
              text: sc.text,
              fs: bf,
              fw: 800,
              ls: 0.04,
              color: "#ffffff",
              upper: true,
              py: 18,
              px: 28,
              rad: 18,
              fill: grad(135, [0, alpha(pal.bad, "ee")], [1, alpha(pal.bad, "b0")]),
              va: "bottom",
              fixedw: W * 0.88,
              align: "center",
              sh: [{ dx: 0, dy: 20, b: 50, c: "rgba(0,0,0,.4)" }]
            }
          });
          c.from(bn, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
        }
        return;
      }
  }
};
