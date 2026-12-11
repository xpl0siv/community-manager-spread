import { r3 } from "../../../domain/plan.js";
import { alpha } from "../../paint.js";
import { anim } from "../../../../motion.js";
import { landLayers } from "../../assets.js";
import type { SceneLayout } from "../context.js";

/** Escena «map». */
export const sceneMap: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, S, sc, c } = x;
  {
 {
        // mapa de localización del lugar que nombra la noticia: contorno real (Natural Earth), chincheta que cae y ondas; el rótulo es el literal del texto
        const mp = sc.map;
        if (!mp) return;
        const px = W * 0.06;
        const kick = { es: "UBICACIÓN", ca: "UBICACIÓ", en: "LOCATION" }[lang as "es" | "ca" | "en"] ?? "UBICACIÓN";
        const lab = c.add({
          k: "text",
          x: px,
          y: H * 0.02,
          w: 0,
          st: { text: kick, fs: c.fs(0.045), fw: 900, ls: 0.14, lh: 1.2, color: pal.b, ha: "left" }
        });
        c.from(lab, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const nm = c.add({
          k: "text",
          x: px,
          y: H * 0.088,
          w: W * 0.88,
          st: {
            text: mp.label,
            fs: c.fs(mp.label.length > 14 ? 0.1 : 0.13),
            fw: 900,
            lh: 1.05,
            color: "#ffffff",
            tw: W * 0.88,
            ha: "left"
          }
        });
        c.from(nm, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.15);
        const ax = W * 0.04,
          aw = W * 0.92,
          ay = H * 0.29,
          ah = H * 0.62;
        // varios lugares en la escena (p. ej. «Ceuta … Asturias y Melilla»): se enmarcan todos y cada uno lleva su chincheta con su rótulo
        const pins = mp.pins ?? [];
        const pts = pins.length ? pins : [{ label: mp.label, lat: mp.lat, lon: mp.lon }];
        const lonsP = pts.map((q) => q.lon),
          latsP = pts.map((q) => q.lat);
        const cLon = pins.length ? (Math.min(...lonsP) + Math.max(...lonsP)) / 2 : mp.lon,
          cLat = pins.length ? (Math.min(...latsP) + Math.max(...latsP)) / 2 : mp.lat;
        const aspect = ah / aw;
        const lonSpan = pins.length
          ? Math.min(
              70,
              Math.max(
                (Math.max(...lonsP) - Math.min(...lonsP)) * 1.6,
                ((Math.max(...latsP) - Math.min(...latsP)) * 1.6) / aspect,
                mp.kind === "country" ? 10 : 8
              )
            )
          : mp.span;
        const latSpan = lonSpan * aspect;
        const x0 = cLon + 180 - lonSpan / 2,
          y0 = Math.min(Math.max(90 - cLat - latSpan / 2, 0), 180 - latSpan);
        const step = lonSpan > 40 ? 10 : 2;
        const grat =
          [...Array(Math.ceil(720 / step)).keys()]
            .map(
              (k) =>
                `<line x1="${k * step - 360}" y1="0" x2="${k * step - 360}" y2="180" stroke="#ffffff" stroke-opacity=".07" stroke-width="${r3(lonSpan / 700)}"/>`
            )
            .join("") +
          [...Array(Math.ceil(180 / step) + 1).keys()]
            .map(
              (k) =>
                `<line x1="-360" y1="${k * step}" x2="720" y2="${k * step}" stroke="#ffffff" stroke-opacity=".07" stroke-width="${r3(lonSpan / 700)}"/>`
            )
            .join("");
        const sx = (lon: number) => ax + ((lon + 180 - x0) / lonSpan) * aw,
          sy = (lat: number) => ay + ((90 - lat - y0) / latSpan) * ah;
        const sw = r3(lonSpan / 420);
        // sin recuadro ni borde: la tierra y la cuadrícula se difuminan hacia los lados con una máscara radial y el mapa se integra en el fondo
        const lw = (r: number) => r3(r);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r3(x0)} ${r3(y0)} ${r3(lonSpan)} ${r3(latSpan)}" preserveAspectRatio="none"><defs><radialGradient id="f" cx="50%" cy="50%" r="50%"><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="m" maskUnits="userSpaceOnUse" x="${lw(x0)}" y="${lw(y0)}" width="${lw(lonSpan)}" height="${lw(latSpan)}"><rect x="${lw(x0)}" y="${lw(y0)}" width="${lw(lonSpan)}" height="${lw(latSpan)}" fill="url(#f)"/></mask></defs><g mask="url(#m)">${grat}${landLayers(mp.landPath, x0, lonSpan, `fill="${alpha(pal.a, "38")}" stroke="${pal.a}" stroke-opacity=".75" stroke-width="${sw}" stroke-linejoin="round"`)}</g></svg>`;
        const mapN = c.add({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg } }]
        });
        c.from(
          mapN,
          { opacity: 0, scale: 1.14 },
          { opacity: 1, scale: 1, duration: c.du(0.9), ease: "power2.out" },
          0.2
        );
        const many = pins.length > 0;
        const R0 = S * (many ? 0.02 : mp.kind === "city" ? 0.03 : 0.04);
        const lf = c.fs(0.036);
        const used: { side: number; y: number }[] = [];
        const order = [...pts].sort((p1, p2) => p1.lon - p2.lon);
        const rank = (lon: number) => order.findIndex((o) => o.lon === lon) + 0.5;
        pts.forEach((q, k) => {
          const ex = sx(q.lon),
            ey = sy(q.lat),
            t = 0.9 + k * 0.45;
          for (let r = 0; r < 2; r++) {
            const ring = c.add({
              k: "rect",
              x: ex - R0,
              y: ey - R0,
              w: 2 * R0,
              h: 2 * R0,
              st: { radp: 50, bw: 4, bc: pal.b }
            });
            anim(
              ring,
              { scale: 0.3, opacity: 0.9 },
              {
                scale: 2.8,
                opacity: 0,
                duration: r3(1.6 * c.mood.speed),
                ease: "power1.out",
                repeat: Math.max(1, Math.floor((c.d - t - 0.3) / 1.6))
              },
              c.at(t + 0.1 + r * 0.6)
            );
          }
          const dot = c.add({
            k: "rect",
            x: ex - R0 * 0.5,
            y: ey - R0 * 0.5,
            w: R0,
            h: R0,
            st: { fill: pal.b, bw: 4, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: alpha(pal.b, "cc") }] }
          });
          c.from(
            dot,
            { scale: 0, opacity: 0, y: -ah * 0.12 },
            { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: mood.pop },
            t
          );
          if (many) {
            // rótulo literal junto a la chincheta, hacia el lado con más sitio y sin pisar al de otra chincheta
            const side = rank(q.lon) < pts.length / 2 ? -1 : 1;
            let ly = ey - lf * 0.6;
            for (const u of used) if (u.side === side && Math.abs(u.y - ly) < lf * 1.25) ly = u.y + lf * 1.3;
            used.push({ side, y: ly });
            const tl = c.add({
              k: "text",
              x: ex + side * (R0 * 0.9 + 10),
              y: ly,
              w: 0,
              st: {
                text: q.label,
                fs: lf,
                fw: 800,
                lh: 1.1,
                color: "#ffffff",
                ha: side > 0 ? "left" : "right",
                tsh: { dx: 0, dy: 2, b: 8, c: "rgba(0,0,0,.65)" }
              }
            });
            c.from(
              tl,
              { opacity: 0, x: side * 12 },
              { opacity: 1, x: 0, duration: c.du(0.4), ease: mood.ease },
              t + 0.15
            );
          }
        });
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.015,
          w: aw,
          st: { text: `Mapa: ${mp.source}`, fs: c.fs(0.032), fw: 500, lh: 1.2, color: pal.dim, tw: aw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.4);
        return;
      }
  }
};
