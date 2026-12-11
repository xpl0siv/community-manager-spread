import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { alpha } from "../../paint.js";
import type { SceneLayout } from "../context.js";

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
