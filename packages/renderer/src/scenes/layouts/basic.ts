/** Layouts de pictogramas: hero, duo, crowd y orbit. */
import type { LayoutEnv } from "./env.js";

/** Pictograma grande sobre dos anillos giratorios y partículas. */
export function layoutHero(e: LayoutEnv): void {
  const { c, K, cx, n } = e;
  const { H, S, wide } = c;
  const ico = S * 0.5,
    cy = H * (wide ? 0.5 : 0.44);
  for (const [k, f, st] of [
    [0, 1.32, "solid"],
    [1, 1.68, "dashed"]
  ] as const) {
    c.body.push(
      `<div id="${c.e(`r${k}`)}" class="ring ${st}" style="left:${c.px(cx - (ico * f) / 2)};top:${c.px(cy - (ico * f) / 2)};width:${c.px(ico * f)};height:${c.px(ico * f)}"></div>`
    );
    c.from(
      `r${k}`,
      { scale: 0.6, opacity: 0 },
      { scale: 1, opacity: k ? 0.35 : 0.55, duration: c.du(0.8), ease: c.mood.ease },
      0.1 + k * 0.15
    );
    c.to(`r${k}`, { rotation: k ? -50 : 40, duration: c.d, ease: "none" }, 0);
  }
  c.particles(8, 11 + n);
  c.plate("p", cx, cy, ico, K ? c.icon(K) : "");
  c.idle("p", 0.9, 14, 1.1);
}

/** Dos pictogramas unidos por un enlace con un pulso que viaja de uno a otro. */
export function layoutDuo(e: LayoutEnv): void {
  const { c, K, K2 } = e;
  const { W, H, S, wide } = c;
  const ico = S * 0.38,
    cy = H * 0.45,
    x0 = W * (wide ? 0.3 : 0.27),
    x1 = W * (wide ? 0.7 : 0.73);
  c.body.push(
    `<div id="${c.e("link")}" class="link" style="left:${c.px(x0 + ico / 2)};top:${c.px(cy - 2)};width:${c.px(x1 - x0 - ico)}"></div><div id="${c.e("pulse")}" class="dot2 big" style="left:${c.px(x0 + ico / 2)};top:${c.px(cy - S * 0.012)};width:${c.px(S * 0.024)};height:${c.px(S * 0.024)}"></div>`
  );
  c.from("link", { scaleX: 0 }, { scaleX: 1, duration: c.du(0.7), ease: "power2.inOut" }, 0.6);
  c.a.push(
    `tl.fromTo("#${c.e("pulse")}", { x: 0, opacity: 0 }, { x: ${Math.round(x1 - x0 - ico)}, opacity: 1, duration: ${c.du(1.2)}, ease: "power1.inOut", repeat: ${Math.max(0, Math.floor(c.d / 1.4) - 1)} }, ${c.at(1.0)});`
  );
  if (K) c.plate("p0", x0, cy, ico, c.icon(K), "", 0.1);
  c.plate("p1", x1, cy, ico, c.icon(K2 ?? K ?? "star"), "b", 0.45);
  c.idle("p0", 1.2, 10, 1.0);
  c.idle("p1", 1.5, 10, 1.0);
}

/** Multitud: filas de pictogramas que entran uno a uno. */
export function layoutCrowd(e: LayoutEnv): void {
  const { c, K } = e;
  const { W, H, S, wide } = c;
  const size = S * 0.23,
    rows = wide
      ? [
          { y: H * 0.32, n: 5 },
          { y: H * 0.7, n: 4 }
        ]
      : [
          { y: H * 0.3, n: 4 },
          { y: H * 0.6, n: 3 }
        ];
  let k = 0;
  for (const row of rows) {
    const gap = W / (row.n + 1);
    for (let m = 0; m < row.n; m++, k++) {
      c.bare(`c${k}`, gap * (m + 1), row.y, size, K ?? "user", k % 3 === 1 ? "cb" : k % 3 === 2 ? "cw" : "");
      c.from(
        `c${k}`,
        { scale: 0, opacity: 0, y: 30 },
        { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: c.mood.pop },
        0.08 + k * 0.11
      );
    }
  }
  for (let j = 0; j < k; j += 2) c.idle(`c${j}`, 1.2 + j * 0.05, 9, 0.9);
}

/** Pictograma central con satélites que orbitan. */
export function layoutOrbit(e: LayoutEnv): void {
  const { c, sc, K, cx } = e;
  const { H, S, wide } = c;
  const cy = H * 0.47,
    R = wide ? H * 0.36 : S * 0.34,
    sat = sc.icons.slice(1, 5),
    center = S * (wide ? 0.34 : 0.3),
    ps = S * (wide ? 0.22 : 0.19);
  c.body.push(
    `<div id="${c.e("orb")}" class="orb" style="left:${c.px(cx - R)};top:${c.px(cy - R)};width:${c.px(R * 2)};height:${c.px(R * 2)}"><div class="ring dashed" style="inset:0"></div>`
  );
  sat.forEach((key, k) => {
    const ang = (k / sat.length) * Math.PI * 2 - Math.PI / 2,
      x = R + Math.cos(ang) * R,
      y = R + Math.sin(ang) * R;
    c.body.push(
      `<div id="${c.e(`s${k}`)}" class="plate b" style="left:${c.px(x - ps / 2)};top:${c.px(y - ps / 2)};width:${c.px(ps)};height:${c.px(ps)}"><div class="plate-in">${c.icon(key, k % 2 ? "cb" : "")}</div></div>`
    );
    c.from(
      `s${k}`,
      { scale: 0, opacity: 0 },
      { scale: 1, opacity: 1, duration: c.du(0.5), ease: c.mood.pop },
      0.5 + k * 0.15
    );
    c.to(`s${k}`, { rotation: -60, duration: c.d, ease: "none" }, 0);
  });
  c.body.push(`</div>`);
  c.from("orb", { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.7), ease: c.mood.ease }, 0.2);
  c.to("orb", { rotation: 60, duration: c.d, ease: "none" }, 0);
  c.plate("p", cx, cy, center, K ? c.icon(K) : "", "", 0.05);
}
