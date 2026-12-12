/** Layout «art»: escena recreada por el LLM (SVG saneado) con entradas y movimientos continuos de nuestro GSAP. */
import type { Pal } from "../../design.js";
import type { ArtAnim, ArtResult } from "../../art.js";
import type { Ctx } from "../ctx.js";
import type { LayoutEnv } from "./env.js";

/** Origen de las transformaciones en el centro del elemento. */
const O = { transformOrigin: "50% 50%" };

/** Entrada de un elemento animado (una por tipo de animación): `id` sin prefijo y `at` en segundos de la escena. */
type Entrance = (c: Ctx, id: string, at: number) => void;

const ENTRANCES: Partial<Record<ArtAnim, Entrance>> = {
  rise: (c, id, at) =>
    c.from(id, { y: 60, opacity: 0, ...O }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "expo.out" }, at),
  pop: (c, id, at) =>
    c.from(
      id,
      { scale: 0.2, opacity: 0, ...O },
      { scale: 1, opacity: 1, duration: c.du(0.75), ease: "back.out(1.2)" },
      at
    ),
  fade: (c, id, at) => c.from(id, { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "power2.out" }, at),
  draw: (c, id, at) =>
    c.from(
      id,
      { strokeDasharray: 1, strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: c.du(1.1), ease: "power2.inOut" },
      at
    ),
  "slide-l": (c, id, at) =>
    c.from(id, { x: -120, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.9), ease: "power4.out" }, at),
  "slide-r": (c, id, at) =>
    c.from(id, { x: 120, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.9), ease: "power4.out" }, at),
  grow: (c, id, at) =>
    c.from(
      id,
      { scaleY: 0, opacity: 0, transformOrigin: "50% 100%" },
      { scaleY: 1, opacity: 1, duration: c.du(0.9), ease: "back.out(1.1)" },
      at
    )
};

/** Movimiento continuo: `k` (±1) alterna el sentido entre elementos y `rep(every)` cuenta las repeticiones que caben en la escena. */
interface IdleArgs {
  c: Ctx;
  id: string;
  t0: number;
  k: number;
  rep: (every: number) => number;
}

type Idle = (a: IdleArgs) => void;

const ease = "sine.inOut";

const IDLES: Partial<Record<ArtAnim, Idle>> = {
  float: ({ c, id, t0, k, rep }) => c.to(id, { y: -12 * k, duration: 1.3, ease, yoyo: true, repeat: rep(1.3) }, t0),
  pulse: ({ c, id, t0, rep }) =>
    c.to(id, { scale: 1.07, ...O, duration: 0.95, ease, yoyo: true, repeat: rep(0.95) }, t0),
  spin: ({ c, id, t0, k }) => c.to(id, { rotation: 360 * k, ...O, duration: Math.max(3, c.d), ease: "none" }, t0),
  shake: ({ c, id, t0, rep }) => c.to(id, { x: 6, duration: 0.08, ease: "none", yoyo: true, repeat: rep(0.08) }, t0),
  sway: ({ c, id, t0, k, rep }) =>
    c.to(id, { rotation: 5 * k, transformOrigin: "50% 100%", duration: 1.5, ease, yoyo: true, repeat: rep(1.5) }, t0),
  drift: ({ c, id, t0, k }) => c.to(id, { x: 34 * k, duration: Math.max(3, c.d), ease }, t0),
  blink: ({ c, id, t0, rep }) => c.to(id, { opacity: 0.25, duration: 0.5, ease, yoyo: true, repeat: rep(0.5) }, t0),
  orbit: ({ c, id, t0, k, rep }) =>
    c.to(id, { x: 16 * k, y: -12, duration: 1.1, ease, yoyo: true, repeat: rep(1.1) }, t0),
  wave: ({ c, id, t0, k, rep }) =>
    c.to(id, { skewX: 7 * k, x: 10 * k, ...O, duration: 1.2, ease, yoyo: true, repeat: rep(1.2) }, t0),
  twinkle: ({ c, id, t0, rep }) =>
    c.to(id, { scale: 1.25, opacity: 0.45, ...O, duration: 0.6, ease, yoyo: true, repeat: rep(0.6) }, t0),
  zoom: ({ c, id, t0 }) => c.to(id, { scale: 1.16, ...O, duration: Math.max(3, c.d), ease }, t0)
};

