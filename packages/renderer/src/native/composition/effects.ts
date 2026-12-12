/** Efectos: transiciones, partículas, texto revelado, fondos y grano. */
import { R, r3 } from "../domain/plan.js";
import type { N, Rec } from "../domain/plan.js";
import { seeded } from "../../design.js";
import type { Mood, Pal, TransitionName } from "../../design.js";
import { anim } from "../../motion.js";
import type { TransitionFx } from "../../camera.js";
import type { C } from "./canvas.js";
import { SQ2, alpha, circ, grad, mixHex } from "./paint.js";
import { grainFile } from "../../grain.js";

/** Transiciones de entrada/salida de cada escena. */
export function transition(
  n: N,
  t0: number,
  d: number,
  last: boolean,
  tr: TransitionName,
  W: number,
  mood: Mood,
  slow = false
) {
  if (slow) {
    // clase: fundido encadenado lento (entra y sale en ≈ 0,9 s, el tiempo que se solapa con la siguiente escena)
    anim(n, { opacity: 0 }, { opacity: 1, duration: 0.85, ease: "none" }, t0);
    if (!last) anim(n, undefined, { opacity: 0, duration: 0.85, ease: "none" }, r3(t0 + d - 0.9));
    return;
  }
  const dIn = r3(0.45 * mood.speed),
    tOut = r3(t0 + d - 0.3);
  switch (tr) {
    case "push":
      anim(n, { opacity: 0, x: R(W * 0.1) }, { opacity: 1, x: 0, duration: dIn, ease: mood.ease }, t0);
      if (!last) anim(n, undefined, { opacity: 0, x: -R(W * 0.08), duration: 0.3, ease: "power2.in" }, tOut);
      break;
    case "zoom":
      anim(n, { opacity: 0, scale: 1.14 }, { opacity: 1, scale: 1, duration: dIn, ease: mood.ease }, t0);
      if (!last) anim(n, undefined, { opacity: 0, scale: 0.92, duration: 0.3, ease: "power2.in" }, tOut);
      break;
    case "wipe":
      anim(
        n,
        { clipR: 100, opacity: 1 },
        { clipR: 0, opacity: 1, duration: r3(0.5 * mood.speed), ease: "power3.inOut" },
        t0
      );
      if (!last) anim(n, undefined, { opacity: 0, duration: 0.25, ease: "none" }, tOut);
      break;
    default:
      anim(n, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, t0);
      if (!last) anim(n, undefined, { opacity: 0, duration: 0.25, ease: "none" }, tOut);
  }
}

/**
 * Nodo de una transición especial centrada en el instante `b` (cuando entra la escena): la intensidad `val` sube hasta el pico y baja.
 * Es SIEMPRE un efecto de lienzo completo de Rust (nodo `fx`), nunca un rectángulo dibujado: así no aparece ninguna forma geométrica
 * en la zona de escena y la intensidad máxima (topada en Rust) nunca deja un fotograma liso.
 */
export function transitionFx(fx: TransitionFx, b: number, W: number, H: number, mood: Mood): N[] {
  const h = r3(0.3 * mood.speed),
    t0 = r3(Math.max(0, b - h)),
    kind = { "dip-white": "white", "dip-black": "black" }[fx as string] ?? fx;
  const n: N = { k: "fx", x: 0, y: 0, w: W, h: H, vis: [t0, r3(b + h)], st: { kind } };
  anim(n, { val: 0 }, { val: 1, duration: h, ease: "power2.in" }, t0);
  anim(n, undefined, { val: 0, duration: h, ease: "power2.out" }, r3(t0 + h));
  return [n];
}

