import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «crests». */
export const sceneCrests: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c, cx } = x;
  {
 {
        // escudos de los equipos que nombra la noticia, en rejilla y por orden de aparición; cada uno «salta» a su sitio
        const m = sc.crests;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: m.title.toUpperCase(),
            fs: c.fs(0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.082),
          w: 0,
          st: { text: "Los equipos de esta noticia", fs: c.fs(0.038), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.teams.slice(0, 8);
        const cols = list.length <= 4 ? 2 : 3,
          rows = Math.ceil(list.length / cols);
        const cw = fw / cols,
          ch = Math.min(H * 0.24, (H * 0.68) / rows);
        const plate = R(Math.min(cw * 0.86, ch * 0.62));
        const y0 = H * 0.18;
        list.forEach((tm, k) => {
          const row = Math.floor(k / cols),
            inRow = Math.min(cols, list.length - row * cols);
          const cx = px + (cols - inRow) * cw * 0.5 + cw * ((k % cols) + 0.5), // la última fila, si no está completa, va centrada
            cy = y0 + ch * (row + 0.5) - ch * 0.08;
          const at = 0.45 + k * 0.16;
          const base = c.add({
            k: "rect",
            x: cx - plate / 2,
            y: cy - plate / 2,
            w: plate,
            h: plate,
            ox: 0.5,
            oy: 0.5,
            st: { fill: "rgba(255,255,255,.13)", bw: 2, bc: "rgba(255,255,255,.2)", radp: 50 }
          });
          c.from(
            base,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.6)" },
            at
          );
          const mark: N = tm.badgePath
            ? {
                k: "img",
                x: cx - plate * 0.36,
                y: cy - plate * 0.36,
                w: plate * 0.72,
                h: plate * 0.72,
                ox: 0.5,
                oy: 0.5,
                st: { path: tm.badgePath }
              }
            : {
                k: "text",
                x: cx,
                y: cy,
                w: 0,
                st: {
                  text: initials(tm.name),
                  fs: R(plate * 0.3),
                  fw: 900,
                  lh: 1,
                  color: "#ffffff",
                  ha: "center",
                  va: "middle"
                }
              };
          c.add(mark);
          c.from(
            mark,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.6)" },
            at + 0.08
          );
          const nm = c.add({
            k: "text",
            x: cx - cw * 0.48,
            y: cy + plate / 2 + ch * 0.04,
            w: cw * 0.96,
            st: { text: tm.name, fs: c.fs(0.03), fw: 800, lh: 1.1, color: "#ffffff", align: "center", tw: cw * 0.96 }
          });
          c.from(nm, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, at + 0.2);
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: { text: `Escudos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.8);
        return;
      }
  }
};
