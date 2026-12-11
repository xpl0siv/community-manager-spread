import { r3 } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { SEP, decOf } from "../../../domain/format.js";
import { alpha, mixHex } from "../../paint.js";
import type { SceneLayout } from "../context.js";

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
