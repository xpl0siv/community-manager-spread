/**
 * Portadas (miniaturas) llamativas con el título superpuesto. Se componen con el MISMO plan nativo (IR) que los vídeos y se
 * rasterizan con `cms-render --snap`: sin HTML, sin navegador. El título que se dibuja es el que elige la persona (por defecto, el del vídeo).
 */
import { execFile } from "node:child_process";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { pickPalette, type Pal } from "./design.js";
import { iconSvg, keyWords, landLayers, type N, type NativePlan } from "./native.js";
import { renderNative } from "./native-run.js";
import { circ as glow, grad } from "./native/composition/paint.js";
import { goldenTap } from "./golden.js";
import { LABELS } from "./project.js";
import type { ChartSeries, QuakeScene, ScoreData } from "./scenes.js";

const run = promisify(execFile);
const R = Math.round;
export const COVER_VARIANTS = ["bold", "split", "neon", "market", "score", "quake"] as const;
export type CoverVariant = (typeof COVER_VARIANTS)[number];
export type CoverFormat = "wide" | "tall";
export const COVER_SIZE: Record<CoverFormat, { w: number; h: number }> = {
  wide: { w: 1280, h: 720 },
  tall: { w: 1080, h: 1920 }
};

export interface CoverInput {
  variant: CoverVariant;
  format: CoverFormat;
  title: string;
  /**
   * Palabra(s) del título que van en el color de acento («remarcar»). Deben estar LITERALMENTE en el título; si no, se ignora y
   * se usa la palabra clave automática (`keyWords`: cifra, nombre propio o la palabra con más peso). Solo la variante «bold».
   */
  highlight?: string;
  category?: string;
  language?: string | null;
  /** Foto de fondo (JPEG/PNG local). Sin ella se usa un fondo de color. */
  bgPath?: string;
  market?: ChartSeries;
  score?: ScoreData;
  /** Logotipo pequeño como marca de propiedad (abajo a la derecha). */
  watermark?: { path: string; width: number; height: number };
  quake?: QuakeScene;
  palette?: string;
  /**
   * Logotipos de las tecnologías de las que habla el vídeo (SVG monocromo de su web oficial, descargado al generar; NO se guarda en el repositorio).
   * Solo la variante «bold»: una fila de fichas grandes bajo la insignia, con el crédito de la fuente.
   */
  logos?: { svg: string; aspect: number; source: string }[];
}

/**
 * Tamaño de letra más grande con el que el título cabe en `maxLines` líneas de ancho `width` SIN cortar ninguna palabra:
 * simula el ajuste de líneas con un ancho medio por carácter conservador (≈ 0,72 em en mayúsculas negrita).
 */
export function titleFont(title: string, width: number, maxLines: number, maxFs: number, minFs: number): number {
  const words = title.toUpperCase().split(/\s+/).filter(Boolean);
  for (let fs = maxFs; fs > minFs; fs -= 2) {
    const perLine = Math.floor(width / (fs * 0.72));
    if (words.some((w) => w.length > perLine)) continue; // una palabra no cabe entera en una línea
    let lines = 1;
    let used = 0;
    for (const w of words) {
      const add = (used ? 1 : 0) + w.length;
      if (used + add > perLine) {
        lines++;
        used = w.length;
      } else {
        used += add;
      }
    }
    if (lines <= maxLines) return fs;
  }
  // ni siquiera con el mínimo cabe: se baja hasta que la palabra más larga entre entera (nunca se corta una palabra)
  const longest = Math.max(1, ...words.map((w) => w.length));
  return Math.max(24, Math.min(minFs, Math.floor(width / (longest * 0.72))));
}

function titleNode(
  i: CoverInput,
  x: number,
  y: number,
  width: number,
  fs: number,
  pal: Pal,
  o: { va?: "bottom" | "middle"; align?: "left" | "center"; color?: string } = {}
): N {
  return {
    k: "text",
    x,
    y,
    w: width,
    st: {
      text: i.title.replace(/ %/g, "\u00a0%"),
      fs,
      fw: 900,
      lh: 1.02,
      ls: -0.01,
      color: o.color ?? "#ffffff",
      upper: true,
      balance: true,
      tw: width,
      align: o.align ?? "left",
      va: o.va,
      tsh: { dx: R(fs * 0.05), dy: R(fs * 0.06), b: 0, c: "rgba(0,0,0,.95)" }
    }
  };
}

