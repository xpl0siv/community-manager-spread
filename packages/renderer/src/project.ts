import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { iconPath, inferScenes, isIconKey, SCENE_LAYOUTS, type SceneSpec } from "@cms/icons";
import { buildScenes, type PlannedScene } from "./scenes.js";
import { alignCaptions, type Cue } from "./speech.js";
import { esc } from "./util.js";

const require = createRequire(import.meta.url);

export const TEMPLATE_VERSION = "0.3.0";
export const TEMPLATE_VARIANTS = {
  "news-vertical": { width: 1080, height: 1920 },
  "news-horizontal": { width: 1920, height: 1080 }
} as const;
export type TemplateId = keyof typeof TEMPLATE_VARIANTS;

export { esc };

type Cat = "economy" | "politics" | "society" | "local" | "sports" | "technology" | "world" | "culture" | "science" | "other";
// Colores fijos (nunca derivados de datos externos).
const THEME: Record<Cat, { a: string; b: string; accent: string }> = {
  economy: { a: "#06251f", b: "#0d4a3c", accent: "#2ec4a0" },
  politics: { a: "#0b1230", b: "#1d2f6b", accent: "#5b8def" },
  society: { a: "#241333", b: "#4a2468", accent: "#b57bee" },
  local: { a: "#2b1606", b: "#6b3a0f", accent: "#ff9f1c" },
  sports: { a: "#06240f", b: "#0f5a26", accent: "#4cd964" },
  technology: { a: "#071a2b", b: "#0b4a6b", accent: "#2bb5ff" },
  world: { a: "#0b1020", b: "#1b2a5c", accent: "#7aa2ff" },
  culture: { a: "#2b0a1f", b: "#6b1550", accent: "#ff5fb0" },
  science: { a: "#06232b", b: "#0f5a66", accent: "#40e0d0" },
  other: { a: "#0b1020", b: "#1b1f4b", accent: "#8b93c9" }
};
const BREAKING = "#e63946";

const LABELS: Record<string, Record<string, string>> = {
  es: { economy: "ECONOMÍA", politics: "POLÍTICA", society: "SOCIEDAD", local: "LOCAL", sports: "DEPORTES", technology: "TECNOLOGÍA", world: "MUNDO", culture: "CULTURA", science: "CIENCIA", other: "NOTICIAS", breaking: "ÚLTIMA HORA", source: "Fuente", illustrative: "Imagen ilustrativa", data: "DATOS" },
  ca: { economy: "ECONOMIA", politics: "POLÍTICA", society: "SOCIETAT", local: "LOCAL", sports: "ESPORTS", technology: "TECNOLOGIA", world: "MÓN", culture: "CULTURA", science: "CIÈNCIA", other: "NOTÍCIES", breaking: "ÚLTIMA HORA", source: "Font", illustrative: "Imatge il·lustrativa", data: "DADES" },
  en: { economy: "ECONOMY", politics: "POLITICS", society: "SOCIETY", local: "LOCAL", sports: "SPORTS", technology: "TECH", world: "WORLD", culture: "CULTURE", science: "SCIENCE", other: "NEWS", breaking: "BREAKING", source: "Source", illustrative: "Illustrative image", data: "DATA" }
};

export interface ChartPoint { label: string; value: number; unit?: string; period?: string }
export interface VisualInput { path: string; credit?: string }

export interface BuildProjectInput {
  template: TemplateId; projectDir: string;
  title: string; script: string; language?: string | null;
  audioPath: string; audioDurationSec: number; cues?: Cue[];
  category?: Cat; urgency?: number; location?: string;
  dataPoints?: ChartPoint[]; sourceLabel?: string; images?: VisualInput[];
  /** Escenas ilustradas (claves del catálogo @cms/icons). Si faltan, se infieren del guion. */
  scenes?: { anchor?: string | null; layout: string; icons: string[]; keyword?: string | null }[];
}

export interface BuildResult {
  durationSec: number; width: number; height: number;
  captions: number; images: number; chart: "bars" | "stat" | null; breaking: boolean; cuesUsed: boolean;
  scenes: number; sceneLayouts: string[]; wordLevel: boolean; scenesInferred: boolean;
}

