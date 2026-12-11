/** Escenas narrativas: iconos, personas, lugares, titulares, pasos y citas. */
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { anim, pulse } from "../../../motion.js";
import { particles, revealWords } from "../effects.js";
import { iconFacing } from "@cms/icons";
import { alpha, grad, radial } from "../paint.js";
import type { SceneLayout } from "./context.js";

/** Escena «hero». */
export const sceneHero: SceneLayout = (x) => {
  const { pal, mood, clipLayer, H, wide, S, sc, n, t0, c, K, cx } = x;
  {
 {
        const ico = S * 0.5,
          cy = H * (wide ? 0.5 : 0.44);
        if (sc.clip && clipLayer) {
          // clip de vídeo en la zona reservada del vídeo (capa superior: la zona sobresale del escenario), en lugar del icono y los anillos
          const { x, y, w, h } = clipLayer.rect;
          const frame: N = {
            k: "group",
            x,
            y,
            w,
            h,
            vis: [r3(t0), r3(t0 + c.d + 0.1)],
            st: { clip: true, bw: 3, bc: pal.a, rad: 30 },
            kids: [{ k: "gif", x: 0, y: 0, w, h, vis: [r3(t0), r3(t0 + c.d + 0.1)], st: { path: sc.clip.path } }]
          };
          clipLayer.nodes.push(frame);
          anim(
            frame,
            { opacity: 0, scale: 0.94 },
            { opacity: 1, scale: 1, duration: c.du(0.45), ease: mood.ease },
            c.at(0)
          );
          anim(frame, undefined, { opacity: 0, duration: 0.18, ease: "none" }, r3(t0 + c.d - 0.18));
          particles(c, 6, 11 + n);
          return;
        }
        for (const [k, f, dashed] of [
          [0, 1.32, false],
          [1, 1.68, true]
        ] as const) {
          const ring = c.add({
            k: "rect",
            x: cx - (ico * f) / 2,
            y: cy - (ico * f) / 2,
            w: ico * f,
            h: ico * f,
            st: { radp: 50, bw: 2, bc: dashed ? pal.b : pal.a, bdash: dashed ? [6, 6] : undefined }
          });
          c.from(
            ring,
            { scale: 0.6, opacity: 0 },
            { scale: 1, opacity: k ? 0.35 : 0.55, duration: c.du(0.8), ease: mood.ease },
            0.1 + k * 0.15
          );
          c.to(ring, { rotation: k ? -50 : 40, duration: c.d, ease: "none" }, 0);
        }
        particles(c, 8, 11 + n);
        const p = c.plate(cx, cy, ico, c.plateIcon(K));
        c.idle(p, 0.9, 14, 1.1);
        return;
      }
  }
};

/** Escena «travel». */
export const sceneTravel: SceneLayout = (x) => {
  const { pal, mood, W, H, S, c, K, K2, cx } = x;
  {
 {
        const size = S * 0.44,
          road = H * 0.76,
          face = K ? iconFacing(K) : "front";
        const roadN = c.add({
          k: "pattern",
          x: 0,
          y: road,
          w: W,
          h: 10,
          st: { kind: "stripe", color: pal.a, tile: 88, on: 44 }
        });
        c.from(
          roadN,
          { scx: 0, opacity: 0 },
          { scx: face === "front" ? 0 : 264, opacity: 0.55, duration: c.d, ease: "none" },
          0
        );
        if (K && face === "front") {
          const glow = c.add({
            k: "radial",
            x: cx - size * 0.5,
            y: road - size * 0.06,
            w: size,
            h: size * 0.16,
            st: { fill: radial([0, alpha(pal.a, "77")], [0.7, "rgba(0,0,0,0)"]) }
          });
          c.from(glow, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: c.du(0.9), ease: mood.ease }, 0.1);
          const m = c.bare(cx, road + size * 0.04, size, K, "", true);
          c.from(
            m,
            { scale: 0.22, y: -size * 0.1, opacity: 0 },
            { scale: 1, y: 0, opacity: 1, duration: c.du(1.2), ease: mood.ease },
            0.1
          );
          c.idle(m, 1.4, 8, 0.5);
        } else if (K) {
          for (let k = 0; k < 3; k++) {
            const l = c.add({
              k: "rect",
              x: W * 0.05,
              y: road - size * (0.2 + k * 0.22),
              w: size * (0.5 - k * 0.08),
              h: 6,
              st: { fill: grad(90, [0, "rgba(0,0,0,0)"], [1, pal.a]), rad: 3 }
            });
            c.from(
              l,
              { x: -W * 0.1, opacity: 0 },
              { x: W * (0.28 + k * 0.03), opacity: 0.55, duration: c.du(1.4), ease: "power2.out" },
              0.15 + k * 0.1
            );
            c.to(l, { opacity: 0, duration: c.du(0.4) }, 1.7 + k * 0.1);
          }
          const m = c.bare(0, road + size * 0.06, size, K, "", true, face === "left");
          const target = W * (K2 ? 0.46 : 0.54) - size / 2,
            run = Math.min(c.d - 0.5, 3.4);
          anim(m, { x: R(-size * 1.3) }, { x: R(target), duration: r3(run), ease: "power2.out" }, c.at(0.1));
          anim(
            m,
            undefined,
            { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(run / 0.28) - 1) },
            c.at(0.1)
          );
        }
        if (K2) c.plate(W * 0.82, road - size * 0.32, size * 0.6, c.plateIcon(K2), "", 1.0);
        return;
      }
  }
};

