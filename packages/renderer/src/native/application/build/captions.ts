/** Subtítulos alineados con la voz. */
import { alignCaptions, type CaptionChunk } from "../../../speech.js";
import type { BuildProjectInput } from "../../../project.js";
import { r3 } from "../../domain/plan.js";

export function alignVoice(i: BuildProjectInput) {
  // subtítulos
  const { chunks, timeline } = alignCaptions(
    i.script,
    i.cues ?? [],
    i.audioDurationSec,
    i.template === "news-vertical" ? 70 : 110
  );
  return { chunks, timeline };
}

const ENDS_SENTENCE = /[.!?…]["»”')\]]*$/;

/**
 * Trozos de subtítulo tras una portada que los tapa hasta `until` (s). Un trozo que suena ENTERO bajo la portada no se
 * ve; si su frase sigue en el trozo siguiente, se le antepone, para que lo primero que se lea sea la frase completa y no
 * «…cubre por completo el de la vela roja anterior.» (sus palabras ya dichas se ven sin resaltar). Si la unión quedara
 * demasiado larga (> `maxChars`), el trozo siguiente va solo, como antes.
 */
export function joinHiddenChunks(chunks: CaptionChunk[], until: number, maxChars = 105): CaptionChunk[] {
  const out: CaptionChunk[] = [];
  let carry: CaptionChunk | undefined;
  for (const ch of chunks) {
    const end = r3(ch.start + ch.duration);
    if (until > 0 && end <= Math.max(ch.start, until) + 0.3) {
      carry = ENDS_SENTENCE.test(ch.text) ? undefined : ch;
      continue;
    }
    const text = carry ? `${carry.text} ${ch.text}` : ch.text;
    out.push(
      carry && text.length <= maxChars
        ? { text, start: carry.start, duration: r3(end - carry.start), words: [...carry.words, ...ch.words] }
        : ch
    );
    carry = undefined;
  }
  return out;
}
