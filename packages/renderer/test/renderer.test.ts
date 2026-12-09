import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildProject,
  esc,
  hyperframesDoctor,
  localHyperframesBin,
  probeMedia,
  renderProject,
  validateVideo
} from "../src/index.js";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("html", () => {
  it("escapa HTML", () => {
    expect(esc(`<script>"'&`)).toBe("&lt;script&gt;&quot;&#39;&amp;");
  });
  it("localiza el CLI fijado de HyperFrames", () => {
    expect(localHyperframesBin()).toMatch(/hyperframes/);
  });
});

describe("validateVideo", () => {
  const rules = {
    width: 1080,
    height: 1920,
    minDurationSec: 3,
    maxDurationSec: 180,
    requireAudio: true,
    videoCodec: "h264"
  };
  it("acepta un vídeo correcto y lista todos los problemas de uno malo", () => {
    expect(
      validateVideo(
        { durationSec: 10, width: 1080, height: 1920, videoCodec: "h264", audioCodec: "aac", sizeBytes: 5 },
        rules
      )
    ).toEqual([]);
    expect(
      validateVideo({ durationSec: 1, width: 640, height: 480, videoCodec: "vp9", sizeBytes: 0 }, rules)
    ).toHaveLength(5);
  });
});

describe.skipIf(!hasFfmpeg)("ffprobe real", () => {
  it("sondea un archivo generado con ffmpeg", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const f = path.join(d, "t.mp4");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=1080x1920:d=4",
      "-f",
      "lavfi",
      "-i",
      "sine=d=4",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      f
    ]);
    const i = await probeMedia(f);
    expect(i).toMatchObject({ width: 1080, height: 1920, videoCodec: "h264", audioCodec: "aac" });
    expect(i.durationSec).toBeGreaterThan(3.5);
  });
});

// Render completo con Chrome headless: lento, solo con RUN_RENDER_TESTS=1.
describe.skipIf(!hasFfmpeg || process.env.RUN_RENDER_TESTS !== "1")("HyperFrames real", () => {
  it("renderiza la plantilla a MP4 válido", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    const audio = path.join(d, "a.mp3");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:d=3", audio]);
    const proj = path.join(d, "proj");
    const info = await buildProject({
      template: "news-vertical",
      projectDir: proj,
      title: "Prueba <b>& título</b>",
      script: "Primera frase de prueba. Segunda frase de prueba.",
      audioPath: audio,
      audioDurationSec: 3,
      language: "es"
    });
    expect(await readFile(path.join(proj, "index.html"), "utf8")).not.toContain("<b>");
    const out = path.join(d, "out.mp4");
    await renderProject({ projectDir: proj, output: out });
    const m = await probeMedia(out);
    expect(
      validateVideo(m, {
        width: info.width,
        height: info.height,
        minDurationSec: 3,
        maxDurationSec: 30,
        requireAudio: true,
        videoCodec: "h264"
      })
    ).toEqual([]);
  }, 300_000);
  it("hyperframes doctor responde", async () => {
    expect((await hyperframesDoctor()).output.length).toBeGreaterThan(0);
  }, 120_000);
});

describe("Chrome de la imagen Docker para HyperFrames", () => {
  it("usa el Chrome indicado en chrome-path con un HOME temporal; sin HYPERFRAMES_HOME no toca nada", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { chromeFromImage, hyperframesReady } = await import("../src/hyperframes.js");
    const home = mkdtempSync(path.join(os.tmpdir(), "hfimg-"));
    const exe = path.join(home, "chrome");
    writeFileSync(exe, "");
    expect(chromeFromImage("")).toBeUndefined();
    expect(hyperframesReady("")).toBe(true); // fuera de Docker: la CLI local gestiona su Chrome
    expect(chromeFromImage(home)).toBeUndefined(); // sin chrome-path: la imagen se construyó sin HYPERFRAMES=true
    expect(hyperframesReady(home)).toBe(false);
    writeFileSync(path.join(home, "chrome-path"), `${exe}\n`);
    expect(chromeFromImage(home)).toEqual({ exe, home: path.join(os.tmpdir(), "hfh") });
    expect(hyperframesReady(home)).toBe(true);
    writeFileSync(path.join(home, "chrome-path"), path.join(home, "no-existe"));
    expect(hyperframesReady(home)).toBe(false); // ruta que ya no existe
  });
});
