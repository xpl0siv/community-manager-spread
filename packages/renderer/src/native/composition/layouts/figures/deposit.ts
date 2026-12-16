import { R, type N } from "../../../domain/plan.js";
import { SEP } from "../../../domain/format.js";
import { anim } from "../../../../motion.js";
import { alpha, mixHex } from "../../paint.js";
import type { SceneCtx, SceneLayout } from "../context.js";
import { fmt, geometry, type Geo } from "./deposit-geo.js";
import type { DepositScene } from "../../../domain/deposit.js";

/**
 * Escena «deposit»: la recreación del depósito a plazo que describe la voz. Una caja fuerte que se abre (la rueda gira), los meses
 * del plazo que se van llenando uno a uno y, en cada mes de cobro, una moneda con lo que se cobra que vuela a la caja mientras el
 * contador de intereses sube a saltos hasta el total. Todas las cifras son las del guion (ver domain/deposit.ts).
 */
export const sceneDeposit: SceneLayout = (x) => {
  const dep = x.sc.deposit;
  if (!dep) return;
  const g = geometry(x, dep);
  header(x, dep, g);
  const safe = vault(x, g);
  const total = interestCounter(x, dep, g);
  monthTrack(x, dep, g, safe, total);
};

/** Rótulo «Depósito a 12 meses» y la línea del capital y el tipo («10.000 € al 3,34 % TAE»). */
function header(x: SceneCtx, dep: DepositScene, g: Geo) {
  const { W, pal, mood, lang, c } = x;
  const chipFs = c.fs(0.05);
  const chip = c.add({
    k: "text",
    x: W / 2,
    y: g.hy,
    w: 0,
    st: {
      text: `Depósito a ${dep.months} meses`.toUpperCase(),
      fs: chipFs,
      fw: 900,
      ls: 0.08,
      lh: 1.21,
      color: pal.a,
      ha: "center"
    }
  });
  c.from(chip, { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
  const rate = `${fmt(lang, dep.rate, dep.rate % 1 ? 2 : 0)} %${dep.rateLabel ? ` ${dep.rateLabel}` : ""}`;
  const line = c.add({
    k: "text",
    x: W / 2,
    y: g.ly,
    w: 0,
    st: {
      text: `${fmt(lang, dep.capital, 0)} ${dep.currency} al ${rate}`.trim(),
      fs: c.fs(0.06),
      fw: 800,
      lh: 1.21,
      color: pal.ink,
      ha: "center"
    }
  });
  c.from(line, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.3);
}

/** La caja fuerte: cuerpo, puerta con rueda que gira al abrir y tirador. Devuelve el cuerpo (para que «trague» cada moneda). */
function vault(x: SceneCtx, g: Geo): N {
  const { pal, mood, c } = x;
  const s = g.side,
    x0 = g.sx - s / 2,
    y0 = g.sy - s / 2;
  const steel = mixHex(pal.bg0, "#ffffff", 0.18);
  const body = c.add({
    k: "rect",
    x: x0,
    y: y0,
    w: s,
    h: s,
    st: {
      fill: steel,
      rad: R(s * 0.12),
      bw: 6,
      bc: alpha(pal.a, "aa"),
      sh: [{ dx: 0, dy: 24, b: 60, c: "rgba(0,0,0,.5)" }]
    }
  });
  c.from(body, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.45), ease: mood.pop }, 0.1);
  const r = s * 0.3;
  const wheel: N = {
    k: "group",
    x: g.sx - r,
    y: g.sy - r,
    w: r * 2,
    h: r * 2,
    ox: 0.5,
    oy: 0.5,
    kids: [
      { k: "rect", x: 0, y: 0, w: r * 2, h: r * 2, st: { fill: "#00000000", bw: 8, bc: pal.a, radp: 50 } },
      { k: "rect", x: r - 5, y: r * 0.2, w: 10, h: r * 1.6, st: { fill: pal.a, radp: 50 } },
      { k: "rect", x: r * 0.2, y: r - 5, w: r * 1.6, h: 10, st: { fill: pal.a, radp: 50 } },
      { k: "rect", x: r * 0.75, y: r * 0.75, w: r * 0.5, h: r * 0.5, st: { fill: pal.a, radp: 50 } }
    ]
  };
  c.add(wheel);
  c.from(wheel, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0.3);
  // la rueda gira al abrir la caja y da un último giro corto al cerrar el plazo
  anim(wheel, { rotation: 0 }, { rotation: 270, duration: c.du(0.9), ease: "power2.inOut" }, c.at(0.35));
  const handle = c.add({
    k: "rect",
    x: x0 + s * 0.84,
    y: g.sy - s * 0.16,
    w: s * 0.06,
    h: s * 0.32,
    st: { fill: alpha(pal.a, "cc"), radp: 50 }
  });
  c.from(handle, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0.35);
  return body;
}

/** «+330 €» bajo la caja: arranca en 0 y sube a saltos (en cada cobro). Devuelve el contador para animarlo desde los cobros. */
function interestCounter(x: SceneCtx, dep: DepositScene, g: Geo): N {
  const { pal, mood, lang, c, W } = x;
  const [dsep, gsep] = SEP[lang] ?? SEP.es!;
  const fs = g.nfs;
  const dec = dep.interest % 1 || (dep.per ?? 0) % 1 ? 2 : 0;
  // «+330,00 €» en un solo contador (prefijo y sufijo dentro): todo el valor se centra junto mientras sube
  const num = c.add({
    k: "counter",
    x: W / 2,
    y: g.ny,
    w: 0,
    h: fs,
    st: {
      fs,
      fw: 900,
      lh: 1,
      color: pal.good,
      dec,
      dsep,
      gsep,
      pre: "+",
      suf: dep.currency ? ` ${dep.currency}` : "",
      ha: "center",
      grow: "center",
      tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.good, "66") }
    }
  });
  c.from(num, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.4);
  anim(num, { val: 0 }, { val: 0, duration: 0 }, 0);
  return num;
}

