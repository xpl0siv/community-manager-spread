/**
 * Short vertical de bolsa con criterio «Zero to One»: un solo concepto, gancho contrario y cierre para compartir.
 * Uso: node --import tsx scripts/course/short.mts   (OUT=dir; REUSE=1 reutiliza la voz; NORENDER=1 solo el plan)
 * Sin cifras de mercado: el texto sale de la ficha del concepto (`concept-specs`) y del catálogo.
 */
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { synthesizeParallel } from "../../packages/tts/src/index.js";
import { buildNativePlan, renderNative } from "../../packages/renderer/src/index.js";
import { CONCEPT_BY_ID } from "../../packages/renderer/src/concepts/catalog.js";
import { CONCEPT_SPECS } from "../../packages/renderer/src/concept-specs.js";
const id = process.env.CONCEPT ?? "stop_loss";
const out = process.env.OUT ?? `tmp/short/${id}`;
mkdirSync(`${out}/proj`, { recursive: true });
const c = CONCEPT_BY_ID.get(id)!,
  f = CONCEPT_SPECS[id]!;
const lesson = {
  parts: [
    {
      kind: "hook" as const,
      sentences: [
        {
          role: "gancho",
          text: process.env.HOOK ?? "Tu mayor error en bolsa no es comprar mal. Es no saber cuándo salir."
        }
      ]
    },
    {
      kind: "block" as const,
      concept: id,
      label: c.label,
      sentences: [
        { role: "analogia", text: f.analogy },
        { role: "se_ve", text: f.see },
        { role: "se_lee", text: f.read },
        { role: "falla", text: `Ojo: ${f.fail.charAt(0).toLowerCase()}${f.fail.slice(1)}` },
        { role: "regla", text: f.tip }
      ]
    },
    {
      kind: "outro" as const,
      sentences: [
        {
          role: "cierre",
          text:
            process.env.CLOSE ?? "Envíaselo a quien compra sin plan. Esto es educación, no asesoramiento financiero."
        }
      ]
    }
  ]
};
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
const r = buildNativePlan({
  template: "news-vertical",
  projectDir: `${out}/proj`,
  title: process.env.TITLE ?? "Cuándo salir de una compra",
  script,
  language: "es",
  audioPath: audio,
  audioDurationSec: dur,
  cues: (t as { cues: never[] }).cues,
  category: "economy",
  dataPoints: [],
  images: [],
  tutorial: true,
  concepts: [id],
  lesson,
  direction: { palette: "terminal", background: "grid" },
  viral: { hook: false, punch: false, sfx: false, cta: false }
} as never);
writeFileSync(`${out}/p.json`, JSON.stringify(r.plan));
console.log("dur", dur.toFixed(1), "words", script.split(/\s+/).length);
if (!process.env.NORENDER) {
  await renderNative({ plan: r.plan, output: `${out}/v.mp4`, planPath: `${out}/p.json`, crf: 23 });
  console.log("OK");
}
