import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «round». */
export const sceneRound: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, d, c, cx } = x;
  {
 {
        // jornada REAL de una liga: escudo, marcador (o fecha si está por jugar) y escudo; los partidos de los clubes de la noticia, resaltados
        const m = sc.round;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text:
              m.round > 0 ? `JORNADA ${m.round} · ${m.league.toUpperCase()}` : `RESULTADOS · ${m.league.toUpperCase()}`,
            fs: c.fs(0.058),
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
            text:
              m.round > 0
                ? `${m.kind === "results" ? "Resultados" : "Próximos partidos"} · temporada ${m.season}`
                : m.season,
            fs: c.fs(0.038),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.matches.slice(0, 10);
        const y0 = H * 0.17,
          rowH = Math.min(H * 0.072, (H * 0.72) / Math.max(1, list.length)),
          bh = rowH * 0.88,
          plate = bh * 0.8,
          nameW = fw * 0.3,
          mid = fw * 0.5,
          sw = fw * 0.15;
        const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
        const badge = (path: string | undefined, team: string, cx: number): N[] => [
          {
            k: "rect",
            x: cx - plate / 2,
            y: (bh - plate) / 2,
            w: plate,
            h: plate,
            st: { fill: "rgba(255,255,255,.13)", radp: 50 }
          },
          path
            ? {
                k: "img",
                x: cx - plate * 0.36,
                y: (bh - plate) / 2 + plate * 0.14,
                w: plate * 0.72,
                h: plate * 0.72,
                st: { path }
              }
            : {
                k: "text",
                x: cx,
                y: bh / 2,
                w: 0,
                st: {
                  text: initials(team),
                  fs: R(plate * 0.3),
                  fw: 900,
                  lh: 1,
                  color: "#ffffff",
                  ha: "center",
                  va: "middle"
                }
              }
        ];
        list.forEach((r, k) => {
          const y = y0 + k * rowH;
          const done = r.homeScore !== undefined && r.awayScore !== undefined;
          const hw = done && r.homeScore! > r.awayScore!,
            aw = done && r.awayScore! > r.homeScore!;
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 12 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 12 }
            },
            {
              k: "text",
              x: fw * 0.02,
              y: bh / 2,
              w: nameW,
              st: {
                text: r.home,
                fs: c.fs(0.032),
                fw: hw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.02 + nameW + plate * 0.7),
            {
              k: "text",
              x: mid,
              y: bh / 2,
              w: 0,
              st: {
                text: done ? `${r.homeScore} - ${r.awayScore}` : fmt(r.date),
                fs: c.fs(done ? 0.046 : 0.036),
                fw: 900,
                lh: 1,
                color: done ? (r.main ? pal.a : "#ffffff") : pal.dim,
                ha: "center",
                va: "middle"
              }
            },
            ...badge(r.awayBadgePath, r.away, fw - (fw * 0.02 + nameW + plate * 0.7)),
            {
              k: "text",
              x: fw - fw * 0.02 - nameW,
              y: bh / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.032),
                fw: aw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: nameW
              }
            }
          ];
          void sw;
          const row = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(
            row,
            { y: 30, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease },
            0.45 + k * 0.12
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + list.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.8);
        return;
      }
  }
};
