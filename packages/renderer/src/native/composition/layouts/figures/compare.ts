import { R, withUnit, type N } from "../../../domain/plan.js";
import { numOf } from "../../../domain/format.js";

/** «millones», «toneladas»: una unidad que es palabra (no «%», «€» ni «M€»). */
const isWordUnit = (u: string) => /^\p{L}{2,}/u.test(u);
import { grad } from "../../paint.js";
import type { SceneLayout } from "../context.js";

/** Escena «compare». */
export const sceneCompare: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, sc, c, cx } = x;
  {
    {
      const items = (sc.items ?? []).slice(0, 2);
      const cw = W * (wide ? 0.36 : 0.4),
        ch = H * (wide ? 0.82 : 0.66),
        top = H * (wide ? 0.09 : 0.14);
      const vals = items.map((it) => numOf(it.value)),
        mx = Math.max(...vals.map((v) => Math.abs(v ?? 0)), 1e-9);
      items.forEach((it, k) => {
        const x = W * (k ? 0.73 : 0.27),
          left = x - cw / 2;
        const pct = vals[k] !== undefined ? Math.max(8, (Math.abs(vals[k]!) / mx) * 100) : undefined;
        const col = k ? pal.b : pal.a;
        // la unidad viaja en el item; si no, un número puro de 0-100 en un compare se lee como porcentaje
        const unitTxt =
          it.unit ??
          (numOf(it.value) !== undefined && /^\d{1,3}([.,]\d+)?$/.test(it.value ?? "") && numOf(it.value)! <= 100
            ? "%"
            : "");
        const kidsN: N[] = [];
        let y = ch * 0.5;
        // etiqueta: mismo tamaño en las dos tarjetas (el del texto más largo, hasta 2 líneas) y misma altura de bloque,
        // para que los valores queden alineados y ninguna etiqueta quede diminuta frente a la otra
        const lab0 = c.fs(0.062),
          cpl = (fs: number) => Math.max(1, Math.floor((cw * 0.88) / (fs * 0.62)));
        const longest = Math.max(...(sc.items ?? [it]).map((x) => x.label.length));
        let labelFs = lab0;
        while (Math.ceil(longest / cpl(labelFs)) > 2 && labelFs > lab0 * 0.55) labelFs = Math.floor(labelFs * 0.94);
        // una palabra suelta más ancha que la tarjeta («respectivamente») se cortaría por los dos lados: se reduce hasta que quepa
        const longestWord = Math.max(
          ...(sc.items ?? [it]).flatMap((x) => x.label.split(/\s+/).map((w) => w.length)),
          1
        );
        while (longestWord * labelFs * 0.6 > cw * 0.9 && labelFs > lab0 * 0.4) labelFs = Math.floor(labelFs * 0.94);
        const labLines = Math.min(2, Math.max(1, Math.ceil(longest / cpl(labelFs))));
        // el valor se mide CON su unidad (p. ej. «27,85%») y con el texto más largo del par, con cifras en negrita (≈ 0,7 em por carácter):
        // las dos tarjetas comparten tamaño y ninguna cifra se sale por el borde
        const shownLen = Math.max(
          ...(sc.items ?? [it]).map((x) => {
            const u =
              x.unit ??
              (numOf(x.value) !== undefined && /^\d{1,3}([.,]\d+)?$/.test(x.value ?? "") && numOf(x.value)! <= 100
                ? "%"
                : "");
            // una unidad que es palabra («millones») va en su propia línea: la cifra se mide sola y sale grande
            return isWordUnit(u) ? `${x.value ?? ""}`.length : withUnit(x.value ?? "", u).length;
          })
        );
        const valFs = it.value
            ? Math.min(c.fs(wide ? 0.12 : 0.105), Math.floor((cw * 0.86) / Math.max(1, shownLen * 0.7)))
            : c.fs(0.105),
          icoS = cw * 0.26;
        const blocks: { h: number; mk: (y: number) => N }[] = [];
        if (it.icon) blocks.push({ h: icoS, mk: (yy) => c.icon(it.icon!, (cw - icoS) / 2, yy, icoS, icoS, col) });
        blocks.push({
          h: labelFs * 1.21 * labLines,
          mk: (yy) => ({
            k: "text",
            x: cw / 2,
            y: yy,
            w: cw * 0.9,
            st: {
              text: it.label,
              fs: labelFs,
              fw: 700,
              lh: 1.21,
              color: pal.ink,
              align: "center",
              ha: "center",
              tw: cw * 0.9
            }
          })
        });
        if (it.value)
          blocks.push({
            h: valFs * 1.21,
            mk: (yy) => ({
              k: "text",
              x: cw / 2,
              y: yy,
              w: cw * 0.9,
              st: {
                text: isWordUnit(unitTxt) ? (it.value ?? "") : withUnit(it.value ?? "", unitTxt),
                fs: valFs,
                fw: 900,
                lh: 1.21,
                color: col,
                align: "center",
                ha: "center",
                tw: cw * 0.9
              }
            })
          });
        if (it.value && isWordUnit(unitTxt))
          blocks.push({
            h: labelFs * 0.8 * 1.21,
            mk: (yy) => ({
              k: "text",
              x: cw / 2,
              y: yy,
              w: cw * 0.9,
              st: {
                text: unitTxt,
                fs: R(labelFs * 0.8),
                fw: 800,
                lh: 1.21,
                color: col,
                align: "center",
                ha: "center",
                tw: cw * 0.9
              }
            })
          });
        if (pct !== undefined)
          blocks.push({
            h: 16,
            mk: (yy) => ({
              k: "group",
              x: cw * 0.05,
              y: yy,
              w: cw * 0.9,
              h: 16,
              st: { clip: true, rad: 8, fill: "rgba(255,255,255,.12)" },
              kids: []
            })
          });
        const gap = ch * 0.03,
          total = blocks.reduce((s, b) => s + b.h, 0) + gap * (blocks.length - 1);
        y = (ch - total) / 2;
        let barN: N | undefined;
        for (const b of blocks) {
          const nn = b.mk(y);
          kidsN.push(nn);
          if (nn.k === "group" && nn.h === 16) {
            barN = {
              k: "rect",
              x: 0,
              y: 0,
              w: cw * 0.9 * (pct! / 100),
              h: 16,
              ox: 0,
              oy: 0.5,
              st: { fill: col, rad: 8 }
            };
            nn.kids = [
              { k: "rect", x: 0, y: 0, w: cw * 0.9, h: 16, st: { fill: "rgba(255,255,255,.12)", rad: 8 } },
              barN
            ];
            nn.st = { clip: true, rad: 8 };
          }
          y += b.h + gap;
        }
        const card = c.add({
          k: "rect",
          x: left,
          y: top,
          w: cw,
          h: ch,
          st: {
            // cristal oscuro: la tarjeta se lee igual sobre un fondo claro (ilustración de país, cielo) que sobre uno oscuro
            fill: grad(160, [0, "rgba(12,16,28,.62)"], [1, "rgba(12,16,28,.42)"]),
            rad: 36,
            bw: 2,
            bc: "rgba(255,255,255,.2)",
            sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }]
          },
          kids: kidsN
        });
        c.from(
          card,
          { y: 50, opacity: 0, scale: 0.94 },
          { y: 0, opacity: 1, scale: 1, duration: c.du(0.6), ease: mood.ease },
          0.1 + k * 0.25
        );
        if (barN) c.from(barN, { scaleX: 0 }, { scaleX: 1, duration: c.du(1.0), ease: "power3.out" }, 0.8 + k * 0.2);
      });
      const vsS = c.fs(0.12);
      const vs = c.add({
        k: "rect",
        x: cx - vsS / 2,
        y: top + ch / 2 - vsS / 2,
        w: vsS,
        h: vsS,
        st: { fill: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 10, b: 30, c: "rgba(0,0,0,.45)" }] },
        kids: [
          {
            k: "text",
            x: vsS / 2,
            y: vsS / 2,
            w: 0,
            st: { text: "VS", fs: c.fs(0.045), fw: 900, lh: 1.21, color: "#0b1220", ha: "center", va: "middle" }
          }
        ]
      });
      c.from(
        vs,
        { scale: 0, rotation: -90 },
        { scale: 1, rotation: 0, duration: c.du(0.5), ease: "back.out(2.5)" },
        0.5
      );
      if (sc.context) {
        const cf = c.fs(0.042);
        const ctxN: N = {
          k: "text",
          x: cx,
          y: top + ch / 2 + vsS / 2 + 30,
          w: 0,
          st: { text: sc.context, fs: cf, fw: 700, lh: 1.21, color: pal.ink, ha: "center", tw: W * 0.86, op: 0.92 }
        };
        c.from(ctxN, { opacity: 0 }, { opacity: 0.92, duration: c.du(0.5), ease: "none" }, 1.0);
      }
      return;
    }
  }
};
