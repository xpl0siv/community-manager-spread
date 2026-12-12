import { mkdir } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { loadConfig } from "@cms/config";
import { synthesize as ttsSynthesize } from "@cms/tts";
import { ENV_HINT, findPython, hasEnvFile, run, setEnvValue, tryRun } from "./system.js";
import type { ConfigContext, Flags } from "./types.js";

/** Pregunta [s/N] antes de instalar; con --yes se salta la pregunta. */
async function confirmInstall(flags: Flags): Promise<boolean> {
  if (flags.yes) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = (await rl.question("¿Continuar? [s/N] ")).trim().toLowerCase();
  rl.close();
  return ["s", "si", "sí", "y", "yes"].includes(ans);
}

/** Instala Edge TTS para el usuario actual (pip --user, sin administrador) y lo registra en .env. */
export async function setupTts(flags: Flags): Promise<void> {
  if (!(await hasEnvFile())) throw new Error(ENV_HINT);
  const current = loadConfig().TTS_COMMAND;
  const already = await tryRun(current, ["--version"]);
  if (already) {
    console.log(`Edge TTS ya funciona (${current}): ${already}`);
    return;
  }
  const py = await findPython();
  if (!py)
    throw new Error("No se encontró Python 3. Instálalo desde python.org (marca «Add python.exe to PATH») y repite.");
  console.log("Se ejecutará: python -m pip install --user edge-tts");
  console.log("Aviso: Edge TTS envía el texto de los guiones al servicio online de Microsoft.");
  if (!(await confirmInstall(flags))) {
    console.log("Cancelado.");
    return;
  }
  await run(py.cmd, [...py.pre, "-m", "pip", "install", "--user", "--upgrade", "edge-tts"], {
    timeout: 300_000,
    windowsHide: true
  });
  const scheme = process.platform === "win32" ? "nt_user" : "posix_user";
  const dir = await tryRun(py.cmd, [
    ...py.pre,
    "-c",
    `import sysconfig;print(sysconfig.get_path("scripts","${scheme}"))`
  ]);
  if (!dir) throw new Error("Instalado, pero no se pudo localizar la carpeta de scripts de Python.");
  const exe = path.join(dir, process.platform === "win32" ? "edge-tts.exe" : "edge-tts");
  const version = await tryRun(exe, ["--version"]);
  if (!version) throw new Error(`Instalado, pero no se pudo ejecutar ${exe}`);
  if (await tryRun("edge-tts", ["--version"])) {
    console.log(`Edge TTS instalado (${version}) y disponible en el PATH.`);
    return;
  }
  await setEnvValue("TTS_COMMAND", exe);
  console.log(`Edge TTS instalado (${version}). No estaba en el PATH, así que se guardó TTS_COMMAND=${exe} en .env`);
}

const DEFAULT_VOICES = [
  "es-ES-ElviraNeural",
  "es-ES-AlvaroNeural",
  "es-ES-XimenaNeural",
  "es-ES-ArabellaMultilingualNeural",
  "es-ES-TristanMultilingualNeural",
  "es-ES-VeraNeural",
  "es-ES-AbrilNeural",
  "es-ES-DarioNeural"
];

const SAMPLE_TEXT =
  "Buenas noches. El Gobierno ha aprobado este martes un plan de 250 millones de euros para ampliar la red de cercanías. Según el ministerio, el 15 % de los usuarios ya viaja cada día en tren, y las obras comenzarán en septiembre. Seguimos informando.";

/** Genera un mp3 con cada voz para poder escucharlas y elegir TTS_VOICE, TTS_RATE y TTS_PITCH. */
export async function ttsSamples({ pos, flags, config }: ConfigContext): Promise<void> {
  const voices = pos.length ? pos : DEFAULT_VOICES;
  const rate = flags.rate ?? config.TTS_RATE,
    pitch = flags.pitch ?? config.TTS_PITCH;
  const dir = path.join(config.DATA_ROOT, "tts-samples");
  await mkdir(dir, { recursive: true });
  console.log(`Ritmo ${rate} · tono ${pitch} · carpeta ${dir}\n(el texto de prueba se envía al servicio de Microsoft)`);
  for (const v of voices) {
    const out = path.join(dir, `${v}_${rate.replace("%", "pct")}_${pitch}.mp3`);
    try {
      await ttsSynthesize({
        text: SAMPLE_TEXT,
        outPath: out,
        voice: v,
        command: config.TTS_COMMAND,
        wordTimings: false,
        rate,
        pitch
      });
      console.log(`OK    ${v}  →  ${out}`);
    } catch (e) {
      console.log(
        `FALLA ${v}: ${(e as Error).message.split("\n")[0]?.slice(0, 120)} (puede que Microsoft no la ofrezca)`
      );
    }
  }
  console.log("\nEscúchalas y copia la elegida a tu .env:  TTS_VOICE=es-ES-…Neural   TTS_RATE=+5%   TTS_PITCH=-2Hz");
}
