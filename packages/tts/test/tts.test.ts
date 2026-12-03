import { mkdtemp, readFile, writeFile, chmod } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pickVoice, synthesize } from "../src/index.js";

describe("tts", () => {
  it("elige voz por idioma y valida el formato", () => {
    expect(pickVoice("ca")).toBe("ca-ES-JoanaNeural");
    expect(pickVoice(null)).toBe("es-ES-ElviraNeural");
    expect(() => pickVoice("es", "x; rm -rf /")).toThrow();
  });
  it.skipIf(process.platform === "win32")("pasa el texto por archivo, sin shell", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const fake = path.join(d, "fake-edge-tts");
    await writeFile(fake, `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --file) f="$2";; --write-media) o="$2";; esac; shift; done\ncp "$f" "$o"\n`);
    await chmod(fake, 0o755);
    const out = path.join(d, "o.mp3");
    const evil = '$(touch /tmp/pwned); `id` "quote"';
    await synthesize({ text: evil, outPath: out, voice: "es-ES-ElviraNeural", command: fake });
    expect(await readFile(out, "utf8")).toBe(evil);
  });
});
