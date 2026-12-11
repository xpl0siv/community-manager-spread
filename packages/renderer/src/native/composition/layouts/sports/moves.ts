import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «moves». */
export const sceneMoves: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, n, c, cx } = x;
  {
 {
        // ascensos y descensos REALES: dos bandas (suben en verde, bajan en rojo) con el escudo y el nombre de cada equipo
        const m = sc.moves;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `${m.league.toUpperCase()} ${m.season}`,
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
          st: {
            text: `Quién sube y quién baja respecto a ${m.prevSeason}`,
            fs: c.fs(0.038),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const band = (
          label: string,
          teams: { name: string; badgePath?: string }[],
          y: number,
          col: string,
          at: number
        ) => {
          const n = Math.max(1, Math.min(4, teams.length));
          const bh = H * 0.31;
          const cell = fw / n;
          const plate = R(Math.min(cell * 0.62, bh * 0.42));
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: { fill: alpha(col, "1f"), bw: 3, bc: alpha(col, "88"), radp: 6 }
            },
            {
              k: "text",
              x: fw * 0.04,
              y: bh * 0.07,
              w: fw * 0.92,
              st: { text: label, fs: c.fs(0.04), fw: 900, ls: 0.08, lh: 1, color: col, tw: fw * 0.92 }
            }
          ];
          if (!teams.length)
            kids.push({
              k: "text",
              x: fw * 0.04,
              y: bh * 0.5,
              w: fw * 0.92,
              st: { text: "Ninguno", fs: c.fs(0.04), fw: 700, lh: 1.1, color: pal.dim }
            });
          teams.slice(0, 4).forEach((tm, k) => {
            const cx = cell * (k + 0.5),
              cy = bh * 0.5;
            kids.push(
              {
                k: "rect",
                x: cx - plate / 2,
                y: cy - plate / 2,
                w: plate,
                h: plate,
                st: { fill: "rgba(255,255,255,.13)", radp: 50 }
              },
              tm.badgePath
                ? {
                    k: "img",
                    x: cx - plate * 0.36,
                    y: cy - plate * 0.36,
                    w: plate * 0.72,
                    h: plate * 0.72,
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
                  },
              {
                k: "text",
                x: cx - cell * 0.48,
                y: cy + plate / 2 + bh * 0.04,
                w: cell * 0.96,
                st: {
                  text: tm.name,
                  fs: c.fs(0.03),
                  fw: 800,
                  lh: 1.1,
                  color: "#ffffff",
                  align: "center",
                  tw: cell * 0.96
                }
              }
            );
          });
          const g = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(g, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, at);
        };
        band("▲ SUBEN A PRIMERA", m.promoted, H * 0.2, pal.good, 0.5);
        band("▼ BAJAN DE PRIMERA", m.relegated, H * 0.54, pal.bad, 1.4);
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.87,
          w: fw,
          st: {
            text: `Siguen ${m.stay} equipos · Datos: ${m.source}`,
            fs: c.fs(0.034),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.2);
        return;
      }
  }
};
