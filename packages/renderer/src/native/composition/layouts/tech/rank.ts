import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «rank». */
export const sceneRank: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, c } = x;
  {
 {
        // portada REAL de Hacker News: puesto, título, puntos y comentarios; la historia de la noticia va resaltada
        const m = sc.rank;
        if (!m) return;
        const px = W * 0.06,
          fw = W * 0.88;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: "HACKER NEWS · PORTADA",
            fs: c.fs(0.06),
            fw: 900,
            ls: 0.04,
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
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: { text: "Historias de ahora, ordenadas por puntos", fs: c.fs(0.04), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const y0 = H * 0.19,
          rowH = H * 0.13,
          nf = new Intl.NumberFormat(lang);
        m.rows.forEach((r, k) => {
          const y = y0 + k * rowH,
            bw = W * 0.12,
            tx = px + bw + W * 0.03;
          const row = c.add({
            k: "group",
            x: px,
            y,
            w: fw,
            h: rowH * 0.9,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: fw,
                h: rowH * 0.9,
                st: r.main
                  ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 10 }
                  : { fill: "rgba(255,255,255,.08)", bw: 2, bc: "rgba(255,255,255,.16)", radp: 10 }
              },
              {
                k: "text",
                x: bw / 2 + W * 0.01,
                y: (rowH * 0.9) / 2,
                w: 0,
                st: {
                  text: `#${r.rank}`,
                  fs: c.fs(0.052),
                  fw: 900,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim,
                  ha: "center",
                  va: "middle"
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.12,
                w: fw - (tx - px) - W * 0.02,
                st: {
                  text: r.title.length > 36 ? `${r.title.slice(0, 35).trimEnd()}…` : r.title,
                  fs: c.fs(0.036),
                  fw: r.main ? 900 : 700,
                  lh: 1.1,
                  color: "#ffffff",
                  tw: fw - (tx - px) - W * 0.02
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.62,
                w: 0,
                st: {
                  text: `▲ ${nf.format(r.points)} puntos · ${nf.format(r.comments)} comentarios`,
                  fs: c.fs(0.033),
                  fw: 700,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim
                }
              }
            ]
          });
          c.from(
            row,
            { x: -40, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.5 + k * 0.15
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + m.rows.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source} · ${m.asOf}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.5);
        return;
      }
  }
};
