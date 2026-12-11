/** Escenas geográficas: mapa, terremoto y tiempo/calidad del aire de la ciudad. */
import { SEP, fmtQuakeTime } from "../../domain/format.js";
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { alpha } from "../paint.js";
import { anim } from "../../../motion.js";
import { landLayers } from "../assets.js";
import type { SceneLayout } from "./context.js";

/** Escena «quake». */
export const sceneQuake: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, S, sc, d, c } = x;
  {
 {
        // terremoto REAL (USGS): mapa con el contorno del mundo centrado en el epicentro, ondas que se expanden y sismos recientes del entorno
        const q = sc.quake;
        if (!q) return;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const px = W * 0.06;
        const lab = c.add({
          k: "text",
          x: px,
          y: H * 0.02,
          w: 0,
          st: { text: "TERREMOTO", fs: c.fs(0.05), fw: 900, ls: 0.14, lh: 1.2, color: pal.bad, ha: "left" }
        });
        c.from(lab, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const big = c.fs(0.17);
        const mw = c.add({
          k: "text",
          x: px,
          y: H * 0.1,
          w: 0,
          st: { text: "M", fs: R(big * 0.55), fw: 800, lh: 1, color: pal.dim, ha: "left" }
        });
        c.from(mw, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.2);
        const num: N = {
          k: "counter",
          x: px + big * 0.5,
          y: H * 0.075,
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
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.bad, "99") }
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: 0 }, { val: q.mag, duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
        c.add(num);
        const placeEs = (p: string) => {
          const m = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(p);
          return m ? `a ${m[1]} km al ${m[2]!.replace(/W/g, "O")} de ${m[3]}` : p;
        };
        const pl = c.add({
          k: "text",
          x: px,
          y: H * 0.075 + big * 1.1,
          w: W * 0.88,
          st: { text: placeEs(q.place), fs: c.fs(0.052), fw: 700, lh: 1.15, color: "#ffffff", tw: W * 0.88 }
        });
        c.from(pl, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.7);
        // mapa
        const ax = W * 0.04,
          aw = W * 0.92,
          ay = H * 0.42,
          ah = H * 0.4;
        const lonSpan = q.mag < 5.5 ? 50 : q.mag < 6.5 ? 75 : 110,
          latSpan = (lonSpan * ah) / aw;
        const x0 = q.lon + 180 - lonSpan / 2,
          y0 = Math.min(Math.max(90 - q.lat - latSpan / 2, 0), 180 - latSpan);
        const grat =
          [...Array(73).keys()]
            .map(
              (k) =>
                `<line x1="${k * 10 - 360}" y1="0" x2="${k * 10 - 360}" y2="180" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("") +
          [...Array(19).keys()]
            .map(
              (k) =>
                `<line x1="-360" y1="${k * 10}" x2="720" y2="${k * 10}" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("");
        const sx = (lon: number) => ax + ((lon + 180 - x0) / lonSpan) * aw,
          sy = (lat: number) => ay + ((90 - lat - y0) / latSpan) * ah;
        const inside = (lon: number, lat: number) =>
          sx(lon) >= ax && sx(lon) <= ax + aw && sy(lat) >= ay && sy(lat) <= ay + ah;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r3(x0)} ${r3(y0)} ${r3(lonSpan)} ${r3(latSpan)}" preserveAspectRatio="none"><rect x="-360" y="0" width="1080" height="180" fill="rgba(255,255,255,.05)"/>${grat}${landLayers(q.landPath, x0, lonSpan, `fill="${alpha(pal.a, "30")}" stroke="${pal.a}" stroke-opacity=".6" stroke-width=".18" stroke-linejoin="round"`)}</svg>`;
        const mapN = c.add({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          st: { clip: true, bw: 2, bc: "rgba(255,255,255,.2)", rad: 14 },
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg } }]
        });
        c.from(
          mapN,
          { opacity: 0, scale: 1.08 },
          { opacity: 1, scale: 1, duration: c.du(0.7), ease: "power2.out" },
          0.3
        );
        q.others
          .filter((o) => inside(o.lon, o.lat))
          .slice(0, 30)
          .forEach((o, k) => {
            const r = S * (0.006 + 0.0035 * Math.max(0, o.mag - 2));
            const d = c.add({
              k: "rect",
              x: sx(o.lon) - r,
              y: sy(o.lat) - r,
              w: 2 * r,
              h: 2 * r,
              st: { fill: "rgba(255,255,255,.7)", radp: 50 }
            });
            c.from(
              d,
              { scale: 0, opacity: 0 },
              { scale: 1, opacity: 1, duration: c.du(0.3), ease: mood.pop },
              1.2 + k * 0.04
            );
          });
        const R0 = S * 0.03 * (1 + Math.max(0, q.mag - 4) * 0.35),
          ex = sx(q.lon),
          ey = sy(q.lat);
        for (let k = 0; k < 3; k++) {
          const ring = c.add({
            k: "rect",
            x: ex - R0,
            y: ey - R0,
            w: 2 * R0,
            h: 2 * R0,
            st: { radp: 50, bw: 4, bc: pal.bad }
          });
          anim(
            ring,
            { scale: 0.3, opacity: 0.9 },
            {
              scale: 2.6,
              opacity: 0,
              duration: r3(1.6 * c.mood.speed),
              ease: "power1.out",
              repeat: Math.max(1, Math.floor((c.d - 1.2) / 1.6))
            },
            c.at(0.9 + k * 0.5)
          );
        }
        const dot = c.add({
          k: "rect",
          x: ex - R0 * 0.5,
          y: ey - R0 * 0.5,
          w: R0,
          h: R0,
          st: { fill: pal.bad, bw: 4, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: alpha(pal.bad, "cc") }] }
        });
        c.from(dot, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 0.9);
        const small = c.fs(0.042);
        const info = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02,
          w: aw,
          st: {
            text: `Profundidad ${q.depthKm} km · ${fmtQuakeTime(q.time, lang)}`,
            fs: small,
            fw: 600,
            lh: 1.2,
            color: pal.ink,
            tw: aw
          }
        });
        c.from(info, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 1.6);
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02 + small * 1.5,
          w: aw,
          st: {
            text: `Datos: ${q.source}${q.others.length ? ` · ${q.others.length} sismos ≥ 2,5 en los últimos 7 días en el entorno` : ""}`,
            fs: R(small * 0.85),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: aw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        return;
      }
  }
};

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

