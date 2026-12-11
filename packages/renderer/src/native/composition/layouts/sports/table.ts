import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «table». */
export const sceneTable: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c } = x;
  {
 {
        // clasificación REAL: puesto, escudo, club, partidos, diferencia de goles y puntos; el club de la noticia va resaltado
        const m = sc.table;
        if (!m) return;
        const px = W * 0.06,
          fw = W * 0.88;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `CLASIFICACIÓN · ${m.league.toUpperCase()}`,
            fs: c.fs(m.league.length > 14 ? 0.044 : 0.06),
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
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: {
            text: `${/^\d{4}/.test(m.season) && !m.season.includes("·") ? "Temporada " : ""}${m.season}${m.asOf ? ` · a ${m.asOf}` : ""}`,
            fs: c.fs(0.04),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const y0 = H * 0.23,
          rowH = Math.min(H * 0.115, (H * 0.66) / Math.max(1, m.rows.length)),
          bh = rowH * 0.9,
          plate = bh * 0.78,
          midTxt = m.rows.some((r) => (r.mid ?? "").length > 5 || r.pts >= 1000), // columna central con texto (equipo de F1…): más sitio
          cols = midTxt
            ? { pj: fw * 0.5, dg: fw * 0.7, pts: fw * 0.94 }
            : { pj: fw * 0.6, dg: fw * 0.76, pts: fw * 0.93 };
        const head = (txt: string, x: number) =>
          c.add({
            k: "text",
            x: px + x,
            y: y0 - H * 0.035,
            w: 0,
            st: { text: txt, fs: c.fs(0.03), fw: 800, ls: 0.08, lh: 1, color: pal.dim, ha: "center" }
          });
        head(m.heads?.[0] ?? "PJ", cols.pj);
        head(m.heads?.[1] ?? "DG", cols.dg);
        head(m.heads?.[2] ?? "PTS", cols.pts);
        m.rows.forEach((r, k) => {
          const y = y0 + k * rowH;
          const crest: N = {
            k: "img",
            x: fw * 0.1 + plate * 0.14,
            y: (bh - plate) / 2 + plate * 0.14,
            w: plate * 0.72,
            h: plate * 0.72,
            ox: 0.5,
            oy: 0.5,
            st: { path: r.badgePath ?? "" }
          };
          if (r.badgePath)
            c.from(
              crest,
              { scale: 0, opacity: 0 },
              { scale: 1, opacity: 1, duration: c.du(0.45), ease: "back.out(3)" },
              0.75 + k * 0.14
            );
          // puntos que suben contando y barra proporcional a los del líder (la longitud la pone la API, no se inventa nada)
          const ptsN: N = {
            k: "counter",
            x: cols.pts - fw * 0.07,
            y: bh / 2 - c.fs(0.025),
            w: fw * 0.14,
            h: c.fs(0.05),
            st: {
              fs: c.fs(0.05),
              fw: 900,
              lh: 1,
              color: r.main ? pal.a : "#ffffff",
              dec: 0,
              dsep: ",",
              gsep: "",
              ha: "center"
            }
          };
          c.from(ptsN, { val: 0 }, { val: r.pts, duration: c.du(1.2), ease: "power2.out" }, 0.8 + k * 0.14);
          const top = Math.max(...m.rows.map((x) => x.pts), 1);
          const barW = (fw - fw * 0.1 - plate - fw * 0.04) * (r.pts / top);
          const bar: N = {
            k: "rect",
            x: fw * 0.1 + plate + fw * 0.03,
            y: bh - bh * 0.12,
            w: Math.max(4, barW * 0.5),
            h: Math.max(3, bh * 0.045),
            ox: 0,
            oy: 0.5,
            st: { fill: r.main ? pal.a : "rgba(255,255,255,.35)", radp: 50 }
          };
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.9), ease: "power3.out" }, 0.9 + k * 0.14);
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 10 }
                : { fill: "rgba(255,255,255,.08)", bw: 2, bc: "rgba(255,255,255,.16)", radp: 10 }
            },
            {
              k: "text",
              x: fw * 0.05,
              y: bh / 2,
              w: 0,
              st: {
                text: String(r.pos),
                fs: c.fs(0.05),
                fw: 900,
                lh: 1,
                color: r.main ? pal.a : pal.dim,
                ha: "center",
                va: "middle"
              }
            },
            {
              k: "rect",
              x: fw * 0.1,
              y: (bh - plate) / 2,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            r.badgePath
              ? crest
              : {
                  k: "text",
                  x: fw * 0.1 + plate / 2,
                  y: bh / 2,
                  w: 0,
                  st: {
                    text: initials(r.team),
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
              x: fw * 0.1 + plate + fw * 0.03,
              y: bh / 2,
              w: fw * 0.3,
              st: {
                text: r.team,
                fs: c.fs(0.04),
                fw: r.main ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: fw * (midTxt ? 0.26 : 0.3)
              }
            },
            ...(
              [
                [String(r.played), cols.pj, 600],
                [r.mid ?? (r.gd > 0 ? `+${r.gd}` : String(r.gd)), cols.dg, 600]
              ] as const
            ).map(([txt, x, w]): N => ({
              k: "text",
              x,
              y: bh / 2,
              w: 0,
              st: {
                text: txt,
                fs: c.fs(midTxt && txt.length > 5 ? 0.034 : 0.04),
                fw: w,
                lh: 1,
                color: pal.dim,
                ha: "center",
                va: "middle"
              }
            })),
            ptsN,
            bar
          ];
          const row = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(
            row,
            { x: -90, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.55), ease: "back.out(1.6)" },
            0.5 + k * 0.14
          );
          // el club de la noticia «late» dos veces tras entrar: el ojo va a él
          if (r.main) {
            const glow = c.add({
              k: "rect",
              x: px,
              y,
              w: fw,
              h: bh,
              st: { fill: alpha(pal.a, "55"), radp: 10 }
            });
            c.from(glow, { opacity: 0 }, { opacity: 0.9, duration: c.du(0.35), ease: "power2.out" }, 1.6 + k * 0.14);
            c.to(glow, { opacity: 0, duration: c.du(0.5), ease: "power2.in" }, 1.95 + k * 0.14);
            c.to(glow, { opacity: 0.7, duration: c.du(0.35), ease: "power2.out" }, 2.6 + k * 0.14);
            c.to(glow, { opacity: 0, duration: c.du(0.6), ease: "power2.in" }, 2.95 + k * 0.14);
          }
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + m.rows.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};
