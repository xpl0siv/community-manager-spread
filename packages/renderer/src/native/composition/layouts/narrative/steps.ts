import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «steps». */
export const sceneSteps: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, S, sc, c } = x;
  {
 {
        const items = (sc.items ?? []).slice(0, 4),
          nn = items.length;
        const psize = S * (wide ? 0.3 : 0.2);
        items.forEach((it, k) => {
          const px_ = wide ? W * ((k + 1) / (nn + 1)) : W * 0.2;
          const py_ = wide ? H * 0.4 : H * (nn > 1 ? 0.15 + (k * 0.7) / (nn - 1) : 0.5);
          if (k < nn - 1) {
            const nx = wide ? W * ((k + 2) / (nn + 1)) : W * 0.2,
              ny = wide ? H * 0.4 : H * (0.15 + ((k + 1) * 0.7) / (nn - 1));
            const ln = c.add(
              wide
                ? {
                    k: "pattern",
                    x: px_ + psize / 2,
                    y: py_ - 2,
                    w: nx - px_ - psize,
                    h: 4,
                    ox: 0,
                    oy: 0.5,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
                  }
                : {
                    k: "pattern",
                    x: px_ - 2,
                    y: py_ + psize / 2,
                    w: 4,
                    h: ny - py_ - psize,
                    ox: 0.5,
                    oy: 0,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14, dir: "v" }
                  }
            );
            c.from(
              ln,
              wide ? { scaleX: 0 } : { scaleY: 0 },
              wide
                ? { scaleX: 1, duration: c.du(0.5), ease: "power2.inOut" }
                : { scaleY: 1, duration: c.du(0.5), ease: "power2.inOut" },
              0.5 + k * 0.45
            );
          }
          const inner = it.icon
            ? c.plateIcon(it.icon, k % 2 ? "cb" : "")
            : (size: number): N[] => [
                {
                  k: "text",
                  x: size / 2,
                  y: size / 2,
                  w: size,
                  st: {
                    text: String(k + 1),
                    fs: R(size * 0.5),
                    fw: 900,
                    lh: 1.21,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
              ];
          c.plate(px_, py_, psize, inner, k % 2 ? "b" : "", 0.1 + k * 0.45);
          const tf = c.fs(wide ? 0.088 : 0.062);
          const t = c.add(
            wide
              ? {
                  k: "text",
                  x: px_,
                  y: py_ + psize / 2 + 14,
                  w: W / (nn + 1),
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "center",
                    ha: "center",
                    tw: W / (nn + 1),
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
              : {
                  k: "text",
                  x: W * 0.2 + psize / 2 + 28,
                  y: py_ - c.fs(0.04),
                  w: W * 0.7 - psize,
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "left",
                    tw: W * 0.7 - psize,
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
          );
          c.from(
            t,
            { y: 24, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.35 + k * 0.45
          );
        });
        return;
      }
  }
};