const THESIS_WORDS = new Set([
  "no",
  "nunca",
  "ni",
  "sin",
  "mito",
  "falso",
  "falsa",
  "error",
  "riesgo",
  "cae",
  "caída",
  "caida",
  "ojo"
]);

/**
 * Palabra del titular que remarca la portada de apertura: la que concentra la tesis del gancho. Solo se elige entre palabras que figuran
 * LITERALMENTE en el titular Y en la primera frase del guion: primero una negación o palabra de contraste («no», «nunca», «mito»…), luego
 * una cifra o porcentaje. Sin coincidencia devuelve `undefined` y la portada usa la palabra clave automática.
 */
export function thesisHighlight(title: string, script: string): string | undefined {
  const norm = (w: string) => w.toLowerCase().replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
  const first = script.trim().split(/(?<=[.?!])\s+/)[0] ?? "";
  const inHook = new Set(first.split(/\s+/).map(norm).filter(Boolean));
  const words = title.split(/\s+/).filter(Boolean);
  const hit = (ok: (n: string) => boolean) => words.find((w) => inHook.has(norm(w)) && ok(norm(w)));
  const w = hit((n) => THESIS_WORDS.has(n)) ?? hit((n) => /\d/.test(n));
  return w ? w.replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "") : undefined;
}

/** Índices [desde, hasta] de las palabras del título que se remarcan (literal de `highlight` o la palabra clave automática). */
export function highlightRange(title: string, highlight?: string): [number, number] | undefined {
  const norm = (w: string) => w.toLowerCase().replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
  const ws = title.split(/\s+/).filter(Boolean).map(norm);
  const hs = (highlight ?? "").split(/\s+/).filter(Boolean).map(norm);
  if (hs.length)
    for (let k = 0; k + hs.length <= ws.length; k++)
      if (hs.every((h, j) => ws[k + j] === h)) return [k, k + hs.length - 1];
  const kw = keyWords(title)[0];
  return kw ? [kw.from, kw.to] : undefined;
}

/** Titular de la portada con palabra(s) remarcadas en el color de acento (nodo «flow» estático: sin animación). */
function highlightTitle(i: CoverInput, x: number, y: number, width: number, fs: number, pal: Pal): N {
  const words = i.title.replace(/ %/g, "\u00a0%").split(/\s+/).filter(Boolean);
  const r = highlightRange(i.title, i.highlight);
  if (!r) return titleNode(i, x, y, width, fs, pal, { va: "bottom" });
  return {
    k: "flow",
    x,
    y,
    w: width,
    st: {
      words,
      accentIdx: r[0],
      accentTo: r[1],
      accent: pal.a,
      fs,
      fw: 900,
      lh: 1.02,
      ls: -0.01,
      color: "#ffffff",
      upper: true,
      balance: true,
      tw: width,
      va: "bottom",
      tsh: { dx: R(fs * 0.05), dy: R(fs * 0.06), b: 0, c: "rgba(0,0,0,.95)" }
    }
  };
}

/** Zona segura de una portada vertical (fracciones de alto/ancho que tapa la interfaz de las redes de vídeo corto). */
export const SAFE_TALL = { top: 0.08, bottom: 0.28, right: 0.14 };

