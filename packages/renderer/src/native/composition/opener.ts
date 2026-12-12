/** Apertura con la miniatura y portada del vídeo. */
import type { BuildProjectInput } from "../../project.js";
import type { Pal } from "../../design.js";
import { r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { anim } from "../../motion.js";
import { alpha, circ, grad, mixHex } from "./paint.js";
import { keyWords } from "../domain/editorial.js";
import { grainNode } from "./effects.js";

/** Segundos que la miniatura ocupa la apertura antes de que la cámara la atraviese (el titular disruptivo arranca entonces). */
export const OPENER_LEAD = 0.9;

/**
 * Apertura «épica» con la MINIATURA (ver `BuildProjectInput.opener`): el primer fotograma ES la portada (lo que la plataforma enseña de
 * vista previa), a los 0,45 s «golpea» (contrae con un temblor corto y destello de acento) y a los 0,6 s la cámara la atraviesa
 * (zoom ×1,9 y fundido, despejado a 0,94 s) hasta el titular, que entra justo debajo. Una portada apaisada va como tarjeta sobre su propia foto desenfocada.
 */
export function openerGroup(
  o: NonNullable<BuildProjectInput["opener"]>,
  width: number,
  height: number,
  pal: Pal
): N | undefined {
  const lead = OPENER_LEAD;
  const g: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    vis: [0, r3(lead + 0.05)],
    st: { layer: true },
    kids: []
  };
  const inner: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  if (o.image) {
    const ar = o.image.width / Math.max(1, o.image.height);
    if (Math.abs(ar - width / height) < 0.05)
      inner.kids!.push({ k: "img", x: 0, y: 0, w: width, h: height, st: { path: o.image.path } });
    else {
      // apaisada en vídeo vertical: tarjeta centrada (sin recortar el título de la portada) sobre la misma foto desenfocada y oscurecida
      inner.kids!.push({ k: "img", x: 0, y: 0, w: width, h: height, st: { path: o.image.path, blur: 24 } });
      inner.kids!.push({ k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: "rgba(0,0,0,.45)" } });
      const cw = Math.round(width * 0.92),
        ch = Math.round(cw / ar);
      const cx = Math.round((width - cw) / 2),
        cy = Math.round((height - ch) / 2);
      inner.kids!.push({
        k: "rect",
        x: cx,
        y: cy,
        w: cw,
        h: ch,
        st: { fill: "#000000", rad: 18, sh: [{ dx: 0, dy: 18, b: 50, c: "rgba(0,0,0,.6)" }] }
      });
      inner.kids!.push({ k: "img", x: cx, y: cy, w: cw, h: ch, st: { path: o.image.path, rad: 18 } });
    }
  } else if (o.plan && typeof o.plan === "object") inner.kids!.push(o.plan as N);
  else return undefined;
  g.kids!.push(inner);
  // golpe: contracción breve con temblor (offsets relativos que vuelven a 0) y la cámara atraviesa la portada
  anim(inner, undefined, { scale: 0.95, duration: 0.12, ease: "power2.in" }, 0.45);
  [
    [14, 0.035],
    [-11, 0.035],
    [7, 0.035],
    [0, 0.04]
  ].reduce((t, [dx, d]) => {
    anim(inner, undefined, { x: dx!, duration: d!, ease: "none" }, r3(t));
    return t + d!;
  }, 0.47);
  anim(inner, undefined, { scale: 1.9, duration: 0.38, ease: "power3.in" }, 0.6);
  anim(g, undefined, { opacity: 0, duration: 0.22, ease: "power2.in" }, 0.72);
  const flash: N = { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: alpha(pal.a, "55") } };
  anim(flash, { opacity: 0 }, { opacity: 1, duration: 0.08, ease: "none" }, 0.45);
  anim(flash, undefined, { opacity: 0, duration: 0.25, ease: "power2.out" }, 0.53);
  g.kids!.push(flash);
  return g;
}

/**
 * Portada de apertura «disruptiva». El PRIMER fotograma ya trae contenido (no hay entrada desde vacío):
 *  fase 1 (0 s)   : la palabra/cifra principal enorme, con golpe de escala y destello de acento;
 *  fase 2 (0,45 s): la segunda palabra principal, si la hay;
 *  fase 3 (0,9 s) : el titular completo, palabra a palabra, debajo, con la principal resaltada.
 */
