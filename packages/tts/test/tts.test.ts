import { mkdtemp, readFile, writeFile, chmod } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseSubtitles, pickVoice, synthesize } from "../src/index.js";

describe("tts", () => {
  it("elige voz por idioma y valida el formato", () => {
    expect(pickVoice("ca")).toBe("ca-ES-JoanaNeural");
    expect(pickVoice(null)).toBe("es-ES-ElviraNeural");
    expect(() => pickVoice("es", "x; rm -rf /")).toThrow();
  });
  it.skipIf(process.platform === "win32")("pasa el texto por archivo, sin shell", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const fake = path.join(d, "fake-edge-tts");
    await writeFile(fake, `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --file) f="$2";; --write-media) o="$2";; --write-subtitles) s="$2";; esac; shift; done\ncp "$f" "$o"\nprintf '1\\n00:00:00,000 --> 00:00:01,500\\nHola mundo\\n\\n2\\n00:00:01,500 --> 00:00:03,000\\nSegunda frase\\n\\n' > "$s"\n`);
    await chmod(fake, 0o755);
    const out = path.join(d, "o.mp3");
    const evil = '$(touch /tmp/pwned); `id` "quote"';
    const r = await synthesize({ text: evil, outPath: out, voice: "es-ES-ElviraNeural", command: fake });
    expect(await readFile(out, "utf8")).toBe(evil);
    expect(r.cues).toEqual([{ start: 0, end: 1.5, text: "Hola mundo" }, { start: 1.5, end: 3, text: "Segunda frase" }]);
  });

  it("parsea SRT y VTT, ignora bloques corruptos", () => {
    expect(parseSubtitles("1\r\n00:00:01,250 --> 00:00:02,000\r\n<b>Hola</b>\r\nmundo\r\n\r\n2\r\nbasura\r\n\r\n3\r\n00:00:03.000 --> 00:00:02.000\r\nal revés\r\n"))
      .toEqual([{ start: 1.25, end: 2, text: "Hola mundo" }]);
    expect(parseSubtitles("WEBVTT\n\n00:00:00.500 --> 00:00:01.000\nvtt\n")).toEqual([{ start: 0.5, end: 1, text: "vtt" }]);
    expect(parseSubtitles("")).toEqual([]);
  });
});
