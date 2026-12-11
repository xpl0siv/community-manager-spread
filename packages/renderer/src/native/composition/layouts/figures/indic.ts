import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { SEP } from "../../../domain/format.js";
import { alpha } from "../../paint.js";
import { anim } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «indic». */
export const sceneIndic: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, c } = x;
  {
 {
        // indicador REAL (Eurostat / Banco Mundial): cifra del país que cuenta y barras comparadas con la media y dos países de referencia
        const m = sc.indicator;
        if (!m) return;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
        const px = W * 0.06,
          main = m.rows.find((r) => r.main) ?? m.rows[0]!;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: W * 0.88,
          st: {
            text: m.label,
            fs: c.fs(0.065),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: W * 0.88,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: { text: `${m.country} · ${m.period}`, fs: c.fs(0.05), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.17),
          by = H * 0.19;
        const num: N = {
          k: "counter",
          x: px,
          y: by,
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
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "88") }
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: 0 }, { val: main.value, duration: c.du(1.2), ease: "power2.out" }, c.at(0.4));
        c.add(num);
        const unit = c.add({
          k: "text",
          x: px + big * 1.9 + (Math.abs(main.value) >= 10 ? big * 0.55 : 0),
          y: by + big * 0.3,
          w: 0,
          st: { text: m.unit, fs: R(big * 0.4), fw: 800, lh: 1, color: pal.dim, ha: "left" }
        });
        c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
        const rows = [...m.rows],
          max = Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9),
          y0 = H * 0.48,
          rowH = H * 0.1,
          lblW = W * 0.3,
          trackX = px + lblW + W * 0.02,
          trackW = W * 0.94 - trackX - W * 0.17,
          bh = R(rowH * 0.5),
          lf = c.fs(0.046);
        rows.forEach((r, k) => {
          const y = y0 + k * rowH,
            col = r.value < 0 ? pal.bad : r.main ? pal.a : "rgba(255,255,255,.55)";
          const lbl = c.add({
            k: "text",
            x: px,
            y: y + (rowH * 0.5 - lf * 1.1) / 2 + bh * 0.05,
            w: lblW,
            st: {
              text: r.label,
              fs: lf,
              fw: r.main ? 900 : 600,
              lh: 1.1,
              color: r.main ? "#ffffff" : pal.dim,
              tw: lblW
            }
          });
          c.from(
            lbl,
            { x: -20, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease },
            0.9 + k * 0.12
          );
          c.add({ k: "rect", x: trackX, y, w: trackW, h: bh, st: { fill: "rgba(255,255,255,.1)", rad: bh / 2 } });
          const bar = c.add({
            k: "rect",
            x: trackX,
            y,
            w: Math.max(trackW * 0.03, (Math.abs(r.value) / max) * trackW),
            h: bh,
            ox: 0,
            oy: 0.5,
            st: { fill: col, rad: bh / 2, sh: r.main ? [{ dx: 0, dy: 0, b: 24, c: alpha(pal.a, "88") }] : [] }
          });
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.9), ease: "power3.out" }, 1.0 + k * 0.14);
          const val = c.add({
            k: "text",
            x: W * 0.94,
            y: y + (bh - lf * 1.1) / 2,
            w: 0,
            st: { text: `${nf(r.value)} %`, fs: lf, fw: 800, lh: 1.1, color: r.main ? "#ffffff" : pal.dim, ha: "right" }
          });
          c.from(val, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 1.5 + k * 0.14);
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + rows.length * rowH + H * 0.01,
          w: W * 0.88,
          st: {
            text: `Datos: ${m.source}${m.note ? ` (${m.note})` : ""} · ${m.period}`,
            fs: c.fs(0.036),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: W * 0.88
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.1);
        return;
      }
  }
};
