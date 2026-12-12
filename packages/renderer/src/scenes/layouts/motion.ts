/** Layouts con movimiento: travel, place, alert y rise/fall. */
import { iconFacing } from "@cms/icons";
import { esc } from "../../util.js";
import { round3 as r3 } from "@cms/domain/num";
import type { LayoutEnv } from "./env.js";

/** Un objeto que viaja por una carretera (de frente o de lado según hacia dónde mire el icono). */
export function layoutTravel(e: LayoutEnv): void {
  const { c, K, K2, cx } = e;
  const { W, H, S } = c;
  const size = S * 0.44,
    road = H * 0.76,
    face = K ? iconFacing(K) : "front";
  c.body.push(`<div id="${c.e("road")}" class="road" style="top:${c.px(road)};width:${c.px(W)}"></div>`);
  c.from(
    "road",
    { backgroundPosition: "0px 0px", opacity: 0 },
    { backgroundPosition: `${face === "front" ? 0 : -264}px 0px`, opacity: 0.55, duration: c.d, ease: "none" },
    0
  );
  if (K && face === "front") {
    c.body.push(
      `<div id="${c.e("glow")}" class="ground" style="left:${c.px(cx - size * 0.5)};top:${c.px(road - size * 0.06)};width:${c.px(size)};height:${c.px(size * 0.16)}"></div>`
    );
    c.from("glow", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: c.du(0.9), ease: c.mood.ease }, 0.1);
    c.bare("m", cx, road + size * 0.04, size, K, "", true);
    c.from(
      "m",
      { scale: 0.22, y: -size * 0.1, opacity: 0 },
      { scale: 1, y: 0, opacity: 1, duration: c.du(1.2), ease: c.mood.ease },
      0.1
    );
    c.idle("m", 1.4, 8, 0.5);
  } else if (K) {
    for (let k = 0; k < 3; k++) {
      c.body.push(
        `<div id="${c.e(`l${k}`)}" class="speed" style="left:${c.px(W * 0.05)};top:${c.px(road - size * (0.2 + k * 0.22))};width:${c.px(size * (0.5 - k * 0.08))}"></div>`
      );
      c.from(
        `l${k}`,
        { x: -W * 0.1, opacity: 0 },
        { x: W * (0.28 + k * 0.03), opacity: 0.55, duration: c.du(1.4), ease: "power2.out" },
        0.15 + k * 0.1
      );
      c.to(`l${k}`, { opacity: 0, duration: c.du(0.4) }, 1.7 + k * 0.1);
    }
    c.bare("m", 0, road + size * 0.06, size, K, "", true, face === "left");
    const target = W * (K2 ? 0.46 : 0.54) - size / 2,
      run = Math.min(c.d - 0.5, 3.4);
    c.a.push(
      `tl.fromTo("#${c.e("m")}", { x: ${Math.round(-size * 1.3)} }, { x: ${Math.round(target)}, duration: ${r3(run)}, ease: "power2.out" }, ${c.at(0.1)});`
    );
    c.a.push(
      `tl.to("#${c.e("m")}", { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: ${Math.max(1, Math.floor(run / 0.28) - 1)} }, ${c.at(0.1)});`
    );
  }
  if (K2) c.plate("p2", W * 0.82, road - size * 0.32, size * 0.6, c.icon(K2), "", 1.0);
}

/** Un pin que cae sobre una cuadrícula con ondas. */
export function layoutPlace(e: LayoutEnv): void {
  const { c, K, K2, cx } = e;
  const { W, H, S, d } = c;
  const cy = H * 0.6,
    pin = S * 0.3;
  c.body.push(`<div id="${c.e("g")}" class="grid"></div>`);
  for (let k = 0; k < 3; k++)
    c.body.push(
      `<div id="${c.e(`r${k}`)}" class="ripple" style="left:${c.px(cx - S * 0.25)};top:${c.px(cy - S * 0.25)};width:${c.px(S * 0.5)};height:${c.px(S * 0.5)}"></div>`
    );
  c.bare("m", cx, cy, pin, K ?? "pin", "cb", true);
  c.from("g", { opacity: 0 }, { opacity: 0.5, duration: c.du(0.6), ease: "none" }, 0);
  c.from("m", { y: -S * 0.7, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "bounce.out" }, 0.2);
  for (let k = 0; k < 3; k++) {
    const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
    c.a.push(
      `tl.fromTo("#${c.e(`r${k}`)}", { scale: 0.15, opacity: 0.8 }, { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: ${rep} }, ${c.at(1.0 + k * 0.45)});`
    );
  }
  if (K2 && K2 !== "pin") c.plate("p2", W * 0.82, cy - S * 0.1, S * 0.28, c.icon(K2), "b", 0.9);
}

