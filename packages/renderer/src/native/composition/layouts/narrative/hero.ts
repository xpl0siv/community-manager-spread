import { r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import { particles } from "../../effects.js";
import type { SceneLayout } from "../context.js";

/** Escena «hero». */
export const sceneHero: SceneLayout = (x) => {
  const { pal, mood, clipLayer, H, wide, S, sc, n, t0, c, K, cx } = x;
  {
 {
        const ico = S * 0.5,
          cy = H * (wide ? 0.5 : 0.44);
        if (sc.clip && clipLayer) {
          // clip de vídeo en la zona reservada del vídeo (capa superior: la zona sobresale del escenario), en lugar del icono y los anillos
          const { x, y, w, h } = clipLayer.rect;
          const frame: N = {
            k: "group",
            x,
            y,
            w,
            h,
            vis: [r3(t0), r3(t0 + c.d + 0.1)],
            st: { clip: true, bw: 3, bc: pal.a, rad: 30 },
            kids: [{ k: "gif", x: 0, y: 0, w, h, vis: [r3(t0), r3(t0 + c.d + 0.1)], st: { path: sc.clip.path } }]
          };
          clipLayer.nodes.push(frame);
          anim(
            frame,
            { opacity: 0, scale: 0.94 },
            { opacity: 1, scale: 1, duration: c.du(0.45), ease: mood.ease },
            c.at(0)
          );
          anim(frame, undefined, { opacity: 0, duration: 0.18, ease: "none" }, r3(t0 + c.d - 0.18));
          particles(c, 6, 11 + n);
          return;
        }
        for (const [k, f, dashed] of [
          [0, 1.32, false],
          [1, 1.68, true]
        ] as const) {
          const ring = c.add({
            k: "rect",
            x: cx - (ico * f) / 2,
            y: cy - (ico * f) / 2,
            w: ico * f,
            h: ico * f,
            st: { radp: 50, bw: 2, bc: dashed ? pal.b : pal.a, bdash: dashed ? [6, 6] : undefined }
          });
          c.from(
            ring,
            { scale: 0.6, opacity: 0 },
            { scale: 1, opacity: k ? 0.35 : 0.55, duration: c.du(0.8), ease: mood.ease },
            0.1 + k * 0.15
          );
          c.to(ring, { rotation: k ? -50 : 40, duration: c.d, ease: "none" }, 0);
        }
        particles(c, 8, 11 + n);
        const p = c.plate(cx, cy, ico, c.plateIcon(K));
        c.idle(p, 0.9, 14, 1.1);
        return;
      }
  }
};