export function coverGroup(o: {
  title: string;
  kicker?: string;
  width: number;
  height: number;
  pad: number;
  pal: Pal;
  intro: number;
  center: number;
  /** Grano sobre el fondo de la portada (por defecto sí). */
  grain?: boolean;
  /** Inicio de las fases (s): con apertura de miniatura, el titular arranca cuando la cámara la atraviesa. */
  t0?: number;
}): N {
  const { width, height, pal, intro } = o;
  const t0 = o.t0 ?? 0;
  const step = t0 ? 0.07 : 0.1; // con miniatura delante, el titular se forma algo más rápido (misma duración total de la portada)
  const ws = o.title.split(/\s+/).filter(Boolean);
  const keys = keyWords(o.title);
  // si las palabras principales ABREN el titular en su orden («Precios de la ram», «Envolvente alcista y …»),
  // debajo va solo el resto («de la ram», «y Envolvente bajista…»): no se repiten
  const prefix = keys.reduce((at, kw) => (at >= 0 && kw.from === at ? kw.to + 1 : -1), 0); // > 0: abren el titular
  const flowWs = prefix > 0 ? ws.slice(prefix) : ws;
  // con miniatura delante (t0 > 0), esta portada está TAPADA por completo hasta que la miniatura se contrae (0,45 s): no se dibuja (rendimiento)
  const g: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    vis: [t0 ? 0.44 : 0, r3(intro + 0.05)],
    st: { layer: true },
    kids: []
  };
  g.kids!.push({
    k: "rect",
    x: 0,
    y: 0,
    w: width,
    h: height,
    st: { fill: grad(180, [0, mixHex(pal.bg0, pal.a, 0.12)], [1, mixHex(pal.bg1, pal.a, 0.26)]), opaque: true }
  });
  g.kids!.push(circ(width / 2, height * 0.3, width * 0.95, pal.a, 0.18));
  const grainC = o.grain === false ? undefined : grainNode(width, height, 0.55);
  if (grainC) g.kids!.push(grainC);
  // destello de acento en el primer instante: el golpe que para el scroll
  const flash: N = { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: alpha(pal.a, "44") } };
  anim(flash, { opacity: 1 }, { opacity: 0, duration: 0.3, ease: "power2.out" }, t0);
  g.kids!.push(flash);

  const avail = (width - 2 * o.pad) * 0.9; // el golpe de escala (1,12×) sigue cabiendo en el ancho
  const sizes = keys.map((kw, n) =>
    Math.max(56, Math.min(n === 0 ? 290 : 190, Math.floor(avail / (kw.text.length * 0.6))))
  );
  const rest = flowWs.length > 0 && ws.some((_, k) => !keys.some((kw) => k >= kw.from && k <= kw.to));
  const fsz = flowWs.length <= 4 ? 112 : flowWs.length <= 7 ? 96 : flowWs.length <= 11 ? 80 : 64;
  const flowLines = Math.max(1, Math.ceil((flowWs.join(" ").length * fsz * 0.56) / (width - 2 * o.pad)));
  const keysH = sizes.reduce((a, f) => a + f * 1.05, 0);
  const blockH = keysH + (rest ? 50 + flowLines * fsz * 1.1 : 0);
  // el bloque entero va centrado en la zona alta/media del lienzo (la portada llena la pantalla)
  let y = Math.max(height * 0.14, height * 0.45 - blockH / 2);
  if (o.kicker) {
    g.kids!.push({
      k: "text",
      x: width / 2,
      y: r3(y - 70),
      w: 0,
      st: { text: o.kicker, fs: 40, fw: 800, ls: 0.14, color: pal.a, ha: "center" }
    });
  }
  keys.forEach((kw, n) => {
    const fs = sizes[n]!;
    const node: N = {
      k: "text",
      x: width / 2,
      y: r3(y),
      w: 0,
      st: {
        text: kw.text,
        fs,
        fw: 900,
        lh: 1,
        ls: -0.03,
        color: n === 0 ? pal.a : "#ffffff",
        ha: "center",
        tsh: n === 0 ? { dx: 0, dy: 8, b: 50, c: alpha(pal.a, "aa") } : { dx: 0, dy: 10, b: 36, c: "rgba(0,0,0,.6)" }
      }
    };
    // «glitch» de entrada: la palabra vibra unos fotogramas al golpear (offsets relativos en x, vuelven a 0)
    const glitch = (at: number) =>
      [
        [10, 0.04],
        [-8, 0.04],
        [5, 0.04],
        [0, 0.05]
      ].reduce((t, [dx, d]) => {
        anim(node, undefined, { x: dx!, duration: d!, ease: "none" }, r3(t));
        return t + d!;
      }, at);
    if (n === 0) {
      anim(node, { scale: 1.12 }, { scale: 1, duration: 0.3, ease: "back.out(1.7)" }, t0);
      glitch(t0 + 0.02);
    } else {
      anim(
        node,
        { opacity: 0, scale: 1.12 },
        { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(1.7)" },
        r3(t0 + 0.45)
      );
      glitch(t0 + 0.47);
    }
    g.kids!.push(node);
    y += fs * 1.05;
  });
  if (rest || !keys.length) {
    const flow: N = {
      k: "flow",
      x: o.pad,
      y: Math.round(keys.length ? y + 50 : height * 0.36),
      w: width - 2 * o.pad,
      st: {
        words: flowWs,
        fs: fsz,
        fw: 800,
        lh: 1.1,
        ls: -0.01,
        align: "center",
        color: "#ffffff",
        tw: width - 2 * o.pad,
        accentIdx: prefix > 0 ? -1 : (keys[0]?.from ?? 0),
        accent: pal.a,
        tsh: { dx: 0, dy: 6, b: 30, c: "rgba(0,0,0,.6)" }
      },
      kids: []
    };
    const tw = t0 + (keys.length ? 0.9 : 0.15);
    flowWs.forEach((_, k) => {
      const wn: N = { k: "flowword", st: { i: k } };
      anim(
        wn,
        { yPercent: 115, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: 0.5, ease: "power3.out" },
        r3(tw + k * step)
      );
      flow.kids!.push(wn);
    });
    g.kids!.push(flow);
  }
  // salida corta (0,2 s): cuantos menos fotogramas mezclen portada y escena, menos probable que la plataforma elija uno
  // «desvaído» como miniatura (pasaba con 0,5 s: «Precios de la ram»)
  anim(g, { opacity: 1, scale: 1 }, { opacity: 0, scale: 1.06, duration: 0.2, ease: "power2.in" }, r3(intro - 0.2));
  return g;
}
