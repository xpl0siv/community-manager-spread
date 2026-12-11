/** Escenas de cifras: dato, subida/bajada, antes/después, comparación, gráfico e indicadores. */
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { SEP, decOf, numOf } from "../../domain/format.js";
import { alpha, grad, mixHex } from "../paint.js";
import { anim, enter } from "../../../motion.js";
import type { SceneLayout } from "./context.js";

/** Escena «rise» y «fall». */
export const sceneRise: SceneLayout = (x) => {
  const { pal, W, H, S, sc, c, K } = x;
  {
 {
        const up = sc.layout === "rise",
          color = up ? pal.good : pal.bad;
        const ico = S * 0.4,
          ccx = W * 0.27,
          cy = H * 0.46,
          as = Math.min(W * 0.44, H * 0.7),
          ax = W * 0.52,
          ay = cy - as / 2;
        const p = c.plate(ccx, cy, ico, c.plateIcon(K), "", 0.1);
        c.idle(p, 1.2, 12, 1.1);
        const line = up ? "20,250 90,190 140,215 210,120 270,60" : "20,60 90,120 140,95 210,190 270,250";
        const head = up ? "292,30 236,44 284,92" : "292,280 236,266 284,218";
        const sw = (s: string, extra: string) =>
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${extra}${s}</svg>`;
        const grid = [60, 120, 180, 240]
          .map(
            (y) => `<line x1="10" y1="${y}" x2="290" y2="${y}" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>`
          )
          .join("");
        const gradDef = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${up ? 0.45 : 0.05}"/><stop offset="1" stop-color="${color}" stop-opacity="${up ? 0.02 : 0.45}"/></linearGradient></defs>`;
        const base = c.add({ k: "svg", x: ax, y: ay, w: as, h: as, st: { svg: sw(grid, "") } });
        void base;
        const area = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(`<polygon points="${line} ${up ? "270,290 20,290" : "270,10 20,10"}" fill="url(#g)"/>`, gradDef)
          }
        });
        c.from(area, { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "none" }, 0.9);
        const pl = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(
              `<polyline points="${line}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`,
              ""
            ),
            clip: true
          },
          kids: []
        });
        // trazo que se dibuja de izquierda a derecha (equivalente visual del stroke-dashoffset)
        const plWrap: N = { k: "group", x: ax, y: ay, w: as, h: as, st: { clip: true }, kids: [{ ...pl, x: 0, y: 0 }] };
        c.kids.splice(c.kids.indexOf(pl), 1);
        c.add(plWrap);
        c.from(plWrap, { clipR: 100 }, { clipR: 0, duration: c.du(0.9), ease: "power2.inOut" }, 0.45);
        const hd = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          ox: 0.86,
          oy: up ? 0.28 : 0.72,
          st: { svg: sw(`<polygon points="${head}" fill="${color}"/>`, "") }
        });
        c.from(hd, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.3), ease: "back.out(3)" }, 1.25);
        return;
      }
  }
};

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

