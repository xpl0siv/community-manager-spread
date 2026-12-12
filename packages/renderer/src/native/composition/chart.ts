/** Gráfico de datos REALES superpuesto a la escena. */
import type { LAYOUT } from "../../project.js";
import type { Pal } from "../../design.js";
import { R, r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { alpha, grad } from "./paint.js";
import { anim } from "../../motion.js";

export function chartNode(
  points: { label: string; value: number; unit?: string; period?: string }[],
  L: Record<string, string>,
  lang: string,
  source: string,
  P: (typeof LAYOUT)["news-vertical"],
  pal: Pal,
  tData: number,
  dData: number,
  /** Alto del lienzo si es vertical (0 = horizontal): la tarjeta se coloca para no pisar los subtítulos. */
  canvasH = 0,
  /** Zona ESCENA: si se da, la tarjeta se centra en ella (no hay escena encogida ni subtítulos que esquivar). */
  zone?: { top: number; height: number }
): { node: N; mode: "bars" | "stat" } {
  const num = (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
  const pts = points.slice(0, 4),
    W = P.chart.width,
    pad = 40;
  const kids: N[] = [];
  let y = 36;
  const headFs = R(P.badge * 0.7);
  kids.push({
    k: "text",
    x: pad + 8,
    y,
    w: 0,
    st: { text: L.data!, fs: headFs, fw: 800, ls: 0.14, color: pal.a, lh: 1.21 }
  });
  y += headFs * 1.21 + 22;
  let mode: "bars" | "stat" = "bars";
  if (pts.length === 1) {
    mode = "stat";
    const p = pts[0]!,
      lf = R(P.caption * 0.7),
      nf = R(P.title * 1.9);
    kids.push({
      k: "text",
      x: pad + 8,
      y,
      w: 0,
      st: { text: `${p.label}${p.period ? ` · ${p.period}` : ""}`, fs: lf, fw: 600, color: pal.ink, op: 0.9, lh: 1.21 }
    });
    y += lf * 1.21 + 8;
    kids.push({
      k: "hrow",
      x: pad + 8,
      y,
      w: 0,
      h: nf * 1.05,
      st: { gap: R(nf * 0.32 * 0.5), align: "baseline", left: true },
      kids: [
        { k: "text", x: 0, y: 0, w: 0, st: { text: num(p.value), fs: nf, fw: 900, lh: 1.05, color: pal.a } },
        ...(p.unit
          ? [
              {
                k: "text",
                x: 0,
                y: 0,
                w: 0,
                st: { text: p.unit, fs: R(nf * 0.32), fw: 600, lh: 1.21, color: "#ffffff" }
              } as N
            ]
          : [])
      ]
    });
    y += nf * 1.05;
  } else if (pts.length >= 3) {
    // histograma vertical estilo panel financiero: barras con degradado y brillo, rejilla de fondo y valores sobre cada barra
    const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
    const inner = W - 2 * pad - 8;
    const plotH = R(canvasH ? 250 : 290);
    const slot = inner / pts.length;
    const barW = R(slot * 0.5);
    const baseY = y + plotH;
    const vf = R(P.caption * 0.62);
    // etiquetas del eje: hasta 2 líneas; si el texto más largo no cabe, todas bajan de tamaño por igual
    const longest = Math.max(...pts.map((p) => p.label.length));
    const cplOf = (fs: number) => Math.max(1, Math.floor((slot * 0.92) / (fs * 0.64)));
    let lf = R(P.caption * 0.5);
    while (Math.ceil(longest / cplOf(lf)) > 2 && lf > P.caption * 0.3) lf = Math.floor(lf * 0.94);
    const labLines = Math.min(2, Math.max(1, Math.ceil(longest / cplOf(lf))));
    [0, 0.5, 1].forEach((g) =>
      kids.push({
        k: "rect",
        x: pad + 8,
        y: r3(y + plotH * g - 1),
        w: inner,
        h: 2,
        st: { fill: g === 1 ? "rgba(255,255,255,.25)" : "rgba(255,255,255,.08)" }
      })
    );
    pts.forEach((p, k) => {
      const bh = Math.max(12, (Math.abs(p.value) / max) * (plotH - 52));
      const bx = r3(pad + 8 + slot * k + (slot - barW) / 2);
      const bar: N = {
        k: "rect",
        x: bx,
        y: r3(baseY - bh),
        w: barW,
        h: r3(bh),
        ox: 0.5,
        oy: 1,
        st: { fill: grad(180, [0, pal.a], [1, pal.b]), rad: 10, sh: [{ dx: 0, dy: 10, b: 26, c: alpha(pal.a, "44") }] }
      };
      anim(bar, { scaleY: 0 }, { scaleY: 1, duration: 0.8, ease: "power3.out" }, r3(tData + 0.3 + k * 0.12));
      kids.push(bar);
      kids.push({
        k: "text",
        x: bx + barW / 2,
        y: r3(baseY - bh - vf * 1.4),
        w: 0,
        st: { text: `${num(p.value)}${p.unit ?? ""}`, fs: vf, fw: 800, lh: 1.21, color: pal.ink, ha: "center" }
      });
      kids.push({
        k: "text",
        x: bx + barW / 2,
        y: baseY + 14,
        w: 0,
        st: { text: p.label, fs: lf, fw: 600, lh: 1.12, color: pal.dim, ha: "center", tw: slot * 0.92 }
      });
    });
    // línea de tendencia estilo gráfico de bolsa uniendo las cotas de las barras, que se traza al final
    const tops = pts.map((p, k) => {
      const bh = Math.max(12, (Math.abs(p.value) / max) * (plotH - 52));
      return `${r3(slot * k + slot / 2)},${r3(plotH - bh - 6)}`;
    });
    const trendWrap: N = {
      k: "group",
      x: pad + 8,
      y: r3(y),
      w: inner,
      h: plotH,
      st: { clip: true },
      kids: [
        {
          k: "svg",
          x: 0,
          y: 0,
          w: inner,
          h: plotH,
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${inner} ${plotH}"><polyline points="${tops.join(" ")}" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
          }
        }
      ]
    };
    anim(trendWrap, { clipR: 100 }, { clipR: 0, duration: 1, ease: "power2.inOut" }, r3(tData + 0.9));
    kids.push(trendWrap);
    y = baseY + 14 + lf * 1.12 * labLines + 14;
  } else {
    const comparable = pts.length >= 2 && new Set(pts.map((p) => (p.unit ?? "").toLowerCase())).size === 1;
    const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
    const rf = R(P.caption * 0.62),
      inner = W - 2 * pad - 8,
      labelW = inner * 0.3;
    pts.forEach((p, k) => {
      const valText = `${num(p.value)} ${p.unit ?? ""}`.trim();
      const vW = Math.min(inner * 0.35, valText.length * rf * 0.62);
      const rowH = Math.max(34, rf * 1.21 * (canvasH ? 1.35 : 2));
      kids.push({
        k: "text",
        x: pad + 8,
        y: y + (rowH - rf * 1.1) / 2,
        w: labelW,
        st: { text: p.label, fs: rf, fw: 700, lh: 1.1, color: pal.ink, tw: labelW }
      });
      const trackX = pad + 8 + labelW + 22,
        trackW = inner - labelW - vW - 44;
      if (comparable) {
        kids.push({
          k: "rect",
          x: trackX,
          y: y + (rowH - 34) / 2,
          w: trackW,
          h: 34,
          st: { fill: "rgba(255,255,255,.1)", rad: 17 }
        });
        const bar: N = {
          k: "rect",
          x: trackX,
          y: y + (rowH - 34) / 2,
          w: trackW * (Math.max(3, (Math.abs(p.value) / max) * 100) / 100),
          h: 34,
          ox: 0,
          oy: 0.5,
          st: { fill: p.value < 0 ? pal.bad : pal.a, rad: 17 }
        };
        anim(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: "power3.out" }, r3(tData + 0.35 + k * 0.14));
        kids.push(bar);
      }
      kids.push({
        k: "text",
        x: W - pad,
        y: y + (rowH - rf * 1.21) / 2,
        w: 0,
        st: { text: valText, fs: rf, fw: 800, lh: 1.21, color: pal.ink, ha: "right" }
      });
      y += rowH + (canvasH ? 18 : 36);
    });
  }
  if (source) {
    y += 4;
    kids.push({
      k: "text",
      x: pad + 8,
      y,
      w: 0,
      st: { text: `${L.source}: ${source}`, fs: P.footer, fw: 400, lh: 1.21, color: pal.ink, op: 0.65 }
    });
    y += P.footer * 1.21;
  }
  const h = y + 36;
  const node: N = {
    k: "rect",
    x: P.chart.left,
    // vertical: la tarjeta acaba antes de los subtítulos (2 líneas) y empieza bajo la escena encogida; así nunca los tapa
    y: zone
      ? Math.round(zone.top + (zone.height - h) / 2)
      : canvasH
        ? Math.round(
            Math.max(
              P.stage.top + P.stage.height * P.squeeze.scale + 12,
              Math.min(P.chart.top, canvasH - P.capBottom - P.caption * 1.22 * 2 - 14 - h)
            )
          )
        : P.chart.top,
    w: W,
    h,
    vis: [tData, r3(tData + dData)],
    st: { fill: "rgba(6,12,24,.82)", rad: 18, sh: [{ dx: 0, dy: 20, b: 60, c: "rgba(0,0,0,.45)" }], accentBar: pal.a },
    kids
  };
  anim(node, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, tData);
  anim(node, undefined, { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, r3(tData + dData - 0.4));
  return { node, mode };
}
