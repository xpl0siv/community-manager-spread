import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { analyzeArticle } from "@cms/ai";
import type { Config } from "@cms/config";
import {
  buildNativePlan,
  buildProject,
  type BuildProjectInput,
  lintProject,
  nativeBinary,
  probeMedia,
  renderNative,
  renderProject,
  validateVideo
} from "@cms/renderer";
import { pickVoice, synthesize } from "@cms/tts";

const run = promisify(execFile);
import { DEMO_ARTICLE as DEMO } from "./demo.js";
const SCRIPT =
  "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto. Las obras empezarán en septiembre y costarán 1,2 millones de euros.";

/** Pruebas de extremo a extremo de cada pieza, sin base de datos. Salen con código 1 si algo falla. */
export async function selfTest(
  cmd: "ai:test" | "tts:test" | "render:test" | "render:bench",
  c: Config,
  flags: Record<string, string> = {}
): Promise<void> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "cms-selftest-"));
  const t0 = Date.now();
  const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
  try {
    if (cmd === "ai:test") {
      console.log(
        `Modelo: ${c.OLLAMA_MODEL || "(sin definir)"}  ·  ${c.OLLAMA_BASE_URL}  ·  contexto ${c.OLLAMA_NUM_CTX}  ·  modo ${c.AI_MODE}`
      );
      const { analysis, droppedFacts, stats, attempts, retryErrors } = await analyzeArticle(DEMO, {
        baseUrl: c.OLLAMA_BASE_URL,
        model: c.OLLAMA_MODEL,
        numCtx: c.OLLAMA_NUM_CTX,
        allowRemote: c.ALLOW_REMOTE_OLLAMA,
        mode: c.AI_MODE
      });
      console.log(`OK en ${secs()}`);
      console.log(
        `  categoría: ${analysis.category} · lugar: ${analysis.location?.name ?? "—"} · urgencia: ${analysis.urgency} · revisión humana: ${analysis.needsHumanReview}`
      );
      console.log(`  dirección: ${JSON.stringify(analysis.direction ?? "(ninguna: se inferirá)")}`);
      console.log(
        `  escenas (${analysis.scenes.length}): ${analysis.scenes.map((s) => s.layout).join(", ") || "(ninguna: se inferirán)"}`
      );
      console.log(`  hechos verificados: ${analysis.facts.length} (descartados por no ser literales: ${droppedFacts})`);
      if ((attempts ?? 1) > 1)
        console.log(
          `  ⚠ REINTENTO: la 1.ª respuesta no cumplió el formato y se pidió otra (el tiempo se duplica). Motivo: ${retryErrors?.join(" | ")}`
        );
      if (stats)
        console.log(
          `  tiempos Ollama: carga ${stats.loadMs} ms · prompt ${stats.promptTokens} tok en ${stats.promptMs} ms · salida ${stats.outputTokens} tok en ${(stats.outputMs / 1000).toFixed(1)} s (${stats.tokensPerSec} tok/s) · total ${(stats.totalMs / 1000).toFixed(1)} s`
        );
      console.log(`  guion: ${analysis.script}`);
      return;
    }
    if (cmd === "tts:test") {
      const out = path.join(tmp, "voz.mp3");
      const r = await synthesize({
        text: SCRIPT,
        outPath: out,
        voice: pickVoice("es", c.TTS_VOICE),
        command: c.TTS_COMMAND,
        wordTimings: c.TTS_WORDS,
        python: c.TTS_PYTHON || undefined
      });
      const info = await probeMedia(out, c.FFPROBE_PATH);
      console.log(
        `OK en ${secs()}: ${info.durationSec.toFixed(1)} s de audio · tiempos: ${r.source} (${r.cues.length} segmentos)`
      );
      if (r.source !== "words")
        console.log(
          "  aviso: sin tiempos por palabra (los subtítulos resaltarán por frase). Revisa TTS_WORDS y que Python tenga edge_tts."
        );
      return;
    }
    // render:test — sin IA ni voz: audio sintético, para aislar HyperFrames/FFmpeg/Chrome.
    const audio = path.join(tmp, "a.mp3");
    await run(
      c.FFMPEG_PATH,
      ["-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=8", "-c:a", "libmp3lame", audio],
      { windowsHide: true }
    );
    const dir = path.join(tmp, "proj");
    const demoInput: BuildProjectInput = {
      template: "news-vertical" as const,
      projectDir: dir,
      title: DEMO.title,
      script: SCRIPT,
      audioPath: audio,
      audioDurationSec: 8,
      cues: [
        {
          start: 0.2,
          end: 3.8,
          text: "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto."
        },
        { start: 4.2, end: 7.8, text: "Las obras empezarán en septiembre y costarán 1,2 millones de euros." }
      ],
      language: "es",
      category: "local",
      urgency: 0.2,
      location: "Valencia",
      sourceLabel: "example.com",
      images: []
    };
    const proj = await buildProject(demoInput);
    if (cmd === "render:bench") {
      await bench(c, dir, tmp, proj, demoInput);
      return;
    }
    if (c.RENDER_ENGINE !== "hyperframes" && nativeBinary()) {
      const nb = buildNativePlan(demoInput);
      const out = path.join(tmp, "nativo.mp4");
      const tn = Date.now();
      await renderNative({
        plan: { ...nb.plan, fps: c.RENDER_FPS },
        output: out,
        planPath: path.join(tmp, "plan.json"),
        ffmpeg: c.FFMPEG_PATH,
        encoder: c.RENDER_NATIVE_ENCODER
      });
      console.log(
        `Render NATIVO: ${((Date.now() - tn) / 1000).toFixed(1)} s (${c.RENDER_NATIVE_ENCODER}, ${c.RENDER_FPS} fps)`
      );
      const info = await probeMedia(out, c.FFPROBE_PATH);
      const bad = validateVideo(info, {
        width: nb.result.width,
        height: nb.result.height,
        minDurationSec: 3,
        maxDurationSec: 180,
        requireAudio: true,
        videoCodec: "h264"
      });
      if (bad.length) throw new Error(`Vídeo nativo no válido: ${bad.join("; ")}`);
      console.log(
        `OK en ${secs()}: ${info.width}x${info.height} ${info.durationSec.toFixed(1)} s ${((await stat(out)).size / 1024).toFixed(0)} KB (se borra al terminar)`
      );
      return;
    }
    if (c.RENDER_ENGINE === "native")
      throw new Error(
        "RENDER_ENGINE=native pero no se encuentra cms-render (compila native/cms-render o define CMS_RENDER_BIN)"
      );
    const lint = await lintProject(dir, c.HYPERFRAMES_CLI);
    console.log(
      `Proyecto: ${proj.scenes} escenas (${proj.sceneLayouts.join(", ")}) · lint: ${lint.errors} errores, ${lint.warnings} avisos`
    );
    const out = path.join(tmp, "prueba.mp4");
    const tr = Date.now();
    const rr = await renderProject({
      ffmpeg: c.FFMPEG_PATH,
      verbose: "verbose" in flags,
      projectDir: dir,
      output: out,
      cli: c.HYPERFRAMES_CLI,
      workers: c.RENDER_WORKERS === "auto" ? "auto" : Number(c.RENDER_WORKERS),
      quality: c.RENDER_QUALITY,
      fps: c.RENDER_FPS,
      gpu: c.RENDER_GPU,
      fastCapture: c.RENDER_FAST_CAPTURE,
      browserGpu: c.RENDER_BROWSER_GPU === "auto" ? "auto" : c.RENDER_BROWSER_GPU === "true"
    });
    if ("verbose" in flags)
      for (const l of `${rr.stdout}\n${rr.stderr}`.split(/\r?\n/))
        if (
          /fast capture|falls? back|forceScreenshot":true|psnr|ffmpeg is|\[WARN\]|\[ERROR\]|capture_streaming/i.test(l)
        )
          console.log(`  [motor] ${l.trim().slice(0, 160)}`);
    console.log(
      `Render: ${((Date.now() - tr) / 1000).toFixed(1)} s (workers ${c.RENDER_WORKERS}, calidad ${c.RENDER_QUALITY}, ${c.RENDER_FPS} fps${c.RENDER_GPU ? ", GPU" : ""}, GPU Chrome ${c.RENDER_BROWSER_GPU})`
    );
    const info = await probeMedia(out, c.FFPROBE_PATH);
    const problems = validateVideo(info, {
      width: proj.width,
      height: proj.height,
      minDurationSec: 3,
      maxDurationSec: 180,
      requireAudio: true,
      videoCodec: "h264"
    });
    if (problems.length) throw new Error(`Vídeo no válido: ${problems.join("; ")}`);
    console.log(
      `OK en ${secs()}: ${info.width}x${info.height} ${info.durationSec.toFixed(1)} s ${((await stat(out)).size / 1024).toFixed(0)} KB (se borra al terminar)`
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** Prueba varias configuraciones de render en ESTE equipo y recomienda la más rápida. Tarda unos minutos. */
async function bench(
  c: Config,
  dir: string,
  tmp: string,
  proj: { width: number; height: number },
  demoInput: BuildProjectInput
): Promise<void> {
  if (nativeBinary()) {
    console.log("Motor nativo (Rust):");
    const nb = buildNativePlan(demoInput);
    for (const enc of ["x264", "nvenc"] as const) {
      const out = path.join(tmp, `n_${enc}.mp4`);
      const t0 = Date.now();
      try {
        await renderNative({
          plan: { ...nb.plan, fps: c.RENDER_FPS },
          output: out,
          planPath: path.join(tmp, `plan_${enc}.json`),
          ffmpeg: c.FFMPEG_PATH,
          encoder: enc,
          timeoutMs: 300_000
        });
        console.log(`  nativo + ${enc.padEnd(34)} ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      } catch (e) {
        console.log(`  nativo + ${enc.padEnd(34)} falló: ${(e as Error).message.split("\n")[0]!.slice(0, 70)}`);
      }
    }
    console.log("HyperFrames (Chrome):");
  }
  type Cfg = { name: string; workers: number | "auto"; browserGpu?: boolean | "auto"; gpu?: boolean; fast?: boolean };
  const cfgs: Cfg[] = [
    { name: "1 worker", workers: 1 },
    { name: "2 workers", workers: 2 },
    { name: "4 workers", workers: 4 },
    { name: "6 workers", workers: 6 },
    { name: "auto", workers: "auto" },
    { name: "4 workers + GPU de Chrome", workers: 4, browserGpu: true },
    { name: "4 workers + sin GPU de Chrome", workers: 4, browserGpu: false },
    { name: "4 workers + codificación GPU (NVENC)", workers: 4, gpu: true },
    { name: "4 workers + ambas GPU", workers: 4, browserGpu: true, gpu: true },
    { name: "1 worker + captura rápida (exp.)", workers: 1, fast: true },
    { name: "4 workers + captura rápida (exp.)", workers: 4, fast: true },
    { name: "1 worker + captura rápida + GPU Chrome", workers: 1, fast: true, browserGpu: true }
  ];
  console.log(
    `Equipo: ${os.cpus().length} hilos, ${(os.totalmem() / 2 ** 30).toFixed(0)} GB RAM · calidad ${c.RENDER_QUALITY}, ${c.RENDER_FPS} fps · vídeo de 9 s. Cada prueba tarda de 20 a 60 s...`
  );
  const rows: { cfg: Cfg; s?: number; err?: string }[] = [];
  for (const [i, cfg] of cfgs.entries()) {
    const out = path.join(tmp, `b${i}.mp4`);
    const t0 = Date.now();
    try {
      await renderProject({
        ffmpeg: c.FFMPEG_PATH,
        projectDir: dir,
        output: out,
        cli: c.HYPERFRAMES_CLI,
        workers: cfg.workers,
        quality: c.RENDER_QUALITY,
        fps: c.RENDER_FPS,
        gpu: cfg.gpu,
        browserGpu: cfg.browserGpu,
        fastCapture: cfg.fast,
        timeoutMs: 300_000
      });
      const info = await probeMedia(out, c.FFPROBE_PATH);
      const bad = validateVideo(info, {
        width: proj.width,
        height: proj.height,
        minDurationSec: 3,
        maxDurationSec: 180,
        requireAudio: true,
        videoCodec: "h264"
      });
      if (bad.length) throw new Error(bad.join("; "));
      rows.push({ cfg, s: (Date.now() - t0) / 1000 });
    } catch (e) {
      rows.push({ cfg, err: (e as Error).message.split("\n")[0]!.slice(0, 80) });
    }
    const r = rows.at(-1)!;
    console.log(`  ${cfg.name.padEnd(40)} ${r.s !== undefined ? `${r.s.toFixed(1)} s` : `falló: ${r.err}`}`);
  }
  const ok = rows.filter((r) => r.s !== undefined).sort((a, b) => a.s! - b.s!);
  if (!ok.length) {
    console.log("Ninguna configuración funcionó.");
    process.exitCode = 1;
    return;
  }
  // Diferencias de menos del 8 % son ruido de medición: entre las equivalentes se elige la más simple (menos workers, sin GPU).
  const complexity = (r: { cfg: Cfg }) =>
    (r.cfg.gpu ? 2 : 0) +
    (r.cfg.fast ? 2 : 0) +
    (r.cfg.browserGpu === true ? 2 : 0) +
    (r.cfg.workers === "auto" ? 1 : Number(r.cfg.workers) / 10);
  const near = ok.filter((r) => r.s! <= ok[0]!.s! * 1.08).sort((a, b) => complexity(a) - complexity(b) || a.s! - b.s!);
  const best = near[0]!.cfg;
  const spread = ((ok.at(-1)!.s! - ok[0]!.s!) / ok[0]!.s!) * 100;
  console.log(
    `\nMás rápida: ${ok[0]!.cfg.name} (${ok[0]!.s!.toFixed(1)} s). Recomendada (la más simple dentro del 8 %): ${best.name} (${near[0]!.s!.toFixed(1)} s). Pon en .env:`
  );
  if (near.length > 1 && ok[0]!.s! > 0)
    console.log(`(${near.length} configuraciones quedaron empatadas dentro del ruido)`);
  if (spread < 25)
    console.log(
      `Aviso: de la peor a la mejor solo hay un ${spread.toFixed(0)} %: el cuello de botella no son estos ajustes (CPU de Chrome, disco o antivirus).`
    );
  console.log(
    `RENDER_WORKERS=${best.workers}\nRENDER_GPU=${best.gpu ? "true" : "false"}\nRENDER_BROWSER_GPU=${best.browserGpu === undefined ? "auto" : String(best.browserGpu)}\nRENDER_FAST_CAPTURE=${best.fast ? "true" : "false"}`
  );
}
