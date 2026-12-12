/** Subtítulos alineados con la voz. */
import { alignCaptions } from "../../../speech.js";
import type { BuildProjectInput } from "../../../project.js";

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
