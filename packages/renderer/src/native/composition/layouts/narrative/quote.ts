import { revealWords } from "../../effects.js";
import type { SceneLayout } from "../context.js";

/** Escena «quote». */
export const sceneQuote: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, sc, c } = x;
  {
 {
        const t = sc.text ?? "",
          len = t.length;
        const f = len <= 60 ? 0.078 : len <= 110 ? 0.064 : 0.052,
          fsz = c.fs(wide ? f * 1.3 : f);
        const qm = c.add({
          k: "text",
          x: W * 0.06,
          y: H * 0.04,
          w: 0,
          st: { text: "“", fs: c.fs(wide ? 0.4 : 0.3), fw: 900, lh: 0.8, color: pal.a }
        });
        c.from(qm, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 0.9, duration: c.du(0.6), ease: mood.pop }, 0.05);
        revealWords(
          c,
          t,
          {
            x: W * 0.07,
            y: H * (wide ? 0.2 : 0.24),
            width: W * 0.86,
            fs: fsz,
            fw: 700,
            lh: 1.2,
            color: "#ffffff",
            tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.6)" }
          },
          0.3,
          0.05
        );
        if (sc.by) {
          const by = c.add({
            k: "text",
            x: W * 0.07,
            y: H * 0.94,
            w: 0,
            st: { text: `— ${sc.by}`, fs: c.fs(wide ? 0.07 : 0.05), fw: 700, lh: 1.21, color: pal.a, va: "bottom" }
          });
          c.from(
            by,
            { x: -30, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease },
            0.3 + Math.min(t.split(/\s+/).length, 20) * 0.05 + 0.2
          );
        }
        return;
      }
  }
};
