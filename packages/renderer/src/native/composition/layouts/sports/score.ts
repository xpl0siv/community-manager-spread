import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { anim } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «score». */
export const sceneScore: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, wide, S, sc, n, c, cx } = x;
  {
 {
        // marcador REAL de un partido terminado (de @cms/sports): escudos, nombres, goles que cuentan y el ganador resaltado
        const m = sc.score;
        if (!m) return;
        const winner = m.homeScore > m.awayScore ? "home" : m.awayScore > m.homeScore ? "away" : "draw";
        const fdate = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(
          new Date(`${m.date}T00:00:00Z`)
        );
        const top = c.add({
          k: "text",
          x: cx,
          y: H * 0.05,
          w: 0,
          st: {
            text: m.league || "Fútbol",
            fs: c.fs(0.05),
            fw: 800,
            ls: 0.12,
            upper: true,
            lh: 1.2,
            color: pal.a,
            ha: "center"
          }
        });
        c.from(top, { y: -20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const plate = S * (wide ? 0.32 : 0.27),
          py = H * 0.27,
          dx = W * 0.24;
        const team = (
          side: "home" | "away",
          cxT: number,
          name: string,
          badge: string | undefined,
          delay: number,
          color?: string
        ) => {
          const win = winner === side,
            col = win ? pal.good : "#ffffff";
          const g = c.add({
            k: "group",
            x: cxT - plate / 2,
            y: py - plate / 2,
            w: plate,
            h: plate,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: plate,
                h: plate,
                st: {
                  fill: !badge && color ? color : "rgba(255,255,255,.13)", // sin escudo: el color del club
                  radp: 50,
                  bw: win ? 5 : 2,
                  bc: win ? pal.good : "rgba(255,255,255,.3)",
                  sh: win ? [{ dx: 0, dy: 0, b: 40, c: alpha(pal.good, "88") }] : []
                }
              },
              badge
                ? { k: "img", x: plate * 0.16, y: plate * 0.16, w: plate * 0.68, h: plate * 0.68, st: { path: badge } }
                : {
                    k: "text",
                    x: plate / 2,
                    y: plate / 2,
                    w: 0,
                    st: {
                      text: name.slice(0, 3).toUpperCase(),
                      fs: R(plate * 0.34),
                      fw: 900,
                      lh: 1,
                      color: "#ffffff",
                      ha: "center",
                      va: "middle"
                    }
                  }
            ]
          });
          c.from(
            g,
            { x: side === "home" ? -W * 0.3 : W * 0.3, opacity: 0, scale: 0.7 },
            { x: 0, opacity: 1, scale: 1, duration: c.du(0.7), ease: mood.pop },
            delay
          );
          const nm = c.add({
            k: "text",
            x: cxT,
            y: py + plate / 2 + H * 0.02,
            w: W * 0.4,
            st: {
              text: name,
              fs: c.fs(0.058),
              fw: 800,
              lh: 1.12,
              color: col,
              ha: "center",
              align: "center",
              tw: W * 0.4,
              balance: true
            }
          });
          c.from(nm, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, delay + 0.35);
        };
        team("home", cx - dx, m.home, m.homeBadgePath, 0.2, m.homeColor);
        team("away", cx + dx, m.away, m.awayBadgePath, 0.35, m.awayColor);
        // marcador: los goles cuentan de 0 al resultado; «–» central
        // baloncesto: marcadores de tres cifras (116-78) → cifras más pequeñas y más separadas para que no pisen el guion
        const trio = Math.max(m.homeScore, m.awayScore) >= 100;
        const big = c.fs(wide ? 0.24 : 0.19) * (trio ? 0.8 : 1),
          sy = H * 0.575;
        const mkNum = (v: number, x: number): N => {
          const n: N = {
            k: "counter",
            x,
            y: sy,
            w: 0,
            h: big,
            st: {
              fs: big,
              fw: 900,
              lh: 1,
              color: "#ffffff",
              dec: 0,
              dsep: ",",
              gsep: "",
              ha: "center",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "77") }
            }
          };
          c.from(n, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.0);
          anim(n, { val: 0 }, { val: v, duration: c.du(0.9), ease: "power2.out" }, c.at(1.1));
          return c.add(n);
        };
        mkNum(m.homeScore, cx - W * (trio ? 0.215 : 0.17));
        mkNum(m.awayScore, cx + W * (trio ? 0.215 : 0.17));
        const dash = c.add({
          k: "text",
          x: cx,
          y: sy + big * 0.05,
          w: 0,
          st: { text: "–", fs: big, fw: 800, lh: 1, color: pal.dim, ha: "center" }
        });
        c.from(dash, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 1.0);
        const chipFs = c.fs(0.05),
          label = `${/^(FT|Match Finished|Finished)/i.test(m.status) ? "FINAL" : m.status.toUpperCase()} · ${fdate}`,
          chipW = R(label.length * chipFs * 0.7 + chipFs * 1.6),
          chipH = R(chipFs * 1.8);
        const chipY = sy + big * 1.2,
          chip = c.add({
            k: "group",
            x: cx - chipW / 2,
            y: chipY,
            w: chipW,
            h: chipH,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: chipW,
                h: chipH,
                st: { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 22 }
              },
              {
                k: "text",
                x: chipW / 2,
                y: chipH / 2,
                w: 0,
                st: { text: label, fs: chipFs, fw: 800, lh: 1, color: pal.a, ha: "center", va: "middle" }
              }
            ]
          });
        c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.9);
        const src = c.add({
          k: "text",
          x: cx,
          y: chipY + chipH + H * 0.018,
          w: 0,
          st: { text: `Datos: ${m.source} · ${fdate}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, ha: "center" }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        return;
      }
  }
};
