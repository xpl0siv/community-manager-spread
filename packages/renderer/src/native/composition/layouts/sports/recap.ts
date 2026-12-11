import { alpha } from "../../paint.js";
import { R } from "../../../domain/plan.js";
import type { N } from "../../../domain/plan.js";
import { initials } from "../../../domain/format.js";
import type { SceneLayout } from "../context.js";

/** Escena «recap». */
export const sceneRecap: SceneLayout = (x) => {
  const { pal, mood, W, H, sc, c, cx } = x;
  {
 {
        const m = sc.recap;
        if (!m) return;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `EL RESUMEN · ${m.league.toUpperCase()}`,
            fs: c.fs(m.league.length > 14 ? 0.046 : 0.056),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const list = m.matches.slice(0, 3);
        const y0 = H * 0.13,
          gap = H * 0.016,
          ch = Math.min(H * 0.25, (H * 0.72 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.27,
          nameW = fw * 0.25,
          lineH = Math.min(c.fs(0.03) * 1.32, (ch * 0.58) / 4);
        const suffix = (e: { kind: string }) => (e.kind === "pen" ? " (p.)" : e.kind === "own" ? " (p.p.)" : "");
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const hw = r.homeScore > r.awayScore,
            aw = r.awayScore > r.homeScore;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: ch * 0.06,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: ch * 0.06 + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: ch * 0.06 + plate / 2,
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
          const col = (side: "home" | "away"): N[] => {
            const all = r.events.filter((e) => e.team === side);
            const shown = all.length > 4 ? all.slice(0, 3) : all;
            const lines = shown.map((e) => ({
              text: side === "home" ? `${e.minute} ${e.who}${suffix(e)}` : `${e.who}${suffix(e)} ${e.minute}`,
              color: e.kind === "red" ? "#ff6b6b" : e.kind === "own" ? pal.dim : "#ffffff",
              w: e.kind === "red" ? 800 : 600
            }));
            if (all.length > 4) lines.push({ text: `+${all.length - 3} más`, color: pal.dim, w: 600 });
            return lines.map((l, j) => ({
              k: "text",
              x: side === "home" ? fw * 0.04 : fw * 0.96 - fw * 0.44,
              y: ch * 0.4 + j * lineH,
              w: fw * 0.44,
              st: {
                text: l.text,
                fs: c.fs(0.03),
                fw: l.w,
                lh: 1,
                color: l.color,
                align: side === "home" ? "left" : "right",
                tw: fw * 0.44
              }
            }));
          };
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
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.home,
                fs: c.fs(0.03),
                fw: hw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: nameW
              }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: ch * 0.06 + plate / 2,
              w: 0,
              st: {
                text: `${r.homeScore} - ${r.awayScore}`,
                fs: c.fs(r.homeScore >= 100 || r.awayScore >= 100 ? 0.046 : 0.062),
                fw: 900,
                lh: 1,
                color: r.main ? pal.a : "#ffffff",
                ha: "center",
                va: "middle"
              }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: aw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...(r.leaders
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.62,
                    w: 0,
                    st: {
                      text: `Máximo anotador: ${r.leaders}`,
                      fs: c.fs(0.036),
                      fw: 700,
                      lh: 1.1,
                      color: pal.a,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : []),
            ...col("home"),
            ...col("away")
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.45
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        return;
      }
  }
};
