/**
 * Logo del canal (800×800): el «?» en pixel-art del narrador, con mueca (la de «ojo») o normal.
 * Uso: OUT=<carpeta> node --import tsx scripts/course/avatar.mts   → <OUT>/logo-mueca.png y logo-normal.png
 */
import { mkdir } from "node:fs/promises";
import { PALETTES } from "../../packages/renderer/src/design.js";
import { renderNative } from "../../packages/renderer/src/index.js";
import type { N } from "../../packages/renderer/src/native.js";
import { grad } from "../../packages/renderer/src/native/composition/paint.js";

const S = 800,
  cell = 44,
  pal = PALETTES.terminal;
// misma cuadrícula que el narrador de los vídeos (X cuerpo, E ojo, M boca)
const GRID = [
  "..XXXXX..",
  ".XXXXXXX.",
  "XXXXXXXXX",
  "XXEEXEEXX",
  "XXEEXEEXX",
  "XXXXXXXXX",
  "XXXMMMXXX",
  "......XXX",
  ".....XXX.",
  "....XXX..",
  "....XXX..",
  ".........",
  "....XXX..",
  "....XXX.."
];
const rect = (x: number, y: number, c: string) =>
  `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${c}"/>`;
const dark = pal.bg0;
function mascot(grimace: boolean): string {
  const out: string[] = [];
  GRID.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      // mueca: los ojos se entornan (alto 0,4) y se dibujan aparte
      if (grimace && ch === "E") return;
      out.push(rect(x, y, ch === "E" || ch === "M" ? dark : "#ffffff"));
    })
  );
  if (grimace) {
    // la misma mueca que hace el narrador cuando la voz dice «ojo»: ojos entornados y ceño fruncido (cejas a ±22°)
    for (const x of [2, 5])
      out.push(`<rect x="${x * cell}" y="${3.8 * cell}" width="${2 * cell}" height="${0.8 * cell}" fill="${dark}"/>`);
    for (const [x, rot] of [
      [1.5, 22],
      [5.5, -22]
    ] as const)
      out.push(
        `<rect x="${x * cell}" y="${2.1 * cell}" width="${2 * cell}" height="${0.7 * cell}" fill="${dark}" transform="rotate(${rot} ${(x + 1) * cell} ${2.45 * cell})"/>`
      );
  }
  return out.join("");
}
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
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><g transform="${g ? `rotate(-9 ${w / 2} ${h / 2})` : ""}">${mascot(g)}</g></svg>`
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
