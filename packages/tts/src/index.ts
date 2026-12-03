import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const VOICE = /^[a-z]{2,3}-[A-Za-z]{2,4}(-[A-Za-z0-9]+)?-[A-Za-z0-9]+Neural$/;

const DEFAULT_VOICES: Record<string, string> = {
  es: "es-ES-ElviraNeural", ca: "ca-ES-JoanaNeural", en: "en-US-AriaNeural", fr: "fr-FR-DeniseNeural", de: "de-DE-KatjaNeural", pt: "pt-PT-RaquelNeural", it: "it-IT-ElsaNeural"
};
export function pickVoice(language: string | null | undefined, override = ""): string {
  const v = override || DEFAULT_VOICES[(language ?? "es").slice(0, 2).toLowerCase()] || DEFAULT_VOICES.es!;
  if (!VOICE.test(v)) throw new Error(`Voz no válida: ${v}`);
  return v;
}

export interface Cue { start: number; end: number; text: string }

const TS = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/;
const toSec = (m: RegExpMatchArray) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]!.padEnd(3, "0")) / 1000;

/** Interpreta SRT/VTT (frases o palabras) y descarta cues vacíos o con tiempos incoherentes. */
export function parseSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i]!.split("-->");
    const ma = a?.match(TS), mb = b?.match(TS);
    const body = lines.slice(i + 1).join(" ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (!ma || !mb || !body) continue;
    const start = toSec(ma), end = toSec(mb);
    if (end > start) cues.push({ start, end, text: body });
  }
  return cues;
}

export interface SynthesizeResult { cues: Cue[] }

export interface SynthesizeOptions { text: string; outPath: string; voice: string; command?: string; timeoutMs?: number }

/** Edge TTS. Aviso: el texto se envía al servicio online de Microsoft (no es 100 % local). */
export async function synthesize(o: SynthesizeOptions): Promise<SynthesizeResult> {
  if (!VOICE.test(o.voice)) throw new Error(`Voz no válida: ${o.voice}`);
  if (!o.text.trim()) throw new Error("Texto vacío");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-tts-"));
  try {
    const txt = path.join(dir, "in.txt");
    await writeFile(txt, o.text, "utf8");
    // execFile sin shell + texto vía archivo: el contenido externo nunca forma parte de la línea de comandos.
    const srt = path.join(dir, "out.srt");
    await run(o.command ?? "edge-tts", ["--file", txt, "--voice", o.voice, "--write-media", o.outPath, "--write-subtitles", srt, "--no-progress"],
      { timeout: o.timeoutMs ?? 120_000, windowsHide: true });
    if ((await stat(o.outPath)).size === 0) throw new Error("Edge TTS generó un archivo vacío");
    // Los tiempos son opcionales: si faltan, el renderizador reparte los subtítulos por longitud.
    const cues = await readFile(srt, "utf8").then(parseSubtitles, () => [] as Cue[]);
    return { cues };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
