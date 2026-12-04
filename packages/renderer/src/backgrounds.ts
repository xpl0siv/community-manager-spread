import type { BackdropName, Pal } from "./design.js";

export interface Backdrop {
  html: string;
  css: string;
  anim: string;
}

/** Fondos animados deterministas (CSS + GSAP): se ven cuando no hay foto y suavemente bajo las escenas. */
export function buildBackdrop(style: BackdropName, pal: Pal, W: number, H: number, total: number): Backdrop {
  const base = `#bg { position: absolute; inset: 0; overflow: hidden; background: linear-gradient(165deg, ${pal.bg0}, ${pal.bg1}); }`;
  const S = Math.min(W, H);
  switch (style) {
    case "grid":
      return {
        html: `<div id="bg"><div id="bgg" class="bgfx"></div><div id="bgo" class="bgfx"></div></div>`,
        css: `${base}
      .bgfx { position: absolute; inset: 0; }
      #bgg { background-image: linear-gradient(${pal.a}26 2px, transparent 2px), linear-gradient(90deg, ${pal.a}26 2px, transparent 2px); background-size: ${Math.round(S * 0.09)}px ${Math.round(S * 0.09)}px; -webkit-mask-image: radial-gradient(ellipse at 50% 55%, #000 0, transparent 75%); mask-image: radial-gradient(ellipse at 50% 55%, #000 0, transparent 75%); }
      #bgo { background: radial-gradient(circle at 50% 100%, ${pal.b}55, transparent 55%); }`,
        anim: `      tl.fromTo("#bgg", { backgroundPosition: "0px 0px" }, { backgroundPosition: "${Math.round(S * 0.09 * 4)}px ${Math.round(S * 0.09 * 4)}px", duration: ${total}, ease: "none" }, 0);`
      };
    case "rays":
      return {
        html: `<div id="bg"><div id="bgr" class="bgfx"></div><div id="bgo" class="bgfx"></div></div>`,
        css: `${base}
      .bgfx { position: absolute; }
      #bgr { left: 50%; top: 30%; width: ${Math.round(Math.max(W, H) * 2.4)}px; height: ${Math.round(Math.max(W, H) * 2.4)}px; margin: ${-Math.round(Math.max(W, H) * 1.2)}px 0 0 ${-Math.round(Math.max(W, H) * 1.2)}px; background: repeating-conic-gradient(from 0deg, ${pal.a}30 0deg 7deg, transparent 7deg 22deg); -webkit-mask-image: radial-gradient(circle, #000 0, transparent 55%); mask-image: radial-gradient(circle, #000 0, transparent 55%); }
      #bgo { inset: 0; background: radial-gradient(circle at 50% 28%, ${pal.b}40, transparent 50%); }`,
        anim: `      tl.fromTo("#bgr", { rotation: 0 }, { rotation: 60, duration: ${total}, ease: "none" }, 0);`
      };
    case "dots":
      return {
        html: `<div id="bg"><div id="bgd" class="bgfx"></div><div id="bgo" class="bgfx"></div></div>`,
        css: `${base}
      .bgfx { position: absolute; inset: 0; }
      #bgd { background-image: radial-gradient(${pal.a}55 3px, transparent 3.5px); background-size: ${Math.round(S * 0.06)}px ${Math.round(S * 0.06)}px; -webkit-mask-image: radial-gradient(ellipse at 50% 50%, #000 0, transparent 80%); mask-image: radial-gradient(ellipse at 50% 50%, #000 0, transparent 80%); }
      #bgo { background: radial-gradient(circle at 80% 15%, ${pal.b}40, transparent 45%); }`,
        anim: `      tl.fromTo("#bgd", { backgroundPosition: "0px 0px" }, { backgroundPosition: "${Math.round(S * 0.06 * 6)}px ${Math.round(S * 0.06 * 3)}px", duration: ${total}, ease: "none" }, 0);`
      };
    case "waves": {
      const w = W,
        wave = (k: number, y: number, amp: number) =>
          `<svg id="bgw${k}" class="bgwave" style="top:${Math.round(H * y)}px;width:${w * 2}px;height:${Math.round(H * 0.3)}px" viewBox="0 0 ${w * 2} 200" preserveAspectRatio="none"><path d="M0 100 ${Array.from({ length: 8 }, (_, j) => `Q ${(j * 2 + 1) * (w / 4)} ${100 + (j % 2 ? amp : -amp)} ${(j + 1) * (w / 4)} 100`).join(" ")} L${w * 2} 200 L0 200 Z" fill="${k % 2 ? pal.b : pal.a}" fill-opacity="${0.1 + k * 0.05}"/></svg>`;
      return {
        html: `<div id="bg">${wave(0, 0.55, 60)}${wave(1, 0.65, 50)}${wave(2, 0.76, 40)}</div>`,
        css: `${base}\n      .bgwave { position: absolute; left: 0; }`,
        anim: [0, 1, 2]
          .map(
            (k) =>
              `      tl.fromTo("#bgw${k}", { x: ${k % 2 ? -W : 0} }, { x: ${k % 2 ? 0 : -W}, duration: ${total}, ease: "none" }, 0);`
          )
          .join("\n")
      };
    }
    case "spotlight":
      return {
        html: `<div id="bg"><div id="bgs" class="bgfx"></div></div>`,
        css: `${base}
      .bgfx { position: absolute; }
      #bgs { width: ${Math.round(W * 1.3)}px; height: ${Math.round(W * 1.3)}px; left: ${Math.round(-W * 0.15)}px; top: ${Math.round(H * 0.1)}px; background: radial-gradient(circle, ${pal.a}33, transparent 62%); }`,
        anim: `      tl.fromTo("#bgs", { x: ${Math.round(-W * 0.1)}, y: 0 }, { x: ${Math.round(W * 0.15)}, y: ${Math.round(H * 0.12)}, duration: ${total}, ease: "sine.inOut" }, 0);`
      };
    default: // aurora
      return {
        html: `<div id="bg"><div id="bgb0" class="bgfx" style="width:${Math.round(W * 0.7)}px;height:${Math.round(W * 0.7)}px;left:-10%;top:8%;background:${pal.a}"></div><div id="bgb1" class="bgfx" style="width:${Math.round(W * 0.55)}px;height:${Math.round(W * 0.55)}px;right:-15%;top:52%;background:${pal.b}"></div></div>`,
        css: `${base}\n      .bgfx { position: absolute; border-radius: 50%; filter: blur(90px); opacity: .5; }`,
        anim: `      tl.to("#bgb0", { x: 120, y: 90, duration: ${total}, ease: "none" }, 0);\n      tl.to("#bgb1", { x: -140, y: -80, duration: ${total}, ease: "none" }, 0);`
      };
  }
}
