import { revealWords } from "../../effects.js";
import { grad } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «headline». */
export const sceneHeadline: SceneLayout = (x) => {
  const { pal, W, H, wide, sc, c } = x;
  {
 {
        const t = sc.text ?? "",
          len = t.length,
          f = len <= 14 ? 0.2 : len <= 28 ? 0.14 : 0.1;
        const ws = t.split(/\s+/).filter(Boolean),
          accent = ws.reduce((best, w, k) => (w.length >= (ws[best]?.length ?? 0) ? k : best), 0);
        revealWords(
          c,
          t,
          {
            x: W * 0.06,
            y: H * (wide ? 0.12 : 0.2),
            width: W * 0.88,
            fs: c.fs(wide ? f * 0.85 : f),
            fw: 900,
            lh: 1.02,
            ls: -0.02,
            upper: true,
            color: "#ffffff",
            accentIdx: accent,
            accent: pal.a,
            tsh: { dx: 0, dy: 4, b: 24, c: "rgba(0,0,0,.5)" }
          },
          0.15,
          0.14,
          { rotate: true }
        );
        const u = c.add({
          k: "rect",
          x: W * 0.06,
          y: H * 0.82 - 10,
          w: W * 0.3,
          h: 10,
          ox: 0,
          oy: 0.5,
          st: { fill: grad(90, [0, pal.a], [1, pal.b]), rad: 5 }
        });
        c.from(u, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.8), ease: "power3.out" }, 0.5 + ws.length * 0.14);
        return;
      }
  }
};
