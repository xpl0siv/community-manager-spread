/** Cierre: balance, ranking, veredicto y frase. */
import type { N } from "../native.js";
import type { DossierIn, DossierSceneOpts, Scene } from "./types.js";
import { sceneGroup } from "./layout.js";
import { enter, sgn, text, tw } from "./kit.js";

export function balance(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.16, "EL BALANCE", 40, 800, pal.a, { ls: 0.14 });
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = d.balance.slice(0, 4);
  // las tarjetas acaban por encima de los subtítulos (≈ 66 % de la altura): antes la cuarta quedaba debajo del texto de la voz
  const rh = Math.min(230, (H * 0.44 - (rows.length - 1) * 22) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = H * 0.22 + k * (rh + 22);
    const col = r.tone === "up" ? pal.good : r.tone === "down" ? pal.bad : pal.a;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 20, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 10, h: rh, st: { fill: col } });
    card.kids!.push(text(44, 26, r.label, 38, 800, col, { ha: "left", tw: W - 220 }));
    card.kids!.push(text(44, 82, r.text, 32, 600, "#ffffff", { ha: "left", tw: W - 220, lh: 1.2 }));
    if (r.source) {
      const lines = Math.max(1, Math.ceil(r.text.length / 40));
      card.kids!.push(
        text(44, 82 + lines * 40 + 8, `Fuente: ${r.source}`, 26, 600, pal.dim, { ha: "left", tw: W - 220 })
      );
    }
    enter(card, a + 0.35 + k * 0.45, 0.5);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}

/** Ranking: barras de rentabilidad de todos los instrumentos (ordenados) y, aparte, los tres que más suben y los tres que más caen. */
export function rankingBars(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.12, rk.title, 46, 800, "#ffffff");
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = rk.all.slice(0, 16);
  const top = H * 0.19,
    rh = Math.min(58, (H * 0.46) / Math.max(1, rows.length));
  const max = Math.max(...rows.map((r) => Math.abs(r.pct)), 1);
  const bx = 250,
    bw = W - bx - 210;
  rows.forEach((r, k) => {
    const y = top + k * rh;
    const col = r.pct >= 0 ? pal.good : pal.bad;
    const lab = text(50, y + 6, r.name.length > 14 ? r.ticker : r.name, 28, 700, "#ffffff", { ha: "left" });
    const bar: N = {
      k: "rect",
      x: bx,
      y: y + 8,
      w: Math.max(6, (Math.abs(r.pct) / max) * bw),
      h: rh * 0.5,
      ox: 0,
      oy: 0.5,
      st: { fill: col, rad: 8 }
    };
    tw(bar, "sx", 0, 1, a + 0.4 + k * 0.08, 0.7, "power3.out");
    const val = text(W - 50, y + 6, sgn(r.pct), 28, 800, col, { ha: "right" });
    tw(val, "op", 0, 1, a + 0.5 + k * 0.08, 0.3);
    g.kids!.push(lab, bar, val);
  });
  const note = text(W / 2, top + rows.length * rh + 6, `Variación del precio ${rk.period}`, 24, 600, pal.dim);
  g.kids!.push(note);
  return { group: g, start: a, end: b };
}

export function rankingTop(d: DossierIn, o: DossierSceneOpts, a: number, b: number, kind: "up" | "down"): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const col = kind === "up" ? pal.good : pal.bad;
  const rows = (kind === "up" ? rk.up : rk.down).slice(0, 3);
  const title = text(W / 2, H * 0.17, kind === "up" ? "LOS QUE MÁS SUBEN" : "LOS QUE MÁS CAEN", 40, 800, pal.a, {
    ls: 0.14
  });
  enter(title, a + 0.1);
  g.kids!.push(title);
  rows.forEach((r, k) => {
    const y = H * 0.25 + k * 250;
    const v = text(W / 2, y, sgn(r.pct), 150, 900, col, { tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` } });
    const n = text(W / 2, y + 160, r.name, 34, 700, pal.dim);
    for (const nn of [v, n]) enter(nn, a + 0.35 + k * 0.4, 0.5);
    g.kids!.push(v, n);
  });
  return { group: g, start: a, end: b };
}

export function verdict(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const t = text(W / 2, H * 0.3, "EL VEREDICTO", 104, 900, "#ffffff", { ls: -0.01 });
  enter(t, a + 0.1, 0.5);
  const body = text(W / 2, H * 0.3 + 160, d.verdict.text, 48, 700, "#ffffff", { tw: W - 160, lh: 1.2 });
  enter(body, a + 0.4, 0.5);
  const btn: N = {
    k: "label",
    x: W / 2,
    y: H * 0.3 + 160 + 330,
    w: 0,
    st: {
      text: o.cta ?? "COMENTA",
      fs: 54,
      fw: 900,
      color: "#1a1204",
      py: 24,
      px: 78,
      rad: 52,
      fill: pal.a,
      ha: "center",
      sh: [{ dx: 0, dy: 14, b: 36, c: "rgba(0,0,0,.45)" }]
    }
  };
  tw(btn, "op", 0, 1, a + 0.8, 0.4);
  tw(btn, "s", 0.6, 1, a + 0.8, 0.5, "back.out(2.4)");
  const disc = text(
    W / 2,
    H * 0.3 + 160 + 480,
    `${o.brand ? `¿${o.brand}? · ` : ""}No es asesoramiento financiero`,
    28,
    600,
    pal.dim
  );
  enter(disc, a + 1.1, 0.4, 10);
  g.kids!.push(t, body, btn, disc);
  return { group: g, start: a, end: b };
}

/** Tarjeta de frase clave: la narración literal de ese tramo en grande (el director la usa para romper escenas largas sin inventar contenido). */
export function phraseScene(o: DossierSceneOpts, a: number, b: number, txt: string, idx: number, total: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const kick = text(W / 2, H * 0.2, total > 1 ? `EN CORTO · ${idx}/${total}` : "EN CORTO", 34, 800, pal.a, {
    ls: 0.16
  });
  enter(kick, a + 0.1, 0.4, 12);
  const bar: N = { k: "rect", x: W / 2 - 60, y: H * 0.2 + 70, w: 120, h: 6, ox: 0.5, st: { fill: pal.a, rad: 3 } };
  tw(bar, "sx", 0, 1, a + 0.2, 0.5, "power3.out");
  const fs = txt.length > 110 ? 50 : txt.length > 70 ? 58 : 68;
  const body = text(W / 2, H * 0.3, txt, fs, 800, "#ffffff", { tw: W - 150, lh: 1.18 });
  enter(body, a + 0.35, 0.55);
  g.kids!.push(kick, bar, body);
  return { group: g, start: a, end: b };
}