/** Colores de la paleta que el SVG del modelo pide por nombre (`fill="accent"`…). */
const colorTokens = (pal: Pal): Record<string, string> => ({
  accent: pal.a,
  accent2: pal.b,
  good: pal.good,
  bad: pal.bad,
  dim: pal.dim,
  light: "#ffffff",
  dark: "#06120f"
});

/** Prefija los ids del SVG con el de la escena (dos escenas «art» no chocan) y sustituye los colores por los de la paleta. */
function localizeSvg(c: Ctx, art: ArtResult, pal: Pal): string {
  const tok = colorTokens(pal);
  let inner = art.inner;
  for (const k of art.ids)
    inner = inner
      .replace(new RegExp(`id="${k}"`, "g"), `id="${c.e(k)}"`)
      .replace(new RegExp(`url\\(#${k}\\)`, "g"), `url(#${c.e(k)})`);
  return inner.replace(
    /(fill|stroke|stop-color)="(accent2|accent|good|bad|dim|light|dark)"/g,
    (_m, a: string, t: string) => `${a}="${tok[t]}"`
  );
}

/** Tarjeta cuadrada con el SVG, dentro de la zona segura de HyperFrames. */
function artCard(c: Ctx, inner: string) {
  const { W, H, wide } = c;
  // lienzo CUADRADO dentro de la zona segura de HyperFrames (en 1080×1920: x 120-888, y 288-1248; la barra de acciones de TikTok ocupa la derecha):
  // en vertical, 795 ‰ del ancho del escenario, desplazado a la izquierda; en horizontal, centrado
  const side = wide ? Math.min(H * 0.95, W * 0.5) : W * 0.795;
  const artLeft = wide ? (W - side) / 2 : W * 0.064;
  const artTop = wide ? (H - side) / 2 : H * 0.0115;
  c.body.push(
    `<div id="${c.e("art")}" style="position:absolute;left:${c.px(artLeft)};top:${c.px(artTop)};width:${c.px(side)};height:${c.px(side)};border-radius:${c.px(side * 0.06)};overflow:hidden;background:linear-gradient(180deg,#0e2233,#06120f);box-shadow:0 ${c.px(side * 0.04)} ${c.px(side * 0.12)} rgba(0,0,0,.5),inset 0 0 0 ${c.px(2)} rgba(255,255,255,.09)"><svg id="${c.e("artsvg")}" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" width="${c.px(side)}" height="${c.px(side)}" xmlns="http://www.w3.org/2000/svg" style="display:block">${inner}</svg></div>`
  );
  c.from("art", { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.05);
}

/** Entrada y movimiento continuo de cada elemento animado del SVG. */
function animateElements(c: Ctx, anims: ArtResult["anims"]) {
  const rep = (every: number) => Math.max(1, Math.min(14, Math.floor((c.d - 0.3) / every))) * 2 - 1;
  for (const an of anims) {
    const at = 0.2 + an.delay;
    if (an.type) ENTRANCES[an.type]?.(c, an.id, at);
    // movimiento continuo: empieza al terminar la entrada y dura toda la escena (con desfase por elemento para que no vayan al unísono)
    const t0 = at + 0.75 + (an.id.length % 3) * 0.13;
    const k = Number(an.id.slice(1)) % 2 ? -1 : 1;
    if (an.idle) IDLES[an.idle]?.({ c, id: an.id, t0, k, rep });
  }
}

/** Cámara: avance lento y suave sobre toda la escena (alterna el sentido entre escenas) para que nada esté nunca quieto. */
function slowCamera(c: Ctx, start: number) {
  const dir = Math.floor(start) % 2 ? -1 : 1;
  // la cámara se mueve DENTRO de la tarjeta (esta queda en la zona segura): zoom suave y pequeño desplazamiento
  c.to(
    "artsvg",
    { scale: 1.07, x: 10 * dir, y: -6, transformOrigin: "50% 50%", duration: Math.max(2, c.d), ease: "power2.inOut" },
    0.6
  );
}

/** Escena recreada por el LLM: SVG saneado dentro de un lienzo 400×400 (los movimientos los ejecuta nuestro GSAP, no el modelo). */
export function layoutArt({ c, sc, i }: LayoutEnv): void {
  if (!sc.art) return;
  artCard(c, localizeSvg(c, sc.art, i.pal));
  animateElements(c, sc.art.anims);
  slowCamera(c, sc.start);
}