interface Layout { stage: { top: number; left: number; width: number; height: number }; squeeze: { scale: number; origin: string }; pad: number; badge: number; title: number; titleTop: number; caption: number; capBottom: number; capWidth: number; chart: { top: number; height: number; left: number; width: number }; footer: number; footerBottom: number; chip: number }
const LAYOUT: Record<TemplateId, Layout> = {
  "news-vertical": { stage: { top: 470, left: 72, width: 936, height: 900 }, squeeze: { scale: 0.52, origin: "50% 0%" }, pad: 72, badge: 38, title: 72, titleTop: 190, caption: 54, capBottom: 250, capWidth: 936, chart: { top: 960, height: 520, left: 72, width: 936 }, footer: 26, footerBottom: 70, chip: 30 },
  "news-horizontal": { stage: { top: 310, left: 96, width: 1728, height: 480 }, squeeze: { scale: 0.46, origin: "100% 50%" }, pad: 96, badge: 30, title: 60, titleTop: 178, caption: 46, capBottom: 150, capWidth: 1728, chart: { top: 330, height: 420, left: 96, width: 880 }, footer: 24, footerBottom: 48, chip: 26 }
};

const num = (n: number, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
const r3 = (n: number) => +n.toFixed(3);

function chartHtml(points: ChartPoint[], L: Record<string, string>, lang: string, source: string): { html: string; mode: "bars" | "stat"; ids: string[]; pct: number[] } {
  const pts = points.slice(0, 4);
  const comparable = pts.length >= 2 && new Set(pts.map((p) => (p.unit ?? "").toLowerCase())).size === 1;
  const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
  const foot = source ? `<div class="chart-src">${esc(L.source!)}: ${esc(source)}</div>` : "";
  if (pts.length === 1) {
    const p = pts[0]!;
    return {
      mode: "stat", ids: [], pct: [],
      html: `<div class="chart-head">${esc(L.data!)}</div><div class="stat-label">${esc(p.label)}${p.period ? ` · ${esc(p.period)}` : ""}</div><div class="stat-num">${esc(num(p.value, lang))}<span class="stat-unit">${esc(p.unit ?? "")}</span></div>${foot}`
    };
  }
  const rows = pts.map((p, i) => {
    const bar = comparable ? `<div class="track"><div class="bar${p.value < 0 ? " neg" : ""}" id="bar${i}"></div></div>` : `<div class="track"></div>`;
    return `<div class="row"><div class="rl">${esc(p.label)}${p.period ? ` <span class="per">${esc(p.period)}</span>` : ""}</div>${bar}<div class="rv">${esc(num(p.value, lang))} <span class="ru">${esc(p.unit ?? "")}</span></div></div>`;
  }).join("");
  return { mode: "bars", ids: comparable ? pts.map((_, i) => `bar${i}`) : [], pct: pts.map((p) => Math.max(3, (Math.abs(p.value) / max) * 100)), html: `<div class="chart-head">${esc(L.data!)}</div>${rows}${foot}` };
}

/** Genera un proyecto HyperFrames autocontenido (sin CDN) adaptado al contenido. */
export async function buildProject(i: BuildProjectInput): Promise<BuildResult> {
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const P = LAYOUT[i.template];
  const lang = (i.language ?? "es").slice(0, 2).toLowerCase();
  const L = LABELS[lang] ?? LABELS.es!;
  const cat: Cat = i.category && i.category in THEME ? i.category : "other";
  const th = THEME[cat];
  const breaking = (i.urgency ?? 0) >= 0.8;
  const duration = r3(i.audioDurationSec + 1);

  await mkdir(path.join(i.projectDir, "assets"), { recursive: true });
  await copyFile(i.audioPath, path.join(i.projectDir, "assets", "narration.mp3"));
  await copyFile(require.resolve("gsap/dist/gsap.min.js"), path.join(i.projectDir, "assets", "gsap.min.js"));
  await writeFile(path.join(i.projectDir, "hyperframes.json"), JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }));

  // ---- subtítulos anclados al audio ----
  const { chunks, timeline } = alignCaptions(i.script, i.cues ?? [], i.audioDurationSec, i.template === "news-vertical" ? 70 : 110);
  const captions = chunks.map((c, n) => `    <div id="cap${n}" class="caption clip" data-start="${c.start}" data-duration="${c.duration}" data-track-index="${60 + n}">${c.words.map((w, k) => `<span id="w${n}_${k}" class="w">${esc(w.text)}</span>`).join(" ")}</div>`).join("\n");
  // Palabra activa: la que se está pronunciando se tiñe sutilmente; las dichas quedan nítidas y las pendientes atenuadas.
  const capAnim = chunks.map((c, n) => [
    `      tl.fromTo("#cap${n}", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, ${c.start});`,
    ...c.words.flatMap((w, k) => [
      `      tl.to("#w${n}_${k}", { color: "${th.accent}", opacity: 1, duration: 0.07, ease: "none" }, ${w.start});`,
      `      tl.to("#w${n}_${k}", { color: "#ffffff", duration: 0.2, ease: "none" }, ${Math.max(w.start + 0.08, w.end)});`
    ])
  ].join("\n")).join("\n");

  // ---- fondo: fotos con movimiento (o fondo animado) ----
  const imgs = (i.images ?? []).slice(0, 3);
  const slot = imgs.length ? duration / imgs.length : duration;
  const imgHtml: string[] = []; const imgAnim: string[] = [];
  for (let n = 0; n < imgs.length; n++) {
    const file = `img${n}.jpg`;
    await copyFile(imgs[n]!.path, path.join(i.projectDir, "assets", file));
    const start = r3(n * slot), dur = r3(n === imgs.length - 1 ? duration - start : slot + 0.6);
    imgHtml.push(`    <div id="photo${n}" class="photo clip" data-start="${start}" data-duration="${dur}" data-track-index="${2 + n}"><img id="pic${n}" src="assets/${file}" alt=""></div>`);
    const dir = n % 2 === 0 ? 1 : -1;
    imgAnim.push(`      tl.fromTo("#photo${n}", { opacity: 0 }, { opacity: 1, duration: ${n === 0 ? 0.01 : 0.6}, ease: "none" }, ${start});`);
    imgAnim.push(`      tl.fromTo("#pic${n}", { scale: 1.02, x: ${-20 * dir}, y: 0 }, { scale: 1.16, x: ${28 * dir}, y: -18, duration: ${dur}, ease: "none" }, ${start});`);
  }

  // ---- gráfico / cifra destacada, en el momento en que se dice el dato ----
  const points = (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value));
  let chartBlock = "", chartAnim = ""; let chartMode: "bars" | "stat" | null = null; let squeezeAt: [number, number] | undefined;
  if (points.length) {
    const c = chartHtml(points, L, lang, i.sourceLabel ?? "");
    chartMode = c.mode;
    const spoken = timeline.find(points.flatMap((p) => [num(p.value, lang), String(p.value).replace(".", ","), String(p.value)]));
    const tData = r3(Math.max(2.0, Math.min(duration - 4.5, (spoken ?? duration * 0.3) - 0.4)));
    const dData = r3(Math.max(3.5, Math.min(7, duration - tData - 0.6)));
    chartBlock = `    <div id="chart" class="clip" data-start="${tData}" data-duration="${dData}" data-track-index="10">${c.html}</div>`;
    squeezeAt = [r3(tData - 0.1), r3(tData + dData)];
    chartAnim = `      tl.fromTo("#chart", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, ${tData});\n      tl.to("#chart", { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, ${r3(tData + dData - 0.4)});`;
    c.ids.forEach((id, k) => { chartAnim += `\n      tl.fromTo("#${id}", { width: "0%" }, { width: "${r3(c.pct[k]!)}%", duration: 0.9, ease: "power3.out" }, ${r3(tData + 0.35 + k * 0.14)});`; });
  }

  // ---- escenas ilustradas ----
  const given = (i.scenes ?? []).filter((x): x is SceneSpec => (SCENE_LAYOUTS as readonly string[]).includes(x.layout) && x.icons.some(isIconKey))
    .map((x) => ({ anchor: x.anchor ?? undefined, layout: x.layout as SceneSpec["layout"], icons: x.icons.filter(isIconKey).slice(0, 3), keyword: x.keyword ?? undefined }));
  const scenesInferred = given.length < 2;
  const specs: SceneSpec[] = (scenesInferred ? inferScenes(i.script, { language: lang, category: cat, location: i.location }) : given).slice(0, 8);
  const planned = planScenes(specs, timeline, i.audioDurationSec, duration);
  const usedIcons = [...new Set(planned.flatMap((x) => x.icons))];
  await mkdir(path.join(i.projectDir, "assets", "icons"), { recursive: true });
  for (const k of usedIcons) await copyFile(iconPath(k), path.join(i.projectDir, "assets", "icons", `${k}.svg`));
  const stageBox = { w: P.stage.width, h: P.stage.height };
  const built = buildScenes({ scenes: planned, stage: stageBox, accent: th.accent, chipFont: Math.round(P.caption * 0.78) });

  // ---- etiquetas, lugar y pie ----
  const badgeText = breaking ? L.breaking! : L[cat]!;
  const badgeColor = breaking ? BREAKING : th.accent;
  const credits = [...new Set(imgs.map((x) => x.credit).filter(Boolean))].slice(0, 3).join(" / ");
  const footerParts = [i.sourceLabel ? `${esc(L.source!)}: ${esc(i.sourceLabel)}` : "", imgs.length ? `${esc(L.illustrative!)}${credits ? ` · ${esc(credits)}` : ""}` : ""].filter(Boolean);
  const loc = i.location
    ? `    <div id="loc" class="clip" data-start="0" data-duration="${duration}" data-track-index="6"><svg viewBox="0 0 24 24" width="${P.chip}" height="${P.chip}" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg><span>${esc(i.location)}</span></div>` : "";

  const titleSize = i.title.length > 80 ? Math.round(P.title * 0.8) : i.title.length > 55 ? Math.round(P.title * 0.9) : P.title;
  const css = `
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${th.a}; }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; font-family: "Segoe UI", Inter, Arial, sans-serif; color: #fff; background: linear-gradient(160deg, ${th.a}, ${th.b}); }
      .blob { position: absolute; border-radius: 50%; filter: blur(90px); opacity: .55; background: ${th.accent}; }
      .photo { position: absolute; inset: 0; overflow: hidden; }
      .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
      #shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.62) 0%, rgba(0,0,0,.18) 34%, rgba(0,0,0,.18) 52%, rgba(0,0,0,.78) 100%); }
      #badge { position: absolute; top: ${P.pad}px; left: ${P.pad}px; display: flex; align-items: center; gap: 12px; padding: 12px 26px; background: ${badgeColor}; color: ${breaking ? "#fff" : "#04110d"}; font-size: ${P.badge}px; font-weight: 800; letter-spacing: .08em; border-radius: 6px; }
      #dot { width: 14px; height: 14px; border-radius: 50%; background: ${breaking ? "#fff" : "#04110d"}; display: ${breaking ? "block" : "none"}; }
      #loc { position: absolute; top: ${P.pad}px; right: ${P.pad}px; max-width: ${Math.round(width * 0.46)}px; display: flex; align-items: center; gap: 10px; padding: 10px 22px; background: rgba(0,0,0,.45); border: 2px solid ${th.accent}; border-radius: 999px; font-size: ${P.chip}px; font-weight: 700; color: #fff; }
      #loc svg { color: ${th.accent}; flex: none; }
      #loc span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      #title { position: absolute; top: ${P.titleTop}px; left: ${P.pad}px; right: ${P.pad}px; font-size: ${titleSize}px; font-weight: 800; line-height: 1.12; text-shadow: 0 3px 18px rgba(0,0,0,.7); }
      #stage { transform-origin: ${P.squeeze.origin}; position: absolute; left: ${P.stage.left}px; top: ${P.stage.top}px; width: ${P.stage.width}px; height: ${P.stage.height}px; overflow: hidden; }
      .scene { position: absolute; inset: 0; }
      .mover, .halo, .dot, .ripple, .road, .grid, .arrow { position: absolute; }
      .mover { transform-origin: 50% 50%; } .mover img { width: 100%; height: 100%; display: block; filter: drop-shadow(0 14px 22px rgba(0,0,0,.45)); }
      .halo { border-radius: 50%; background: radial-gradient(circle at 50% 42%, ${th.accent}55, ${th.accent}14 62%, transparent 72%); box-shadow: 0 0 0 4px ${th.accent}40 inset; }
      .dot { width: 18px; height: 18px; border-radius: 50%; background: ${th.accent}; }
      .road { height: 10px; border-radius: 5px; background: repeating-linear-gradient(90deg, ${th.accent} 0 44px, transparent 44px 88px); }
      .ripple { border-radius: 50%; border: 5px solid ${th.accent}; }
      .grid { inset: 0; background-image: linear-gradient(${th.accent}30 1px, transparent 1px), linear-gradient(90deg, ${th.accent}30 1px, transparent 1px); background-size: 72px 72px; -webkit-mask-image: radial-gradient(circle at 50% 58%, #000 0, transparent 68%); mask-image: radial-gradient(circle at 50% 58%, #000 0, transparent 68%); }
      .arrow { overflow: visible; } .arrow.down { transform: scaleY(-1); }
      .kwwrap { position: absolute; left: 0; right: 0; bottom: 14px; display: flex; justify-content: center; padding: 0 24px; }
      .kwwrap.big { bottom: 6px; }
      .kw { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 10px 30px; border-radius: 999px; background: rgba(6,12,24,.78); border: 3px solid ${th.accent}; font-size: ${Math.round(P.caption * 0.78)}px; font-weight: 800; color: #fff; text-shadow: none; }
      .kwwrap.big .kw { font-size: ${Math.round(P.caption * 0.95)}px; }
      #chart { position: absolute; top: ${P.chart.top}px; left: ${P.chart.left}px; width: ${P.chart.width}px; min-height: 0; padding: 36px 40px; background: rgba(6,12,24,.82); border-left: 8px solid ${th.accent}; border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.45); }
      .chart-head { font-size: ${Math.round(P.badge * 0.7)}px; font-weight: 800; letter-spacing: .14em; color: ${th.accent}; margin-bottom: 22px; }
      .row { display: grid; grid-template-columns: 30% 1fr auto; align-items: center; gap: 22px; margin: 18px 0; font-size: ${Math.round(P.caption * 0.62)}px; }
      .rl { font-weight: 700; line-height: 1.1; } .per { font-weight: 400; opacity: .7; font-size: .8em; }
      .track { height: 34px; background: rgba(255,255,255,.1); border-radius: 17px; overflow: hidden; }
      .bar { height: 100%; width: 0; background: ${th.accent}; border-radius: 17px; } .bar.neg { background: ${BREAKING}; }
      .rv { font-weight: 800; white-space: nowrap; } .ru { font-weight: 500; opacity: .8; font-size: .75em; }
      .stat-label { font-size: ${Math.round(P.caption * 0.7)}px; font-weight: 600; opacity: .9; }
      .stat-num { font-size: ${Math.round(P.title * 1.9)}px; font-weight: 900; line-height: 1.05; color: ${th.accent}; margin-top: 8px; }
      .stat-unit { font-size: .32em; font-weight: 600; color: #fff; margin-left: 16px; }
      .chart-src { margin-top: 18px; font-size: ${P.footer}px; opacity: .65; }
      .w { opacity: .72; color: #fff; }
      .caption { text-wrap: balance; position: absolute; left: ${P.pad}px; width: ${P.capWidth}px; bottom: ${P.capBottom}px; font-size: ${P.caption}px; font-weight: 700; line-height: 1.22; text-shadow: 0 3px 14px rgba(0,0,0,.85); opacity: 0; }
      #footer { position: absolute; left: ${P.pad}px; right: ${P.pad}px; bottom: ${P.footerBottom}px; font-size: ${P.footer}px; opacity: .8; display: flex; gap: 28px; flex-wrap: wrap; text-shadow: 0 2px 8px rgba(0,0,0,.8); }`;

  const blobs = imgs.length ? "" : `
    <div id="blob0" class="blob" style="width:${Math.round(width * 0.7)}px;height:${Math.round(width * 0.7)}px;left:-10%;top:10%"></div>
    <div id="blob1" class="blob" style="width:${Math.round(width * 0.55)}px;height:${Math.round(width * 0.55)}px;right:-15%;top:55%"></div>`;
  const html = `<!doctype html>
<html lang="${esc(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <script src="assets/gsap.min.js"></script>
    <style>${css}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">${blobs}
${imgHtml.join("\n")}
    <div id="shade"></div>
    <div id="stage">${built.html}</div>
    <div id="badge" class="clip" data-start="0" data-duration="${duration}" data-track-index="4"><span id="dot"></span>${esc(badgeText)}</div>
${loc}
    <h1 id="title" class="clip" data-start="0" data-duration="${duration}" data-track-index="5">${esc(i.title)}</h1>
${chartBlock}
${captions}
    <div id="footer" class="clip" data-start="0" data-duration="${duration}" data-track-index="8">${footerParts.map((t) => `<span>${t}</span>`).join("")}</div>
    <audio id="voice" src="assets/narration.mp3" data-start="0" data-duration="${r3(i.audioDurationSec)}" data-track-index="30" data-volume="1"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.fromTo("#title", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
      tl.fromTo("#badge", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, 0);
${i.location ? '      tl.fromTo("#loc", { opacity: 0, x: 30 }, { opacity: 1, x: 0, duration: 0.45, ease: "power2.out" }, 0.4);' : ""}
${breaking ? `      tl.to("#dot", { opacity: 0.2, duration: 0.45, yoyo: true, repeat: ${Math.max(1, Math.floor(duration / 0.45) - 1)}, ease: "none" }, 0);` : ""}
${imgs.length ? "" : `      tl.to("#blob0", { x: 120, y: 90, duration: ${duration}, ease: "none" }, 0);\n      tl.to("#blob1", { x: -140, y: -80, duration: ${duration}, ease: "none" }, 0);`}
${imgAnim.join("\n")}
${built.anim}
${squeezeAt ? `      tl.to("#stage", { scale: ${P.squeeze.scale}, duration: 0.4, ease: "power2.inOut" }, ${squeezeAt[0]});\n      tl.to("#stage", { scale: 1, duration: 0.4, ease: "power2.inOut" }, ${squeezeAt[1]});` : ""}
${chartAnim}
${capAnim}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
  await writeFile(path.join(i.projectDir, "index.html"), html);
  return { durationSec: duration, width, height, captions: chunks.length, images: imgs.length, chart: chartMode, breaking, cuesUsed: timeline.usesCues, scenes: planned.length, sceneLayouts: planned.map((x) => x.layout), wordLevel: timeline.wordLevel, scenesInferred };
}

/** Reparte las escenas en el tiempo: cada una empieza cuando se pronuncia su frase ancla (si existe) y dura hasta la siguiente. */
export function planScenes(specs: SceneSpec[], timeline: { find(n: string[]): number | undefined }, audioSec: number, totalSec: number): PlannedScene[] {
  const n = specs.length;
  if (!n) return [];
  const starts: number[] = [];
  specs.forEach((sp, k) => {
    const anchored = sp.anchor ? timeline.find([sp.anchor]) : undefined;
    let t = anchored !== undefined ? Math.max(0, anchored - 0.3) : (k / n) * audioSec;
    if (k === 0) t = 0.5;
    if (k > 0) t = Math.max(t, starts[k - 1]! + 1.8);
    starts.push(t);
  });
  const out: PlannedScene[] = [];
  specs.forEach((sp, k) => {
    if (starts[k]! > totalSec - 1.4) return;
    out.push({ layout: sp.layout, icons: sp.icons, keyword: sp.keyword, start: r3(starts[k]!), end: 0 });
  });
  out.forEach((sc, k) => { sc.end = r3(k < out.length - 1 ? out[k + 1]!.start + 0.25 : totalSec); });
  return out;
}
