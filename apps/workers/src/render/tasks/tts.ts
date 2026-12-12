import type { Config } from "@cms/config";
import type { probeMedia } from "@cms/renderer";
import { defaultVoice, pickVoice, type SynthesizeOptions, type SynthesizeResult } from "@cms/tts";
import { recordAverage } from "../../phases.js";
import type { Pool } from "pg";
import type { RenderInput, Tracker, WarnLog } from "../shared.js";

/** Sintetizador de voz (Edge TTS u otro): el mismo contrato que `Deps.tts`. */
export type TtsFn = (
  o: SynthesizeOptions & { onProgress?: (done: number, total: number) => void; voices?: string[] }
) => Promise<SynthesizeResult & { parts?: number }>;

export interface TtsTaskInput {
  id: string;
  input: Pick<RenderInput, "script" | "language" | "voice">;
  config: Pick<
    Config,
    "TTS_VOICE" | "TTS_RATE" | "TTS_PITCH" | "TTS_COMMAND" | "TTS_WORDS" | "TTS_PYTHON" | "FFPROBE_PATH"
  >;
  tts: TtsFn;
  probe: typeof probeMedia;
  log: WarnLog;
  track: Tracker;
  pool: Pool;
  /** Ruta temporal del audio (solo se sustituye el definitivo si el vídeo nuevo pasa la validación). */
  audio: string;
}

export interface TtsResult {
  cues: SynthesizeResult["cues"];
  ttsSource: SynthesizeResult["source"];
  audioInfo: Awaited<ReturnType<typeof probeMedia>>;
  voice: string;
}

// La voz elegida en la revisión del guion (elvira/alvaro) tiene prioridad; si no, la de configuración o el idioma
const VOICE_ALIAS: Record<string, string> = { elvira: "es-ES-ElviraNeural", alvaro: "es-ES-AlvaroNeural" };

/** Sintetiza la voz del guion y mide el audio resultante; la fase «voz» del panel queda en «error» si algo falla. */
export async function synthesizeVoice(o: TtsTaskInput): Promise<TtsResult> {
  const { id, input, config, track } = o;
  const duo = input.voice === "duo"; // Álvaro y Elvira se intercalan frase a frase
  const usedVoice = pickVoice(
    input.language,
    (input.voice && !duo ? VOICE_ALIAS[input.voice] : "") || (duo ? VOICE_ALIAS.alvaro! : config.TTS_VOICE)
  );
  void track.set("voice", { state: "running" });
  // si la voz falla, la fase queda en «error» (el panel no se queda en «Sintetizando» hasta el reintento)
  const {
    cues,
    source: ttsSource,
    parts
  } = await o
    .tts({
      onProgress: (done, total) => void track.set("voice", { state: "running", done, total }),
      text: input.script,
      outPath: o.audio,
      voice: usedVoice,
      ...(duo ? { voices: [VOICE_ALIAS.alvaro!, VOICE_ALIAS.elvira!] } : {}),
      rate: config.TTS_RATE,
      pitch: config.TTS_PITCH,
      fallbackVoice: defaultVoice(input.language),
      command: config.TTS_COMMAND,
      wordTimings: config.TTS_WORDS,
      python: config.TTS_PYTHON || undefined
    })
    .catch(async (e: unknown) => {
      await track.finish("voice", "error").catch(() => undefined);
      throw e;
    });
  // el dúo solo existe si el guion se partió en ≥ 2 trozos; si se cayó a una sola petición (fallo de una parte, sin ffmpeg…) sale todo con Álvaro
  if (duo && parts === 1)
    o.log.warn(
      { id, duoFallback: true },
      "voz dúo: se sintetizó en una sola parte; el vídeo sale con una sola voz (Álvaro)"
    );
  const audioInfo = await o.probe(o.audio, config.FFPROBE_PATH);
  void track.finish("voice").then((ms) => recordAverage(o.pool, "voice", ms));
  return { cues, ttsSource, audioInfo, voice: usedVoice };
}
