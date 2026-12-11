import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «fact». */
export const sceneFact: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c } = x;
  {
 {
        // dato contrastado: qué es lo que se nombra, con el resumen literal de Wikipedia y su fuente (CC BY-SA)
        const m = sc.fact;
        if (!m) return;
        const px = W * 0.06,
          fw = W * 0.88,
          top = H * 0.06,
          plate = c.fs(0.2);
        c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon("book-open"), "", 0.1);
        const name = c.add({
          k: "text",
          x: px + plate + W * 0.04,
          y: top + plate / 2,
          w: fw - plate - W * 0.04,
          st: {
            text: m.title,
            fs: c.fs(m.title.length > 22 ? 0.065 : 0.08),
            fw: 900,
            lh: 1.08,
            color: "#ffffff",
            va: "middle",
            tw: fw - plate - W * 0.04,
            balance: true,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(name, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        const cy = top + plate + H * 0.035,
          ch = H * 0.3;
        const card = c.add({
          k: "group",
          x: px,
          y: cy,
          w: fw,
          h: ch,
          kids: [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 6 }
            },
            { k: "rect", x: 0, y: 0, w: W * 0.012, h: ch, st: { fill: pal.a } },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.07,
              w: 0,
              st: {
                text: "DATO CONTRASTADO",
                fs: c.fs(0.032),
                fw: 800,
                ls: 0.1,
                lh: 1,
                color: pal.a
              }
            },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.2,
              w: fw - W * 0.08,
              st: { text: m.summary, fs: c.fs(0.04), fw: 600, lh: 1.25, color: "#ffffff", tw: fw - W * 0.08 }
            }
          ]
        });
        c.from(card, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.7);
        const src = c.add({
          k: "text",
          x: px,
          y: cy + ch + H * 0.015,
          w: fw,
          st: {
            text: `Fuente: ${m.source} (CC BY-SA 4.0) · ${m.url.replace(/^https:\/\//, "")}`,
            fs: c.fs(0.03),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};
