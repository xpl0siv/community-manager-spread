import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const VOICE = /^[a-z]{2,3}-[A-Za-z]{2,4}(-[A-Za-z0-9]+)?-[A-Za-z0-9]+Neural$/;

const DEFAULT_VOICES: Record<string, string> = {
  es: "es-ES-AlvaroNeural",
  ca: "ca-ES-JoanaNeural",
  en: "en-US-AriaNeural",
  fr: "fr-FR-DeniseNeural",
  de: "de-DE-KatjaNeural",
  pt: "pt-PT-RaquelNeural",
  it: "it-IT-ElsaNeural"
};
/** Ritmo y tono de Edge TTS: «+5%» / «-3%» y «+2Hz» / «-4Hz» (nada más: van a la línea de comandos). */
const RATE = /^[+-]\d{1,2}%$/;
const PITCH = /^[+-]\d{1,2}Hz$/;
export function checkProsody(rate: string, pitch: string): void {
  if (!RATE.test(rate)) throw new Error(`Ritmo no válido: ${rate} (formato +5% o -5%)`);
  if (!PITCH.test(pitch)) throw new Error(`Tono no válido: ${pitch} (formato +2Hz o -2Hz)`);
}

/** Voz por defecto de un idioma (la que se usa si la elegida falla). */
export function defaultVoice(language: string | null | undefined): string {
  return DEFAULT_VOICES[(language ?? "es").slice(0, 2).toLowerCase()] ?? DEFAULT_VOICES.es!;
}

export function pickVoice(language: string | null | undefined, override = ""): string {
  const v = override || DEFAULT_VOICES[(language ?? "es").slice(0, 2).toLowerCase()] || DEFAULT_VOICES.es!;
  if (!VOICE.test(v)) throw new Error(`Voz no válida: ${v}`);
  return v;
}

export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TS = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/;
const toSec = (m: RegExpMatchArray) =>
  Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]!.padEnd(3, "0")) / 1000;

/** Interpreta SRT/VTT (frases o palabras) y descarta cues vacíos o con tiempos incoherentes. */
export function parseSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i]!.split("-->");
    const ma = a?.match(TS),
      mb = b?.match(TS);
    const body = lines
      .slice(i + 1)
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!ma || !mb || !body) continue;
    const start = toSec(ma),
      end = toSec(mb);
    if (end > start) cues.push({ start, end, text: body });
  }
  return cues;
}

/** words = tiempos por palabra (biblioteca Python); sentences = por frase (CLI); none = sin tiempos. */
export interface SynthesizeResult {
  cues: Cue[];
  source: "words" | "sentences" | "none";
}

const HELPER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../py/edge_tts_words.py");
export interface PythonCmd {
  cmd: string;
  pre: string[];
}

/** Intérprete de Python que tiene instalado edge_tts (necesario para los tiempos por palabra). */
export async function findPythonWithEdgeTts(override?: string): Promise<PythonCmd | undefined> {
  const candidates: [string, string[]][] = override
    ? [[override, []]]
    : process.platform === "win32"
      ? [
          ["py", ["-3"]],
          ["python", []]
        ]
      : [
          ["python3", []],
          ["python", []]
        ];
  for (const [cmd, pre] of candidates) {
    try {
      await run(cmd, [...pre, "-c", "import edge_tts"], { timeout: 20_000, windowsHide: true });
      return { cmd, pre };
    } catch {
      /* siguiente */
    }
  }
  return undefined;
}

interface RawWord {
  start: number;
  end: number;
  text: string;
}
function parseWords(json: string): Cue[] {
  const arr = JSON.parse(json) as RawWord[];
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(
      (w) =>
        w &&
        typeof w.text === "string" &&
        w.text.trim() &&
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        w.end >= w.start &&
        w.start >= 0
    )
    .map((w) => ({ start: w.start, end: w.end, text: w.text.trim() }));
}

export interface SynthesizeOptions {
  text: string;
  outPath: string;
  voice: string;
  command?: string;
  timeoutMs?: number;
  /** Pedir tiempos por palabra (por defecto sí, si hay Python con edge_tts). */
  wordTimings?: boolean;
  python?: string;
  /** Velocidad (+5%) y tono (-2Hz) de la voz. Por defecto, los de Edge TTS (+0% y +0Hz). */
  rate?: string;
  pitch?: string;
  /** Si la voz elegida falla (p. ej. una voz que Microsoft retiró), se repite una vez con esta. */
  fallbackVoice?: string;
}

/** Edge TTS. Aviso: el texto se envía al servicio online de Microsoft (no es 100 % local). */
export async function synthesize(o: SynthesizeOptions): Promise<SynthesizeResult> {
  try {
    return await synthesizeOnce(o);
  } catch (e) {
    if (!o.fallbackVoice || o.fallbackVoice === o.voice || !VOICE.test(o.fallbackVoice)) throw e;
    return synthesizeOnce({ ...o, voice: o.fallbackVoice });
  }
}

async function synthesizeOnce(o: SynthesizeOptions): Promise<SynthesizeResult> {
  if (!VOICE.test(o.voice)) throw new Error(`Voz no válida: ${o.voice}`);
  const rate = o.rate ?? "+0%",
    pitch = o.pitch ?? "+0Hz";
  checkProsody(rate, pitch);
  if (!o.text.trim()) throw new Error("Texto vacío");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-tts-"));
  try {
    const txt = path.join(dir, "in.txt");
    await writeFile(txt, o.text, "utf8");
    // execFile sin shell + texto vía archivo: el contenido externo nunca forma parte de la línea de comandos.
    // 1) tiempos por palabra con la biblioteca; si no está disponible o falla, 2) subtítulos por frase de la CLI.
    if (o.wordTimings !== false) {
      const py = await findPythonWithEdgeTts(o.python);
      if (py) {
        const words = path.join(dir, "words.json");
        try {
          await run(
            py.cmd,
            [
              ...py.pre,
              HELPER,
              "--file",
              txt,
              "--voice",
              o.voice,
              `--rate=${rate}`,
              `--pitch=${pitch}`,
              "--write-media",
              o.outPath,
              "--write-words",
              words
            ],
            { timeout: o.timeoutMs ?? 120_000, windowsHide: true }
          );
          if ((await stat(o.outPath)).size > 0) {
            const cues = parseWords(await readFile(words, "utf8"));
            if (cues.length) return { cues, source: "words" };
          }
        } catch {
          /* se continúa con la CLI */
        }
      }
    }
    const srt = path.join(dir, "out.srt");
    await run(
      o.command ?? "edge-tts",
      [
        "--file",
        txt,
        "--voice",
        o.voice,
        `--rate=${rate}`,
        `--pitch=${pitch}`,
        "--write-media",
        o.outPath,
        "--write-subtitles",
        srt,
        "--no-progress"
      ],
      { timeout: o.timeoutMs ?? 120_000, windowsHide: true }
    );
    if ((await stat(o.outPath)).size === 0) throw new Error("Edge TTS generó un archivo vacío");
    // Los tiempos son opcionales: si faltan, el renderizador reparte los subtítulos por longitud.
    const cues = await readFile(srt, "utf8").then(parseSubtitles, () => [] as Cue[]);
    return { cues, source: cues.length ? "sentences" : "none" };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export { splitForTts, mergeCues, synthesizeParallel, type ParallelOptions } from "./parallel.js";
