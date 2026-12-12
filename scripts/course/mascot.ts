/** El «?» en pixel-art del narrador (misma cuadrícula que los vídeos), con o sin la mueca de «ojo». Compartido por el logo y el banner. */
export const GRID = [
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

/** SVG del narrador de `9·cell` × `14·cell`; con `grimace` se ladea 9°, entorna los ojos y frunce el ceño. */
export function mascotSvg(cell: number, dark: string, grimace: boolean): string {
  const w = 9 * cell,
    h = GRID.length * cell;
  const rect = (x: number, y: number, c: string) =>
    `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${c}"/>`;
  const out: string[] = [];
  GRID.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === "." || (grimace && ch === "E")) return;
      out.push(rect(x, y, ch === "E" || ch === "M" ? dark : "#ffffff"));
    })
  );
  if (grimace) {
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
  const tilt = grimace ? `rotate(-9 ${w / 2} ${h / 2})` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><g transform="${tilt}">${out.join("")}</g></svg>`;
}
