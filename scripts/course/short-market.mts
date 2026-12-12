/**
 * Short vertical con la serie REAL de un índice (cierres mensuales ya descargados en un JSON [["AAAA-MM", cierre], …]).
 * Con BARS=barras.json (una IndicatorScene: barras de porcentajes con la fuente) en lugar de la serie.
 * Uso: SERIES=spx.json node --import tsx scripts/course/short-market.mts   (OUT=dir; REUSE=1; NORENDER=1)
 * La serie no se inventa: viene de Yahoo Finance y el pie de la escena lo dice.
 */
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { synthesizeParallel } from "../../packages/tts/src/index.js";
import { buildNativePlan, renderNative } from "../../packages/renderer/src/index.js";
import type { N } from "../../packages/renderer/src/native/domain/plan.js";
const out = process.env.OUT ?? "tmp/short-market";
mkdirSync(`${out}/proj`, { recursive: true });
const rows = (
  process.env.SERIES ? (JSON.parse(readFileSync(process.env.SERIES, "utf8")) as [string, number][]) : []
).filter(([d]) => d >= "2007-10" && d <= "2013-03");
const points = rows.map(([, c]) => c);
const peak = points[0]!,
  low = Math.min(...points);
const dropPct = ((low / peak - 1) * 100).toFixed(1).replace(".", ",");
const script =
  process.env.SCRIPT ??
  "Comprar y mantener no es seguro. El S&P 500 cayó más de la mitad entre octubre de 2007 y febrero de 2009, con cierres mensuales. Para recuperar una caída del cincuenta por ciento hay que subir un cien por ciento. Tardó hasta marzo de 2013 en volver a su máximo: cinco años y medio. ¿Tú aguantarías una caída así? Dímelo en los comentarios. Esto es educación, no asesoramiento financiero.";
writeFileSync(`${out}/script.txt`, script);
const audio = `${out}/voice.mp3`;
const t = process.env.REUSE
  ? JSON.parse(readFileSync(`${out}/tts.json`, "utf8"))
  : await synthesizeParallel({
      text: script,
      outPath: audio,
      voice: "es-ES-AlvaroNeural",
      voices: ["es-ES-AlvaroNeural"],
      wordTimings: true,
      ffmpeg: "ffmpeg",
      ffprobe: "ffprobe"
    } as never);
writeFileSync(`${out}/tts.json`, JSON.stringify(t));
const dur = parseFloat(
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audio], {
    encoding: "utf8"
  })
);
const market = process.env.MARKET
  ? (JSON.parse(readFileSync(process.env.MARKET, "utf8")) as Record<string, unknown>)
  : {
      ticker: "S&P 500",
      name: "S&P 500",
      currency: "USD",
      mark: { glyph: "S&P" },
      caption: "Yahoo Finance · cierres mensuales",
      changeLabel: `▼ −${dropPct.replace("-", "")} %`,
      source: "Yahoo Finance",
      points,
      dates: rows.map(([d]) => `${d}-28`),
      first: peak,
      last: points[points.length - 1]!,
      changePct: +((points[points.length - 1]! / peak - 1) * 100).toFixed(2),
      high: Math.max(...points),
      low,
      asOf: `${rows[rows.length - 1]?.[0] ?? ""}-28`
    };
const indicator = process.env.BARS
  ? (JSON.parse(readFileSync(process.env.BARS, "utf8")) as Record<string, unknown>)
  : undefined;
const r = buildNativePlan({
  template: "news-vertical",
  projectDir: `${out}/proj`,
  title: process.env.TITLE ?? "¿Comprar y mantener es seguro?",
  script,
  language: "es",
  audioPath: audio,
  audioDurationSec: dur,
  cues: (t as { cues: never[] }).cues,
  category: "economy",
  dataPoints: [],
  images: [],
  ...(indicator ? { indicator } : { market }),
  tutorial: true,
  direction: { palette: "terminal", background: "grid" },
  viral: { hook: false, punch: false, sfx: false, cta: false }
} as never);
// DINAMISMO: una cámara que se acerca a lo que dice cada frase (la escena de datos ocupa todo el vídeo y no puede quedarse quieta)
type Beat = [fx: number, fy: number, zoom: number];
const BEATS: Beat[] = process.env.BEATS
  ? (JSON.parse(process.env.BEATS) as Beat[])
  : indicator
    ? [
        [468, 435, 1.05],
        [520, 441, 1.16],
        [520, 527, 1.16],
        [468, 480, 1.1],
        [468, 435, 1.0],
        [468, 435, 1.0]
      ]
    : [
        [468, 520, 1.0],
        [254, 649, 1.22],
        [254, 649, 1.15],
        [889, 380, 1.22],
        [468, 520, 1.0],
        [468, 520, 1.0]
      ];
