/**
 * Un vídeo horizontal (16:9) por nivel del catálogo de bolsa, con capítulos de YouTube.
 * Uso: LEVEL=3 node --import tsx scripts/course/level-video.mts   (REUSE=1 reutiliza la voz; NORENDER=1 solo el plan)
 * El guion sale de las fichas de `concept-specs` (sin cifras de mercado); escribe v.mp4 y chapters.txt en OUT.
 */
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { synthesizeParallel } from "../../packages/tts/src/index.js";
import { buildNativePlan, renderNative } from "../../packages/renderer/src/index.js";
import { CONCEPTS, CONCEPT_BY_ID } from "../../packages/renderer/src/concepts/catalog.js";
import { CONCEPT_SPECS } from "../../packages/renderer/src/concept-specs.js";
const L = Number(process.env.LEVEL ?? 1);
const out = process.env.OUT ?? `tmp/course/L${L}`;
mkdirSync(`${out}/proj`, { recursive: true });
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const ids = CONCEPTS.filter((c) => c.level === L).map((c) => c.id);
const parts = ids.map((id) => {
  const c = CONCEPT_BY_ID.get(id)!,
    f = CONCEPT_SPECS[id]!;
  return {
    kind: "block" as const,
    concept: id,
    label: c.label,
    sentences: [
      { role: "def", text: `${c.label}: ${low(c.def)}` },
      { role: "analogia", text: f.analogy },
      { role: "se_ve", text: `Cómo se ve: ${low(f.see)}` },
      { role: "se_lee", text: `Cómo se lee: ${low(f.read)}` },
      { role: "falla", text: `Ojo: ${low(f.fail)}` },
      { role: "regla", text: `Regla práctica: ${low(f.tip)}` }
    ]
  };
});
const fix = (t: string) => t.replace(/\.\.$/, ".");
for (const p of parts) for (const s of p.sentences) s.text = fix(s.text);
const intro = {
  kind: "hook" as const,
  sentences: [
    { role: "gancho", text: `Nivel ${L} del curso de bolsa: ${ids.length} conceptos explicados paso a paso.` }
  ]
};
const outro = {
  kind: "outro" as const,
  sentences: [
    {
      role: "cierre",
      text: "Esto es educación, no asesoramiento financiero. Ninguna señal funciona sola: confírmala siempre con otra herramienta."
    }
  ]
};
const lesson = { parts: [intro, ...parts, outro] };
const script = lesson.parts.flatMap((p) => p.sentences.map((s) => s.text)).join(" ");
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
const title = `Curso de bolsa · Nivel ${L}`;
const r = buildNativePlan({
  template: "news-horizontal",
  projectDir: `${out}/proj`,
  title,
  script,
  language: "es",
  audioPath: audio,
  audioDurationSec: dur,
  cues: (t as { cues: never[] }).cues,
  category: "economy",
  dataPoints: [],
  images: [],
  tutorial: true,
  concepts: ids,
  lesson,
  direction: { palette: "terminal", background: "grid" },
  viral: { hook: false, punch: false, sfx: false, cta: false }
} as never);
// capítulos: instante en que la voz empieza la primera frase de cada bloque
const cues = (t as { cues: { start: number; text: string }[] }).cues;
const nf = (x: string) =>
  x
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
let cur = 0;
const startOfSentence = (text: string) => {
  const w = nf(text.split(/\s+/)[0]!);
  for (let k = cur; k < Math.min(cues.length, cur + 12); k++)
    if (nf(cues[k]!.text) === w) {
      cur = k;
      return cues[k]!.start;
    }
  return undefined;
};
const FIXED: Record<string, string> = { hook: "Introducción", outro: "Resumen y aviso" };
const chapters: { t: number; title: string }[] = [];
for (const p of lesson.parts) {
  const t0 = startOfSentence(p.sentences[0]!.text);
  if (t0 === undefined) throw new Error(`capítulo sin alinear: ${p.sentences[0]!.text}`);
  chapters.push({
    t: p.kind === "hook" ? 0 : t0,
    title: FIXED[p.kind] ?? (p as { label: string }).label
  });
  cur += p.sentences.reduce((a, s) => a + s.text.split(/\s+/).length, 0) - 1;
}
const mmss = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
writeFileSync(`${out}/chapters.txt`, chapters.map((c) => `${mmss(c.t)} ${c.title}`).join("\n"));
writeFileSync(`${out}/p.json`, JSON.stringify(r.plan));
console.log("keys", Object.keys(r), "dur", dur.toFixed(1), "words", script.split(/\s+/).length);
if (!process.env.NORENDER) {
  await renderNative({ plan: r.plan, output: `${out}/v.mp4`, planPath: `${out}/p.json`, crf: 23 });
  console.log("OK");
}