/** Escena «duo». */
export const sceneDuo: SceneLayout = (x) => {
  const { pal, W, H, wide, S, c, K, K2 } = x;
  {
 {
        const ico = S * 0.38,
          cy = H * 0.45,
          x0 = W * (wide ? 0.3 : 0.27),
          x1 = W * (wide ? 0.7 : 0.73);
        const link = c.add({
          k: "pattern",
          x: x0 + ico / 2,
          y: cy - 2,
          w: x1 - x0 - ico,
          h: 4,
          ox: 0,
          oy: 0.5,
          st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
        });
        const pulse = c.add({
          k: "rect",
          x: x0 + ico / 2,
          y: cy - S * 0.012,
          w: S * 0.024,
          h: S * 0.024,
          st: { fill: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 18, c: pal.a }] }
        });
        c.from(link, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.7), ease: "power2.inOut" }, 0.6);
        anim(
          pulse,
          { x: 0, opacity: 0 },
          {
            x: R(x1 - x0 - ico),
            opacity: 1,
            duration: c.du(1.2),
            ease: "power1.inOut",
            repeat: Math.max(0, Math.floor(c.d / 1.4) - 1)
          },
          c.at(1.0)
        );
        let p0: N | undefined;
        if (K) p0 = c.plate(x0, cy, ico, c.plateIcon(K), "", 0.1);
        const p1 = c.plate(x1, cy, ico, c.plateIcon(K2 ?? K ?? "star", "cb"), "b", 0.45);
        if (p0) c.idle(p0, 1.2, 10, 1.0);
        c.idle(p1, 1.5, 10, 1.0);
        return;
      }
  }
};

/** Escena «crowd». */
export const sceneCrowd: SceneLayout = (x) => {
  const { mood, W, H, wide, S, c, K } = x;
  {
 {
        const size = S * 0.23,
          rows = wide
            ? [
                { y: H * 0.32, n: 5 },
                { y: H * 0.7, n: 4 }
              ]
            : [
                { y: H * 0.3, n: 4 },
                { y: H * 0.6, n: 3 }
              ];
        let k = 0;
        const nodes: N[] = [];
        for (const row of rows) {
          const gap = W / (row.n + 1);
          for (let m = 0; m < row.n; m++, k++) {
            const b = c.bare(gap * (m + 1), row.y, size, K ?? "user", k % 3 === 1 ? "cb" : k % 3 === 2 ? "cw" : "");
            c.from(
              b,
              { scale: 0, opacity: 0, y: 30 },
              { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: mood.pop },
              0.08 + k * 0.11
            );
            nodes.push(b);
          }
        }
        for (let j = 0; j < k; j += 2) c.idle(nodes[j]!, 1.2 + j * 0.05, 9, 0.9);
        return;
      }
  }
};