const nf = (x: string) =>
  x
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const cueList = (t as { cues: { start: number; text: string }[] }).cues;
const sentences = script.split(/(?<=[.?!])\s+/);
let cur = 0;
const starts = sentences.map((sen) => {
  const w = nf(sen.split(/\s+/)[0]!);
  for (let k = cur; k < Math.min(cueList.length, cur + 12); k++)
    if (nf(cueList[k]!.text) === w) {
      cur = k + sen.split(/\s+/).length;
      return cueList[k]!.start;
    }
  return undefined;
});
const stage = (r.plan.root.kids ?? []).find((n) => n.k === "group" && n.ox === 0.5 && n.oy === 0 && n.w === 936);
if (stage) {
  const cx = 468;
  let prev = { s: 1, x: 0, y: 0 };
  sentences.forEach((_, k) => {
    const at = starts[k];
    const b = BEATS[Math.min(k, BEATS.length - 1)]!;
    if (at === undefined) return;
    // el punto de interés se acerca al centro en horizontal; en vertical la escena solo sube lo justo (sin pisar título ni subtítulos)
    const to = { s: b[2], x: -b[2] * (b[0] - cx) * 0.9, y: -(b[2] - 1) * 550 };
    const d = 0.9,
      e = "power2.inOut";
    stage.tw = [
      ...(stage.tw ?? []),
      { p: "s", f: prev.s, t: to.s, at: Math.max(0, at - 0.1), d, e },
      { p: "x", f: prev.x, t: to.x, at: Math.max(0, at - 0.1), d, e },
      { p: "y", f: prev.y, t: to.y, at: Math.max(0, at - 0.1), d, e }
    ];
    prev = to;
  });
}
// REACCIÓN: los elementos de la escena responden cuando la voz los nombra (destello en la barra, onda en el punto)
const REACT: string[][] = process.env.REACT
  ? (JSON.parse(process.env.REACT) as string[][])
  : indicator
    ? [["bar0", "bar1"], ["bar0"], [], [], [], []]
    : [[], ["trough"], [], ["end"], [], []];
const inner = stage?.kids?.[0]?.kids?.[0];
const all: N[] = [];
const collect = (n: N) => {
  all.push(n);
  (n.kids ?? []).forEach(collect);
};
if (inner) collect(inner);
const bars = all.filter(
  (n) =>
    n.k === "rect" && Math.abs((n.w ?? 0) - 365) < 2 && Math.abs((n.h ?? 0) - 44) < 2 && n.tw?.some((w) => w.p === "sx")
);
const dotWith = (fill: string) =>
  all.find(
    (n) => n.k === "rect" && Math.abs((n.w ?? 0) - 34.8) < 0.5 && (n.st as { fill?: string } | undefined)?.fill === fill
  );
const targets: Record<string, N | undefined> = {
  bar0: bars[0],
  bar1: bars[1],
  trough: dotWith("#ef5350"),
  end: dotWith("#26a69a")
};
const flash = (tg: N, at: number): N =>
  Math.abs((tg.w ?? 0) - 365) < 2
    ? {
        k: "rect",
        x: tg.x!,
        y: tg.y!,
        w: tg.w!,
        h: tg.h!,
        ox: 0.5,
        oy: 0.5,
        st: { fill: "#ffffff", radp: (tg.st as { radp?: number } | undefined)?.radp ?? 0 },
        tw: [
          { p: "op", f: 0, t: 0.6, at, d: 0.2, e: "power2.out" },
          { p: "op", f: 0.6, t: 0, at: at + 0.2, d: 0.6, e: "power2.in" },
          { p: "sy", f: 1, t: 1.5, at, d: 0.25, e: "power2.out" },
          { p: "sy", f: 1.5, t: 1, at: at + 0.25, d: 0.55, e: "power2.in" }
        ]
      }
    : {
        k: "rect",
        x: tg.x! - 22,
        y: tg.y! - 22,
        w: tg.w! + 44,
        h: tg.h! + 44,
        ox: 0.5,
        oy: 0.5,
        st: { fill: "#00000000", bw: 5, bc: "#ffb000", radp: 50 },
        tw: [
          { p: "op", f: 1, t: 0, at, d: 1.1, e: "power2.out" },
          { p: "s", f: 0.5, t: 2.1, at, d: 1.1, e: "power2.out" }
        ]
      };
if (inner)
  REACT.forEach((names, k) => {
    const at = starts[k];
    if (at === undefined) return;
    names.forEach((nm, j) => {
      const tg = targets[nm];
      if (tg) inner.kids = [...(inner.kids ?? []), flash(tg, at + 0.15 + j * 0.9)];
    });
  });
writeFileSync(`${out}/p.json`, JSON.stringify(r.plan));
console.log("dur", dur.toFixed(1), "pts", points.length, "drop", dropPct);
if (!process.env.NORENDER) {
  await renderNative({ plan: r.plan, output: `${out}/v.mp4`, planPath: `${out}/p.json`, crf: 23 });
  console.log("OK");
}
