import type { N } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «rise» y «fall». */
export const sceneRise: SceneLayout = (x) => {
  const { pal, W, H, S, sc, c, K } = x;
  {
 {
        const up = sc.layout === "rise",
          color = up ? pal.good : pal.bad;
        const ico = S * 0.4,
          ccx = W * 0.27,
          cy = H * 0.46,
          as = Math.min(W * 0.44, H * 0.7),
          ax = W * 0.52,
          ay = cy - as / 2;
        const p = c.plate(ccx, cy, ico, c.plateIcon(K), "", 0.1);
        c.idle(p, 1.2, 12, 1.1);
        const line = up ? "20,250 90,190 140,215 210,120 270,60" : "20,60 90,120 140,95 210,190 270,250";
        const head = up ? "292,30 236,44 284,92" : "292,280 236,266 284,218";
        const sw = (s: string, extra: string) =>
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${extra}${s}</svg>`;
        const grid = [60, 120, 180, 240]
          .map(
            (y) => `<line x1="10" y1="${y}" x2="290" y2="${y}" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>`
          )
          .join("");
        const gradDef = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${up ? 0.45 : 0.05}"/><stop offset="1" stop-color="${color}" stop-opacity="${up ? 0.02 : 0.45}"/></linearGradient></defs>`;
        const base = c.add({ k: "svg", x: ax, y: ay, w: as, h: as, st: { svg: sw(grid, "") } });
        void base;
        const area = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(`<polygon points="${line} ${up ? "270,290 20,290" : "270,10 20,10"}" fill="url(#g)"/>`, gradDef)
          }
        });
        c.from(area, { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "none" }, 0.9);
        const pl = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(
              `<polyline points="${line}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`,
              ""
            ),
            clip: true
          },
          kids: []
        });
        // trazo que se dibuja de izquierda a derecha (equivalente visual del stroke-dashoffset)
        const plWrap: N = { k: "group", x: ax, y: ay, w: as, h: as, st: { clip: true }, kids: [{ ...pl, x: 0, y: 0 }] };
        c.kids.splice(c.kids.indexOf(pl), 1);
        c.add(plWrap);
        c.from(plWrap, { clipR: 100 }, { clipR: 0, duration: c.du(0.9), ease: "power2.inOut" }, 0.45);
        const hd = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          ox: 0.86,
          oy: up ? 0.28 : 0.72,
          st: { svg: sw(`<polygon points="${head}" fill="${color}"/>`, "") }
        });
        c.from(hd, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.3), ease: "back.out(3)" }, 1.25);
        return;
      }
  }
};
