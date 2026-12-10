import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { synthesize, type Cue, type SynthesizeOptions, type SynthesizeResult } from "./index.js";

const run = promisify(execFile);

/**
 * VOZ EN PARTES CONCURRENTES. Edge TTS tarda casi lo mismo por petición sea cual sea el texto (la mayor parte es red): un guion de 230 palabras
 * en una sola petición espera ≈ 3× más que tres peticiones de ≈ 75 palabras a la vez. Se reparte el guion en partes por FRASES (nunca se corta una),
 * se sintetizan a la vez, se unen con ffmpeg y las marcas de tiempo de cada parte se desplazan lo que duran las anteriores. Si algo falla se
 * vuelve a la síntesis de una sola petición (siempre correcta).
 */
export function splitForTts(text: string, parts: number): string[] {
  // fin de frase = . ! ? … seguido de espacio y de mayúscula, cifra o signo de apertura: «EE.UU. fue» o «3.5» no cortan (cada parte es una
  // petición de voz distinta: un corte a mitad de frase rompe la entonación)
  const flat = text.replace(/\s+/g, " ").trim();
  const sentences = flat
    .split(/(?<=[.!?…])\s+(?=[¿¡"«“A-ZÁÉÍÓÚÑÜ0-9])/)
    .filter(Boolean)
    .map((s, i, a) => (i < a.length - 1 ? `${s} ` : s));
  if (!sentences.length) return [flat];
  const n = Math.max(1, Math.min(parts, sentences.length));
  if (n === 1) return [text.replace(/\s+/g, " ").trim()];
  const total = sentences.reduce((a, s) => a + s.length, 0);
  const out: string[] = [];
  let cur = "";
  let acc = 0;
  sentences.forEach((s, i) => {
    cur += s;
    acc += s.length;
    // se corta al alcanzar la parte proporcional, y siempre queda al menos una frase para cada parte que falta
    const need = n - 1 - out.length; // partes que faltan tras cerrar esta
    const remaining = sentences.length - 1 - i;
    if (need > 0 && remaining >= need && (acc >= (total * (out.length + 1)) / n || remaining === need)) {
      out.push(cur.trim());
      cur = "";
    }
  });
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

/** Une las marcas de tiempo de varias partes: cada una se desplaza lo que duran las anteriores. */
export function mergeCues(parts: { cues: Cue[]; durationSec: number }[]): Cue[] {
  const out: Cue[] = [];
  let offset = 0;
  for (const p of parts) {
    for (const c of p.cues)
      out.push({ start: +(c.start + offset).toFixed(3), end: +(c.end + offset).toFixed(3), text: c.text });
    offset += p.durationSec;
  }
  return out;
}

export interface ParallelOptions extends SynthesizeOptions {
  ffmpeg?: string;
  ffprobe?: string;
  /** Partes máximas a la vez (1 = una sola petición). */
  maxParts?: number;
  /** Palabras mínimas por parte: un guion corto no se parte. */
  minWordsPerPart?: number;
  /** Voces que se INTERCALAN, una por parte y por frases completas (p. ej. Álvaro y Elvira). Con ≥ 2 el guion se reparte en 2-6 partes. */
  voices?: string[];
  onProgress?: (done: number, total: number) => void;
  /** Para pruebas. */
  deps?: {
    synth?: (o: SynthesizeOptions) => Promise<SynthesizeResult>;
    duration?: (file: string) => Promise<number>;
    concat?: (files: string[], out: string) => Promise<void>;
  };
}

async function probeDuration(ffprobe: string, file: string): Promise<number> {
  const { stdout } = await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], {
    windowsHide: true,
    timeout: 30_000
  });
  const d = Number(String(stdout).trim());
  if (!Number.isFinite(d) || d <= 0) throw new Error("duración de audio no válida");
  return d;
}
async function concatAudio(ffmpeg: string, files: string[], out: string, dir: string): Promise<void> {
  const list = path.join(dir, "list.txt");
  await writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  await run(ffmpeg, ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out], {
    windowsHide: true,
    timeout: 60_000
  });
}

export async function synthesizeParallel(o: ParallelOptions): Promise<SynthesizeResult & { parts: number }> {
  const synth = o.deps?.synth ?? synthesize;
  const words = o.text.split(/\s+/).filter(Boolean).length;
  const duo = (o.voices?.length ?? 0) > 1;
  // con voces intercaladas cada parte ≈ 30 palabras (2-6 partes): así se alternan varias veces; si no, el reparto por velocidad de siempre
  const n = duo
    ? Math.max(2, Math.min(6, Math.round(words / 30)))
    : Math.max(1, Math.min(o.maxParts ?? 3, Math.floor(words / (o.minWordsPerPart ?? 55))));
  const single = async () => {
    o.onProgress?.(0, 1);
    const r = await synth(o);
    o.onProgress?.(1, 1);
    return { ...r, parts: 1 };
  };
  if (n <= 1 || (!o.deps && (!o.ffmpeg || !o.ffprobe))) return single();
  const texts = splitForTts(o.text, n);
  if (texts.length <= 1) return single();
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-ttsp-"));
  try {
    let done = 0;
    o.onProgress?.(0, texts.length);
    const files = texts.map((_, i) => path.join(dir, `p${i}.mp3`));
    const results = await Promise.all(
      texts.map(async (t, i) => {
        const r = await synth({
          ...o,
          text: t,
          outPath: files[i]!,
          ...(duo ? { voice: o.voices![i % o.voices!.length]! } : {})
        });
        o.onProgress?.(++done, texts.length);
        return r;
      })
    );
    const durations = await Promise.all(
      files.map((f) => (o.deps?.duration ? o.deps.duration(f) : probeDuration(o.ffprobe!, f)))
    );
    if (o.deps?.concat) await o.deps.concat(files, o.outPath);
    else await concatAudio(o.ffmpeg!, files, o.outPath, dir);
    const sources = results.map((r) => r.source);
    const source = sources.every((s) => s === "words")
      ? "words"
      : sources.every((s) => s !== "none")
        ? "sentences"
        : "none";
    const cues =
      source === "none" ? [] : mergeCues(results.map((r, i) => ({ cues: r.cues, durationSec: durations[i]! })));
    return { cues, source, parts: texts.length };
  } catch {
    return single(); // cualquier fallo de las partes: vuelve a una sola petición
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