export function buildCoverPlan(i: CoverInput): NativePlan {
  return goldenTap("buildCoverPlan", buildCoverPlanImpl(i));
}
function buildCoverPlanImpl(i: CoverInput): NativePlan {
  const { w: W, h: H } = COVER_SIZE[i.format],
    tall = i.format === "tall";
  const pal = pickPalette(i.palette, i.category, false),
    L = LABELS[i.language && LABELS[i.language] ? i.language : "es"]!;
  const badge = L[i.category ?? "other"] ?? L.other!;
  const kids: N[] = [{ k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: grad(160, [0, pal.bg0], [1, pal.bg1]) } }];
  const pad = R(W * (tall ? 0.07 : 0.05));
  // marca de propiedad: el logotipo en pequeño abajo a la derecha; los títulos que van abajo dejan ese sitio libre
  const wmW = i.watermark ? R(W * (tall ? 0.22 : 0.11)) : 0;
  const wmH = i.watermark ? R((wmW * i.watermark.height) / i.watermark.width) : 0;
  const reserve = i.watermark ? wmW + R(pad * 0.6) : 0;
  const badgeFs = R(Math.min(W, H) * (tall ? 0.04 : 0.058));
  const badgeNode = (x: number, y: number): N => {
    const bw = R(badge.length * badgeFs * 0.78 + badgeFs * 1.4),
      bh = R(badgeFs * 1.8);
    return {
      k: "group",
      x,
      y,
      w: bw,
      h: bh,
      kids: [
        { k: "rect", x: 0, y: 0, w: bw, h: bh, st: { fill: pal.a, radp: 12 } },
        {
          k: "text",
          x: bw / 2,
          y: bh / 2,
          w: 0,
          st: { text: badge, fs: badgeFs, fw: 900, ls: 0.08, lh: 1, color: "#07101a", ha: "center", va: "middle" }
        }
      ]
    };
  };
  const photo = (x: number, y: number, w: number, h: number): N | undefined =>
    i.bgPath ? { k: "img", x, y, w, h, st: { path: i.bgPath } } : undefined;

  switch (i.variant) {
    case "bold": {
      // foto a toda la portada, velo oscuro abajo y título enorme con sombra dura
      const p = photo(0, 0, W, H);
      if (p) kids.push(p);
      else kids.push(glow(W * 0.7, H * 0.3, H * 0.9, pal.a, 0.5));
      kids.push({
        k: "darken",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          stops: tall
            ? [
                [0, 0.35],
                [0.3, 0.2],
                [0.7, 0.85],
                [1, 0.9]
              ]
            : [
                [0, 0.35],
                [0.4, 0.2],
                [1, 0.9]
              ]
        }
      });
      // vertical: zona segura de Reels/TikTok/Shorts (la descripción y los botones tapan el 28 % inferior y el 14 % derecho;
      // la barra de arriba, el 8 % superior). El titular acaba encima de esa franja y deja libre la columna de botones.
      const bottom = tall ? R(H * (1 - SAFE_TALL.bottom)) : H - pad,
        right = tall ? Math.max(pad, R(W * SAFE_TALL.right)) : pad;
      const tw = W - pad - right - R(W * 0.03) - (tall ? 0 : reserve),
        hasLogos = !!i.logos?.length,
        // con fichas de logotipos arriba el titular tiene menos alto: 4 líneas como mucho
        fs = titleFont(i.title, tw, tall ? (hasLogos ? 4 : 5) : 3, tall ? (hasLogos ? 150 : 170) : 150, tall ? 80 : 66);
      kids.push({ k: "rect", x: pad, y: bottom - R(fs * 3.4), w: R(W * 0.012), h: R(fs * 3.4), st: { fill: pal.a } });
      kids.push(highlightTitle(i, pad + R(W * 0.03), bottom, tw, fs, pal));
      kids.push(badgeNode(pad, tall ? Math.max(pad, R(H * SAFE_TALL.top)) : pad));
      const lg = (i.logos ?? []).slice(0, 3);
      if (lg.length) {
        // fila de fichas con los logotipos, centrada en el tercio superior (cada una con su fondo translúcido y borde de acento)
        const chipH = R(H * (tall ? 0.17 : 0.3)),
          gap = R(W * 0.03),
          padC = R(chipH * 0.22),
          widths = lg.map((l) =>
            Math.min(R(W * 0.5), R((chipH - 2 * padC) * Math.max(0.6, Math.min(l.aspect, 4))) + 2 * padC)
          );
        const total = widths.reduce((a, b) => a + b, 0) + gap * (lg.length - 1);
        let x = R((W - total) / 2);
        const y = R(H * (tall ? 0.2 : 0.16));
        lg.forEach((l, k) => {
          const cw = widths[k]!,
            iw = cw - 2 * padC,
            ih = R(iw / Math.max(0.6, Math.min(l.aspect, 4)));
          kids.push({
            k: "group",
            x,
            y,
            w: cw,
            h: chipH,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: cw,
                h: chipH,
                st: { fill: "rgba(7,16,26,0.78)", radp: 18 }
              },
              { k: "svg", x: padC, y: R((chipH - ih) / 2), w: iw, h: ih, st: { svg: l.svg } }
            ]
          });
          x += cw + gap;
        });
        const credit = [...new Set(lg.map((l) => l.source))].join(" · ");
        kids.push({
          k: "text",
          x: W / 2,
          y: y + chipH + R(H * 0.012),
          w: 0,
          st: {
            text: `Logotipos: ${credit}`,
            fs: R(Math.min(W, H) * 0.024),
            fw: 600,
            color: "rgba(255,255,255,0.7)",
            ha: "center",
            va: "top",
            lh: 1
          }
        });
      }
      break;
    }
    case "split": {
      // panel de color con el título y la foto a un lado (arriba en vertical)
      kids.push(glow(W * 0.2, H * 0.8, H * 0.8, pal.a, 0.35));
      const pw = tall ? W : R(W * 0.56),
        ph = tall ? R(H * 0.55) : H;
      const px = tall ? 0 : W - R(W * 0.44),
        py = 0;
      const p = photo(px, py, tall ? W : R(W * 0.44), tall ? R(H * 0.45) : H);
      if (p) {
        kids.push({ k: "group", x: px, y: py, w: p.w, h: p.h, st: { clip: true }, kids: [{ ...p, x: 0, y: 0 }] });
      }
      kids.push({
        k: "rect",
        x: tall ? 0 : px - 8,
        y: tall ? R(H * 0.45) - 8 : 0,
        w: tall ? W : 8,
        h: tall ? 8 : H,
        st: { fill: pal.a }
      });
      const tx = pad,
        ty = tall ? R(H * 0.45) + pad * 1.6 : H / 2,
        tw = (tall ? W : pw) - 2 * pad;
      const fs = titleFont(i.title, tw, tall ? 5 : 4, tall ? 150 : 120, tall ? 80 : 56);
      kids.push(titleNode(i, tx, ty, tw, fs, pal, { va: tall ? undefined : "middle" }));
      kids.push(badgeNode(pad, tall ? R(H * 0.45) + pad * 0.3 - badgeFs * 0.9 : pad));
      void ph;
      break;
    }
    case "neon": {
      // fondo oscuro con resplandores de la paleta, anillos y título centrado con halo
      kids.push(glow(W * 0.15, H * 0.2, H * 0.9, pal.a, 0.55), glow(W * 0.9, H * 0.85, H * 0.9, pal.b, 0.5));
      for (const [k, f] of [
        [0, 0.9],
        [1, 0.62]
      ] as const)
        kids.push({
          k: "rect",
          x: W / 2 - (H * f) / 2,
          y: H / 2 - (H * f) / 2,
          w: H * f,
          h: H * f,
          st: { radp: 50, bw: R(H * 0.006), bc: k ? pal.b : pal.a, op: k ? 0.35 : 0.5 }
        });
      const tw = R(W * 0.84),
        fs = titleFont(i.title, tw, tall ? 5 : 3, tall ? 170 : 140, tall ? 80 : 60);
      const t = titleNode(i, R((W - tw) / 2), H / 2, tw, fs, pal, { va: "middle", align: "center" });
      (t.st as Record<string, unknown>).tsh = { dx: 0, dy: 0, b: R(fs * 0.5), c: pal.a };
      kids.push(t, badgeNode(R(W / 2 - (badge.length * badgeFs * 0.78 + badgeFs * 1.4) / 2), tall ? R(H * 0.18) : pad));
      break;
    }
    case "market": {
      // línea de precios real a toda la anchura, variación y precio enormes, título arriba
      const m = i.market;
      if (!m) break;
      const up = m.changePct >= 0,
        color = up ? pal.good : pal.bad;
      const p = photo(0, 0, W, H);
      if (p) {
        kids.push(p);
        kids.push({
          k: "darken",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: {
            stops: [
              [0, 0.75],
              [1, 0.9]
            ]
          }
        });
      }
      kids.push(glow(W * 0.5, H * 0.65, H * 0.9, color, 0.28));
      const cx0 = pad,
        cw = W - 2 * pad,
        cy0 = tall ? R(H * 0.5) : R(H * 0.34),
        ch = tall ? R(H * 0.26) : R(H * 0.42);
      const VW = 1000,
        VH = R((VW * ch) / cw),
        lo = Math.min(...m.points),
        hi = Math.max(...m.points),
        span = hi - lo || 1,
        n = m.points.length,
        pd = 18;
      const pts = m.points.map((v, k) => `${R((k / (n - 1)) * VW)},${R(pd + (1 - (v - lo) / span) * (VH - 2 * pd))}`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="${pts.join(" ")} ${VW},${VH} 0,${VH}" fill="url(#a)"/><polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="${tall ? 12 : 10}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      kids.push({ k: "svg", x: cx0, y: cy0, w: cw, h: ch, st: { svg } });
      const nf = (v: number, d: number) =>
        new Intl.NumberFormat(i.language ?? "es", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
      const label = `${up ? "▲ +" : "▼ −"}${nf(Math.abs(m.changePct), 1)} %`;
      const priceText = `${m.ticker}  ${nf(m.last, m.last >= 1000 ? 0 : 2)}`;
      // marca de la moneda/activo (icono o glifo) en una placa arriba a la derecha
      const mark = m.mark;
      const hasMark = !!(mark?.icon || mark?.glyph);
      const plate = hasMark ? R(Math.min(W, H) * (tall ? 0.2 : 0.26)) : 0;
      const plateX = pad;
      const textX = hasMark ? pad + plate + R(pad * 0.5) : pad; // la variación y el precio van a la derecha de la placa
      const plateY = pad + badgeFs * 2.1;
      if (hasMark) {
        const glyph = mark?.glyph ?? "";
        kids.push({
          k: "group",
          x: plateX,
          y: plateY,
          w: plate,
          h: plate,
          kids: [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.14)", radp: 50, bw: 3, bc: pal.a }
            },
            mark?.icon
              ? {
                  k: "svg",
                  x: plate * 0.19,
                  y: plate * 0.19,
                  w: plate * 0.62,
                  h: plate * 0.62,
                  st: { svg: iconSvg(mark.icon), color: pal.a }
                }
              : {
                  k: "text",
                  x: plate / 2,
                  y: plate / 2,
                  w: 0,
                  st: {
                    text: glyph,
                    fs: R(plate * (glyph.length > 2 ? 0.27 : 0.5)),
                    fw: 900,
                    lh: 1,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
          ]
        });
      }
      // la variación se encoge hasta caber entera (sin pisar la placa ni, en horizontal, el precio de la derecha)
      const baseBig = R(Math.min(W, H) * (tall ? 0.16 : 0.2));
      const priceW = tall ? 0 : R(priceText.length * baseBig * 0.4 * 0.62) + pad;
      const room = W - textX - pad - (tall ? 0 : priceW);
      const big = Math.min(baseBig, R(room / (label.length * 0.68)));
      kids.push({
        k: "text",
        x: textX,
        y: pad + badgeFs * 2.2,
        w: 0,
        st: {
          text: label,
          fs: big,
          fw: 900,
          lh: 1,
          color,
          ha: "left",
          tsh: { dx: 0, dy: 0, b: R(big * 0.4), c: `${color}88` }
        }
      });
      const price = {
        text: priceText,
        fs: R(baseBig * 0.4),
        fw: 800,
        lh: 1,
        color: "#ffffff"
      };
      kids.push(
        tall
          ? { k: "text", x: textX, y: pad + badgeFs * 2.2 + big * 1.15, w: 0, st: { ...price, ha: "left" } }
          : {
              k: "text",
              x: W - pad,
              y: pad + badgeFs * 2.2 + big * 0.18,
              w: 0,
              st: { ...price, ha: "right" }
            }
      );
      const tw = cw - reserve,
        fs = titleFont(i.title, tw, 2, tall ? 120 : 84, 48);
      kids.push(titleNode(i, pad, H - pad, tw, fs, pal, { va: "bottom" }), badgeNode(pad, pad));
      kids.push({
        k: "text",
        x: W - pad,
        y: pad + badgeFs * 0.2,
        w: 0,
        st: { text: `Datos: ${m.source}`, fs: R(badgeFs * 0.8), fw: 600, lh: 1, color: pal.dim, ha: "right" }
      });
      break;
    }
    case "score": {
      // marcador real: escudos a los lados, resultado enorme en el centro, ganador resaltado y el título abajo
      const m = i.score;
      if (!m) break;
      const photoNode = photo(0, 0, W, H);
      if (photoNode) {
        kids.push(photoNode, {
          k: "darken",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: {
            stops: [
              [0, 0.7],
              [1, 0.9]
            ]
          }
        });
      }
      kids.push(glow(W * 0.5, H * 0.4, H * 0.9, pal.a, 0.35));
      const winner = m.homeScore > m.awayScore ? "home" : m.awayScore > m.homeScore ? "away" : "draw";
      const plate = R(Math.min(W, H) * (tall ? 0.3 : 0.3));
      const py = tall ? R(H * 0.3) : R(H * 0.4);
      const xs = { home: tall ? R(W * 0.26) : R(W * 0.14), away: tall ? R(W * 0.74) : R(W * 0.86) };
      const team = (side: "home" | "away", name: string, badge: string | undefined, color?: string) => {
        const win = winner === side;
        kids.push({
          k: "group",
          x: xs[side] - plate / 2,
          y: py - plate / 2,
          w: plate,
          h: plate,
          kids: [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: plate,
              h: plate,
              st: {
                fill: !badge && color ? color : "rgba(255,255,255,.14)", // sin escudo: el color del club
                radp: 50,
                bw: win ? 6 : 2,
                bc: win ? pal.good : "rgba(255,255,255,.35)"
              }
            },
            badge
              ? { k: "img", x: plate * 0.16, y: plate * 0.16, w: plate * 0.68, h: plate * 0.68, st: { path: badge } }
              : {
                  k: "text",
                  x: plate / 2,
                  y: plate / 2,
                  w: 0,
                  st: {
                    text: name.slice(0, 3).toUpperCase(),
                    fs: R(plate * 0.34),
                    fw: 900,
                    lh: 1,
                    color: "#ffffff",
                    ha: "center",
                    va: "middle"
                  }
                }
          ]
        });
        kids.push({
          k: "text",
          x: xs[side],
          y: py + plate / 2 + H * 0.02,
          w: plate * 1.5,
          st: {
            text: name,
            fs: R(plate * 0.16),
            fw: 800,
            lh: 1.1,
            color: win ? pal.good : "#ffffff",
            ha: "center",
            align: "center",
            tw: plate * 1.5,
            balance: true
          }
        });
      };
      team("home", m.home, m.homeBadgePath, m.homeColor);
      team("away", m.away, m.awayBadgePath, m.awayColor);
      const big = R(Math.min(W, H) * (tall ? 0.3 : 0.4));
      kids.push({
        k: "text",
        x: W / 2,
        y: tall ? R(H * 0.52) : py - big * 0.5,
        w: 0,
        st: {
          text: `${m.homeScore} – ${m.awayScore}`,
          fs: big,
          fw: 900,
          lh: 1,
          color: "#ffffff",
          ha: "center",
          tsh: { dx: R(big * 0.03), dy: R(big * 0.04), b: 0, c: "rgba(0,0,0,.9)" }
        }
      });
      kids.push(badgeNode(pad, pad));
      const tw = W - 2 * pad - reserve;
      kids.push(titleNode(i, pad, H - pad, tw, titleFont(i.title, tw, 2, tall ? 110 : 72, 44), pal, { va: "bottom" }));
      kids.push({
        k: "text",
        x: W - pad,
        y: pad + badgeFs * 0.2,
        w: 0,
        st: { text: m.league, fs: R(badgeFs * 0.9), fw: 700, lh: 1, color: pal.dim, ha: "right" }
      });
      break;
    }
    case "quake": {
      // terremoto real: mapa a toda la portada centrado en el epicentro, magnitud enorme y título abajo
      const q = i.quake;
      if (!q) break;
      const lonSpan = q.mag < 5.5 ? 50 : q.mag < 6.5 ? 75 : 110;
      const latSpan = (lonSpan * H) / W;
      const x0 = q.lon + 180 - lonSpan / 2;
      const y0 = Math.min(Math.max(90 - q.lat - latSpan / 2, 0), 180 - latSpan);
      const land = landLayers(
        q.landPath,
        x0,
        lonSpan,
        `fill="${pal.a}33" stroke="${pal.a}" stroke-opacity=".7" stroke-width=".2" stroke-linejoin="round"`
      );
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${lonSpan} ${latSpan}" preserveAspectRatio="none">${land}</svg>`;
      kids.push({ k: "svg", x: 0, y: 0, w: W, h: H, st: { svg } });
      kids.push({
        k: "darken",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          stops: [
            [0, 0.75],
            [0.35, 0.15],
            [0.65, 0.15],
            [1, 0.9]
          ]
        }
      });
      const ex = ((q.lon + 180 - x0) / lonSpan) * W;
      const ey = ((90 - q.lat - y0) / latSpan) * H;
      const r0 = R(Math.min(W, H) * 0.05);
      for (const k of [3, 2, 1]) {
        kids.push({
          k: "rect",
          x: ex - r0 * k,
          y: ey - r0 * k,
          w: 2 * r0 * k,
          h: 2 * r0 * k,
          st: { radp: 50, bw: 5, bc: pal.bad, op: 0.9 - k * 0.2 }
        });
      }
      kids.push({
        k: "rect",
        x: ex - r0 / 2,
        y: ey - r0 / 2,
        w: r0,
        h: r0,
        st: { fill: pal.bad, bw: 5, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: `${pal.bad}cc` }] }
      });
      const nf = new Intl.NumberFormat(i.language ?? "es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const big = R(Math.min(W, H) * (tall ? 0.2 : 0.3));
      kids.push({
        k: "text",
        x: pad,
        y: pad + badgeFs * 2.2,
        w: 0,
        st: {
          text: `M ${nf.format(q.mag)}`,
          fs: big,
          fw: 900,
          lh: 1,
          color: "#ffffff",
          ha: "left",
          tsh: { dx: 0, dy: 0, b: R(big * 0.4), c: `${pal.bad}aa` }
        }
      });
      const place = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(q.place);
      kids.push({
        k: "text",
        x: pad,
        y: pad + badgeFs * 2.2 + big * 1.1,
        w: W - 2 * pad,
        st: {
          text: place ? `a ${place[1]} km al ${place[2]!.replace(/W/g, "O")} de ${place[3]}` : q.place,
          fs: R(badgeFs * 1.1),
          fw: 700,
          lh: 1.15,
          color: "#ffffff",
          tw: W - 2 * pad
        }
      });
      kids.push(badgeNode(pad, pad));
      kids.push({
        k: "text",
        x: W - pad,
        y: pad + badgeFs * 0.2,
        w: 0,
        st: { text: `Datos: ${q.source}`, fs: R(badgeFs * 0.8), fw: 600, lh: 1, color: pal.dim, ha: "right" }
      });
      const tw = W - 2 * pad - reserve;
      kids.push(titleNode(i, pad, H - pad, tw, titleFont(i.title, tw, 2, tall ? 110 : 72, 44), pal, { va: "bottom" }));
      break;
    }
  }
  if (i.watermark) {
    kids.push({
      k: "img",
      x: W - pad - wmW,
      y: H - R(pad * 0.7) - wmH,
      w: wmW,
      h: wmH,
      st: { path: i.watermark.path, op: 0.9 }
    });
  }
  return {
    version: 1,
    width: W,
    height: H,
    fps: 25,
    duration: 0.2,
    root: { k: "group", x: 0, y: 0, w: W, h: H, kids }
  };
}

