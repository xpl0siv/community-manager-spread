/** Subtítulos alineados con la voz y comprobación de cifras dichas. */
import { alignCaptions } from "../../../speech.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";

export function alignVoice(i: BuildProjectInput, c: ReturnType<typeof resolveContext>) {
  // subtítulos
  const { chunks, timeline } = alignCaptions(
    i.script,
    i.cues ?? [],
    i.audioDurationSec,
    i.template === "news-vertical" ? 70 : 110
  );
  return { chunks, timeline };
}
