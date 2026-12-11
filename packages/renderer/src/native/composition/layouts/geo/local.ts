import { SEP } from "../../../domain/format.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { alpha } from "../../paint.js";
import { anim } from "../../../../motion.js";
import type { SceneLayout } from "../context.js";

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
