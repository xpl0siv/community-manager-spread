import { execFile } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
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

export interface SynthesizeOptions { text: string; outPath: string; voice: string; command?: string; timeoutMs?: number }

/** Edge TTS. Aviso: el texto se envía al servicio online de Microsoft (no es 100 % local). */
export async function synthesize(o: SynthesizeOptions): Promise<void> {
  if (!VOICE.test(o.voice)) throw new Error(`Voz no válida: ${o.voice}`);
  if (!o.text.trim()) throw new Error("Texto vacío");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cms-tts-"));
  try {
    const txt = path.join(dir, "in.txt");
    await writeFile(txt, o.text, "utf8");
    // execFile sin shell + texto vía archivo: el contenido externo nunca forma parte de la línea de comandos.
    await run(o.command ?? "edge-tts", ["--file", txt, "--voice", o.voice, "--write-media", o.outPath, "--no-progress"],
      { timeout: o.timeoutMs ?? 120_000, windowsHide: true });
    if ((await stat(o.outPath)).size === 0) throw new Error("Edge TTS generó un archivo vacío");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
