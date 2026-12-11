import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { grad } from "../../paint.js";
import { enterStagger } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «summary». */
export const sceneSummary: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c, cx } = x;
  {
 {
        // cierre 1/3 · RESUMEN: hasta tres cifras clave, una por fila, dentro de la zona de escena
        const rows = (sc.items ?? []).slice(0, 3);
        const hf = c.fs(0.05);
        const head = c.add({
          k: "text",
          x: cx,
          y: H * 0.04,
          w: 0,
          st: { text: sc.text ?? "", fs: hf, fw: 900, ls: 0.14, color: pal.a, ha: "center" }
        });
        c.from(head, { opacity: 0, y: -16 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const top = H * 0.15,
          rh = (H * 0.84) / Math.max(rows.length, 1),
          gap = 16;
        const cards: N[] = [],
          bars: N[] = [],
          vals: N[] = [],
          labs: N[] = [];
        rows.forEach((it, k) => {
          const y = top + k * rh,
            h = rh - gap,
            cy = y + h / 2;
          const card = c.add({
            k: "rect",
            x: W * 0.03,
            y,
            w: W * 0.94,
            h,
            st: {
              fill: grad(150, [0, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,.05)"]),
              rad: 22,
              bw: 2,
              bc: "rgba(255,255,255,.2)"
            }
          });
          const bar = c.add({ k: "rect", x: W * 0.03, y, w: 10, h, st: { fill: k % 2 ? pal.b : pal.a, rad: 5 } });
          // el valor ocupa la columna izquierda (hasta el rótulo, en x = 0,52 W): una cifra larga («1.234.567.890 €») se achica para no pisarlo
          const valText = `${it.value ?? ""}${it.unit ?? ""}`;
          const baseFs = c.fs(Math.min(0.12, 0.34 / Math.max(rows.length, 1)));
          const vf = Math.max(
            R(baseFs * 0.45),
            Math.min(baseFs, Math.floor((W * 0.42) / Math.max(1, valText.length * 0.62)))
          );
          const val = c.add({
            k: "text",
            x: W * 0.08,
            y: cy,
            w: 0,
            st: {
              text: valText,
              fs: vf,
              fw: 900,
              lh: 1,
              color: "#ffffff",
              va: "middle",
              tsh: { dx: 0, dy: 6, b: 22, c: "rgba(0,0,0,.55)" }
            }
          });
          const lab = c.add({
            k: "text",
            x: W * 0.52,
            y: cy,
            w: W * 0.4,
            st: { text: it.label, fs: c.fs(0.048), fw: 700, lh: 1.15, color: pal.ink, va: "middle", tw: W * 0.4 }
          });
          cards.push(card);
          bars.push(bar);
          vals.push(val);
          labs.push(lab);
        });
        // una fila tras otra (stagger): tarjeta y barra, luego el valor con rebote y por último el rótulo
        const sp = mood.speed;
        enterStagger(cards, "fadeUp", c.at(0.25), { each: 0.22 * sp, d: 30, speed: sp });
        enterStagger(bars, "fadeUp", c.at(0.25), { each: 0.22 * sp, d: 30, speed: sp });
        enterStagger(
          vals,
          {
            from: { opacity: 0, scale: 0.7, y: 30 },
            to: { opacity: 1, scale: 1, y: 0 },
            duration: 0.5,
            ease: "back.out(2)"
          },
          c.at(0.33),
          { each: 0.22 * sp, speed: sp }
        );
        enterStagger(labs, "fadeUp", c.at(0.39), { each: 0.22 * sp, d: 30, speed: sp });
        return;
      }
  }
};
