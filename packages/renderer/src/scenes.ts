import { iconFacing, type SceneLayout } from "@cms/icons";
import { esc } from "./util.js";

export interface PlannedScene { layout: SceneLayout; icons: string[]; keyword?: string; start: number; end: number }

export interface SceneBuildInput {
  scenes: PlannedScene[];
  stage: { w: number; h: number };
  accent: string;
  chipFont: number;
}
export interface SceneBuild { html: string; anim: string }

const r = (n: number) => +n.toFixed(3);
const px = (n: number) => `${Math.round(n)}px`;
const iconSrc = (k: string) => `assets/icons/${k}.svg`;

/** Genera el HTML y las animaciones GSAP de cada escena (coordenadas dentro del escenario). */
export function buildScenes(i: SceneBuildInput): SceneBuild {
  const { w: W, h: H } = i.stage;
  // En lienzos anchos los iconos se agrandan para no quedar perdidos.
  const S = Math.min(W, H) * (W > H ? 1.2 : 1);
  const html: string[] = []; const anim: string[] = [];

  i.scenes.forEach((sc, n) => {
    const id = `sc${n}`;
    const t0 = sc.start, d = Math.max(1.2, sc.end - sc.start), last = n === i.scenes.length - 1;
    const body: string[] = []; const a: string[] = [];
    const K = sc.icons[0]!, K2 = sc.icons[1];
    const idle = (sel: string, from: number, amp: number, per: number, extra = "") => {
      const rep = Math.floor((d - from) / per) - 1;
      if (rep >= 1) a.push(`tl.to("#${sel}", { y: ${-amp}, duration: ${per}, ease: "sine.inOut", yoyo: true, repeat: ${rep}${extra} }, ${r(t0 + from)});`);
    };
    const halo = (hid: string, cx: number, cy: number, size: number) =>
      body.push(`<div id="${hid}" class="halo" style="left:${px(cx - size / 2)};top:${px(cy - size / 2)};width:${px(size)};height:${px(size)}"></div>`);
    const icon = (mid: string, key: string, cx: number, cy: number, size: number, flip = false, anchorBottom = false) =>
      body.push(`<div id="${mid}" class="mover" style="left:${px(cx - size / 2)};top:${px(anchorBottom ? cy - size : cy - size / 2)};width:${px(size)};height:${px(size)}"><img src="${iconSrc(key)}" alt=""${flip ? ' style="transform:scaleX(-1)"' : ""}></div>`);
    const chip = (text: string, big = false) => {
      body.push(`<div class="kwwrap${big ? " big" : ""}"><div id="${id}_k" class="kw">${esc(text)}</div></div>`);
      a.push(`tl.fromTo("#${id}_k", { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, ease: "power3.out" }, ${r(t0 + 0.55)});`);
    };
    const pop = (sel: string, at: number, ease = "back.out(2)") =>
      a.push(`tl.fromTo("#${sel}", { scale: 0.25, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: "${ease}" }, ${r(t0 + at)});`);

    switch (sc.layout) {
      case "hero": {
        const ico = S * 0.58, cx = W / 2, cy = H * 0.43;
        halo(`${id}_h`, cx, cy, ico * 1.3); icon(`${id}_m`, K, cx, cy, ico);
        a.push(`tl.fromTo("#${id}_h", { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: "back.out(1.6)" }, ${r(t0 + 0.05)});`);
        a.push(`tl.fromTo("#${id}_m", { scale: 0.3, rotation: -14, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.6, ease: "back.out(2)" }, ${r(t0 + 0.12)});`);
        idle(`${id}_m`, 0.9, 14, 1.1);
        break;
      }
      case "travel": {
        const size = S * 0.42, road = H * 0.72, face = iconFacing(K);
        body.push(`<div id="${id}_road" class="road" style="top:${px(road)};width:${px(W)}"></div>`);
        a.push(`tl.fromTo("#${id}_road", { backgroundPosition: "0px 0px", opacity: 0 }, { backgroundPosition: "${face === "front" ? 0 : -264}px 0px", opacity: 0.55, duration: ${r(d)}, ease: "none" }, ${r(t0)});`);
        if (face === "front") {
          // de frente (tren, oso…): se acerca desde el horizonte
          icon(`${id}_m`, K, W * 0.5, road + size * 0.06, size * 1.25, false, true);
          a.push(`tl.fromTo("#${id}_m", { scale: 0.22, y: -${Math.round(size * 0.1)}, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 1.2, ease: "power2.out" }, ${r(t0 + 0.1)});`);
          idle(`${id}_m`, 1.4, 8, 0.5);
        } else {
          const toRight = true;
          icon(`${id}_m`, K, 0, road + size * 0.06, size, toRight && face === "left", true);
          const target = W * (K2 ? 0.5 : 0.56) - size / 2 - 0;
          a.push(`tl.fromTo("#${id}_m", { x: ${Math.round(-size * 1.3)}, opacity: 1 }, { x: ${Math.round(target)}, duration: ${r(Math.min(d - 0.5, 3.4))}, ease: "power2.out" }, ${r(t0 + 0.1)});`);
          a.push(`tl.to("#${id}_m", { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: ${Math.max(1, Math.floor(Math.min(d - 0.5, 3.4) / 0.28) - 1)} }, ${r(t0 + 0.1)});`);
        }
        if (K2) {
          icon(`${id}_m2`, K2, W * 0.8, road + size * 0.04, size * 0.8, false, true);
          pop(`${id}_m2`, 1.0);
        }
        break;
      }
      case "duo": {
        const ico = S * 0.4, cy = H * 0.42, x0 = W * 0.28, x1 = W * 0.72;
        const k2 = K2 ?? K;
        halo(`${id}_h0`, x0, cy, ico * 1.25); halo(`${id}_h1`, x1, cy, ico * 1.25);
        icon(`${id}_m0`, K, x0, cy, ico); icon(`${id}_m1`, k2, x1, cy, ico);
        for (let k = 0; k < 3; k++) body.push(`<div id="${id}_d${k}" class="dot" style="left:${px(W / 2 + (k - 1) * 46 - 9)};top:${px(cy - 9)}"></div>`);
        a.push(`tl.fromTo(["#${id}_h0", "#${id}_m0"], { scale: 0.25, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: "back.out(2)" }, ${r(t0 + 0.1)});`);
        a.push(`tl.fromTo(["#${id}_h1", "#${id}_m1"], { scale: 0.25, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: "back.out(2)" }, ${r(t0 + 0.45)});`);
        for (let k = 0; k < 3; k++) a.push(`tl.fromTo("#${id}_d${k}", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: "back.out(3)" }, ${r(t0 + 0.8 + k * 0.14)});`);
        idle(`${id}_m0`, 1.2, 10, 1.0); idle(`${id}_m1`, 1.5, 10, 1.0);
        break;
      }
      case "crowd": {
        const size = S * 0.25, keys = [K, K2 ?? K];
        const rows = [{ y: H * 0.3, n: 4 }, { y: H * 0.6, n: 3 }];
        let k = 0;
        for (const row of rows) {
          const gap = W / (row.n + 1);
          for (let c = 0; c < row.n; c++, k++) {
            icon(`${id}_c${k}`, keys[k % keys.length]!, gap * (c + 1) + (row.n === 3 ? 0 : 0), row.y, size);
            a.push(`tl.fromTo("#${id}_c${k}", { scale: 0, opacity: 0, y: 30 }, { scale: 1, opacity: 1, y: 0, duration: 0.5, ease: "back.out(2.2)" }, ${r(t0 + 0.08 + k * 0.11)});`);
          }
        }
        for (let j = 0; j < k; j += 2) idle(`${id}_c${j}`, 1.2 + j * 0.05, 9, 0.9);
        break;
      }
      case "rise": case "fall": {
        const up = sc.layout === "rise", color = up ? "#2ec4a0" : "#ff5a5f";
        const ico = S * 0.44, cx = W * 0.29, cy = H * 0.44, as = Math.min(W * 0.42, H * 0.62);
        halo(`${id}_h`, cx, cy, ico * 1.3); icon(`${id}_m`, K, cx, cy, ico);
        const ax = W * 0.55, ay = cy - as / 2;
        body.push(`<svg class="arrow${up ? "" : " down"}" style="left:${px(ax)};top:${px(ay)};width:${px(as)};height:${px(as)}" viewBox="0 0 300 300" aria-hidden="true">` +
          `<polyline id="${id}_p" points="24,260 110,168 160,208 252,84" fill="none" stroke="${color}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1.2" stroke-dashoffset="1.1"/>` +
          `<polygon id="${id}_a" points="286,36 206,52 270,116" fill="${color}"/></svg>`);
        a.push(`tl.fromTo("#${id}_h", { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: "back.out(1.6)" }, ${r(t0 + 0.05)});`);
        a.push(`tl.fromTo("#${id}_m", { scale: 0.3, rotation: -12, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.6, ease: "back.out(2)" }, ${r(t0 + 0.12)});`);
        a.push(`tl.to("#${id}_p", { strokeDashoffset: 0, duration: 0.9, ease: "power2.inOut" }, ${r(t0 + 0.45)}); // dasharray "1 1.2": sin punto residual del trazo redondeado`);
        a.push(`tl.fromTo("#${id}_a", { scale: 0, opacity: 0, transformOrigin: "86% 28%" }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(3)" }, ${r(t0 + 1.25)});`);
        idle(`${id}_m`, 1.2, 12, 1.1);
        break;
      }
      case "place": {
        const cx = W / 2, cy = H * 0.6, pin = S * 0.3;
        body.push(`<div id="${id}_g" class="grid"></div>`);
        for (let k = 0; k < 3; k++) body.push(`<div id="${id}_r${k}" class="ripple" style="left:${px(cx - S * 0.25)};top:${px(cy - S * 0.25)};width:${px(S * 0.5)};height:${px(S * 0.5)}"></div>`);
        icon(`${id}_m`, "pin", cx, cy, pin, false, true);
        a.push(`tl.fromTo("#${id}_g", { opacity: 0 }, { opacity: 0.5, duration: 0.6, ease: "none" }, ${r(t0)});`);
        a.push(`tl.fromTo("#${id}_m", { y: ${-Math.round(S * 0.7)}, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "bounce.out" }, ${r(t0 + 0.2)});`);
        for (let k = 0; k < 3; k++) {
          const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
          a.push(`tl.fromTo("#${id}_r${k}", { scale: 0.15, opacity: 0.8 }, { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: ${rep} }, ${r(t0 + 1.0 + k * 0.45)});`);
        }
        if (K2 && K2 !== "pin") { icon(`${id}_m2`, K2, W * 0.8, cy - S * 0.04, S * 0.3, false, true); pop(`${id}_m2`, 0.9); }
        break;
      }
    }
    if (sc.keyword) chip(sc.keyword, sc.layout === "place");
    a.unshift(`tl.fromTo("#${id}", { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "none" }, ${r(t0)});`);
    if (!last) a.push(`tl.to("#${id}", { opacity: 0, duration: 0.25, ease: "none" }, ${r(t0 + d - 0.3)});`);
    html.push(`<div id="${id}" class="scene clip" data-start="${r(t0)}" data-duration="${r(d)}" data-track-index="${12 + n}">${body.join("")}</div>`);
    anim.push(...a.map((x) => `      ${x}`));
  });
  return { html: html.join("\n    "), anim: anim.join("\n") };
}
