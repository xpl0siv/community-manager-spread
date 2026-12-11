import { alpha, grad } from "../../paint.js";
import { R, r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «flow». */
export const sceneFlow: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, S, sc, d, c } = x;
  {
 {
        const fl = sc.flow;
        if (!fl) return;
        type Pt = { x: number; y: number };
        const nn = fl.nodes.length;
        const hub = fl.shape === "hub",
          bars = fl.shape === "bars",
          cyc = fl.shape === "cycle";
        const psize = R(
          Math.min(
            S * (wide ? 0.22 : 0.19),
            H * (wide ? 0.4 : hub ? 0.15 : cyc ? 0.13 : 0.17),
            !wide && !hub && !cyc && nn > 3 ? ((H * 0.47) / (nn - 1)) * 0.8 : 1e9
          )
        );
        const outer = nn - 1; // concentrador: nodos de abajo
        // posición del centro de cada nodo
        const pos = (k: number): Pt => {
          if (hub) return k === 0 ? { x: W * 0.5, y: H * 0.3 } : { x: W * (k / (outer + 1)), y: H * 0.7 };
          if (cyc) {
            const an = -Math.PI / 2 + (k * 2 * Math.PI) / nn;
            return { x: W * 0.5 + Math.cos(an) * W * 0.3, y: H * 0.47 + Math.sin(an) * H * (wide ? 0.2 : 0.17) };
          }
          return wide
            ? { x: W * ((k + 1) / (nn + 1)), y: H * 0.46 }
            : { x: W * 0.28, y: H * (0.27 + (k * 0.47) / Math.max(1, nn - 1)) };
        };
        const busY = H * 0.5;
        const ttl = c.add({
          k: "text",
          x: W * 0.05,
          y: H * 0.05,
          w: W * 0.9,
          st: { text: fl.title, fs: c.fs(0.048), fw: 800, lh: 1.2, color: "#ffffff", align: "center" }
        });
        c.from(ttl, { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const rectLine = (x: number, y: number, w: number, h: number, delay: number, grow: "x" | "y") => {
          const ln = c.add({
            k: "rect",
            x,
            y,
            w,
            h,
            ox: grow === "x" ? 0 : 0.5,
            oy: grow === "y" ? 0 : 0.5,
            st: { fill: "rgba(255,255,255,.28)", radp: 50 }
          });
          c.from(
            ln,
            grow === "x" ? { scaleX: 0 } : { scaleY: 0 },
            grow === "x"
              ? { scaleX: 1, duration: c.du(0.45), ease: "power2.inOut" }
              : { scaleY: 1, duration: c.du(0.45), ease: "power2.inOut" },
            delay
          );
        };
        // «antes / después»: dos barras (la segunda más corta, en verde) con su icono y rótulo; nada de cifras inventadas
        if (bars) {
          const bw = W * 0.82,
            bh = R(H * 0.07),
            bx = W * 0.09;
          [0, 1].forEach((k) => {
            const y = H * (0.3 + k * 0.28);
            const tone = fl.bars?.tone[k] ?? (k === 0 ? "bad" : "good");
            const col = tone === "bad" ? pal.bad : tone === "good" ? pal.good : pal.a;
            const lb = c.add({
              k: "text",
              x: bx,
              y: y - c.fs(0.062) * 1.6,
              w: bw,
              st: { text: fl.nodes[k]!.label, fs: c.fs(0.062), fw: 800, lh: 1.2, color: "#ffffff" }
            });
            c.from(
              lb,
              { opacity: 0, x: -30 },
              { opacity: 1, x: 0, duration: c.du(0.45), ease: mood.ease },
              0.3 + k * 1.2
            );
            c.add({ k: "rect", x: bx, y, w: bw, h: bh, st: { fill: "rgba(255,255,255,.10)", radp: 50 } });
            const bar = c.add({
              k: "rect",
              x: bx,
              y,
              w: bw * (fl.bars?.len[k] ?? (k === 0 ? 1 : 0.34)),
              h: bh,
              ox: 0,
              oy: 0.5,
              st: {
                fill: grad(90, [0, alpha(col, "cc")], [1, col]),
                radp: 50,
                sh: [{ dx: 0, dy: 0, b: 30, c: alpha(col, "88") }]
              }
            });
            c.from(
              bar,
              { scaleX: 0 },
              { scaleX: 1, duration: c.du(k === 0 ? 1.3 : 0.8), ease: "power2.out" },
              0.5 + k * 1.2
            );
            const pl = c.plate(
              bx + bw - psize * 0.4,
              y - c.fs(0.062) * 0.9,
              R(psize * 0.7),
              c.plateIcon(fl.nodes[k]!.icon, tone === "bad" ? "cbad" : k ? "cb" : ""),
              tone === "bad" ? "bad" : k ? "b" : "",
              0.4 + k * 1.2
            );
            c.floaters.splice(c.floaters.indexOf(pl), 1);
          });
        }
        // conexiones
        if (hub) {
          const c0 = pos(0),
            xs = fl.nodes.slice(1).map((_, k) => pos(k + 1).x);
          rectLine(c0.x - 2, c0.y + psize / 2, 4, busY - c0.y - psize / 2, 0.5, "y");
          rectLine(Math.min(...xs), busY - 2, Math.max(...xs) - Math.min(...xs) || 4, 4, 0.8, "x");
          xs.forEach((x, k) => rectLine(x - 2, busY, 4, pos(k + 1).y - psize / 2 - busY, 1 + k * 0.15, "y"));
        } else if (cyc) {
          // puntos tenues a lo largo de cada cuerda del ciclo
          for (let k = 0; k < nn; k++) {
            const a = pos(k),
              b = pos((k + 1) % nn);
            for (let j = 1; j <= 4; j++) {
              const q = j / 5,
                dsz = R(S * 0.014);
              const dt = c.add({
                k: "rect",
                x: a.x + (b.x - a.x) * q - dsz / 2,
                y: a.y + (b.y - a.y) * q - dsz / 2,
                w: dsz,
                h: dsz,
                st: { fill: "rgba(255,255,255,.35)", radp: 50 }
              });
              c.from(dt, { opacity: 0 }, { opacity: 1, duration: c.du(0.2) }, 0.5 + k * 0.45 + j * 0.06);
            }
          }
        } else if (!bars) {
          for (let k = 0; k < nn - 1; k++) {
            const a = pos(k),
              b = pos(k + 1);
            if (wide) rectLine(a.x + psize / 2, a.y - 2, b.x - a.x - psize, 4, 0.5 + k * 0.45, "x");
            else rectLine(a.x - 2, a.y + psize / 2, 4, b.y - a.y - psize, 0.5 + k * 0.45, "y");
          }
        }
        // nodos: placa con icono y rótulo
        if (!bars)
          fl.nodes.forEach((nd, k) => {
            const p = pos(k);
            const pl = c.plate(
              p.x,
              p.y,
              psize,
              c.plateIcon(nd.icon, k % 2 ? "cb" : ""),
              k % 2 ? "b" : "",
              0.2 + k * 0.45
            );
            c.floaters.splice(c.floaters.indexOf(pl), 1); // los paquetes viajan en línea recta: las placas no flotan
            const lf = c.fs(hub || cyc ? 0.04 : wide ? 0.052 : 0.06);
            const below = wide || cyc || (hub && k > 0);
            const lb = c.add(
              hub && k === 0
                ? {
                    k: "text",
                    x: p.x + psize / 2 + 24,
                    y: p.y - lf * 0.6,
                    w: W * 0.45,
                    st: { text: nd.label, fs: c.fs(0.052), fw: 800, lh: 1.2, color: "#ffffff" }
                  }
                : below
                  ? {
                      k: "text",
                      x: p.x - W * (cyc ? 0.19 : 0.14),
                      y: p.y + psize / 2 + 14,
                      w: W * (cyc ? 0.38 : 0.28),
                      st: { text: nd.label, fs: lf, fw: 800, lh: 1.2, color: "#ffffff", align: "center" }
                    }
                  : {
                      k: "text",
                      x: p.x + psize / 2 + 28,
                      y: p.y - lf * 0.6,
                      w: W * 0.95 - (p.x + psize / 2 + 28),
                      st: { text: nd.label, fs: lf, fw: 800, lh: 1.2, color: "#ffffff" }
                    }
            );
            c.from(
              lb,
              { opacity: 0, x: below ? 0 : 36, y: below ? 24 : 0 },
              { opacity: 1, x: 0, y: 0, duration: c.du(0.45), ease: mood.ease },
              0.45 + k * 0.45
            );
          });
        // paquetes: viajan por las conexiones (en línea recta o por el «bus» del concentrador) en ciclos hasta el final de la escena
        type Hop = { path: Pt[]; text: string; color: string };
        const hops: Hop[] = [];
        if (hub) {
          const c0 = pos(0);
          for (let k = 1; k < nn; k++) {
            const o = pos(k);
            const path: Pt[] = [o, { x: o.x, y: busY }, { x: c0.x, y: busY }, c0];
            hops.push({ path: fl.dir === "out" ? [...path].reverse() : path, text: fl.go[k - 1] ?? "", color: pal.a });
          }
        } else if (cyc) {
          for (let k = 0; k < nn; k++) hops.push({ path: [pos(k), pos((k + 1) % nn)], text: "", color: pal.a });
        } else if (!bars) {
          fl.nodes
            .slice(0, -1)
            .forEach((_, k) => hops.push({ path: [pos(k), pos(k + 1)], text: fl.go[k] ?? "", color: pal.a }));
          if (fl.back.some(Boolean))
            for (let k = nn - 2; k >= 0; k--)
              hops.push({ path: [pos(k + 1), pos(k)], text: fl.back[k] ?? "", color: pal.good });
        }
        const seg = 0.95,
          gap = 0.55;
        const cycle = hops.length * (seg + 0.08) + gap;
        const start0 = 0.5 + nn * 0.45 + 0.3;
        const dot = R(S * 0.05);
        for (let cy = 0; hops.length && start0 + cy * cycle + cycle * 0.6 < d / mood.speed - 0.4; cy++) {
          hops.forEach((h, j) => {
            const t = start0 + cy * cycle + j * (seg + 0.08);
            if (t + seg > d / mood.speed - 0.2) return;
            const a = h.path[0]!;
            const pk = c.add({
              k: "group",
              x: a.x - dot / 2,
              y: a.y - dot / 2,
              w: dot,
              h: dot,
              kids: [
                {
                  k: "rect",
                  x: 0,
                  y: 0,
                  w: dot,
                  h: dot,
                  st: { fill: h.color, radp: 50, sh: [{ dx: 0, dy: 0, b: 26, c: h.color }] }
                },
                ...(h.text
                  ? [
                      {
                        k: "text",
                        // en vertical, a la izquierda (a la derecha están los rótulos de los nodos)
                        x: wide ? dot + 14 : -(W * 0.3) - 14,
                        y: -c.fs(0.034) * 0.1,
                        w: wide ? W * 0.4 : W * 0.3,
                        st: {
                          text: h.text,
                          fs: c.fs(0.04),
                          fw: 800,
                          lh: 1.2,
                          color: h.color,
                          ...(wide ? {} : { align: "right" })
                        }
                      } as N
                    ]
                  : [])
              ]
            });
            // tramos del recorrido: la duración se reparte según su longitud
            const lens = h.path.slice(1).map((p, i) => Math.hypot(p.x - h.path[i]!.x, p.y - h.path[i]!.y));
            const tot = lens.reduce((s, v) => s + v, 0) || 1;
            c.from(pk, { x: 0, y: 0, opacity: 0 }, { opacity: 1, duration: 0.01 }, t);
            let at = t;
            h.path.slice(1).forEach((p, i) => {
              const dur = r3((seg * lens[i]!) / tot);
              c.from(
                pk,
                { x: h.path[i]!.x - a.x, y: h.path[i]!.y - a.y },
                { x: p.x - a.x, y: p.y - a.y, duration: c.du(dur), ease: "none" },
                at
              );
              at = r3(at + dur);
            });
            c.to(pk, { opacity: 0, duration: c.du(0.14) }, t + seg - 0.1);
          });
        }
        const tg = c.add({
          k: "label",
          x: W * 0.05,
          y: H * 0.93,
          w: W * 0.9,
          st: {
            text: "ILUSTRACIÓN · " + fl.title,
            fixedw: W * 0.9,
            fs: c.fs(0.03),
            fw: 800,
            ls: 0.06,
            color: pal.a,
            upper: true,
            px: 22,
            py: 10,
            rad: 14,
            fill: alpha(pal.a, "22"),
            align: "center",
            va: "bottom"
          }
        });
        c.from(tg, { opacity: 0 }, { opacity: 1, duration: c.du(0.4) }, 0.8);
        return;
      }
  }
};
