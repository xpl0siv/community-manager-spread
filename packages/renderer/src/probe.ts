import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface MediaInfo {
  durationSec: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  sizeBytes: number;
}

export async function probeMedia(file: string, ffprobe = "ffprobe"): Promise<MediaInfo> {
  const { stdout } = await run(
    ffprobe,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { timeout: 60_000, windowsHide: true, maxBuffer: 10_000_000 }
  );
  const j = JSON.parse(stdout) as {
    format?: { duration?: string; size?: string };
    streams?: { codec_type: string; codec_name: string; width?: number; height?: number }[];
  };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  return {
    durationSec: Number(j.format?.duration ?? 0),
    width: v?.width,
    height: v?.height,
    videoCodec: v?.codec_name,
    audioCodec: a?.codec_name,
    sizeBytes: Number(j.format?.size ?? 0)
  };
}

export interface VideoRules {
  width: number;
  height: number;
  minDurationSec: number;
  maxDurationSec: number;
  requireAudio: boolean;
  videoCodec?: string;
}

/** Devuelve la lista de problemas (vacía = válido). */
export function validateVideo(i: MediaInfo, r: VideoRules): string[] {
  const p: string[] = [];
  if (!i.videoCodec) p.push("sin pista de vídeo");
  if (i.width !== r.width || i.height !== r.height)
    p.push(`resolución ${i.width}x${i.height}, se esperaba ${r.width}x${r.height}`);
  if (r.videoCodec && i.videoCodec && i.videoCodec !== r.videoCodec)
    p.push(`códec ${i.videoCodec}, se esperaba ${r.videoCodec}`);
  if (!(i.durationSec >= r.minDurationSec)) p.push(`duración ${i.durationSec}s < ${r.minDurationSec}s`);
  if (i.durationSec > r.maxDurationSec) p.push(`duración ${i.durationSec}s > ${r.maxDurationSec}s`);
  if (r.requireAudio && !i.audioCodec) p.push("sin pista de audio");
  if (i.sizeBytes <= 0) p.push("archivo vacío");
  return p;
}
