/**
 * Genera el vídeo de ejemplo «Cómo funciona» con NUESTRO motor (plan nativo + cms-render), sin fotos ni servicios externos.
 *   node --import tsx tools/make-demo-video.ts [--voice] [--lang es|en] [--out docs/media]
 * Sin --voice el vídeo es mudo (subtítulos + efectos de sonido sintéticos); con --voice usa Edge TTS (`edge-tts`, necesita Internet).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildNativePlan, nativeBinary, renderNative } from "../packages/renderer/src/index.js";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const val = (n: string, d: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : d;
};
const lang = val("lang", "es"),
  out = val("out", "docs/media"),
  voice = flag("voice");

const TEXT: Record<string, { title: string; script: string; voice: string }> = {
  es: {
    title: "Cómo funciona SPREAD",
    voice: "es-ES-AlvaroNeural",
    script:
      "Community Manager Spread convierte una noticia en un vídeo vertical listo para tus redes. Primero eliges la fuente: un tema, una dirección web, un feed RSS o tu propio texto. Ollama, en tu equipo, escribe un guion fiel a los hechos y tú lo apruebas. Después se genera la voz y el motor nativo en Rust renderiza el vídeo en pocos segundos. Tú lo revisas, y solo entonces se reparte a YouTube, Instagram, TikTok y más. Todo es local, con 834 feeds catalogados y sin enviar tus datos a ningún servidor."
  },
  en: {
    title: "How SPREAD works",
    voice: "en-US-AndrewNeural",
    script:
      "Community Manager Spread turns a news story into a vertical video ready for your socials. First you pick the source: a topic, a web address, an RSS feed or your own text. Ollama, running on your machine, writes a script faithful to the facts, and you approve it. Then the voice is generated and the native Rust engine renders the video in a few seconds. You review it, and only then it is shared to YouTube, Instagram, TikTok and more. Everything is local, with 834 catalogued feeds and no data sent to any server."
  }
};
const t = TEXT[lang];
if (!t) throw new Error(`Idioma no soportado: ${lang} (es|en)`);
if (!nativeBinary())
  throw new Error(
    "Falta cms-render: compílalo (cd native/cms-render && cargo build --release) o define CMS_RENDER_BIN"
  );

mkdirSync(out, { recursive: true });
const work = path.join(out, `.work-${lang}`);
mkdirSync(work, { recursive: true });
const audio = path.join(work, voice ? "voice.mp3" : "silence.wav");
let duration = Math.round((t.script.split(/\s+/).length / 2.4) * 10) / 10; // ≈ 2,4 palabras/s
if (voice) {
  const txt = path.join(work, "script.txt");
  writeFileSync(txt, t.script, "utf8");
  execFileSync("edge-tts", ["--voice", t.voice, "--file", txt, "--write-media", audio], { stdio: "inherit" });
  duration = parseFloat(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audio], {
      encoding: "utf8"
    })
  );
} else {
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=44100:cl=mono",
    "-t",
    String(duration),
    audio
  ]);
}

const { plan, result } = buildNativePlan({
  template: "news-vertical",
  projectDir: work,
  title: t.title,
  script: t.script,
  language: lang,
  audioPath: path.resolve(audio),
  audioDurationSec: duration,
  category: "technology",
  dataPoints: [{ label: lang === "es" ? "Feeds catalogados" : "Catalogued feeds", value: 834 }],
  viral: { hook: true, punch: true, sfx: true, cta: true }
});
const mp4 = path.join(out, `como-funciona-${lang}${voice ? "-voz" : ""}.mp4`);
await renderNative({ plan, output: path.resolve(mp4), planPath: path.join(work, "plan.json"), crf: 26 });
console.log(
  `✔ ${mp4} · ${result.durationSec.toFixed(1)} s · ${result.scenes} escenas (${result.sceneLayouts.join(", ")})${voice ? "" : " · sin voz"}`
);