/** Escena «person». */
export const scenePerson: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c } = x;
  {
 {
        // ficha de persona pública (Wikidata): sin foto, con su cargo y partido
        const m = sc.person;
        if (!m) return;
        const px = W * 0.06;
        const top = H * 0.06;
        const plate = c.fs(0.22);
        c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon(m.icon ?? "user-circle"), "", 0.1);
        const nameFs = c.fs(m.name.length > 22 ? 0.07 : 0.085);
        const name = c.add({
          k: "text",
          x: px + plate + W * 0.04,
          y: top + plate / 2,
          w: W * 0.88 - plate - W * 0.04,
          st: {
            text: m.name,
            fs: nameFs,
            fw: 900,
            lh: 1.08,
            color: "#ffffff",
            va: "middle",
            tw: W * 0.88 - plate - W * 0.04,
            balance: true,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(name, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        if (m.description) {
          const ds = c.add({
            k: "text",
            x: px,
            y: top + plate + H * 0.03,
            w: W * 0.88,
            st: { text: m.description, fs: c.fs(0.048), fw: 600, lh: 1.2, color: pal.dim, tw: W * 0.88 }
          });
          c.from(ds, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.6);
        }
        const cy = top + plate + H * (m.description ? 0.13 : 0.06);
        if (m.office) {
          const ch = H * 0.31;
          const card = c.add({
            k: "group",
            x: px,
            y: cy,
            w: W * 0.88,
            h: ch,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: W * 0.88,
                h: ch,
                st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 8 }
              },
              { k: "rect", x: 0, y: 0, w: W * 0.012, h: ch, st: { fill: pal.a } },
              {
                k: "text",
                x: W * 0.04,
                y: ch * 0.12,
                w: 0,
                st: {
                  text: m.kicker ?? (m.office.current ? "CARGO ACTUAL" : "ÚLTIMO CARGO"),
                  fs: c.fs(0.038),
                  fw: 800,
                  ls: 0.12,
                  lh: 1,
                  color: pal.a
                }
              },
              {
                k: "text",
                x: W * 0.04,
                y: ch * 0.3,
                w: W * 0.8,
                st: { text: m.office.label, fs: c.fs(0.062), fw: 900, lh: 1.1, color: "#ffffff", tw: W * 0.8 }
              },
              ...(m.office.sinceYear
                ? [
                    {
                      k: "text",
                      x: W * 0.04,
                      y: ch * 0.8,
                      w: 0,
                      st: {
                        text: `${m.sinceLabel ?? "Desde"} ${m.office.sinceYear}`,
                        fs: c.fs(0.044),
                        fw: 700,
                        lh: 1,
                        color: pal.dim
                      }
                    } as N
                  ]
                : [])
            ]
          });
          c.from(card, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.9);
        }
        if (m.party) {
          const pf = c.fs(0.05);
          const pw = R(Math.min(W * 0.88, m.party.length * pf * 0.5 + pf * 1.6));
          const chip = c.add({
            k: "group",
            x: px,
            y: cy + H * 0.34,
            w: pw,
            h: pf * 1.8,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: pw,
                h: pf * 1.8,
                st: { fill: alpha(pal.b, "33"), bw: 3, bc: pal.b, radp: 25 }
              },
              {
                k: "text",
                x: pw / 2,
                y: (pf * 1.8) / 2,
                w: 0,
                st: { text: m.party, fs: pf, fw: 800, lh: 1, color: "#ffffff", ha: "center", va: "middle" }
              }
            ]
          });
          c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.5);
        }
        const src = c.add({
          k: "text",
          x: px,
          y: cy + H * (m.party ? 0.46 : 0.36),
          w: W * 0.88,
          st: {
            text: m.qid ? `Datos: ${m.source} (${m.qid})` : `Datos: ${m.source}`,
            fs: c.fs(0.036),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: W * 0.88
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        return;
      }
  }
};

