/**
 * SIMULA el vídeo de CUALQUIER guion (noticia, guion literal o clase) sin voz ni render: qué escena sale y cuándo, cuándo entra cada
 * elemento del dibujo frente a cada frase de la voz, y la misma revisión que hace el worker al renderizar (`lintVideo`): escenas que no se
 * leen, tramos sin cambios, huecos, subtítulos rápidos, cierre sin tiempo y, en las clases, el guion visual de cada concepto.
 *
 *   npm run video:sim -- --file guion.txt [--category economy] [--title "…"] [--rate 2.75] [--snap carpeta]      (noticia o guion literal)
 *   npm run tutorial:sim -- --file guion.txt [--concepts uptrend,shooting,doji] [--snap carpeta]                 (clase)
 *
 * La voz se aproxima (palabras por segundo y pausas en la puntuación); el motor, el director y el guion visual son los REALES. Con --snap y el
 * motor nativo compilado guarda fotogramas en los instantes clave (velas, líneas, señal, toques, confirmación) para mirarlos.
 */
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import {
  buildNativePlan,
  CONCEPTS,
  lintVideo,
  renderNative,
  scheduleSteps,
  selectConcepts,
  tutorialTitle
} from "@cms/renderer";

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const script = (arg("text") ?? (arg("file") ? readFileSync(arg("file")!, "utf8") : "")).replace(/\s+/g, " ").trim();
if (!script) {
  console.error("Uso: npm run tutorial:sim -- --file guion.txt [--concepts id1,id2] [--rate 2.75] [--snap carpeta]");
  process.exit(2);
}
// clase (tutorial) si se piden conceptos o se lanza como tutorial:sim; si no, vídeo normal (noticia o guion literal)
const tutorial =
  !!arg("concepts") || process.env.npm_lifecycle_event === "tutorial:sim" || process.argv.includes("--class");
const known = new Set(CONCEPTS.map((c) => c.id));
const ids = (
  arg("concepts")
    ?.split(",")
    .filter((x) => known.has(x)) ?? selectConcepts(script).map((c) => c.kind)
).slice(0, 4);
const rate = Number(arg("rate") ?? 2.75); // palabras por segundo (Edge TTS es-ES ≈ 2,6-2,9)

// voz aproximada: una palabra cada 1/rate s, con pausas en la puntuación
let t = 0.3;
const cues = script.split(" ").map((w) => {
  const c = { text: w, start: +t.toFixed(2), end: +(t + 0.85 / rate).toFixed(2) };
  t += 1 / rate + (/[.?!…]$/.test(w) ? 0.45 : /[,:;]$/.test(w) ? 0.18 : 0);
  return c;
});
const duration = t + 0.4;
const title =
  arg("title") ??
  (tutorial
    ? tutorialTitle(ids)
    : (script.match(/^.+?[.!?…](?=\s|$)/)?.[0] ?? script).replace(/^[¿¡]/, "").slice(0, 100));
const { plan, result } = buildNativePlan({
  template: "news-vertical",
  projectDir: "/tmp/tutorial-sim",
  title,
  script,
  audioPath: "",
  audioDurationSec: duration,
  cues,
  category: (arg("category") ?? (tutorial ? "economy" : "other")) as never,
  language: "es",
  tutorial: tutorial || undefined,
  concepts: tutorial ? ids : undefined,
  opener: { plan: { k: "group", x: 0, y: 0, w: 1080, h: 1920, kids: [] } }
});

const f = (x?: number) => (x === undefined ? "  —  " : `${x.toFixed(1).padStart(5)}`);
const sents = script.split(/(?<=[.!?…])\s+/);
const startOf = (k: number) => {
  const words = sents.slice(0, k).join(" ").split(" ").filter(Boolean).length;
  return cues[Math.min(words, cues.length - 1)]!.start;
};
console.log(
  `\nTÍTULO: ${title}\n${tutorial ? `CLASE · CONCEPTOS: ${ids.join(", ")}` : "VÍDEO"} · voz ≈ ${duration.toFixed(1)} s (${rate} palabras/s)`
);
console.log("ESCENAS");
for (const s of result.timeline ?? []) console.log(`  ${f(s.start)}–${f(s.end)} s  ${s.layout}`);
console.log("");
console.log("FRASES (cuándo las dice la voz)");
sents.forEach((s, k) =>
  console.log(`  ${String(k).padStart(2)} ${f(startOf(k))} s  ${s.length > 100 ? `${s.slice(0, 99)}…` : s}`)
);
if (result.visual?.length) console.log("\nGUION VISUAL (voz pide → entra en pantalla)");
for (const v of result.visual ?? []) {
  const sch = scheduleSteps(v.steps ?? {}, v.start, v.end);
  const st = v.steps ?? {};
  console.log(`  ■ ${v.label}  ${f(v.start)}–${f(v.end)} s (${(v.end - v.start).toFixed(1)} s)`);
  console.log(`      velas          ${f(v.start + 0.45)}`);
  const rows: [string, number | undefined, number | undefined][] = [
    ["escalera máx/mín", st.swings, sch.swings],
    ["líneas/indicador", st.lines, sch.lines],
    ["toques", st.touches, sch.touches],
    ["toques (repaso)", st.touchesAgain, sch.touchesAgain],
    ["señal/vela clave", st.ring, sch.ring],
    ["confirmación", st.confirm, sch.confirm],
    [st.level ? `nivel «${st.level.word}»` : "nivel", st.level?.t, sch.level]
  ];
  for (const [k, a, b] of rows) if (a !== undefined) console.log(`      ${k.padEnd(15)}${f(a)} → ${f(b)}`);
}
const warns = lintVideo({ script, duration, result });
console.log(warns.length ? `\nAVISOS\n${warns.map((w) => `  · ${w}`).join("\n")}` : "\nAVISOS: ninguno");

const snapDir = arg("snap");
if (snapDir) {
  const at = new Set<number>();
  // un fotograma en mitad de cada escena y en cada elemento del guion visual
  for (const s of result.timeline ?? []) at.add(+((s.start + s.end) / 2).toFixed(2));
  for (const v of result.visual ?? []) {
    at.add(+(v.start + 1.5).toFixed(2));
    for (const x of Object.values(scheduleSteps(v.steps ?? {}, v.start, v.end))) at.add(+(x! + 0.9).toFixed(2));
  }
  await mkdir(snapDir, { recursive: true });
  await renderNative({
    plan: { ...plan, fps: 25 },
    output: "",
    planPath: path.join(snapDir, "plan.json"),
    snap: [...at].sort((a, b) => a - b),
    snapDir,
    bin: process.env.CMS_RENDER_BIN
  });
  console.log(`\nFotogramas en ${snapDir} (snap_<segundo>.png)`);
}
