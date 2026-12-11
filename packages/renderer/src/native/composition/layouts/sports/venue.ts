import { alpha } from "../../paint.js";
import type { N } from "../../../domain/plan.js";
import { courtSvg } from "../../../../court.js";
import type { SceneLayout } from "../context.js";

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
