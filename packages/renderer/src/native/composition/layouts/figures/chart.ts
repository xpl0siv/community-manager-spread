import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { SEP } from "../../../domain/format.js";
import { alpha } from "../../paint.js";
import { anim, enter } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

/** Escena «chart». */
export const sceneChart: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, S, sc, n, d, c } = x;
  {
 {
        // gráfico de precios REAL (serie de @cms/market): línea que se dibuja, precio que cuenta del primero al último valor y variación del periodo
        const m = sc.chart;
        if (!m) return;
        const up = m.changePct >= 0,
          color = up ? pal.good : pal.bad;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number, dec: number) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
        const dec = m.decimals ?? (m.last >= 1000 ? 0 : m.last >= 1 ? 2 : 4);
        const sfx = m.unitLabel ? ` ${m.unitLabel}` : "";
        const fd = (iso: string) =>
          new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(
            new Date(`${iso}T00:00:00Z`)
          );
        const px = W * 0.06;
        // marca de la moneda/activo (icono o glifo) en una placa junto al ticker; el texto se desplaza a su derecha
        const coin = c.fs(0.18);
        const mark = m.mark;
        const hasMark = !!(mark?.icon || mark?.glyph);
        const tx = hasMark ? px + coin + W * 0.03 : px;
        if (hasMark) {
          const glyph = mark?.glyph ?? "";
          const inner = mark?.icon
            ? c.plateIcon(mark.icon)
            : (size: number): N[] => [
                {
                  k: "text",
                  x: size / 2,
                  y: size / 2,
                  w: 0,
                  st: {
                    text: glyph,
                    fs: R(size * (glyph.length > 2 ? 0.27 : 0.5)),
                    fw: 900,
                    lh: 1,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
              ];
          c.plate(px + coin / 2, H * 0.04 + coin / 2, coin, inner, "", 0.05);
        }
        const tk = c.add({
          k: "text",
          x: tx,
          y: H * 0.04,
          w: 0,
          st: {
            text: m.ticker,
            fs: c.fs(0.1),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            ha: "left",
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(tk, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const nm = c.add({
          k: "text",
          x: tx,
          y: H * 0.04 + c.fs(0.115),
          w: 0,
          st: {
            text: m.name + (m.proxy ? ` · ${m.proxy}` : ""),
            fs: c.fs(0.05),
            fw: 600,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(nm, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.12);
        const num: N = {
          k: "counter",
          x: px,
          y: H * 0.04 + c.fs(0.2),
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec,
            dsep,
            gsep,
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(color, "88") },
            ha: "left"
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: m.first }, { val: m.last, duration: c.du(1.6), ease: "power2.out" }, c.at(0.4));
        c.add(num);
        if (m.unitLabel) {
          // sufijo del valor (M, K…) a la derecha de la cifra
          const unit = c.add({
            k: "text",
            x: px + R(nf(m.last, dec).length * big * 0.62) + W * 0.015,
            y: H * 0.04 + c.fs(0.2) + big * 0.18,
            w: 0,
            st: { text: m.unitLabel, fs: R(big * 0.45), fw: 800, lh: 1, color: pal.dim, ha: "left" }
          });
          c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
        }
        // variación del periodo (chip)
        const chipFs = c.fs(0.052),
          label = m.changeLabel ?? `${up ? "▲" : "▼"} ${up ? "+" : "−"}${nf(Math.abs(m.changePct), 2)} %`;
        const chipW = R(label.length * chipFs * 0.66 + chipFs * 1.2),
          chipH = R(chipFs * 1.7);
        // si el ticker es largo y la variación se montaría sobre él, baja a la fila del precio (a la derecha)
        const tickerEnd = tx + m.ticker.length * c.fs(0.1) * 0.72;
        const chipY = tickerEnd + W * 0.03 > W * 0.94 - chipW ? H * 0.04 + c.fs(0.2) + big * 0.1 : H * 0.07;
        const chip = c.add({
          k: "group",
          x: W * 0.94 - chipW,
          y: chipY,
          w: chipW,
          h: chipH,
          kids: [
            { k: "rect", x: 0, y: 0, w: chipW, h: chipH, st: { fill: alpha(color, "33"), bw: 3, bc: color, radp: 22 } },
            {
              k: "text",
              x: chipW / 2,
              y: chipH / 2,
              w: 0,
              st: { text: label, fs: chipFs, fw: 800, lh: 1, color, ha: "center", va: "middle" }
            }
          ]
        });
        c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.4);
        // área del gráfico
        const ax = W * 0.05,
          aw = W * 0.9,
          ay = H * 0.41,
          ah = H * 0.36,
          VW = 1000,
          VH = R((1000 * ah) / aw),
          pad = 24; // el viewBox tiene la proporción del área: sin bandas
        const lo = Math.min(...m.points),
          hi = Math.max(...m.points),
          span = hi - lo || 1,
          n = m.points.length;
        const X = (k: number) => R((k / (n - 1)) * VW),
          Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
        const pts = m.points.map((v, k) => `${X(k)},${Y(v)}`).join(" ");
        const sw = (inner: string, defs = "") =>
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
        const grid = [0, 1, 2, 3, 4]
          .map(
            (g) =>
              `<line x1="0" y1="${R(pad + (g * (VH - 2 * pad)) / 4)}" x2="${VW}" y2="${R(pad + (g * (VH - 2 * pad)) / 4)}" stroke="#ffffff" stroke-opacity=".1" stroke-width="2" stroke-dasharray="8 10"/>`
          )
          .join("");
        const g1 = c.add({ k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: sw(grid) } });
        c.from(g1, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.3);
        const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
        const mk = (inner: string, d?: string): N => ({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          st: { clip: true },
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: sw(inner, d) } }]
        });
        const area = c.add(mk(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs));
        c.from(area, { clipR: 100 }, { clipR: 0, duration: c.du(1.4), ease: "power2.inOut" }, 0.5);
        const line = c.add(
          mk(
            `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
          )
        );
        c.from(line, { clipR: 100 }, { clipR: 0, duration: c.du(1.4), ease: "power2.inOut" }, 0.5);
        // punto del último precio (pulsa) y etiquetas de máximo/mínimo
        const dot = S * 0.036,
          dx = ax + (X(n - 1) / VW) * aw,
          dy = ay + (Y(m.last) / VH) * ah;
        const halo = c.add({
          k: "rect",
          x: dx - dot,
          y: dy - dot,
          w: dot * 2,
          h: dot * 2,
          st: { fill: alpha(color, "44"), radp: 50 }
        });
        const pt = c.add({
          k: "rect",
          x: dx - dot / 2,
          y: dy - dot / 2,
          w: dot,
          h: dot,
          st: { fill: "#ffffff", bw: 4, bc: color, radp: 50 }
        });
        c.from(halo, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.95);
        c.to(
          halo,
          {
            scale: 1.5,
            opacity: 0.15,
            duration: c.du(0.8),
            ease: "sine.inOut",
            yoyo: true,
            repeat: Math.max(1, Math.floor((c.d - 2.4) / 0.8))
          },
          2.3
        );
        c.from(pt, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.3), ease: mood.pop }, 1.95);
        // máximo y mínimo REALES de la serie, fechados, y la caída desde el máximo hasta el último cierre (todo calculado de los puntos, nada inventado)
        {
          const iHi = m.points.indexOf(Math.max(...m.points)),
            iLo = m.points.indexOf(Math.min(...m.points));
          const fs = c.fs(0.04),
            r = S * 0.02;
          type Box = { x: number; y: number; w: number; h: number };
          const hit = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
          const taken: Box[] = [];
          // puntos de la línea (4 por tramo) para que la etiqueta no la cruce
          const linePx: [number, number][] = [];
          for (let k = 0; k < n - 1; k++)
            for (let u = 0; u < 4; u++) {
              const v = m.points[k]! + ((m.points[k + 1]! - m.points[k]!) * u) / 4;
              linePx.push([ax + ((X(k) + ((X(k + 1) - X(k)) * u) / 4) / VW) * aw, ay + (Y(v) / VH) * ah]);
            }
          const crosses = (b: Box) =>
            linePx.some(([px2, py2]) => px2 > b.x - 6 && px2 < b.x + b.w + 6 && py2 > b.y - 6 && py2 < b.y + b.h + 6);
          const mkPt = (idx: number, kind: "hi" | "lo") => {
            const x = ax + (X(idx) / VW) * aw,
              y = ay + (Y(m.points[idx]!) / VH) * ah;
            const col = kind === "hi" ? pal.good : pal.bad;
            const dotBox: Box = { x: x - r, y: y - r, w: r * 2, h: r * 2 };
            const d = c.add({
              k: "rect",
              x: x - r,
              y: y - r,
              w: r * 2,
              h: r * 2,
              st: { fill: col, bw: 3, bc: "#ffffff", radp: 50 }
            });
            const txt = `${kind === "hi" ? "Máx" : "Mín"} ${nf(m.points[idx]!, dec)}${sfx} · ${fd(m.dates[idx]!)}`;
            const tw = R(txt.length * fs * 0.6),
              th = fs * 1.2;
            // candidatos (centrada, a la derecha, a la izquierda; por debajo o por encima del punto): el primero que cabe dentro del área y no pisa nada
            const below = y + r * 1.8,
              above = y - r * 1.8 - th;
            const ys = kind === "hi" ? [below, above] : [above, below];
            const xs = [x - tw / 2, x + r * 1.5, x - tw - r * 1.5];
            let best: Box | undefined, fallback: Box | undefined;
            for (const yy of ys)
              for (const xx of xs) {
                const bx: Box = { x: Math.min(Math.max(xx, ax), ax + aw - tw), y: yy, w: tw, h: th };
                if (bx.y < ay || bx.y + bx.h > ay + ah) continue;
                if (hit(bx, dotBox) || taken.some((t) => hit(bx, t))) continue;
                if (!crosses(bx)) best ??= bx;
                else fallback ??= bx;
              }
            best ??= fallback; // sin hueco libre de línea, mejor una etiqueta sobre la línea que ninguna
            taken.push(dotBox);
            const lab = best
              ? c.add({
                  k: "text",
                  x: best.x,
                  y: best.y,
                  w: 0,
                  st: {
                    text: txt,
                    fs,
                    fw: 800,
                    lh: 1.1,
                    color: col,
                    ha: "left",
                    tsh: { dx: 0, dy: 0, b: 12, c: "#000000aa" }
                  }
                })
              : undefined; // sin hueco limpio: solo el punto (los valores ya van en el pie)
            if (best) taken.push(best);
            const at = 1.0 + 0.9 * (idx / Math.max(1, n - 1));
            enter(d, "pop", c.at(at));
            if (lab) enter(lab, "fadeUp", c.at(at + 0.1), { d: 14 });
          };
          mkPt(iHi, "hi");
          if (iLo !== iHi) mkPt(iLo, "lo");
          // caída (o subida) desde el máximo hasta el último cierre: línea discontinua y chip con el porcentaje real
          if (iHi < n - 1 && m.high > 0 && !m.changeLabel) {
            const dd = ((m.last - m.high) / m.high) * 100;
            if (dd <= -3) {
              const fs = c.fs(0.046),
                txt = `▼ ${nf(Math.abs(dd), 1)} % vs máx`;
              const w2 = R(txt.length * fs * 0.62 + fs * 1.2),
                h2 = R(fs * 1.7);
              const chip2 = c.add({
                k: "group",
                x: W * 0.94 - w2,
                y: chipY > H * 0.07 ? chipY + chipH + H * 0.012 : H * 0.04 + c.fs(0.2) + big * 0.12, // en la fila de la cifra, a su derecha
                w: w2,
                h: h2,
                kids: [
                  {
                    k: "rect",
                    x: 0,
                    y: 0,
                    w: w2,
                    h: h2,
                    st: { fill: alpha(pal.bad, "33"), bw: 3, bc: pal.bad, radp: 22 }
                  },
                  {
                    k: "text",
                    x: w2 / 2,
                    y: h2 / 2,
                    w: 0,
                    st: { text: txt, fs, fw: 800, lh: 1, color: pal.bad, ha: "center", va: "middle" }
                  }
                ]
              });
              enter(chip2, "rubber", c.at(2.1));
            }
          }
        }
        const small = c.fs(0.045);
        const foot = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.025,
          w: 0,
          st: {
            text: `${fd(m.dates[0]!)} → ${fd(m.asOf)}   ·   mín ${nf(m.low, dec)}${sfx}   ·   máx ${nf(m.high, dec)}${sfx}`,
            tw: aw,
            fs: small,
            fw: 600,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(foot, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 1.6);
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.025 + small * 1.6,
          w: 0,
          st: {
            text: m.caption ?? `Datos: ${m.source} · ${m.currency} · cierre ${fd(m.asOf)}`,
            tw: aw,
            fs: R(small * 0.85),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        return;
      }
  }
};