/** Escena «local». */
export const sceneLocal: SceneLayout = (x) => {
  const { pal, mood, lang, W, H, sc, d, c } = x;
  {
 {
        // tiempo o calidad del aire REAL (Open-Meteo) de la ciudad de la noticia
        const m = sc.local;
        if (!m) return;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number, d = 0) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
        const px = W * 0.06;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.03,
          w: W * 0.88,
          st: { text: m.place, fs: c.fs(0.075), fw: 900, lh: 1.1, color: "#ffffff", tw: W * 0.88 }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.03 + c.fs(0.095),
          w: W * 0.88,
          st: {
            text: [m.region, m.kind === "air" ? "Calidad del aire" : "Tiempo ahora"].filter(Boolean).join(" · "),
            fs: c.fs(0.044),
            fw: 600,
            lh: 1.2,
            color: pal.a,
            tw: W * 0.88
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.2);
        const top = H * (m.kind === "weather" ? 0.2 : 0.17);
        if (m.kind === "weather" && m.weather) {
          const w = m.weather;
          const plate = c.fs(0.3);
          c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon(w.icon), "", 0.1);
          const num: N = {
            k: "counter",
            x: px + plate + W * 0.04,
            y: top + plate * 0.08,
            w: 0,
            h: big,
            st: {
              fs: big,
              fw: 900,
              lh: 1,
              ls: -0.03,
              color: "#ffffff",
              dec: 0,
              dsep,
              gsep,
              ha: "left",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "88") }
            }
          };
          c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
          anim(num, { val: 0 }, { val: Math.round(w.temp), duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
          c.add(num);
          const unit = c.add({
            k: "text",
            x: px + plate + W * 0.04 + big * (Math.abs(w.temp) >= 10 ? 1.25 : 0.65),
            y: top + plate * 0.08 + big * 0.12,
            w: 0,
            st: { text: "°C", fs: R(big * 0.4), fw: 800, lh: 1, color: pal.dim, ha: "left" }
          });
          c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
          const lab = c.add({
            k: "text",
            x: px + plate + W * 0.04,
            y: top + plate * 0.08 + big * 1.08,
            w: W * 0.4,
            st: {
              text: `${w.label}\nViento ${nf(w.wind)} km/h`,
              fs: c.fs(0.048),
              fw: 700,
              lh: 1.25,
              color: "#ffffff",
              tw: W * 0.4
            }
          });
          c.from(lab, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.8);
          // próximos días: una tarjeta por día con su icono, máxima y mínima
          const days = w.days.slice(0, 3);
          const gap = W * 0.025;
          const cw = (W * 0.88 - gap * (days.length - 1)) / days.length;
          const cy = top + plate + H * 0.085;
          const ch = H * 0.27;
          days.forEach((d, k) => {
            const x = px + k * (cw + gap);
            const wd = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(
              new Date(`${d.date}T12:00:00Z`)
            );
            const g = c.add({
              k: "group",
              x,
              y: cy,
              w: cw,
              h: ch,
              st: { clip: false },
              kids: [
                {
                  k: "rect",
                  x: 0,
                  y: 0,
                  w: cw,
                  h: ch,
                  st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 12 }
                },
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.07,
                  w: 0,
                  st: {
                    text: k === 0 ? "Hoy" : wd,
                    fs: R(cw * 0.15),
                    fw: 800,
                    lh: 1.1,
                    color: pal.a,
                    ha: "center",
                    upper: true
                  }
                },
                c.icon(d.icon, cw * 0.32, ch * 0.2, cw * 0.36, cw * 0.36, "#ffffff"),
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.55,
                  w: 0,
                  st: { text: `${nf(d.max)}°`, fs: R(cw * 0.2), fw: 900, lh: 1, color: pal.bad, ha: "center" }
                },
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.79,
                  w: 0,
                  st: { text: `${nf(d.min)}°`, fs: R(cw * 0.15), fw: 700, lh: 1, color: pal.dim, ha: "center" }
                }
              ]
            });
            c.from(
              g,
              { y: 40, opacity: 0 },
              { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease },
              1.1 + k * 0.15
            );
          });
          const rain = Math.max(...days.map((d) => d.rain));
          const src = c.add({
            k: "text",
            x: px,
            y: cy + ch + H * 0.02,
            w: W * 0.88,
            st: {
              text: `Datos: ${m.source}${rain > 0 ? ` · lluvia prevista hasta ${nf(rain, 1)} mm` : ""}`,
              fs: c.fs(0.036),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              tw: W * 0.88
            }
          });
          c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        } else if (m.kind === "air" && m.air) {
          const a = m.air;
          // colores del índice europeo (EAQI): bueno → extremadamente malo
          const tones: Record<string, string> = {
            good: "#34d399",
            fair: "#a3e635",
            moderate: "#fbbf24",
            poor: "#fb923c",
            verypoor: "#fb7185",
            extreme: "#c084fc"
          };
          const col = tones[a.level.key] ?? pal.a;
          const num: N = {
            k: "counter",
            x: px,
            y: top,
            w: 0,
            h: big,
            st: {
              fs: big * 1.2,
              fw: 900,
              lh: 1,
              ls: -0.03,
              color: "#ffffff",
              dec: 0,
              dsep,
              gsep,
              ha: "left",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(col, "99") }
            }
          };
          c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
          anim(num, { val: 0 }, { val: a.aqi, duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
          c.add(num);
          const lv = c.add({
            k: "text",
            x: px,
            y: top + big * 1.3,
            w: W * 0.88,
            st: {
              text: `Calidad ${a.level.label.toLowerCase()}`,
              fs: c.fs(0.075),
              fw: 900,
              lh: 1.1,
              color: col,
              tw: W * 0.88
            }
          });
          c.from(lv, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.9);
          // escala de seis tramos con el marcador en el valor actual (0 – 120)
          const barY = top + big * 1.3 + c.fs(0.12);
          const barW = W * 0.88;
          const seg = barW / 6;
          Object.values(tones).forEach((tone, k) => {
            const r = c.add({
              k: "rect",
              x: px + k * seg,
              y: barY,
              w: seg - 4,
              h: c.fs(0.035),
              st: { fill: tone, rad: 4, op: 0.9 }
            });
            c.from(r, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.4), ease: "power2.out" }, 1.0 + k * 0.08);
          });
          const pos = Math.min(1, a.aqi / 120) * barW;
          const mk = c.add({
            k: "rect",
            x: px + pos - c.fs(0.02),
            y: barY - c.fs(0.02),
            w: c.fs(0.04),
            h: c.fs(0.075),
            st: { fill: "#ffffff", bw: 3, bc: "#000000", radp: 30 }
          });
          c.from(mk, { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.6);
          const chips = [
            a.pm25 !== undefined ? `PM2,5: ${nf(a.pm25, 1)} µg/m³` : "",
            a.pm10 !== undefined ? `PM10: ${nf(a.pm10, 1)} µg/m³` : ""
          ]
            .filter(Boolean)
            .join("   ·   ");
          const pm = c.add({
            k: "text",
            x: px,
            y: barY + c.fs(0.11),
            w: W * 0.88,
            st: { text: chips, fs: c.fs(0.05), fw: 700, lh: 1.2, color: "#ffffff", tw: W * 0.88 }
          });
          c.from(pm, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 1.8);
          const src = c.add({
            k: "text",
            x: px,
            y: barY + c.fs(0.19),
            w: W * 0.88,
            st: {
              text: `Datos: ${m.source} · índice europeo de calidad del aire (EAQI) · ${m.time.replace("T", " ")}`,
              fs: c.fs(0.036),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              tw: W * 0.88
            }
          });
          c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        }
        return;
      }
  }
};
