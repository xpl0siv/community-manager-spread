import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «preview». */
export const scenePreview: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, d, c, cx } = x;
  {
 {
        const m = sc.preview;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `LA PREVIA · ${m.league.toUpperCase()}`,
            fs: c.fs(0.056),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.08),
          w: 0,
          st: { text: "Estimación propia · no son cuotas", fs: c.fs(0.036), fw: 700, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.matches.slice(0, 4);
        const y0 = H * 0.17,
          gap = H * 0.014,
          ch = Math.min(H * 0.21, (H * 0.66 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.32,
          nameW = fw * 0.27;
        const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const rowY = ch * 0.07;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: rowY,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: rowY + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: rowY + plate / 2,
                  w: 0,
                  st: {
                    text: initials(team),
                    fs: R(plate * 0.3),
                    fw: 900,
                    lh: 1,
                    color: "#ffffff",
                    ha: "center",
                    va: "middle"
                  }
                }
          ];
          const parts = [
            { p: r.pHome, color: pal.a, label: `${r.pHome} %`, ink: "#ffffff" },
            ...(r.pDraw !== undefined
              ? [{ p: r.pDraw, color: "rgba(255,255,255,.35)", label: `${r.pDraw} %`, ink: pal.dim }]
              : []),
            { p: r.pAway, color: "rgba(255,255,255,.85)", label: `${r.pAway} %`, ink: "#ffffff" }
          ];
          const barY = ch * 0.44,
            barH = ch * 0.14;
          let acc = 0;
          const bar: N[] = [];
          parts.forEach((q) => {
            const w0 = (fw * 0.92 * q.p) / 100;
            bar.push({
              k: "rect",
              x: fw * 0.04 + (fw * 0.92 * acc) / 100,
              y: barY,
              w: Math.max(2, w0 - 2),
              h: barH,
              st: { fill: q.color, radp: 30 }
            });
            if (q.p >= 9)
              bar.push({
                k: "text",
                x: fw * 0.04 + (fw * 0.92 * (acc + q.p / 2)) / 100,
                y: barY + barH + ch * 0.1,
                w: 0,
                st: { text: q.label, fs: c.fs(0.034), fw: 800, lh: 1, color: q.ink, ha: "center", va: "middle" }
              });
            acc += q.p;
          });
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 6 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 6 }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.1),
            {
              k: "text",
              x: fw * 0.1 + plate * 0.62,
              y: rowY + plate / 2,
              w: nameW,
              st: { text: r.home, fs: c.fs(0.03), fw: 700, lh: 1.05, color: "#ffffff", va: "middle", tw: nameW }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: rowY + plate / 2,
              w: 0,
              st: { text: fmt(r.date), fs: c.fs(0.036), fw: 800, lh: 1, color: pal.dim, ha: "center", va: "middle" }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: rowY + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...bar,
            ...(r.xgHome !== undefined
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.9,
                    w: 0,
                    st: {
                      text: `Goles esperados ${String(r.xgHome).replace(".", ",")} - ${String(r.xgAway).replace(".", ",")}`,
                      fs: c.fs(0.026),
                      fw: 600,
                      lh: 1,
                      color: pal.dim,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : [])
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.4
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.86,
          w: fw,
          st: { text: m.method, fs: c.fs(0.03), fw: 500, lh: 1.25, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.9, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};
