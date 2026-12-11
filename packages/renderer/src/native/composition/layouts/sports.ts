/** Escenas de deporte con datos REALES: marcador, jornada, clasificación, ascensos, escudos, previa, crónica y estadio. */
import { alpha } from "../paint.js";
import { R } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { anim } from "../../../motion.js";
import { initials } from "../../domain/format.js";
import { courtSvg } from "../../../court.js";
import type { SceneLayout } from "./context.js";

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

/** Escena «venue». */
export const sceneVenue: SceneLayout = (x) => {
  const { pal, mood, W, H, S, sc, d, c } = x;
  {
 {
        const v = sc.venue;
        if (!v) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: v.title.toUpperCase(),
            fs: c.fs(v.title.length > 18 ? 0.05 : 0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        if (v.subtitle) {
          const t2 = c.add({
            k: "text",
            x: px,
            y: H * 0.04 + c.fs(0.082),
            w: 0,
            st: { text: v.subtitle, fs: c.fs(0.038), fw: 600, lh: 1.2, color: pal.a }
          });
          c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        }
        const ay = H * 0.17,
          ah = H * 0.69;
        if (v.kind === "circuit" && v.track && v.aspect) {
          const aspect = Math.max(0.2, Math.min(5, v.aspect));
          const w = Math.min(fw, ah * aspect),
            h = w / aspect;
          const x = px + (fw - w) / 2,
            y = ay + (ah - h) / 2;
          const pad = 40,
            pts = v.track;
          const d = (a: number, b: number) =>
            pts
              .slice(a, b + 1)
              .map((p, k) => `${k ? "L" : "M"}${p[0] + pad} ${p[1] + pad}`)
              .join("");
          const svgOf = (inner: string) =>
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${1000 + 2 * pad} ${1000 + 2 * pad}" preserveAspectRatio="none">${inner}</svg>`;
          const sw = 14;
          // el asfalto (tenue) y, encima, la línea de carrera que se dibuja tramo a tramo
          const base = c.add({
            k: "svg",
            x,
            y,
            w,
            h,
            st: {
              svg: svgOf(
                `<path d="${d(0, pts.length - 1)}Z" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="${sw + 10}" stroke-linejoin="round" stroke-linecap="round"/>`
              )
            }
          });
          c.from(base, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.2);
          const N = 14,
            per = Math.ceil(pts.length / N);
          for (let k = 0; k < N; k++) {
            const a = Math.max(0, k * per - 1),
              b = Math.min(pts.length - 1, (k + 1) * per);
            if (b <= a) break;
            const seg = c.add({
              k: "svg",
              x,
              y,
              w,
              h,
              st: {
                svg: svgOf(
                  `<path d="${d(a, b)}${b === pts.length - 1 ? `L${pts[0]![0] + pad} ${pts[0]![1] + pad}` : ""}" fill="none" stroke="${pal.a}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`
                )
              }
            });
            c.from(seg, { opacity: 0 }, { opacity: 1, duration: c.du(0.18), ease: "none" }, 0.5 + k * 0.1);
          }
          // salida/meta
          const s0 = pts[0]!;
          const flag = c.add({
            k: "rect",
            x: x + ((s0[0] + pad) / (1000 + 2 * pad)) * w - S * 0.012,
            y: y + ((s0[1] + pad) / (1000 + 2 * pad)) * h - S * 0.012,
            w: S * 0.024,
            h: S * 0.024,
            ox: 0.5,
            oy: 0.5,
            st: { fill: "#ffffff", rad: S * 0.004, bw: 3, bc: pal.a }
          });
          c.from(
            flag,
            { opacity: 0, scale: 0.2 },
            { opacity: 1, scale: 1, duration: c.du(0.4), ease: "back.out(2)" },
            0.45
          );
        } else if (v.kind !== "circuit") {
          const ratio = v.kind === "football" ? 107 / 70 : v.kind === "basketball" ? 29.2 / 16.2 : 25.37 / 12.57;
          const h = Math.min(ah, fw * 0.95 * ratio),
            w = h / ratio;
          const court = c.add({
            k: "group",
            x: px + (fw - w) / 2,
            y: ay + (ah - h) / 2,
            w,
            h,
            ox: 0.5,
            oy: 0.5,
            st: { clip: true, bw: 2, bc: "rgba(255,255,255,.2)", rad: 14 },
            kids: [
              { k: "svg", x: 0, y: 0, w, h, st: { svg: courtSvg(v.kind, "rgba(255,255,255,.92)", alpha(pal.a, "1c")) } }
            ]
          });
          c.from(
            court,
            { opacity: 0, scale: 0.9 },
            { opacity: 1, scale: 1, duration: c.du(0.7), ease: "power2.out" },
            0.3
          );
        }
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: {
            text: `${v.kind === "circuit" ? "Trazado" : "Esquema"}: ${v.source}`,
            fs: c.fs(0.034),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.4);
        return;
      }
  }
};

/** Escena «recap». */
export const sceneRecap: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c, cx } = x;
  {
 {
        const m = sc.recap;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `EL RESUMEN · ${m.league.toUpperCase()}`,
            fs: c.fs(m.league.length > 14 ? 0.046 : 0.056),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const list = m.matches.slice(0, 3);
        const y0 = H * 0.13,
          gap = H * 0.016,
          ch = Math.min(H * 0.25, (H * 0.72 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.27,
          nameW = fw * 0.25,
          lineH = Math.min(c.fs(0.03) * 1.32, (ch * 0.58) / 4);
        const suffix = (e: { kind: string }) => (e.kind === "pen" ? " (p.)" : e.kind === "own" ? " (p.p.)" : "");
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const hw = r.homeScore > r.awayScore,
            aw = r.awayScore > r.homeScore;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: ch * 0.06,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: ch * 0.06 + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: ch * 0.06 + plate / 2,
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
          const col = (side: "home" | "away"): N[] => {
            const all = r.events.filter((e) => e.team === side);
            const shown = all.length > 4 ? all.slice(0, 3) : all;
            const lines = shown.map((e) => ({
              text: side === "home" ? `${e.minute} ${e.who}${suffix(e)}` : `${e.who}${suffix(e)} ${e.minute}`,
              color: e.kind === "red" ? "#ff6b6b" : e.kind === "own" ? pal.dim : "#ffffff",
              w: e.kind === "red" ? 800 : 600
            }));
            if (all.length > 4) lines.push({ text: `+${all.length - 3} más`, color: pal.dim, w: 600 });
            return lines.map((l, j) => ({
              k: "text",
              x: side === "home" ? fw * 0.04 : fw * 0.96 - fw * 0.44,
              y: ch * 0.4 + j * lineH,
              w: fw * 0.44,
              st: {
                text: l.text,
                fs: c.fs(0.03),
                fw: l.w,
                lh: 1,
                color: l.color,
                align: side === "home" ? "left" : "right",
                tw: fw * 0.44
              }
            }));
          };
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 6 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 6 }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.1),
            {
              k: "text",
              x: fw * 0.1 + plate * 0.62,
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.home,
                fs: c.fs(0.03),
                fw: hw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: nameW
              }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: ch * 0.06 + plate / 2,
              w: 0,
              st: {
                text: `${r.homeScore} - ${r.awayScore}`,
                fs: c.fs(r.homeScore >= 100 || r.awayScore >= 100 ? 0.046 : 0.062),
                fw: 900,
                lh: 1,
                color: r.main ? pal.a : "#ffffff",
                ha: "center",
                va: "middle"
              }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: aw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...(r.leaders
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.62,
                    w: 0,
                    st: {
                      text: `Máximo anotador: ${r.leaders}`,
                      fs: c.fs(0.036),
                      fw: 700,
                      lh: 1.1,
                      color: pal.a,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : []),
            ...col("home"),
            ...col("away")
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.45
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};

/** Escena «preview». */
export const scenePreview: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, d, c, cx } = x;
  {
 {
        const m = sc.preview;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `LA PREVIA · ${m.league.toUpperCase()}`,
            fs: c.fs(0.056),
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
          y: H * 0.04 + c.fs(0.08),
          w: 0,
          st: { text: "Estimación propia · no son cuotas", fs: c.fs(0.036), fw: 700, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.matches.slice(0, 4);
        const y0 = H * 0.17,
          gap = H * 0.014,
          ch = Math.min(H * 0.21, (H * 0.66 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.32,
          nameW = fw * 0.27;
        const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const rowY = ch * 0.07;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: rowY,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: rowY + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: rowY + plate / 2,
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
          const parts = [
            { p: r.pHome, color: pal.a, label: `${r.pHome} %`, ink: "#ffffff" },
            ...(r.pDraw !== undefined
              ? [{ p: r.pDraw, color: "rgba(255,255,255,.35)", label: `${r.pDraw} %`, ink: pal.dim }]
              : []),
            { p: r.pAway, color: "rgba(255,255,255,.85)", label: `${r.pAway} %`, ink: "#ffffff" }
          ];
          const barY = ch * 0.44,
            barH = ch * 0.14;
          let acc = 0;
          const bar: N[] = [];
          parts.forEach((q) => {
            const w0 = (fw * 0.92 * q.p) / 100;
            bar.push({
              k: "rect",
              x: fw * 0.04 + (fw * 0.92 * acc) / 100,
              y: barY,
              w: Math.max(2, w0 - 2),
              h: barH,
              st: { fill: q.color, radp: 30 }
            });
            if (q.p >= 9)
              bar.push({
                k: "text",
                x: fw * 0.04 + (fw * 0.92 * (acc + q.p / 2)) / 100,
                y: barY + barH + ch * 0.1,
                w: 0,
                st: { text: q.label, fs: c.fs(0.034), fw: 800, lh: 1, color: q.ink, ha: "center", va: "middle" }
              });
            acc += q.p;
          });
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 6 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 6 }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.1),
            {
              k: "text",
              x: fw * 0.1 + plate * 0.62,
              y: rowY + plate / 2,
              w: nameW,
              st: { text: r.home, fs: c.fs(0.03), fw: 700, lh: 1.05, color: "#ffffff", va: "middle", tw: nameW }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: rowY + plate / 2,
              w: 0,
              st: { text: fmt(r.date), fs: c.fs(0.036), fw: 800, lh: 1, color: pal.dim, ha: "center", va: "middle" }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: rowY + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...bar,
            ...(r.xgHome !== undefined
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.9,
                    w: 0,
                    st: {
                      text: `Goles esperados ${String(r.xgHome).replace(".", ",")} - ${String(r.xgAway).replace(".", ",")}`,
                      fs: c.fs(0.026),
                      fw: 600,
                      lh: 1,
                      color: pal.dim,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : [])
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.4
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.86,
          w: fw,
          st: { text: m.method, fs: c.fs(0.03), fw: 500, lh: 1.25, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.9, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};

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