/** Los meses del plazo: cada celda se llena a su hora; en los meses de cobro sale una moneda que vuela a la caja y suma al contador. */
function monthTrack(x: SceneCtx, dep: DepositScene, g: Geo, safe: N, total: N) {
  const { pal, lang, c } = x;
  const every = dep.months / dep.payments;
  let acc = 0;
  for (let m = 1; m <= dep.months; m++) {
    const cx = g.left + g.cw * (m - 0.5);
    const cell = c.add({
      k: "rect",
      x: cx - g.cell / 2,
      y: g.ty,
      w: g.cell,
      h: g.cell,
      st: { fill: alpha("#ffffff", "14"), bw: 2, bc: alpha("#ffffff", "33"), radp: 22 }
    });
    c.from(cell, { opacity: 0 }, { opacity: 1, duration: c.du(0.2), ease: "none" }, 0.2 + m * 0.02);
    const fill = c.add({ k: "rect", x: cx - g.cell / 2, y: g.ty, w: g.cell, h: g.cell, st: { fill: pal.a, radp: 22 } });
    c.from(
      fill,
      { opacity: 0, scale: 0.4 },
      { opacity: 1, scale: 1, duration: c.du(0.25), ease: "back.out(2)" },
      g.monthAt(m)
    );
    const label = c.add({
      k: "text",
      x: cx,
      y: g.ty + g.cell / 2,
      w: 0,
      st: { text: String(m), fs: R(g.cell * 0.42), fw: 800, lh: 1, color: pal.ink, ha: "center", va: "middle" }
    });
    c.from(label, { opacity: 0 }, { opacity: 1, duration: c.du(0.2), ease: "none" }, 0.2 + m * 0.02);
    const paid = Math.abs(m / every - Math.round(m / every)) < 1e-6;
    if (!paid) continue;
    const next = Math.min(dep.interest, acc + dep.interest / dep.payments);
    payment(x, dep, g, {
      cx,
      at: g.monthAt(m),
      from: acc,
      to: m === dep.months ? dep.interest : next,
      safe,
      total,
      lang
    });
    acc = next;
  }
}

/** Un cobro: la moneda sale de la celda del mes (con lo que se cobra, si el guion lo dice), vuela a la caja y el contador sube. */
function payment(
  x: SceneCtx,
  dep: DepositScene,
  g: Geo,
  p: { cx: number; at: number; from: number; to: number; safe: N; total: N; lang: string }
) {
  const { pal, c } = x;
  const r = g.cell * 0.55;
  const coin: N = {
    k: "group",
    x: p.cx - r,
    y: g.ty - r * 2.4,
    w: r * 2,
    h: r * 2,
    ox: 0.5,
    oy: 0.5,
    kids: [
      {
        k: "rect",
        x: 0,
        y: 0,
        w: r * 2,
        h: r * 2,
        st: { fill: pal.a, bw: 4, bc: mixHex(pal.a, "#000000", 0.35), radp: 50 }
      },
      {
        k: "text",
        x: r,
        y: r,
        w: 0,
        st: { text: dep.currency || "+", fs: R(r), fw: 900, lh: 1, color: "#0b1220", ha: "center", va: "middle" }
      }
    ]
  };
  c.add(coin);
  anim(coin, { opacity: 0 }, { opacity: 0, duration: 0 }, 0);
  anim(
    coin,
    { scale: 0.2, opacity: 0 },
    { scale: 1, opacity: 1, duration: c.du(0.25), ease: "back.out(2.5)" },
    c.at(p.at)
  );
  // vuela a la caja (arriba y al centro) y se hace pequeña al entrar
  const dx = g.sx - p.cx,
    dy = g.sy - (g.ty - r * 1.4);
  anim(coin, { x: 0, y: 0 }, { x: dx, y: dy, duration: c.du(0.55), ease: "power2.in" }, c.at(p.at + 0.3));
  anim(coin, { scale: 1, opacity: 1 }, { scale: 0.3, opacity: 0, duration: c.du(0.2), ease: "none" }, c.at(p.at + 0.7));
  if (dep.per !== undefined) {
    const tag = c.add({
      k: "text",
      x: p.cx,
      y: g.ty - r * 2.4 - Math.max(R(g.cell * 0.5), c.fs(0.04)) * 1.25,
      w: 0,
      st: {
        text: `+${fmt(p.lang, dep.per, dep.per % 1 ? 2 : 0)} ${dep.currency}`.trim(),
        fs: Math.max(R(g.cell * 0.5), c.fs(0.04)),
        fw: 800,
        lh: 1,
        color: pal.good,
        ha: "center"
      }
    });
    c.from(tag, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.25), ease: "none" }, p.at);
    c.to(tag, { opacity: 0, duration: c.du(0.3), ease: "none" }, p.at + 0.9);
  }
  // la caja «traga» la moneda y el contador suma el cobro
  anim(
    p.safe,
    { scale: 1 },
    { scale: 1.06, duration: c.du(0.12), ease: "power1.out", yoyo: true, repeat: 1 },
    c.at(p.at + 0.85)
  );
  anim(p.total, { val: p.from }, { val: p.to, duration: c.du(0.45), ease: "power2.out" }, c.at(p.at + 0.85));
}