export interface RenderCoverOptions {
  dir: string;
  basename: string;
  ffmpeg?: string;
  bin?: string;
}
/** Rasteriza una portada a JPEG (≤ 2 MB: el límite de YouTube). Devuelve la ruta del archivo. */
export async function renderCover(i: CoverInput, o: RenderCoverOptions): Promise<string> {
  await mkdir(o.dir, { recursive: true });
  const tmp = path.join(o.dir, `.${o.basename}-tmp`);
  await mkdir(tmp, { recursive: true });
  try {
    const plan = buildCoverPlan(i);
    await renderNative({
      plan,
      output: "",
      planPath: path.join(tmp, "plan.json"),
      snap: [0.04],
      snapDir: tmp,
      bin: o.bin,
      timeoutMs: 60_000
    });
    const png = path.join(tmp, "snap_0.04.png"),
      out = path.join(o.dir, `${o.basename}.jpg`);
    for (const q of [2, 5, 9, 14]) {
      // sube la compresión hasta que quepa en 2 MB
      await run(
        o.ffmpeg ?? "ffmpeg",
        ["-v", "error", "-y", "-i", png, "-frames:v", "1", "-q:v", String(q), "-pix_fmt", "yuvj420p", out],
        { timeout: 60_000, windowsHide: true }
      );
      if ((await stat(out)).size <= 2_000_000) return out;
    }
    throw new Error("la portada supera 2 MB");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
