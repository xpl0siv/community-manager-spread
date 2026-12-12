/**
 * Banner del canal (2560×1440; YouTube solo enseña de forma segura la franja central de 1546×423).
 * Uso: OUT=<carpeta> node --import tsx scripts/course/banner.mts   → <OUT>/banner.jpg
 */
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { PALETTES } from "../../packages/renderer/src/design.js";
import { renderNative } from "../../packages/renderer/src/index.js";
import type { N } from "../../packages/renderer/src/native.js";
import { text } from "../../packages/renderer/src/concepts/scene/svg.js";
import { grad } from "../../packages/renderer/src/native/composition/paint.js";
import { mascotSvg } from "./mascot.js";

const W = 2560,
  H = 1440,
  pal = PALETTES.terminal;
const out = process.env.OUT ?? "tmp/course/banner";
await mkdir(out, { recursive: true });

const fs = 130,
  cw = 0.56 * fs; // ancho medio de un carácter en negrita
const left = "Por Qué",
  right = "Cae";
const cell = 11,
  mw = 9 * cell,
  mh = 14 * cell,
  gap = 36; // los «?» del narrador sustituyen a ¿ y ?
const total = (left.length + 1 + right.length) * cw + 2 * (mw + gap);
const x0 = (W - total) / 2 + mw + gap; // inicio del texto, tras el «?» de la izquierda
const cy = H / 2 - 200; // el texto se dibuja desde su borde superior: así el conjunto queda centrado en la franja segura
const kids: N[] = [
  { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: grad(160, [0, pal.bg0], [1, pal.bg1]) } },
  // velas decorativas de fondo, tenues y fuera de la franja segura (arriba y abajo)
  ...Array.from({ length: 22 }, (_, i): N => {
    const up = i % 3 !== 0;
    const h = 40 + ((i * 53) % 90);
    return {
      k: "rect",
      x: 90 + i * 112,
      y: i % 2 ? 150 + ((i * 37) % 60) : H - 150 - h - ((i * 29) % 60),
      w: 26,
      h,
      st: { fill: up ? pal.good : pal.bad, opacity: 0.16 }
    };
  }),
  { ...text(x0 + (left.length * cw) / 2, cy, left, fs, 900, "#ffffff", { ha: "center", tw: 2400 }), w: 0 },
  { ...text(x0 + (left.length + 1) * cw + (right.length * cw) / 2, cy, right, fs, 900, pal.bad, { tw: 2400 }), w: 0 },
  text(W / 2, cy + 250, "La bolsa, en 1 minuto y paso a paso.", 70, 600, pal.dim, {
    tw: 2200
  }),
  // los «?» del narrador sustituyen a ¿ y ?: el de la mueca (ladeado) al inicio y el normal al final
  ...[
    { x: x0 - mw - gap, g: true },
    { x: x0 + (left.length + 1 + right.length) * cw + gap, g: false }
  ].map(({ x, g }): N => ({
    k: "svg",
    x,
    y: cy + 75 - mh / 2,
    w: mw,
    h: mh,
    st: { svg: mascotSvg(cell, pal.bg0, g) }
  })),
  { k: "rect", x: W / 2 - 120, y: cy + 362, w: 240, h: 8, st: { fill: pal.a } }
];
const plan = {
  version: 1,
  width: W,
  height: H,
  fps: 25,
  duration: 0.2,
  root: { k: "group", x: 0, y: 0, w: W, h: H, kids }
};
await renderNative({
  plan: plan as never,
  output: "",
  planPath: `${out}/plan.json`,
  snap: [0.04],
  snapDir: out,
  timeoutMs: 60_000
});
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-i",
  `${out}/snap_0.04.png`,
  "-frames:v",
  "1",
  "-q:v",
  "2",
  `${out}/banner.jpg`
]);
console.log(`${out}/banner.jpg`);
