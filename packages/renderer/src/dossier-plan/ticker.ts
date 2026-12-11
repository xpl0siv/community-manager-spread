/** Escenas de cotización, velas y zoom. */
import type { N } from "../native.js";
import { conceptScene } from "../concepts.js";
import type { DossierSceneOpts, DossierTickerIn, Scene } from "./types.js";
import { sceneGroup, spanLabel } from "./layout.js";
import { R, SERIES_COLORS, cur, enter, numFmt, pulse, sgn, text, tw } from "./kit.js";
import { MES, mdate, spokenDates } from "./dates.js";

/** Gráfico de línea de un valor, con marcas verticales en los hechos y el cambio desde el primero. */
export function tickerScene(t: DossierTickerIn, idx: number, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  // con la paleta Pantone, el primer valor va en su color secundario (Aqua Splash): la misma serie que se dibujó en la portada
  const color = idx === 0 && pal.name === "pantone" ? pal.b : SERIES_COLORS[idx % SERIES_COLORS.length]!;
  const title = text(
    W / 2,
    H * 0.135,
    `${t.name}${t.ticker && t.ticker !== t.name ? ` (${t.ticker})` : ""}${t.proxy ? ` · ${t.proxy}` : ""}`,
    46,
    800,
    "#ffffff",
    {
      tw: W - 120
    }
  );
  enter(title, a + 0.1);
  g.kids!.push(title);
  // área del gráfico
  const ax = 50,
    aw = W - 100,
    ay = H * 0.2,
    ah = H * 0.31;
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const n = t.points.length;
  const lo = Math.min(...t.points),
    hi = Math.max(...t.points),
    span = hi - lo || 1;
  // franja libre arriba para las etiquetas de los hechos (una fila de 42 px por hecho), así no pisan la serie
  const nEv = t.events.filter((e) => t.dates.includes(e.date)).length;
  const padTop = nEv ? R(((44 + (Math.min(nEv, 4) + 1) * 42) * VH) / ah) : pad;
  const X = (k: number) => R((k / (n - 1)) * VW);
  const Y = (v: number) => R(padTop + (1 - (v - lo) / span) * (VH - padTop - pad));
  const svg = (inner: string, defs = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
  const grid = [0, 1, 2, 3]
    .map((k) => {
      const yy = R(padTop + (k * (VH - padTop - pad)) / 3);
      return `<line x1="0" y1="${yy}" x2="${VW}" y2="${yy}" stroke="#ffffff" stroke-opacity=".09" stroke-width="2" stroke-dasharray="8 10"/>`;
    })
    .join("");
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const gridN: N = { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(grid) } };
  const pts = t.points.map((v, k) => `${X(k)},${Y(v)}`).join(" ");
  const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  const draw = 1.6; // s que tarda en dibujarse
  const clipG = (inner: string, d?: string): N => ({
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: ah,
    st: { clip: true },
    kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: svg(inner, d) } }]
  });
  const area = clipG(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs);
  tw(area, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  const line = clipG(
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
  tw(line, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  g.kids!.push(frame, gridN, area, line);
  // ejes: precio mínimo/máximo a la derecha y fechas extremas debajo
  const axis = (s: string, x: number, y: number, ha: "left" | "right" | "center") =>
    text(x, y, s, 24, 600, pal.dim, { ha });
  const hiY = nEv ? ay + (padTop / VH) * ah - 36 : ay - 12;
  g.kids!.push(
    axis(`${numFmt(hi, hi >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, hiY, "right"),
    axis(`${numFmt(lo, lo >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, ay + ah - 30, "right")
  );
  g.kids!.push(
    axis(mdate(t.dates[0]!), ax, ay + ah + 32, "left"),
    axis(mdate(t.dates[n - 1]!), ax + aw, ay + ah + 32, "right")
  );
  // marcas de los hechos: línea vertical discontinua, punto y etiqueta (aparecen cuando la línea llega)
  const evDots = t.events
    .map((e) => t.dates.indexOf(e.date))
    .filter((i) => i >= 0)
    .map((i) => ({ x: ax + (X(i) / VW) * aw, y: ay + (Y(t.points[i]!) / VH) * ah }));
  // la etiqueta del máximo del eje (arriba a la derecha) también es un obstáculo para las etiquetas
  const evPlaced: { x0: number; x1: number; y: number }[] = [{ x0: ax + aw - 190, x1: ax + aw, y: hiY }];
  /** Fila de la etiqueta de un hecho: la primera que no pisa otra etiqueta ni un punto y queda por encima de la serie en
   *  su ancho; si ninguna queda libre de la serie, la primera sin choques. */
  const evRow = (cx: number, label: string): { x: number; y: number } => {
    const half = (label.length * 28 * 0.56) / 2 + 8;
    const x = Math.min(Math.max(cx, ax + half), ax + aw - half);
    const lineTop = (x0: number, x1: number) => {
      let m = Infinity;
      for (let j = 0; j < n; j++) {
        const xj = ax + (X(j) / VW) * aw;
        if (xj >= x0 && xj <= x1) m = Math.min(m, ay + (Y(t.points[j]!) / VH) * ah);
      }
      return m;
    };
    const free = (y: number) =>
      !evPlaced.some((q) => q.x0 < x + half && q.x1 > x - half && Math.abs(q.y - y) < 40) &&
      !evDots.some((d) => d.x > x - half - 14 && d.x < x + half + 14 && d.y > y - 14 && d.y < y + 44);
    const rows = Array.from({ length: 6 }, (_, r) => ay + 18 + r * 42);
    const y =
      rows.find((y) => free(y) && y + 40 < lineTop(x - half, x + half)) ??
      rows.find(free) ??
      rows[evPlaced.length % 3]!;
    evPlaced.push({ x0: x - half, x1: x + half, y });
    return { x, y };
  };
  t.events.forEach((e, k) => {
    const i = t.dates.indexOf(e.date);
    if (i < 0) return;
    const px = ax + (X(i) / VW) * aw,
      py = ay + (Y(t.points[i]!) / VH) * ah;
    const at = a + 0.4 + (i / (n - 1)) * draw;
    const col = e.dayMovePct >= 0 ? pal.good : pal.bad;
    const v: N = { k: "rect", x: px - 1.5, y: ay, w: 3, h: py - ay, st: { fill: "rgba(255,255,255,.28)" } };
    const dot: N = {
      k: "rect",
      x: px - 11,
      y: py - 11,
      w: 22,
      h: 22,
      st: { fill: col, bw: 4, bc: "#ffffff", radp: 50 }
    };
    const pos = evRow(px, e.label);
    const lab = text(pos.x, pos.y, e.label, 28, 800, col, {
      tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.85)" }
    });
    for (const nn of [v, dot, lab]) tw(nn, "op", 0, 1, at, 0.3);
    tw(dot, "s", 0.3, 1, at, 0.4, "back.out(2.5)");
    pulse(dot, at + 0.5 + k * 0.15, b - 0.3, 1.45, 1.0);
    g.kids!.push(v, dot, lab);
  });
  // fechas que la voz va nombrando: su punto, una guía y la etiqueta con el valor de la serie aparecen JUSTO cuando se dicen, para seguir el tramo
  {
    const evIdx = new Set(t.events.map((e) => t.dates.indexOf(e.date)));
    const said = spokenDates(
      t,
      (o.phrases ?? []).filter((p) => p.start < b - 0.3 && p.end > a)
    ).filter((x) => x.at < b - 0.4);
    const placed: { x: number; y: number }[] = evPlaced.map((q) => ({ x: (q.x0 + q.x1) / 2, y: q.y }));
    said.slice(0, 8).forEach(({ i, at: when }) => {
      const px = ax + (X(i) / VW) * aw,
        py = ay + (Y(t.points[i]!) / VH) * ah;
      const at = Math.max(when, a + 0.4 + (i / (n - 1)) * draw + 0.1); // nunca antes de que la línea llegue a ese punto
      if (evIdx.has(i)) {
        // ya marcado como hecho: solo un golpe de énfasis cuando se nombra
        const ring: N = {
          k: "rect",
          x: px - 20,
          y: py - 20,
          w: 40,
          h: 40,
          st: { fill: "rgba(0,0,0,0)", bw: 4, bc: pal.a, radp: 50 }
        };
        tw(ring, "op", 0, 1, at, 0.2);
        tw(ring, "s", 0.4, 1.6, at, 0.6, "power2.out");
        tw(ring, "op", 1, 0, at + 0.6, 0.4);
        g.kids!.push(ring);
        return;
      }
      const guide: N = { k: "rect", x: px - 1.5, y: py, w: 3, h: ay + ah - py, st: { fill: "rgba(255,255,255,.22)" } };
      const dot: N = {
        k: "rect",
        x: px - 10,
        y: py - 10,
        w: 20,
        h: 20,
        st: { fill: pal.a, bw: 4, bc: "#ffffff", radp: 50 }
      };
      // etiqueta encima del punto (debajo si no cabe), sin pisar a las anteriores
      let lx = Math.min(Math.max(px, ax + 130), ax + aw - 130),
        ly = py - 58 < ay + 6 ? py + 26 : py - 58;
      while (placed.some((q) => Math.abs(q.x - lx) < 230 && Math.abs(q.y - ly) < 40)) ly += ly > py ? 40 : -40;
      placed.push({ x: lx, y: ly });
      const lab = text(
        lx,
        ly,
        `${MES[Number(t.dates[i]!.slice(5, 7)) - 1]} ${t.dates[i]!.slice(0, 4)} · ${numFmt(t.points[i]!, t.points[i]! >= 100 ? 0 : 2)} ${cur(t.currency)}`,
        28,
        800,
        pal.a,
        {
          tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.9)" }
        }
      );
      for (const nn of [guide, dot, lab]) tw(nn, "op", 0, 1, at, 0.25);
      tw(dot, "s", 0.2, 1, at, 0.45, "back.out(3)");
      tw(lab, "y", 16, 0, at, 0.35, "power2.out"); // desplazamiento relativo (sube 16 px hasta su sitio)
      pulse(dot, at + 0.5, Math.min(b - 0.3, at + 3.5), 1.4, 0.9);
      g.kids!.push(guide, dot, lab);
    });
  }
  // punto vivo en el último precio: la serie sigue «en directo» hasta el final de la escena
  {
    const lx = ax + aw,
      ly = ay + (Y(t.points[n - 1]!) / VH) * ah;
    const live: N = {
      k: "rect",
      x: lx - 13,
      y: ly - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(live, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(live, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(live);
  }
  // precio actual y cambio: desde el máximo de la serie mostrada si cae ≥5 % desde él y eso pesa más que el cambio desde el
  // primer punto (lo que se narra en una caída); si no, desde el primer punto
  const peak = Math.max(...t.points),
    fromPeak = (t.last / peak - 1) * 100,
    usePeak = t.basis !== "start" && fromPeak <= -5 && Math.abs(fromPeak) > Math.abs(t.sincePct),
    pct = usePeak ? fromPeak : t.sincePct,
    up = pct >= 0,
    col = up ? pal.good : pal.bad;
  const price = text(
    W * 0.28,
    ay + ah + 100,
    `${numFmt(t.last, t.last >= 100 ? 0 : 2)} ${cur(t.currency)}`,
    76,
    900,
    "#ffffff",
    { tsh: { dx: 0, dy: 0, b: 30, c: `${color}66` } }
  );
  const pl = text(W * 0.28, ay + ah + 192, "precio actual", 26, 600, pal.dim);
  const chg = text(W * 0.72, ay + ah + 100, sgn(pct), 76, 900, col, {
    tsh: { dx: 0, dy: 0, b: 30, c: `${col}66` }
  });
  const cl = text(W * 0.72, ay + ah + 192, usePeak ? "desde el máximo" : "desde el primer hecho", 26, 600, pal.dim);
  for (const nn of [price, pl, chg, cl]) enter(nn, a + 0.4 + draw * 0.6, 0.5, 20);
  g.kids!.push(price, pl, chg, cl);
  return { group: g, start: a, end: b };
}

export const candleScene = (
  o: DossierSceneOpts,
  a: number,
  b: number,
  pat: { kind: string; label: string }
): Scene => ({
  group: conceptScene({ W: o.W, H: o.H, pal: o.pal }, a, b, pat),
  start: a,
  end: b
});

/** Vista ampliada de una serie: las últimas sesiones (40 % de los puntos, mínimo 30), con sus cifras recalculadas sobre ese tramo. */
export function zoomTicker(t: DossierTickerIn): DossierTickerIn | undefined {
  const n = t.points.length;
  // con pocos puntos la ampliación quedaría suave y poco creíble: solo se amplía si el tramo conserva ≥ 30 puntos reales (aspecto de gráfica real, con sus picos)
  if (n < 45) return undefined;
  const k = Math.max(30, Math.ceil(n * 0.4));
  const points = t.points.slice(n - k),
    dates = t.dates.slice(n - k);
  const first = points[0]!,
    peak = Math.max(...points);
  return {
    ...t,
    points,
    dates,
    proxy: spanLabel(dates, k),
    events: t.events.filter((e) => dates.includes(e.date)),
    sincePct: first ? +((t.last / first - 1) * 100).toFixed(2) : t.sincePct,
    fromPeakPct: peak ? +((t.last / peak - 1) * 100).toFixed(2) : t.fromPeakPct
  };
}
