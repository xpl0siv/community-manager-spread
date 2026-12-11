/** Escenas de tecnología: ventana de código, esquema de flujo, portada de Hacker News y conceptos de bolsa. */
import { conceptScene } from "../../../concepts.js";
import { alpha, grad } from "../paint.js";
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import type { SceneLayout } from "./context.js";

/** Escena «concept». */
export const sceneConcept: SceneLayout = (x) => {
  const { pal, W, H, sc, c } = x;
  {
 {
        // concepto de bolsa ilustrado (velas con sus niveles, medias o indicadores); el rótulo es el literal del texto
        const cp = sc.concept;
        if (!cp) return;
        c.add(conceptScene({ W, H, pal }, c.at(0), c.at(0) + c.d, cp));
        return;
      }
  }
};

/** Escena «rank». */
export const sceneRank: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, c } = x;
  {
 {
        // portada REAL de Hacker News: puesto, título, puntos y comentarios; la historia de la noticia va resaltada
        const m = sc.rank;
        if (!m) return;
        const px = W * 0.06,
          fw = W * 0.88;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: "HACKER NEWS · PORTADA",
            fs: c.fs(0.06),
            fw: 900,
            ls: 0.04,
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
          st: { text: "Historias de ahora, ordenadas por puntos", fs: c.fs(0.04), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const y0 = H * 0.19,
          rowH = H * 0.13,
          nf = new Intl.NumberFormat(lang);
        m.rows.forEach((r, k) => {
          const y = y0 + k * rowH,
            bw = W * 0.12,
            tx = px + bw + W * 0.03;
          const row = c.add({
            k: "group",
            x: px,
            y,
            w: fw,
            h: rowH * 0.9,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: fw,
                h: rowH * 0.9,
                st: r.main
                  ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 10 }
                  : { fill: "rgba(255,255,255,.08)", bw: 2, bc: "rgba(255,255,255,.16)", radp: 10 }
              },
              {
                k: "text",
                x: bw / 2 + W * 0.01,
                y: (rowH * 0.9) / 2,
                w: 0,
                st: {
                  text: `#${r.rank}`,
                  fs: c.fs(0.052),
                  fw: 900,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim,
                  ha: "center",
                  va: "middle"
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.12,
                w: fw - (tx - px) - W * 0.02,
                st: {
                  text: r.title.length > 36 ? `${r.title.slice(0, 35).trimEnd()}…` : r.title,
                  fs: c.fs(0.036),
                  fw: r.main ? 900 : 700,
                  lh: 1.1,
                  color: "#ffffff",
                  tw: fw - (tx - px) - W * 0.02
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.62,
                w: 0,
                st: {
                  text: `▲ ${nf.format(r.points)} puntos · ${nf.format(r.comments)} comentarios`,
                  fs: c.fs(0.033),
                  fw: 700,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim
                }
              }
            ]
          });
          c.from(
            row,
            { x: -40, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.5 + k * 0.15
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + m.rows.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source} · ${m.asOf}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.5);
        return;
      }
  }
};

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