/** Alerta: sirena con ondas rojas y un banner opcional. */
export function layoutAlert(e: LayoutEnv): void {
  const { c, sc, K, cx } = e;
  const { W, H, S, d } = c;
  const cy = H * (sc.text ? 0.38 : 0.46),
    size = S * 0.38;
  for (let k = 0; k < 3; k++) {
    c.body.push(
      `<div id="${c.e(`r${k}`)}" class="ripple bad" style="left:${c.px(cx - size * 0.9)};top:${c.px(cy - size * 0.9)};width:${c.px(size * 1.8)};height:${c.px(size * 1.8)}"></div>`
    );
    const rep = Math.max(0, Math.floor((d - 0.3 - k * 0.35) / 1.1) - 1);
    c.a.push(
      `tl.fromTo("#${c.e(`r${k}`)}", { scale: 0.4, opacity: 0.8 }, { scale: 1.2, opacity: 0, duration: 1.1, ease: "power1.out", repeat: ${rep} }, ${c.at(0.2 + k * 0.35)});`
    );
  }
  c.plate("p", cx, cy, size, c.icon(K ?? "siren", "cbad"), "bad", 0.05);
  c.a.push(
    `tl.to("#${c.e("p")}", { scale: 1.06, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: ${Math.max(1, Math.floor((d - 0.8) / 0.3) - 1)} }, ${c.at(0.7)});`
  );
  if (sc.text) {
    c.body.push(
      `<div id="${c.e("bn")}" class="banner" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.88)};bottom:${c.px(H * 0.08)};font-size:${c.fs(0.062)}px">${esc(sc.text)}</div>`
    );
    c.from("bn", { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.5);
  }
}

/** Subida o bajada: pictograma y una flecha que se dibuja con su área. */
export function layoutRiseFall(e: LayoutEnv): void {
  const { c, sc, i, K } = e;
  const { W, H, S } = c;
  const up = sc.layout === "rise",
    color = up ? i.pal.good : i.pal.bad;
  const ico = S * 0.4,
    ccx = W * 0.27,
    cy = H * 0.46,
    as = Math.min(W * 0.44, H * 0.7),
    ax = W * 0.52,
    ay = cy - as / 2;
  c.plate("p", ccx, cy, ico, K ? c.icon(K) : "", "", 0.1);
  c.idle("p", 1.2, 12, 1.1);
  const line = up ? "20,250 90,190 140,215 210,120 270,60" : "20,60 90,120 140,95 210,190 270,250";
  const head = up ? "292,30 236,44 284,92" : "292,280 236,266 284,218";
  c.body.push(
    `<svg class="arrow" style="left:${c.px(ax)};top:${c.px(ay)};width:${c.px(as)};height:${c.px(as)}" viewBox="0 0 300 300" aria-hidden="true">` +
      `<defs><linearGradient id="${c.e("g")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${up ? 0.45 : 0.05}"/><stop offset="1" stop-color="${color}" stop-opacity="${up ? 0.02 : 0.45}"/></linearGradient></defs>` +
      [60, 120, 180, 240]
        .map(
          (y) => `<line x1="10" y1="${y}" x2="290" y2="${y}" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>`
        )
        .join("") +
      `<polygon id="${c.e("area")}" points="${line} ${up ? "270,290 20,290" : "270,10 20,10"}" fill="url(#${c.e("g")})"/>` +
      `<polyline id="${c.e("pl")}" points="${line}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1.2" stroke-dashoffset="1.1"/>` +
      `<polygon id="${c.e("hd")}" points="${head}" fill="${color}"/></svg>`
  );
  c.from("area", { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "none" }, 0.9);
  c.to("pl", { strokeDashoffset: 0, duration: c.du(0.9), ease: "power2.inOut" }, 0.45);
  c.from(
    "hd",
    { scale: 0, opacity: 0, transformOrigin: up ? "86% 28%" : "86% 72%" },
    { scale: 1, opacity: 1, duration: c.du(0.3), ease: "back.out(3)" },
    1.25
  );
}
