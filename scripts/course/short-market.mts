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
const market = {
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
writeFileSync(`${out}/p.json`, JSON.stringify(r.plan));
console.log("dur", dur.toFixed(1), "pts", points.length, "drop", dropPct);
if (!process.env.NORENDER) {
  await renderNative({ plan: r.plan, output: `${out}/v.mp4`, planPath: `${out}/p.json`, crf: 23 });
  console.log("OK");
}
