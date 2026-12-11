import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { SEP, decOf } from "../../../domain/format.js";
import { alpha, grad } from "../../paint.js";
import { anim } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «stat». */
export const sceneStat: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, wide, S, sc, c, K, cx } = x;
  {
 {
        const v = sc.value ?? 0,
          cy = H * (K ? 0.5 : 0.46);
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        // que el número y su unidad QUEPAN: una unidad larga («millones de €») va en su propia línea bajo el número y el cuerpo baja
        // si el número sigue sin caber (≈ 0,6 del cuerpo por carácter; el contador pasa por valores con los mismos dígitos)
        const digits = new Intl.NumberFormat(lang, { maximumFractionDigits: decOf(v) }).format(v).length;
        const unitInline = !sc.unit || sc.unit.length <= 4;
        let big = c.fs(wide ? 0.34 : 0.3);
        const fitW = W * 0.92;
        const rowW = (b: number) =>
          digits * 0.6 * b + (sc.unit && unitInline ? 16 + sc.unit.length * 0.62 * R(b * 0.34) : 0);
        if (rowW(big) > fitW) big = Math.floor(big * (fitW / rowW(big)));
        if (K) c.plate(cx, H * 0.2, S * 0.2, c.plateIcon(K), "", 0.05);
        const top = cy - big * 0.6;
        const unitFs = unitInline
          ? R(big * 0.34)
          : Math.min(R(big * 0.34), Math.floor(fitW / (sc.unit!.length * 0.62)));
        const num: N = {
          k: "counter",
          x: 0,
          y: 0,
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: decOf(v),
            dsep,
            gsep,
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "77") },
            ha: "left"
          }
        };
        c.from(num, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.15);
        anim(num, { val: 0 }, { val: v, duration: c.du(1.4), ease: "power2.out" }, c.at(0.3));
        const kids: N[] = [num];
        if (sc.unit && unitInline) {
          const u: N = {
            k: "text",
            x: 0,
            y: 0,
            w: 0,
            st: { text: sc.unit, fs: unitFs, fw: 700, lh: 1.21, color: pal.a, ha: "left" }
          };
          c.from(u, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
          kids.push(u);
        }
        // el hrow centra a sus hijos sobre x (left:true las alinea a la izquierda), así que el par número+unidad queda en el eje
        c.add({ k: "hrow", x: cx, y: top, w: 0, h: big, st: { gap: 16, align: "baseline" }, kids });
        let y = top + big;
        if (sc.unit && !unitInline) {
          const u = c.add({
            k: "text",
            x: cx,
            y: y + 6,
            w: 0,
            st: { text: sc.unit, fs: unitFs, fw: 800, lh: 1.21, color: pal.a, ha: "center" }
          });
          c.from(u, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
          y += 6 + unitFs * 1.21;
        }
        if (sc.label) {
          const lf = c.fs(0.07);
          const l = c.add({
            k: "text",
            x: cx,
            y: y + 14,
            w: 0,
            st: { text: sc.label, fs: lf, fw: 600, lh: 1.21, color: pal.dim, ha: "center" }
          });
          c.from(l, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.7);
          y += 14 + lf * 1.21;
        }
        // equivalente absoluto de la cifra (p. ej. «≈ 27 M de personas» bajo un «56 %»)
        if (sc.context) {
          const cf = c.fs(0.052);
          const ctxN: N = {
            k: "text",
            x: cx,
            y: y + 12,
            w: 0,
            st: { text: sc.context, fs: cf, fw: 700, lh: 1.21, color: pal.a, ha: "center", tw: W * 0.84 }
          };
          c.from(ctxN, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 1.1);
          y += 12 + cf * 1.21;
        }
        {
          const bar = c.add({
            k: "rect",
            x: cx - W * 0.25,
            y: y + 26,
            w: W * 0.5,
            h: 10,
            ox: 0,
            oy: 0.5,
            st: { fill: grad(90, [0, pal.a], [1, pal.b]), rad: 5 }
          });
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(1.4), ease: "power2.out" }, 0.4);
        }
        return;
      }
  }
};
