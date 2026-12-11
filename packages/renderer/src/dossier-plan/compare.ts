/** Comparación de valores y eventos. */
import type { N } from "../native.js";
import type { DossierIn, DossierSceneOpts, Scene } from "./types.js";
import { sceneGroup } from "./layout.js";
import { R, SERIES_COLORS, enter, pulse, sgn, text, tw } from "./kit.js";
import { dmy, mdate } from "./dates.js";

/** Comparación base 100: todos los valores parten de 100 en la misma fecha y se ve quién va mejor. */
export function compareScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  const days = [...new Set(ts.flatMap((t) => t.dates))].filter((x) => x >= start && x <= end).sort();
  // valor de cada ticker en cada día común (se arrastra el último conocido) y base 100 en el primer día
  const lines = ts.map((t) => {
    let j = 0;
    const raw = days.map((day) => {
      while (j + 1 < t.dates.length && t.dates[j + 1]! <= day) j++;
      return t.points[j]!;
    });
    return raw.map((v) => (v / raw[0]!) * 100);
  });
  const title = text(W / 2, H * 0.12, "COMPARATIVA", 40, 800, pal.a, { ls: 0.14 });
  const sub = text(W / 2, H * 0.12 + 62, `Base 100 · desde ${mdate(start)}`, 30, 600, "#ffffff");
  enter(title, a + 0.1);
  enter(sub, a + 0.25);
  g.kids!.push(title, sub);
  const ax = 50,
    aw = W - 100,
    ay = H * 0.24,
    // la leyenda (una fila por valor) debe acabar antes de la zona de subtítulos (≤0.66H)
    ah = Math.min(H * 0.3, H * 0.66 - H * 0.24 - 60 - ts.length * 84);
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const all = lines.flat();
  const lo = Math.min(...all, 100),
    hi = Math.max(...all, 100),
    span = hi - lo || 1;
  const X = (k: number) => R((k / Math.max(1, days.length - 1)) * VW);
  const Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
  const svg = (inner: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${inner}</svg>`;
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const base100 = `<line x1="0" y1="${Y(100)}" x2="${VW}" y2="${Y(100)}" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" stroke-dasharray="10 10"/>`;
  g.kids!.push(frame, { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(base100) } });
  const draw = 1.8;
  ts.forEach((t, k) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const pts = lines[k]!.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    const ln: N = {
      k: "group",
      x: ax,
      y: ay,
      w: aw,
      h: ah,
      st: { clip: true },
      kids: [
        {
          k: "svg",
          x: 0,
          y: 0,
          w: aw,
          h: ah,
          st: {
            svg: svg(
              `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
            )
          }
        }
      ]
    };
    tw(ln, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
    g.kids!.push(ln);
    // punto vivo al final de la línea
    const last = lines[k]![lines[k]!.length - 1]!;
    const dot: N = {
      k: "rect",
      x: ax + aw - 13,
      y: ay + (Y(last) / VH) * ah - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(dot, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(dot, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(dot);
  });
  // leyenda ordenada de mejor a peor, con el cambio de cada uno
  const order = ts.map((t, k) => ({ t, k, pct: lines[k]![lines[k]!.length - 1]! - 100 })).sort((x, y) => y.pct - x.pct);
  order.forEach(({ t, k, pct }, row) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const y = ay + ah + 60 + row * 84;
    const chip: N = { k: "rect", x: 90, y: y + 12, w: 26, h: 26, st: { fill: color, radp: 50 } };
    const name = text(140, y, t.name.length > 16 ? t.ticker : t.name, 44, 800, "#ffffff", { ha: "left", tw: 520 });
    const val = text(W - 90, y, sgn(pct, 1), 52, 900, pct >= 0 ? pal.good : pal.bad, { ha: "right", tw: 360 });
    for (const nn of [chip, name, val]) enter(nn, a + 0.5 + draw * 0.55 + row * 0.3, 0.45, 24);
    g.kids!.push(chip, name, val);
  });
  return { group: g, start: a, end: b };
}

/** Reacción del mercado en cada hecho con fecha: una tarjeta por hecho con la cifra de la sesión (grande) y a 5 y 21 sesiones. */
export function eventsScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const cmp = d.comparison!;
  const g = sceneGroup(W, H, a, b);
  const k0 = text(W / 2, H * 0.12, "ASÍ REACCIONÓ", 38, 800, pal.a, { ls: 0.14 });
  const t0 = text(W / 2, H * 0.12 + 58, cmp.name.toUpperCase(), 78, 900, "#ffffff", { tw: W - 120 });
  enter(k0, a + 0.1);
  enter(t0, a + 0.25);
  g.kids!.push(k0, t0);
  const rows = cmp.rows.slice(0, 4);
  const top = H * 0.27;
  const rh = Math.min(330, (H * 0.58) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = top + k * (rh + 22);
    const col = r.dayPct >= 0 ? pal.good : pal.bad;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 22, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 12, h: rh, st: { fill: col } });
    card.kids!.push(text(48, 28, r.label, 40, 800, "#ffffff", { ha: "left", tw: W - 260 }));
    card.kids!.push(
      text(48, 28 + 52, `sesión del ${dmy(r.sessionDate)}`, 28, 600, pal.dim, { ha: "left", tw: W - 260 })
    );
    const big = text((W - 120) / 2, rh * 0.3, sgn(r.dayPct, 1), rh > 250 ? 128 : 100, 900, col, {
      tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` }
    });
    card.kids!.push(big);
    const extra = [
      r.weekPct === undefined ? "" : `5 sesiones ${sgn(r.weekPct, 1)}`,
      r.monthPct === undefined ? "" : `21 sesiones ${sgn(r.monthPct, 1)}`
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (extra) card.kids!.push(text((W - 120) / 2, rh - 62, extra, 30, 700, pal.dim, { tw: W - 200 }));
    enter(card, a + 0.4 + k * 0.5, 0.5);
    pulse(big, a + 1.2 + k * 0.5, b - 0.3, 1.04, 1.2);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}