export function particles(c: C, count: number, seed: number) {
  const rnd = seeded(seed);
  for (let k = 0; k < count; k++) {
    const x = rnd() * c.W,
      y = c.H * (0.15 + rnd() * 0.7),
      s = c.S * (0.012 + rnd() * 0.014);
    const p = c.add({ k: "rect", x, y, w: s, h: s, st: { fill: c.pal.a, radp: 50 } });
    const at = 0.3 + rnd() * 0.8,
      drift = c.S * (0.05 + rnd() * 0.08),
      total = Math.max(1.2, c.d / c.mood.speed - at);
    c.from(p, { y: 0 }, { y: -drift, duration: c.du(total), ease: "sine.out" }, at);
    c.from(p, { opacity: 0 }, { opacity: 0.7, duration: c.du(0.4), ease: "none" }, at);
    c.to(p, { opacity: 0, duration: c.du(0.5) }, Math.max(at + 0.6, c.d / c.mood.speed - 0.8));
  }
}

/** Texto que se revela palabra a palabra (cada palabra sube desde una máscara). Rust coloca las palabras (kind «flow»). */
export function revealWords(
  c: C,
  text: string,
  o: {
    x: number;
    y: number;
    width: number;
    fs: number;
    fw: number;
    lh: number;
    ls?: number;
    upper?: boolean;
    color: string;
    accentIdx?: number;
    accent?: string;
    tsh?: Rec;
  },
  at: number,
  stagger: number,
  opt: { rotate?: boolean } = {}
) {
  const ws = text.split(/\s+/).filter(Boolean);
  const flow: N = {
    k: "flow",
    x: o.x,
    y: o.y,
    w: o.width,
    st: {
      words: ws,
      fs: o.fs,
      fw: o.fw,
      lh: o.lh,
      ls: o.ls ?? 0,
      upper: !!o.upper,
      color: o.color,
      tw: o.width,
      accentIdx: o.accentIdx ?? -1,
      accent: o.accent,
      tsh: o.tsh
    },
    kids: []
  };
  ws.forEach((_, k) => {
    const wn: N = { k: "flowword", st: { i: k } };
    anim(
      wn,
      opt.rotate ? { yPercent: 120, rotation: 4, opacity: 0 } : { yPercent: 115, opacity: 0 },
      { yPercent: 0, rotation: 0, opacity: 1, duration: c.du(opt.rotate ? 0.55 : 0.5), ease: c.mood.ease },
      c.at(at + k * stagger)
    );
    if (!opt.rotate) wn.tw = wn.tw!.filter((t) => t.p !== "rot");
    flow.kids!.push(wn);
  });
  c.add(flow);
}

