import { mkdtemp, readFile, writeFile, chmod } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  checkProsody,
  defaultVoice,
  findPythonWithEdgeTts,
  parseSubtitles,
  pickVoice,
  synthesize
} from "../src/index.js";

describe("tts", () => {
  it("elige voz por idioma y valida el formato", () => {
    expect(pickVoice("ca")).toBe("ca-ES-JoanaNeural");
    expect(pickVoice(null)).toBe("es-ES-AlvaroNeural");
    expect(() => pickVoice("es", "x; rm -rf /")).toThrow();
  });
  it.skipIf(process.platform === "win32")("pasa el texto por archivo, sin shell", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const fake = path.join(d, "fake-edge-tts");
    await writeFile(
      fake,
      `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --file) f="$2";; --write-media) o="$2";; --write-subtitles) s="$2";; esac; shift; done\ncp "$f" "$o"\nprintf '1\\n00:00:00,000 --> 00:00:01,500\\nHola mundo\\n\\n2\\n00:00:01,500 --> 00:00:03,000\\nSegunda frase\\n\\n' > "$s"\n`
    );
    await chmod(fake, 0o755);
    const out = path.join(d, "o.mp3");
    const evil = '$(touch /tmp/pwned); `id` "quote"';
    // wordTimings:false: la prueba usa la CLI falsa aunque la máquina tenga edge_tts instalado (si no, hablaría con el servicio real)
    const r = await synthesize({
      text: evil,
      outPath: out,
      voice: "es-ES-ElviraNeural",
      command: fake,
      wordTimings: false
    });
    expect(await readFile(out, "utf8")).toBe(evil);
    expect(r.cues).toEqual([
      { start: 0, end: 1.5, text: "Hola mundo" },
      { start: 1.5, end: 3, text: "Segunda frase" }
    ]);
    expect(r.source).toBe("sentences");
  });

  it("ritmo y tono se validan y viajan a la CLI; si la voz elegida falla se repite con la de por defecto", async () => {
    expect(() => checkProsody("+5%", "-2Hz")).not.toThrow();
    for (const bad of [
      ["5%", "+0Hz"],
      ["+5%; id", "+0Hz"],
      ["+5%", "+2"],
      ["+100%", "+0Hz"]
    ])
      expect(() => checkProsody(bad[0]!, bad[1]!)).toThrow();
    expect(defaultVoice("es")).toBe("es-ES-AlvaroNeural");
    expect(defaultVoice("en")).toBe("en-US-AriaNeural");
    if (process.platform === "win32") return;
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const fake = path.join(d, "fake-edge-tts"),
      log = path.join(d, "args.log");
    await writeFile(
      fake,
      `#!/bin/sh\necho "$@" >> "${log}"\nfor a in "$@"; do [ "$a" = "es-ES-RetiradaNeural" ] && exit 1; done\nwhile [ $# -gt 0 ]; do case "$1" in --file) f="$2";; --write-media) o="$2";; esac; shift; done\ncp "$f" "$o"\n`
    );
    await chmod(fake, 0o755);
    const out = path.join(d, "o.mp3");
    await synthesize({
      text: "Hola.",
      outPath: out,
      voice: "es-ES-RetiradaNeural",
      fallbackVoice: "es-ES-ElviraNeural",
      command: fake,
      wordTimings: false,
      rate: "+5%",
      pitch: "-2Hz"
    });
    const calls = (await readFile(log, "utf8")).trim().split("\n");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("es-ES-RetiradaNeural");
    expect(calls[1]).toContain("--voice es-ES-ElviraNeural");
    expect(calls[1]).toContain("--rate=+5%");
    expect(calls[1]).toContain("--pitch=-2Hz");
    // sin voz de respaldo, el fallo se propaga
    await expect(
      synthesize({ text: "Hola.", outPath: out, voice: "es-ES-RetiradaNeural", command: fake, wordTimings: false })
    ).rejects.toThrow();
  });

  it("parsea SRT y VTT, ignora bloques corruptos", () => {
    expect(
      parseSubtitles(
        "1\r\n00:00:01,250 --> 00:00:02,000\r\n<b>Hola</b>\r\nmundo\r\n\r\n2\r\nbasura\r\n\r\n3\r\n00:00:03.000 --> 00:00:02.000\r\nal revés\r\n"
      )
    ).toEqual([{ start: 1.25, end: 2, text: "Hola mundo" }]);
    expect(parseSubtitles("WEBVTT\n\n00:00:00.500 --> 00:00:01.000\nvtt\n")).toEqual([
      { start: 0.5, end: 1, text: "vtt" }
    ]);
    expect(parseSubtitles("")).toEqual([]);
  });

  const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
  const hasPython = (() => {
    try {
      execFileSync("python3", ["--version"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();

  describe.skipIf(!hasPython || process.platform === "win32")(
    "tiempos por palabra (biblioteca Python simulada)",
    () => {
      const withEnv = async <T>(env: Record<string, string>, fn: () => Promise<T>) => {
        const old = { ...process.env };
        Object.assign(process.env, env);
        try {
          return await fn();
        } finally {
          for (const k of Object.keys(env)) {
            if (old[k] === undefined) delete process.env[k];
            else process.env[k] = old[k];
          }
        }
      };
      it("usa WordBoundary, devuelve un cue por palabra y escribe el audio", async () => {
        await withEnv({ PYTHONPATH: FIXTURES }, async () => {
          const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
          const out = path.join(d, "o.mp3");
          const r = await synthesize({
            text: "Hola mundo. Adiós, amigos",
            outPath: out,
            voice: "es-ES-ElviraNeural",
            command: "/no/existe"
          });
          expect(r.source).toBe("words");
          expect(r.cues.map((c) => c.text)).toEqual(["Hola", "mundo", "Adiós", "amigos"]);
          expect(r.cues[1]!.start).toBeCloseTo(0.35, 2);
          expect(r.cues[1]!.end).toBeCloseTo(0.65, 2);
          expect((await readFile(out)).toString()).toBe("ID3FAKE");
        });
      });
      it("si la biblioteca es antigua (sin WordBoundary) cae a la CLI por frases", async () => {
        await withEnv({ PYTHONPATH: FIXTURES, FAKE_EDGE_TTS_OLD: "1" }, async () => {
          const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
          const fake = path.join(d, "fake-edge-tts");
          await writeFile(
            fake,
            `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --write-media) o="$2";; --write-subtitles) s="$2";; esac; shift; done\necho x > "$o"\nprintf '1\\n00:00:00,000 --> 00:00:02,000\\nHola mundo\\n\\n' > "$s"\n`
          );
          await chmod(fake, 0o755);
          const r = await synthesize({
            text: "Hola mundo",
            outPath: path.join(d, "o.mp3"),
            voice: "es-ES-ElviraNeural",
            command: fake
          });
          expect(r.source).toBe("sentences");
          expect(r.cues).toEqual([{ start: 0, end: 2, text: "Hola mundo" }]);
        });
      });
      it("wordTimings=false no usa Python", async () => {
        await withEnv({ PYTHONPATH: FIXTURES }, async () => {
          const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
          const fake = path.join(d, "fake-edge-tts");
          await writeFile(
            fake,
            `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --write-media) o="$2";; esac; shift; done\necho x > "$o"\n`
          );
          await chmod(fake, 0o755);
          const r = await synthesize({
            text: "Hola",
            outPath: path.join(d, "o.mp3"),
            voice: "es-ES-ElviraNeural",
            command: fake,
            wordTimings: false
          });
          expect(r).toEqual({ cues: [], source: "none" });
        });
      });
      it("detecta qué Python tiene edge_tts", async () => {
        await withEnv({ PYTHONPATH: FIXTURES }, async () => {
          expect((await findPythonWithEdgeTts())?.cmd).toBe("python3");
        });
        expect(await findPythonWithEdgeTts("/no/existe/python")).toBeUndefined();
      });
    }
  );
});
