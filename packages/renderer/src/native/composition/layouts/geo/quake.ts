import { SEP, fmtQuakeTime } from "../../../domain/format.js";
import { R, r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { alpha } from "../../paint.js";
import { anim } from "../../../../motion.js";
import { landLayers } from "../../assets.js";
import type { SceneLayout } from "../context.js";

/** Escena «quake». */
export const sceneQuake: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, S, sc, d, c } = x;
  {
 {
        // terremoto REAL (USGS): mapa con el contorno del mundo centrado en el epicentro, ondas que se expanden y sismos recientes del entorno
        const q = sc.quake;
        if (!q) return;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const px = W * 0.06;
        const lab = c.add({
          k: "text",
          x: px,
          y: H * 0.02,
          w: 0,
          st: { text: "TERREMOTO", fs: c.fs(0.05), fw: 900, ls: 0.14, lh: 1.2, color: pal.bad, ha: "left" }
        });
        c.from(lab, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const big = c.fs(0.17);
        const mw = c.add({
          k: "text",
          x: px,
          y: H * 0.1,
          w: 0,
          st: { text: "M", fs: R(big * 0.55), fw: 800, lh: 1, color: pal.dim, ha: "left" }
        });
        c.from(mw, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.2);
        const num: N = {
          k: "counter",
          x: px + big * 0.5,
          y: H * 0.075,
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: 1,
            dsep,
            gsep,
            ha: "left",
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.bad, "99") }
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: 0 }, { val: q.mag, duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
        c.add(num);
        const placeEs = (p: string) => {
          const m = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(p);
          return m ? `a ${m[1]} km al ${m[2]!.replace(/W/g, "O")} de ${m[3]}` : p;
        };
        const pl = c.add({
          k: "text",
          x: px,
          y: H * 0.075 + big * 1.1,
          w: W * 0.88,
          st: { text: placeEs(q.place), fs: c.fs(0.052), fw: 700, lh: 1.15, color: "#ffffff", tw: W * 0.88 }
        });
        c.from(pl, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.7);
        // mapa
        const ax = W * 0.04,
          aw = W * 0.92,
          ay = H * 0.42,
          ah = H * 0.4;
        const lonSpan = q.mag < 5.5 ? 50 : q.mag < 6.5 ? 75 : 110,
          latSpan = (lonSpan * ah) / aw;
        const x0 = q.lon + 180 - lonSpan / 2,
          y0 = Math.min(Math.max(90 - q.lat - latSpan / 2, 0), 180 - latSpan);
        const grat =
          [...Array(73).keys()]
            .map(
              (k) =>
                `<line x1="${k * 10 - 360}" y1="0" x2="${k * 10 - 360}" y2="180" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("") +
          [...Array(19).keys()]
            .map(
              (k) =>
                `<line x1="-360" y1="${k * 10}" x2="720" y2="${k * 10}" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("");
        const sx = (lon: number) => ax + ((lon + 180 - x0) / lonSpan) * aw,
          sy = (lat: number) => ay + ((90 - lat - y0) / latSpan) * ah;
        const inside = (lon: number, lat: number) =>
          sx(lon) >= ax && sx(lon) <= ax + aw && sy(lat) >= ay && sy(lat) <= ay + ah;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r3(x0)} ${r3(y0)} ${r3(lonSpan)} ${r3(latSpan)}" preserveAspectRatio="none"><rect x="-360" y="0" width="1080" height="180" fill="rgba(255,255,255,.05)"/>${grat}${landLayers(q.landPath, x0, lonSpan, `fill="${alpha(pal.a, "30")}" stroke="${pal.a}" stroke-opacity=".6" stroke-width=".18" stroke-linejoin="round"`)}</svg>`;
        const mapN = c.add({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          st: { clip: true, bw: 2, bc: "rgba(255,255,255,.2)", rad: 14 },
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg } }]
        });
        c.from(
          mapN,
          { opacity: 0, scale: 1.08 },
          { opacity: 1, scale: 1, duration: c.du(0.7), ease: "power2.out" },
          0.3
        );
        q.others
          .filter((o) => inside(o.lon, o.lat))
          .slice(0, 30)
          .forEach((o, k) => {
            const r = S * (0.006 + 0.0035 * Math.max(0, o.mag - 2));
            const d = c.add({
              k: "rect",
              x: sx(o.lon) - r,
              y: sy(o.lat) - r,
              w: 2 * r,
              h: 2 * r,
              st: { fill: "rgba(255,255,255,.7)", radp: 50 }
            });
            c.from(
              d,
              { scale: 0, opacity: 0 },
              { scale: 1, opacity: 1, duration: c.du(0.3), ease: mood.pop },
              1.2 + k * 0.04
            );
          });
        const R0 = S * 0.03 * (1 + Math.max(0, q.mag - 4) * 0.35),
          ex = sx(q.lon),
          ey = sy(q.lat);
        for (let k = 0; k < 3; k++) {
          const ring = c.add({
            k: "rect",
            x: ex - R0,
            y: ey - R0,
            w: 2 * R0,
            h: 2 * R0,
            st: { radp: 50, bw: 4, bc: pal.bad }
          });
          anim(
            ring,
            { scale: 0.3, opacity: 0.9 },
            {
              scale: 2.6,
              opacity: 0,
              duration: r3(1.6 * c.mood.speed),
              ease: "power1.out",
              repeat: Math.max(1, Math.floor((c.d - 1.2) / 1.6))
            },
            c.at(0.9 + k * 0.5)
          );
        }
        const dot = c.add({
          k: "rect",
          x: ex - R0 * 0.5,
          y: ey - R0 * 0.5,
          w: R0,
          h: R0,
          st: { fill: pal.bad, bw: 4, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: alpha(pal.bad, "cc") }] }
        });
        c.from(dot, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 0.9);
        const small = c.fs(0.042);
        const info = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02,
          w: aw,
          st: {
            text: `Profundidad ${q.depthKm} km · ${fmtQuakeTime(q.time, lang)}`,
            fs: small,
            fw: 600,
            lh: 1.2,
            color: pal.ink,
            tw: aw
          }
        });
        c.from(info, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 1.6);
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02 + small * 1.5,
          w: aw,
          st: {
            text: `Datos: ${q.source}${q.others.length ? ` · ${q.others.length} sismos ≥ 2,5 en los últimos 7 días en el entorno` : ""}`,
            fs: R(small * 0.85),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: aw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        return;
      }
  }
};
