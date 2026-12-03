import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const TEMPLATES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../templates");

export const TEMPLATE_VARIANTS = {
  "news-vertical": { width: 1080, height: 1920 },
  "news-horizontal": { width: 1920, height: 1080 }
} as const;
export type TemplateId = keyof typeof TEMPLATE_VARIANTS;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Reparte el guion en subtítulos proporcionales a su longitud. */
export function splitCaptions(script: string, totalSec: number, maxChars = 90): { text: string; start: number; duration: number }[] {
  const sentences = script.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*/g) ?? [];
  const chunks: string[] = [];
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
    let cur = "";
    for (const w of s.split(" ")) {
      if ((cur + " " + w).trim().length > maxChars && cur) { chunks.push(cur); cur = w; } else cur = (cur + " " + w).trim();
    }
    if (cur) chunks.push(cur);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0) || 1;
  let t = 0;
  return chunks.map((text) => { const d = (text.length / total) * totalSec; const c = { text, start: +t.toFixed(3), duration: +d.toFixed(3) }; t += d; return c; });
}

export interface BuildProjectInput {
  template: TemplateId; projectDir: string; title: string; script: string; audioPath: string; audioDurationSec: number; language?: string | null;
}

/** Genera un proyecto HyperFrames autocontenido (sin CDN) a partir de la plantilla. Devuelve la duración del vídeo. */
export async function buildProject(i: BuildProjectInput): Promise<{ durationSec: number; width: number; height: number }> {
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const vertical = height > width;
  const duration = +(i.audioDurationSec + 1).toFixed(3);
  await mkdir(path.join(i.projectDir, "assets"), { recursive: true });
  await copyFile(i.audioPath, path.join(i.projectDir, "assets", "narration.mp3"));
  await copyFile(require.resolve("gsap/dist/gsap.min.js"), path.join(i.projectDir, "assets", "gsap.min.js"));
  await writeFile(path.join(i.projectDir, "hyperframes.json"), JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }));
  const caps = splitCaptions(i.script, i.audioDurationSec);
  const captions = caps.map((c, n) =>
    `      <div id="cap${n}" class="caption clip" data-start="${c.start}" data-duration="${c.duration}" data-track-index="${2 + n}">${esc(c.text)}</div>`).join("\n");
  const anims = caps.map((c, n) =>
    `      tl.to("#cap${n}", { opacity: 1, duration: 0.15 }, ${c.start}); tl.to("#cap${n}", { opacity: 0, duration: 0.1 }, ${(c.start + c.duration - 0.1).toFixed(3)});`).join("\n");
  const tpl = await readFile(path.join(TEMPLATES_DIR, "news", "index.html.tpl"), "utf8");
  const vars: Record<string, string> = {
    LANG: esc((i.language ?? "es").slice(0, 5)), WIDTH: String(width), HEIGHT: String(height), DURATION: String(duration), AUDIO_DURATION: String(i.audioDurationSec),
    PAD: vertical ? "72" : "96", BADGE: vertical ? "40" : "32", TITLE: vertical ? "76" : "64", TITLE_TOP: vertical ? "220" : "170",
    CAPTION: vertical ? "52" : "44", CAP_BOTTOM: vertical ? "260" : "110", BADGE_TEXT: "NOTICIAS", TITLE_TEXT: esc(i.title), CAPTIONS: captions, ANIMATIONS: anims
  };
  await writeFile(path.join(i.projectDir, "index.html"), tpl.replace(/\{\{([A-Z_]+)\}\}/g, (_m, k: string) => vars[k] ?? ""));
  return { durationSec: duration, width, height };
}