/** Escena «fact». */
export const sceneFact: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c } = x;
  {
 {
        // dato contrastado: qué es lo que se nombra, con el resumen literal de Wikipedia y su fuente (CC BY-SA)
        const m = sc.fact;
        if (!m) return;
        const px = W * 0.06,
          fw = W * 0.88,
          top = H * 0.06,
          plate = c.fs(0.2);
        c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon("book-open"), "", 0.1);
        const name = c.add({
          k: "text",
          x: px + plate + W * 0.04,
          y: top + plate / 2,
          w: fw - plate - W * 0.04,
          st: {
            text: m.title,
            fs: c.fs(m.title.length > 22 ? 0.065 : 0.08),
            fw: 900,
            lh: 1.08,
            color: "#ffffff",
            va: "middle",
            tw: fw - plate - W * 0.04,
            balance: true,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(name, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        const cy = top + plate + H * 0.035,
          ch = H * 0.3;
        const card = c.add({
          k: "group",
          x: px,
          y: cy,
          w: fw,
          h: ch,
          kids: [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 6 }
            },
            { k: "rect", x: 0, y: 0, w: W * 0.012, h: ch, st: { fill: pal.a } },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.07,
              w: 0,
              st: {
                text: "DATO CONTRASTADO",
                fs: c.fs(0.032),
                fw: 800,
                ls: 0.1,
                lh: 1,
                color: pal.a
              }
            },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.2,
              w: fw - W * 0.08,
              st: { text: m.summary, fs: c.fs(0.04), fw: 600, lh: 1.25, color: "#ffffff", tw: fw - W * 0.08 }
            }
          ]
        });
        c.from(card, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.7);
        const src = c.add({
          k: "text",
          x: px,
          y: cy + ch + H * 0.015,
          w: fw,
          st: {
            text: `Fuente: ${m.source} (CC BY-SA 4.0) · ${m.url.replace(/^https:\/\//, "")}`,
            fs: c.fs(0.03),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};

/** Escena «place». */
export const scenePlace: SceneLayout = (x) => {
  const { pal, W, H, S, d, c, K, K2, cx } = x;
  {
 {
        const cy = H * 0.6,
          pin = S * 0.3;
        const g = c.add({
          k: "pattern",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: {
            kind: "grid",
            color: alpha(pal.a, "30"),
            tile: 72,
            lw: 1,
            bake: true,
            mask: {
              cx: W * 0.5,
              cy: H * 0.58,
              rx: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              ry: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              stop: 0.68
            }
          }
        });
        const rip: N[] = [];
        for (let k = 0; k < 3; k++)
          rip.push(
            c.add({
              k: "rect",
              x: cx - S * 0.25,
              y: cy - S * 0.25,
              w: S * 0.5,
              h: S * 0.5,
              st: { radp: 50, bw: 5, bc: pal.a }
            })
          );
        const m = c.bare(cx, cy, pin, K ?? "pin", "cb", true);
        c.from(g, { opacity: 0 }, { opacity: 0.5, duration: c.du(0.6), ease: "none" }, 0);
        c.from(m, { y: -S * 0.7, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "bounce.out" }, 0.2);
        for (let k = 0; k < 3; k++) {
          const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
          anim(
            rip[k]!,
            { scale: 0.15, opacity: 0.8 },
            { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: rep },
            c.at(1.0 + k * 0.45)
          );
        }
        if (K2 && K2 !== "pin") c.plate(W * 0.82, cy - S * 0.1, S * 0.28, c.plateIcon(K2, "cb"), "b", 0.9);
        return;
      }
  }
};

/** Escena «steps». */
export const sceneSteps: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, S, sc, c } = x;
  {
 {
        const items = (sc.items ?? []).slice(0, 4),
          nn = items.length;
        const psize = S * (wide ? 0.3 : 0.2);
        items.forEach((it, k) => {
          const px_ = wide ? W * ((k + 1) / (nn + 1)) : W * 0.2;
          const py_ = wide ? H * 0.4 : H * (nn > 1 ? 0.15 + (k * 0.7) / (nn - 1) : 0.5);
          if (k < nn - 1) {
            const nx = wide ? W * ((k + 2) / (nn + 1)) : W * 0.2,
              ny = wide ? H * 0.4 : H * (0.15 + ((k + 1) * 0.7) / (nn - 1));
            const ln = c.add(
              wide
                ? {
                    k: "pattern",
                    x: px_ + psize / 2,
                    y: py_ - 2,
                    w: nx - px_ - psize,
                    h: 4,
                    ox: 0,
                    oy: 0.5,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
                  }
                : {
                    k: "pattern",
                    x: px_ - 2,
                    y: py_ + psize / 2,
                    w: 4,
                    h: ny - py_ - psize,
                    ox: 0.5,
                    oy: 0,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14, dir: "v" }
                  }
            );
            c.from(
              ln,
              wide ? { scaleX: 0 } : { scaleY: 0 },
              wide
                ? { scaleX: 1, duration: c.du(0.5), ease: "power2.inOut" }
                : { scaleY: 1, duration: c.du(0.5), ease: "power2.inOut" },
              0.5 + k * 0.45
            );
          }
          const inner = it.icon
            ? c.plateIcon(it.icon, k % 2 ? "cb" : "")
            : (size: number): N[] => [
                {
                  k: "text",
                  x: size / 2,
                  y: size / 2,
                  w: size,
                  st: {
                    text: String(k + 1),
                    fs: R(size * 0.5),
                    fw: 900,
                    lh: 1.21,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
              ];
          c.plate(px_, py_, psize, inner, k % 2 ? "b" : "", 0.1 + k * 0.45);
          const tf = c.fs(wide ? 0.088 : 0.062);
          const t = c.add(
            wide
              ? {
                  k: "text",
                  x: px_,
                  y: py_ + psize / 2 + 14,
                  w: W / (nn + 1),
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "center",
                    ha: "center",
                    tw: W / (nn + 1),
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
              : {
                  k: "text",
                  x: W * 0.2 + psize / 2 + 28,
                  y: py_ - c.fs(0.04),
                  w: W * 0.7 - psize,
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "left",
                    tw: W * 0.7 - psize,
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
          );
          c.from(
            t,
            { y: 24, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.35 + k * 0.45
          );
        });
        return;
      }
  }
};

/** Escena «quote». */
export const sceneQuote: SceneLayout = (x) => {
  const { pal, mood, W, H, wide, sc, c } = x;
  {
 {
        const t = sc.text ?? "",
          len = t.length;
        const f = len <= 60 ? 0.078 : len <= 110 ? 0.064 : 0.052,
          fsz = c.fs(wide ? f * 1.3 : f);
        const qm = c.add({
          k: "text",
          x: W * 0.06,
          y: H * 0.04,
          w: 0,
          st: { text: "“", fs: c.fs(wide ? 0.4 : 0.3), fw: 900, lh: 0.8, color: pal.a }
        });
        c.from(qm, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 0.9, duration: c.du(0.6), ease: mood.pop }, 0.05);
        revealWords(
          c,
          t,
          {
            x: W * 0.07,
            y: H * (wide ? 0.2 : 0.24),
            width: W * 0.86,
            fs: fsz,
            fw: 700,
            lh: 1.2,
            color: "#ffffff",
            tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.6)" }
          },
          0.3,
          0.05
        );
        if (sc.by) {
          const by = c.add({
            k: "text",
            x: W * 0.07,
            y: H * 0.94,
            w: 0,
            st: { text: `— ${sc.by}`, fs: c.fs(wide ? 0.07 : 0.05), fw: 700, lh: 1.21, color: pal.a, va: "bottom" }
          });
          c.from(
            by,
            { x: -30, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease },
            0.3 + Math.min(t.split(/\s+/).length, 20) * 0.05 + 0.2
          );
        }
        return;
      }
  }
};

/** Escena «headline». */
export const sceneHeadline: SceneLayout = (x) => {
  const { pal, W, H, wide, sc, c } = x;
  {
 {
        const t = sc.text ?? "",
          len = t.length,
          f = len <= 14 ? 0.2 : len <= 28 ? 0.14 : 0.1;
        const ws = t.split(/\s+/).filter(Boolean),
          accent = ws.reduce((best, w, k) => (w.length >= (ws[best]?.length ?? 0) ? k : best), 0);
        revealWords(
          c,
          t,
          {
            x: W * 0.06,
            y: H * (wide ? 0.12 : 0.2),
            width: W * 0.88,
            fs: c.fs(wide ? f * 0.85 : f),
            fw: 900,
            lh: 1.02,
            ls: -0.02,
            upper: true,
            color: "#ffffff",
            accentIdx: accent,
            accent: pal.a,
            tsh: { dx: 0, dy: 4, b: 24, c: "rgba(0,0,0,.5)" }
          },
          0.15,
          0.14,
          { rotate: true }
        );
        const u = c.add({
          k: "rect",
          x: W * 0.06,
          y: H * 0.82 - 10,
          w: W * 0.3,
          h: 10,
          ox: 0,
          oy: 0.5,
          st: { fill: grad(90, [0, pal.a], [1, pal.b]), rad: 5 }
        });
        c.from(u, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.8), ease: "power3.out" }, 0.5 + ws.length * 0.14);
        return;
      }
  }
};

/** Escena «orbit». */
export const sceneOrbit: SceneLayout = (x) => {
  const { pal, mood, H, wide, S, sc, c, K, cx } = x;
  {
 {
        const cy = H * 0.47,
          Rr = wide ? H * 0.36 : S * 0.34,
          sat = sc.icons.slice(1, 5),
          center = S * (wide ? 0.34 : 0.3),
          ps = S * (wide ? 0.22 : 0.19);
        const orb: N = {
          k: "group",
          x: cx - Rr,
          y: cy - Rr,
          w: Rr * 2,
          h: Rr * 2,
          kids: [{ k: "rect", x: 0, y: 0, w: Rr * 2, h: Rr * 2, st: { radp: 50, bw: 2, bc: pal.b, bdash: [6, 6] } }]
        };
        sat.forEach((key, k) => {
          const ang = (k / sat.length) * Math.PI * 2 - Math.PI / 2,
            x = Rr + Math.cos(ang) * Rr,
            y = Rr + Math.sin(ang) * Rr;
          const border = alpha(pal.b, "66");
          const s: N = {
            k: "rect",
            x: x - ps / 2,
            y: y - ps / 2,
            w: ps,
            h: ps,
            st: {
              fill: grad(150, [0, "rgba(255,255,255,.17)"], [1, "rgba(255,255,255,.05)"]),
              radp: 30,
              bw: 2,
              bc: border,
              sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }],
              hl: "rgba(255,255,255,.3)",
              clip: true
            },
            kids: c.plateIcon(key, k % 2 ? "cb" : "")(ps)
          };
          c.from(
            s,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop },
            0.5 + k * 0.15
          );
          c.to(s, { rotation: -60, duration: c.d, ease: "none" }, 0);
          orb.kids!.push(s);
        });
        c.add(orb);
        c.from(orb, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.7), ease: mood.ease }, 0.2);
        c.to(orb, { rotation: 60, duration: c.d, ease: "none" }, 0);
        c.plate(cx, cy, center, c.plateIcon(K), "", 0.05);
        return;
      }
  }
};