/** Escena «change». */
export const sceneChange: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, c } = x;
  {
 {
        // «pasó de 503.000 a más de 766.000»: dos barras (antes/después) con el crecimiento animado, el contador del valor final y una flecha.
        // Solo se dibujan cifras del guion (con su unidad); la altura de las barras es proporcional, sin cálculos mostrados.
        const from = sc.from ?? 0,
          to = sc.value ?? 0,
          up = to >= from,
          unit = sc.unit ?? "";
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const fmtN = (v: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(v);
        const col = up ? pal.good : pal.bad;
        const delay = Math.max(0.5, sc.delay ?? 1.2);
        const mx = Math.max(Math.abs(from), Math.abs(to), 1e-9);
        const baseY = H * 0.82,
          hMax = H * (sc.label ? 0.4 : 0.48), // deja sitio al contador (y a la tapa del prisma) bajo el título
          bw = W * 0.24,
          cxA = W * 0.27,
          cxB = W * 0.73;
        const hA = Math.max(16, (Math.abs(from) / mx) * hMax),
          hB = Math.max(16, (Math.abs(to) / mx) * hMax);
        if (sc.label) {
          const t = c.add({
            k: "text",
            x: W * 0.05,
            y: H * 0.085, // margen superior: con la cámara (zoom) el escenario recorta lo que está pegado al borde
            w: W * 0.9,
            st: { text: sc.label, fs: c.fs(0.062), fw: 800, ls: 0.04, color: pal.ink, align: "center", tw: W * 0.9 }
          });
          c.from(t, { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.05);
        }
        const base = c.add({
          k: "rect",
          x: W * 0.08,
          y: baseY,
          w: W * 0.84,
          h: 3,
          st: { fill: "rgba(255,255,255,.35)" }
        });
        c.from(base, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0);
        // columnas «3D» (prisma isométrico: cara frontal, lateral más oscura y tapa más clara) con su sombra en el suelo. Un solo SVG por
        // columna (se rasteriza una vez); crece desde la base con la escala vertical del grupo
        const dep = bw * 0.3,
          rise = dep * 0.55;
        const prism = (x: number, h: number, front: string, side: string, top: string, glow?: string): N => ({
          k: "svg",
          x: x,
          y: baseY - h - rise,
          w: bw + dep,
          h: h + rise,
          ox: 0.5,
          oy: 1,
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(bw + dep)} ${r3(h + rise)}"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${front}"/><stop offset="1" stop-color="${front}" stop-opacity=".7"/></linearGradient></defs><polygon points="${r3(bw)},${r3(rise)} ${r3(bw + dep)},0 ${r3(bw + dep)},${r3(h)} ${r3(bw)},${r3(h + rise)}" fill="${side}"/><polygon points="0,${r3(rise)} ${r3(dep)},0 ${r3(bw + dep)},0 ${r3(bw)},${r3(rise)}" fill="${top}"/><rect x="0" y="${r3(rise)}" width="${r3(bw)}" height="${r3(h)}" fill="url(#f)"/><rect x="0" y="${r3(rise)}" width="${r3(bw * 0.16)}" height="${r3(h)}" fill="#ffffff" fill-opacity=".14"/></svg>`,
            ...(glow ? { sh: [{ dx: 0, dy: 0, b: 30, c: glow }] } : {})
          }
        });
        const floor = (x: number) =>
          c.add({
            k: "radial",
            x: x - bw * 0.15,
            y: baseY - rise * 0.6,
            w: bw * 1.6,
            h: rise * 2.2,
            st: {
              fill: {
                rad: {
                  s: [
                    [0, "rgba(0,0,0,.45)"],
                    [1, "rgba(0,0,0,0)"]
                  ]
                }
              }
            }
          });
        c.from(floor(cxA - bw / 2), { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.2);
        c.from(floor(cxB - bw / 2), { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.3);
        const barA = c.add(
          prism(cxA - bw / 2, hA, "rgba(255,255,255,.55)", "rgba(255,255,255,.22)", "rgba(255,255,255,.75)")
        );
        c.from(barA, { scaleY: 0 }, { scaleY: 1, duration: c.du(0.7), ease: "power3.out" }, 0.2);
        // la barra del valor final nace a la altura de la primera y, cuando el guion dice el segundo valor, crece hasta el suyo
        const r0 = Math.min(1, hA / hB);
        const barB = c.add(
          prism(cxB - bw / 2, hB, col, mixHex(col, "#000000", 0.45), mixHex(col, "#ffffff", 0.35), alpha(col, "77"))
        );
        c.from(
          barB,
          { scaleY: 0, opacity: 0 },
          { scaleY: r0, opacity: 1, duration: c.du(0.7), ease: "power3.out" },
          0.3
        );
        c.to(barB, { scaleY: 1, duration: c.du(1.1), ease: "power3.out" }, delay);
        const vf = c.fs(0.085);
        // el valor inicial va BAJO su columna (la flecha sale de la tapa y nunca lo pisa)
        const labA = c.add({
          k: "text",
          x: cxA + dep / 2,
          y: baseY + 18,
          w: 0,
          st: {
            text: `${fmtN(from)}${unit ? ` ${unit}` : ""}`,
            fs: Math.round(vf * 0.62),
            fw: 800,
            lh: 1.1,
            color: pal.dim,
            ha: "center"
          }
        });
        c.from(labA, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.7);
        const num: N = {
          k: "counter",
          x: 0,
          y: 0,
          w: 0,
          h: vf,
          st: {
            fs: vf,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: decOf(to),
            dsep,
            gsep,
            tsh: { dx: 0, dy: 6, b: 24, c: alpha(col, "99") },
            ha: "left"
          }
        };
        c.from(num, { val: from }, { val: to, duration: c.du(1.1), ease: "power2.out" }, delay);
        const parts: N[] = [num];
        if (unit)
          parts.push({
            k: "text",
            x: 0,
            y: 0,
            w: 0,
            st: { text: unit, fs: Math.round(vf * 0.5), fw: 800, lh: 1.21, color: col, ha: "left" }
          });
        // el valor final se alinea al borde izquierdo de su barra (la flecha llega por la izquierda y nunca lo tapa); anchura estimada del
        // texto: ≈ 0,58 de su cuerpo por carácter más la unidad
        const estW = fmtN(to).length * vf * 0.58 + (unit ? vf * 0.5 * (unit.length * 0.62 + 0.9) : 0);
        const valBx = Math.min(cxB - bw / 2 + estW / 2, W * 0.97 - estW / 2);
        const valB = c.add({
          k: "hrow",
          x: valBx,
          y: baseY - hB - rise - vf * 1.6,
          w: 0,
          h: vf,
          st: { gap: 8, align: "baseline" },
          kids: parts
        });
        c.from(
          valB,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease },
          Math.min(delay, 0.9)
        );
        // flecha curva de la cima de la primera barra a la de la segunda (se traza al decir el segundo valor)
        const ax = cxA + dep / 2,
          ay = baseY - hA - rise - 14,
          bx = cxB - bw / 2 - 12,
          by = baseY - hB - rise * 0.5,
          cy2 = Math.min(ay, by) - H * 0.12;
        // punta de la flecha: dos trazos de 30 px a ±28° de la tangente de la curva en su extremo (derivada de la cuadrática = destino − control),
        // para que siga siempre la dirección real de la curva, suba o baje
        const qx = (ax + bx) / 2;
        const ang = Math.atan2(by - cy2, bx - qx);
        const hl = 30,
          sp = (28 * Math.PI) / 180;
        const hx1 = bx - hl * Math.cos(ang - sp),
          hy1 = by - hl * Math.sin(ang - sp),
          hx2 = bx - hl * Math.cos(ang + sp),
          hy2 = by - hl * Math.sin(ang + sp);
        const arrow = c.add({
          k: "group",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: { clip: true },
          kids: [
            {
              k: "svg",
              x: 0,
              y: 0,
              w: W,
              h: H,
              st: {
                svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(W)} ${r3(H)}"><path d="M ${r3(ax)} ${r3(ay)} Q ${r3(qx)} ${r3(cy2)} ${r3(bx)} ${r3(by)}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round"/><path d="M ${r3(hx1)} ${r3(hy1)} L ${r3(bx)} ${r3(by)} L ${r3(hx2)} ${r3(hy2)}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`
              }
            }
          ]
        });
        c.from(arrow, { clipR: 100 }, { clipR: 0, duration: c.du(0.9), ease: "power2.inOut" }, delay);
        return;
      }
  }
};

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
              return `${x.value ?? ""}${u}`.length;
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
                color: pal.dim,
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
                  text: `${it.value}${unitTxt}`,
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
              fill: grad(160, [0, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,.04)"]),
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
