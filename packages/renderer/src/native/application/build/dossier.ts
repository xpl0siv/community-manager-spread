/** Plan nativo del formato dossier (bolsa). */
import { R, r3 } from "../../domain/plan.js";
import type { N, NativePlan } from "../../domain/plan.js";
import { LAYOUT } from "../../../project.js";
import type { BuildProjectInput } from "../../../project.js";
import { PALETTES, pickMood, pickPalette } from "../../../design.js";
import { anim } from "../../../motion.js";
import { alignCaptions } from "../../../speech.js";
import { joinHiddenChunks } from "./captions.js";
import { OPENER_LEAD, coverGroup, openerGroup } from "../../composition/opener.js";
import { circ, grad } from "../../composition/paint.js";
import { dossierScenes } from "../../../dossier-plan.js";
import type { NativeBuildOut } from "./index.js";

/** Plan del formato de bolsa: fondo marino con halo dorado, escenas del dossier, subtítulos, pie y barra de progreso dorada. */
export function buildDossierNativePlan(
  i: BuildProjectInput,
  g: { width: number; height: number; lang: string }
): NativeBuildOut {
  const { width, height } = g;
  const P = LAYOUT[i.template];
  const pal =
    i.direction?.palette && i.direction.palette !== "auto"
      ? pickPalette(i.direction.palette, "economy", false)
      : PALETTES.pantone; // formato de bolsa: colores del año de Pantone (ver design.ts)
  const mood = pickMood(i.direction?.mood, "economy", 0);
  const duration = r3(i.audioDurationSec + 1);
  const root: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  const K = root.kids!;
  K.push({
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    kids: [
      { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: grad(180, [0, pal.bg0], [1, pal.bg1]), opaque: true } },
      circ(width / 2, height * 0.1, width * 0.7, pal.a, 0.12)
    ]
  });
  // los trozos de la narración (con su momento) alimentan al director de bolsa: ninguna escena se queda quieta más de ≈ 8,5 s
  const { chunks } = alignCaptions(i.script, i.cues ?? [], i.audioDurationSec, 70);
  const { scenes, times } = dossierScenes(i.dossier!, {
    W: width,
    H: height,
    duration,
    pal,
    brand: i.brand,
    script: i.script,
    concepts: i.concepts,
    phrases: chunks.map((c) => ({ start: c.start, end: r3(c.start + c.duration), text: c.text }))
  });
  // el gancho arranca bajo la portada (que se ve hasta ~3 s): el primer fotograma es el titular solo,
  // sin cifras ni subtítulos encima; al despejarse la portada el gancho ya está formado
  const firstScene = scenes[0];
  // con gancho (cifra gigante + titular) NO hay portada: eran dos introducciones que decían lo mismo y se solapaban al cambiar
  const cover = !!i.title.trim() && !i.dossier!.hook.value;
  const opLead = cover && i.opener ? OPENER_LEAD : 0;
  if (cover && firstScene?.vis) firstScene.vis = [r3(2.4 + opLead * 0.6), firstScene.vis[1]];
  K.push(...scenes);
  const sfx: { t: number; k: "whoosh" | "pop" | "hit" }[] = times
    .slice(1)
    .map((s) => ({ t: r3(Math.max(0, s.start - 0.05)), k: "whoosh" }));
  // portada de apertura «disruptiva» (kicker + palabra principal enorme + titular por fases); el gancho arranca a 2,4 s, justo debajo
  if (cover) {
    K.push(
      coverGroup({
        title: i.title,
        kicker: i.dossier!.kicker,
        width,
        height,
        pad: P.pad,
        pal,
        intro: r3(3.0 + opLead * 0.6),
        center: 0.3,
        grain: i.grain,
        t0: opLead
      })
    );
    const op = opLead ? openerGroup(i.opener!, width, height, pal) : undefined;
    if (op) {
      K.push(op);
      sfx.push({ t: 0.45, k: "hit" }, { t: 0.62, k: "whoosh" }, { t: r3(opLead + 0.05), k: "hit" });
    } else sfx.push({ t: 0.05, k: "hit" });
  }
  if (!cover) sfx.push({ t: 0.05, k: "hit" }); // el gancho abre el vídeo: golpe de entrada
  // subtítulos por trozos (mismo sistema que el formato de noticias)
  // los primeros segundos son el gancho del titular: sin subtítulos encima (mismo criterio que el formato de noticias)
  // sin portada, el gancho ES la introducción: durante él no hay subtítulo (repetiría por tercera vez lo que ya dicen el titular y la cifra)
  const hookEnd = times[0]?.name === "hook" ? times[0].end : 0;
  const until = cover ? r3(2.9 + opLead * 0.6) : r3(hookEnd - 0.1);
  joinHiddenChunks(chunks, until).forEach((ch) => {
    const from = Math.max(ch.start, until);
    if (r3(ch.start + ch.duration) <= from + 0.3) return;
    const cap: N = {
      k: "words",
      x: P.pad,
      y: height - P.capBottom,
      w: P.capWidth,
      vis: [from, r3(ch.start + ch.duration)],
      st: {
        va: "bottom",
        fs: P.caption,
        fw: 700,
        lh: 1.22,
        tw: P.capWidth,
        balance: true,
        align: "center",
        accent: pal.a,
        ha: "center",
        tsh: { dx: 0, dy: 3, b: 14, c: "rgba(0,0,0,.85)" },
        words: ch.words.map((w) => ({ t: w.text, s: r3(w.start), e: r3(w.end) }))
      }
    };
    anim(cap, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, from);
    K.push(cap);
  });
  // pie: datos y aviso; aviso de voz sintética (contenido generado con IA)
  const lines = [i.dataLine ?? "Datos de mercado · No es asesoramiento financiero", "Voz sintética generada por IA"];
  lines.forEach((t, k) =>
    K.push({
      k: "text",
      x: width / 2,
      y: height - P.footerBottom - (lines.length - 1 - k) * R(P.footer * 1.5),
      w: 0,
      st: { text: t, fs: P.footer, fw: 500, lh: 1.2, color: pal.dim, ha: "center", va: "bottom", op: 0.85 }
    })
  );
  if (i.progressBar !== false) {
    K.push({ k: "rect", x: 0, y: 0, w: width, h: 12, st: { fill: "rgba(255,255,255,.16)" } });
    const fill: N = { k: "rect", x: 0, y: 0, w: width, h: 12, ox: 0, oy: 0.5, st: { fill: pal.a } };
    anim(fill, { scaleX: 0 }, { scaleX: 1, duration, ease: "none" }, 0);
    K.push(fill);
  }
  const plan: NativePlan = { version: 1, width, height, fps: 24, duration, audio: i.audioPath, sfx, root };
  return {
    plan,
    result: {
      durationSec: duration,
      width,
      height,
      captions: chunks.length,
      images: 0,
      chart: i.dossier!.tickers.length ? "line" : null,
      breaking: false,
      cuesUsed: (i.cues?.length ?? 0) > 0,
      scenes: times.length,
      sceneLayouts: times.map((t) => t.name),
      wordLevel: false,
      scenesInferred: false,
      palette: pal.name,
      mood: mood.name,
      backdrop: "dossier",
      transition: "fade",
      icons: 0
    }
  };
}
