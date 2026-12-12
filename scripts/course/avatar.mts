/**
 * Logo del canal (800×800): el «?» en pixel-art del narrador, con mueca (la de «ojo») o normal.
 * Uso: OUT=<carpeta> node --import tsx scripts/course/avatar.mts   → <OUT>/logo-mueca.png y logo-normal.png
 */
import { mkdir } from "node:fs/promises";
import { PALETTES } from "../../packages/renderer/src/design.js";
import { renderNative } from "../../packages/renderer/src/index.js";
import type { N } from "../../packages/renderer/src/native.js";
import { grad } from "../../packages/renderer/src/native/composition/paint.js";
import { GRID, mascotSvg } from "./mascot.js";

const S = 800,
  cell = 44,
  pal = PALETTES.terminal;

const out = process.env.OUT ?? "tmp/course/avatar";
await mkdir(out, { recursive: true });
for (const [name, g] of [
  ["mueca", true],
  ["normal", false]
] as const) {
  const w = 9 * cell,
    h = GRID.length * cell;
  const kids: N[] = [
    { k: "rect", x: 0, y: 0, w: S, h: S, st: { fill: grad(160, [0, pal.bg1], [1, pal.bg0]) } },
    {
      k: "svg",
      x: (S - w) / 2,
      y: (S - h) / 2,
      w,
      h,
      st: {
        svg: mascotSvg(cell, pal.bg0, g)
      }
    }
  ];
  const plan = {
    version: 1,
    width: S,
    height: S,
    fps: 25,
    duration: 0.2,
    root: { k: "group", x: 0, y: 0, w: S, h: S, kids }
  };
  await mkdir(`${out}/${name}`, { recursive: true });
  await renderNative({
    plan: plan as never,
    output: "",
    planPath: `${out}/${name}.json`,
    snap: [0.04],
    snapDir: `${out}/${name}`,
    timeoutMs: 60_000
  });
  console.log(`${out}/${name}/snap_0.04.png`);
}
