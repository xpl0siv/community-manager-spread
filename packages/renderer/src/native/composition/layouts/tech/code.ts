import { alpha } from "../../paint.js";
import { R, r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «code». */
export const sceneCode: SceneLayout = (x) => {
  const { pal, mood, W, H, S, sc, d, c } = x;
  {
 {
        const cs = sc.code;
        if (!cs) return;
        const MONO_W = 0.6; // avance de JetBrains Mono (600/1000 em)
        const maxCols = Math.max(
          24,
          ...cs.lines.map((ln) => ln.reduce((a, t) => a + t.t.length, 0)),
          ...(cs.output ?? []).map((o) => o.length + 2)
        );
        const winW = W * 0.9,
          pad = S * 0.035,
          gutterCols = cs.term ? 0.4 : 3;
        const cell = Math.min((winW - pad * 2) / (maxCols + gutterCols), S * 0.07 * MONO_W);
        const cfs = R(cell / MONO_W),
          lh = R(cfs * 1.55);
        const barH = R(S * 0.075);
        const outN = cs.output?.length ?? 0;
        const winH = R(barH + pad * 1.6 + lh * (cs.lines.length + (outN ? outN + 0.7 : 0)));
        const wx = (W - winW) / 2,
          wy = R(Math.max(H * 0.06, (H - winH) / 2 - H * 0.04));
        const COL: Record<string, string> = {
          kw: "#ff7b72",
          str: "#a5d6ff",
          num: "#79c0ff",
          com: "#8b949e",
          fn: "#d2a8ff",
          ty: "#ffa657",
          pl: "#e6edf3",
          add: "#7ee787",
          del: "#ff9492",
          prm: "#7ee787"
        };
        const win = c.add({
          k: "group",
          x: wx,
          y: wy,
          w: winW,
          h: winH,
          st: { clip: true, rad: R(S * 0.028), bw: 2, bc: "rgba(255,255,255,.16)" },
          kids: [
            { k: "rect", x: 0, y: 0, w: winW, h: winH, st: { fill: "#0d1117f2" } },
            { k: "rect", x: 0, y: 0, w: winW, h: barH, st: { fill: "#161b22" } },
            ...["#ff5f56", "#ffbd2e", "#27c93f"].map((col, k): N => ({
              k: "rect",
              x: pad + k * barH * 0.5,
              y: barH * 0.32,
              w: barH * 0.36,
              h: barH * 0.36,
              st: { fill: col, radp: 50 }
            })),
            {
              k: "text",
              x: pad + barH * 1.7,
              y: R(barH * 0.5 - cfs * 0.82 * 0.6),
              w: winW - pad * 2 - barH * 1.7,
              st: { text: cs.file, fs: R(cfs * 0.82), fw: 400, lh: 1.2, color: "#8b949e", mono: true }
            } as N
          ]
        });
        c.from(
          win,
          { y: 60, opacity: 0, scale: 0.94 },
          { y: 0, opacity: 1, scale: 1, duration: c.du(0.55), ease: "back.out(1.3)" },
          0.1
        );
        // tiempos de escritura: caracteres por segundo según lo que dure la escena (entre 14 y 48), repartidos por longitud de línea
        const lens = cs.lines.map((ln) => ln.reduce((a, t) => a + t.t.length, 0));
        // velocidad: la más lenta (≥ 14 car/s) con la que, contando la pausa entre líneas, todo queda escrito con ~1 s de lectura al final
        const avail = Math.max(1.2, d - 0.7 - (outN ? 1.9 : 0.9));
        const timeAt = (v: number) => lens.reduce((a, l) => a + (l ? Math.max(0.25, l / v) : 0) + 0.12, 0);
        let cps = 14;
        while (cps < 70 && timeAt(cps) > avail) cps += 2;
        const x0 = wx + pad + cell * gutterCols,
          y0 = wy + barH + pad * 0.8;
        let t = 0.7;
        const cur = c.add({
          k: "rect",
          x: x0,
          y: y0 + lh * 0.12,
          w: Math.max(3, R(cell * 0.14)),
          h: R(lh * 0.76),
          st: { fill: pal.a }
        });
        c.from(cur, { opacity: 0 }, { opacity: 1, duration: 0.01 }, 0.6);
        cs.lines.forEach((ln, k) => {
          const ly = y0 + k * lh;
          // número de línea
          if (!cs.term) {
            const num = c.add({
              k: "text",
              x: wx + pad,
              y: ly,
              w: cell * gutterCols,
              st: { text: String(k + 1), fs: cfs, fw: 400, lh: 1.55, color: "#484f58", mono: true }
            });
            c.from(num, { opacity: 0 }, { opacity: 1, duration: c.du(0.2) }, t);
          }
          if (!lens[k]) {
            t += 0.12;
            return;
          }
          // diff: franja verde/roja detrás de la línea; línea activa: franja suave que acompaña a la escritura y se apaga al terminar
          const dk = ln[0]?.k === "add" || ln[0]?.k === "del" ? ln[0].k : undefined;
          if (dk)
            c.from(
              c.add({
                k: "rect",
                x: wx,
                y: ly,
                w: winW,
                h: lh,
                st: { fill: dk === "add" ? "rgba(46,160,67,.20)" : "rgba(248,81,73,.20)" }
              }),
              { opacity: 0 },
              { opacity: 1, duration: c.du(0.25) },
              t
            );
          const band = c.add({ k: "rect", x: wx, y: ly, w: winW, h: lh, st: { fill: "rgba(255,255,255,.07)" } });
          c.from(band, { opacity: 0 }, { opacity: 1, duration: 0.12 }, t);
          c.to(band, { opacity: 0, duration: 0.2 }, t + lens[k]! / cps + 0.15);
          let col = 0;
          const kids: N[] = [];
          for (const tk of ln) {
            const lead = tk.t.length - tk.t.trimStart().length,
              body = tk.t.trim();
            if (body)
              kids.push({
                k: "text",
                x: (col + lead) * cell,
                y: 0,
                w: (body.length + 2) * cell,
                st: {
                  text: body,
                  fs: cfs,
                  fw: tk.k === "kw" || tk.k === "fn" ? 700 : 400,
                  lh: 1.55,
                  color: COL[tk.k] ?? COL.pl!,
                  mono: true
                }
              });
            col += tk.t.length;
          }
          const line = c.add({ k: "group", x: x0, y: ly, w: lens[k]! * cell, h: lh, kids });
          const dur = r3(Math.max(0.25, lens[k]! / cps));
          c.from(line, { clipR: 100 }, { clipR: 0, duration: dur, ease: "none" }, t);
          c.from(cur, { x: 0, y: k * lh }, { x: lens[k]! * cell, y: k * lh, duration: dur, ease: "none" }, t);
          t = r3(t + dur + 0.12);
        });
        // cursor parpadeando al terminar (si queda tiempo)
        const left = d - t - 0.3;
        if (left > 0.6)
          c.to(cur, { opacity: 0.1, duration: 0.45, ease: "none", yoyo: true, repeat: Math.floor(left / 0.45) - 1 }, t);
        // salida del programa (solo la que se deduce del propio código): aparece al terminar de escribir
        if (outN) {
          const oy = y0 + cs.lines.length * lh + lh * 0.7;
          const sep = c.add({
            k: "rect",
            x: wx + pad,
            y: oy - lh * 0.35,
            w: winW - pad * 2,
            h: 2,
            st: { fill: "rgba(255,255,255,.14)" }
          });
          c.from(sep, { opacity: 0 }, { opacity: 1, duration: c.du(0.3) }, t + 0.2);
          cs.output!.forEach((o, k) => {
            const ot = c.add({
              k: "text",
              x: x0,
              y: oy + k * lh,
              w: (o.length + 4) * cell,
              st: { text: "› " + o, fs: cfs, fw: 400, lh: 1.55, color: "#7ee787", mono: true }
            });
            c.from(
              ot,
              { opacity: 0, x: -20 },
              { opacity: 1, x: 0, duration: c.du(0.35), ease: "power2.out" },
              t + 0.35 + k * 0.2
            );
          });
        }
        const tagText =
          cs.kind === "docs"
            ? `Código de ${cs.source?.name ?? "la documentación"}`
            : cs.kind === "article"
              ? `Código de la noticia · ${cs.lang}`
              : "EJEMPLO ILUSTRATIVO · " + cs.lang;
        if (cs.kind === "docs" && cs.source?.url) {
          const un = c.add({
            k: "text",
            x: W * 0.05,
            y: wy + winH + S * 0.045 + c.fs(0.036) * 2.6,
            w: W * 0.9,
            st: {
              text: cs.source.url.replace(/^https?:\/\//, ""),
              fs: c.fs(0.028),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              align: "center"
            }
          });
          c.from(un, { opacity: 0 }, { opacity: 1, duration: c.du(0.4) }, 1.1);
        }
        const tag = c.add({
          k: "label",
          x: W * 0.05,
          y: wy + winH + S * 0.045,
          w: W * 0.9,
          st: {
            text: tagText,
            fixedw: W * 0.9,
            fs: c.fs(0.036),
            fw: 800,
            ls: 0.06,
            color: pal.a,
            upper: true,
            px: 22,
            py: 10,
            rad: 14,
            fill: alpha(pal.a, "22"),
            align: "center"
          }
        });
        c.from(tag, { opacity: 0, y: S * 0.04 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.9);
        return;
      }
  }
};