/** Escena «alert». */
export const sceneAlert: SceneLayout = (x) => {
  const { pal, mood, W, H, S, sc, d, c, K, cx } = x;
  {
 {
        const cy = H * (sc.text ? 0.38 : 0.46),
          size = S * 0.38;
        for (let k = 0; k < 3; k++) {
          const rp = c.add({
            k: "rect",
            x: cx - size * 0.9,
            y: cy - size * 0.9,
            w: size * 1.8,
            h: size * 1.8,
            st: { radp: 50, bw: 5, bc: pal.bad }
          });
          const rep = Math.max(0, Math.floor((d - 0.3 - k * 0.35) / 1.1) - 1);
          anim(
            rp,
            { scale: 0.4, opacity: 0.8 },
            { scale: 1.2, opacity: 0, duration: 1.1, ease: "power1.out", repeat: rep },
            c.at(0.2 + k * 0.35)
          );
        }
        const p = c.plate(cx, cy, size, c.plateIcon(K ?? "siren", "cbad"), "bad", 0.05);
        anim(
          p,
          undefined,
          {
            scale: 1.06,
            duration: 0.3,
            ease: "sine.inOut",
            yoyo: true,
            repeat: Math.max(1, Math.floor((d - 0.8) / 0.3) - 1)
          },
          c.at(0.7)
        );
        if (sc.text) {
          const bf = c.fs(0.062);
          const bn = c.add({
            k: "label",
            x: W * 0.06,
            y: H * 0.92,
            w: W * 0.88,
            st: {
              text: sc.text,
              fs: bf,
              fw: 800,
              ls: 0.04,
              color: "#ffffff",
              upper: true,
              py: 18,
              px: 28,
              rad: 18,
              fill: grad(135, [0, alpha(pal.bad, "ee")], [1, alpha(pal.bad, "b0")]),
              va: "bottom",
              fixedw: W * 0.88,
              align: "center",
              sh: [{ dx: 0, dy: 20, b: 50, c: "rgba(0,0,0,.4)" }]
            }
          });
          c.from(bn, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
        }
        return;
      }
  }
};