// ---------------- fondos ----------------
export function backdrop(style: string, pal: Pal, W: number, H: number, total: number): N[] {
  const S = Math.min(W, H);
  // fondo menos oscuro: un toque del color de acento en los dos extremos del degradado
  pal = { ...pal, bg0: mixHex(pal.bg0, pal.a, 0.12), bg1: mixHex(pal.bg1, pal.a, 0.26) };
  const base: N = {
    k: "rect",
    x: 0,
    y: 0,
    w: W,
    h: H,
    st: { fill: grad(165, [0, pal.bg0], [1, pal.bg1]), opaque: true }
  };
  const out: N[] = [base];
  const lin = (n: N, p: string, f: number, t: number, e = "none") =>
    anim(n, { [p]: f }, { [p]: t, duration: total, ease: e }, 0);
  switch (style) {
    case "grid": {
      const tile = R(S * 0.09);
      const g: N = {
        k: "pattern",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          kind: "grid",
          color: alpha(pal.a, "26"),
          tile,
          lw: 2,
          mask: {
            cx: W * 0.5,
            cy: H * 0.55,
            rx: SQ2 * Math.max(W * 0.5, W * 0.5),
            ry: SQ2 * Math.max(H * 0.55, H * 0.45),
            stop: 0.75
          }
        }
      };
      anim(g, { scx: 0, scy: 0 }, { scx: tile * 4, scy: tile * 4, duration: total, ease: "none" }, 0);
      out.push(g, circ(W * 0.5, H, Math.hypot(W * 0.5, H) * 0.55, alpha(pal.b, "55")));
      break;
    }
    case "rays": {
      const big = Math.max(W, H) * 2.4;
      const r: N = {
        k: "wedges",
        x: W / 2 - big / 2,
        y: H * 0.3 - big / 2,
        w: big,
        h: big,
        st: {
          color: alpha(pal.a, "30"),
          from: 0,
          on: 7,
          period: 22,
          r: big / 2,
          mask: { cx: W / 2, cy: H * 0.3, rx: (big / 2) * SQ2 * 0.55, ry: (big / 2) * SQ2 * 0.55, stop: 1 }
        }
      };
      lin(r, "rotation", 0, 60);
      out.push(r, circ(W * 0.5, H * 0.28, Math.hypot(W * 0.5, H * 0.72) * 0.5, alpha(pal.b, "40")));
      break;
    }
    case "dots": {
      const tile = R(S * 0.06);
      const g: N = {
        k: "pattern",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          kind: "dots",
          color: alpha(pal.a, "55"),
          tile,
          r: 3,
          mask: { cx: W * 0.5, cy: H * 0.5, rx: SQ2 * W * 0.5, ry: SQ2 * H * 0.5, stop: 0.8 }
        }
      };
      anim(g, { scx: 0, scy: 0 }, { scx: tile * 6, scy: tile * 3, duration: total, ease: "none" }, 0);
      out.push(g, circ(W * 0.8, H * 0.15, Math.hypot(W * 0.8, H * 0.85) * 0.45, alpha(pal.b, "40")));
      break;
    }
    case "waves": {
      const w = W;
      const wave = (k: number, y: number, amp: number) => {
        const path = `M0 100 ${Array.from({ length: 8 }, (_, j) => `Q ${(j * 2 + 1) * (w / 4)} ${100 + (j % 2 ? amp : -amp)} ${(j + 1) * (w / 4)} 100`).join(" ")} L ${w * 2} 200 L 0 200 Z`;
        const col = k === 0 ? alpha(pal.a, "22") : k === 1 ? alpha(pal.b, "22") : alpha(pal.a, "18");
        const n: N = {
          k: "svg",
          x: 0,
          y: R(H * y),
          w: w * 2,
          h: R(H * 0.3),
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 2} 200" preserveAspectRatio="none"><path d="${path}" fill="${col}"/></svg>`,
            stretch: true
          }
        };
        anim(n, { x: k % 2 ? -W : 0 }, { x: k % 2 ? 0 : -W, duration: total, ease: "none" }, 0);
        return n;
      };
      out.push(wave(0, 0.55, 60), wave(1, 0.65, 50), wave(2, 0.76, 40));
      break;
    }
    case "spotlight": {
      const sr = W * 0.65 * SQ2 * 0.62,
        s = circ(-W * 0.15 + W * 0.65, H * 0.1 + W * 0.65, sr, alpha(pal.a, "33"));
      anim(s, { x: R(-W * 0.1), y: 0 }, { x: R(W * 0.15), y: R(H * 0.12), duration: total, ease: "sine.inOut" }, 0);
      out.push(s);
      break;
    }
    default: {
      const b0: N = {
        k: "radial",
        x: -W * 0.1,
        y: H * 0.08,
        w: W * 0.7,
        h: W * 0.7,
        st: { fill: pal.a, blur: 90, op: 0.5 }
      };
      const b1: N = {
        k: "radial",
        x: W * 1.15 - W * 0.55,
        y: H * 0.52,
        w: W * 0.55,
        h: W * 0.55,
        st: { fill: pal.b, blur: 90, op: 0.5 }
      };
      anim(b0, undefined, { x: 120, y: 90, duration: total, ease: "none" }, 0);
      anim(b1, undefined, { x: -140, y: -80, duration: total, ease: "none" }, 0);
      out.push(b0, b1);
    }
  }
  return out;
}

/** Grano de película: `cms-render` repite un mosaico de 256×256 y lo suma al lienzo (paso vectorizado, ≈ 1 ms por fotograma). */
export function grainNode(width: number, height: number, opacity = 0.5): N | undefined {
  const file = grainFile();
  return file ? { k: "grain", x: 0, y: 0, w: width, h: height, st: { path: file, amount: opacity } } : undefined;
}
