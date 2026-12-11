/**
 * Emisor del plan nativo: traduce la misma composición que genera `buildProject` (HTML + GSAP) a un árbol de nodos con
 * animaciones (IR) que reproduce `native/cms-render` (Rust). El diseño vive aquí; Rust solo dibuja.
 */
import { courtSvg } from "./court.js";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { iconAsset, iconFacing, inferScenes } from "@cms/icons";
import { codeFromArticle, codesFromArticle, detectCode } from "./code.js";
import { detectFlow } from "./techflow.js";
import {
  PALETTES,
  pickBackdrop,
  pickMood,
  pickPalette,
  pickTransition,
  seeded,
  type Mood,
  type Pal,
  type TransitionName
} from "./design.js";
import {
  LABELS,
  LAYOUT,
  normalizeScene,
  planScenes,
  TEMPLATE_VARIANTS,
  type BuildProjectInput,
  type BuildResult,
  type SceneBase
} from "./project.js";
import type { ChartSeries, Layout, MapScene, PlannedScene, QuakeScene, ScoreData } from "./scenes.js";
import { alignCaptions } from "./speech.js";
import { dossierScenes } from "./dossier-plan.js";
import { directScenes } from "./director.js";
import { grainFile } from "./grain.js";
import {
  conceptBeats,
  conceptSteps,
  conceptScene,
  conceptSentence,
  lessonBeats,
  lessonConcept,
  lessonMatchesScript,
  selectConcepts,
  detectMacroMoves,
  sentenceAnchor,
  splitSentences
} from "./concepts.js";
import { planCamera, planTransitions, settlePoses, shotLabel, type Shot, type TransitionFx } from "./camera.js";

const r3 = (n: number) => +n.toFixed(3);
const R = Math.round;
import { anim, enter, enterStagger, pulse, Timeline } from "./motion.js";
type Rec = Record<string, unknown>;
export interface Tw {
  p: string;
  f?: number;
  t: number;
  at: number;
  d: number;
  e: string;
  rep?: number;
  yoyo?: boolean;
}
export interface N {
  id?: string;
  k: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  ox?: number;
  oy?: number;
  st?: Rec;
  tw?: Tw[];
  vis?: [number, number];
  kids?: N[];
}
export interface NativePlan {
  version: 1;
  width: number;
  height: number;
  fps: number;
  duration: number;
  audio?: string;
  sfx?: { t: number; k: "whoosh" | "pop" | "hit" }[];
  root: N;
}

const SQ2 = Math.SQRT2;
const alpha = (hex: string, a: string) => `${hex}${a}`; // "#rrggbb" + "66" → #rrggbb66

const css = (c: string, a: number) => {
  // "#rrggbb" → rgba
  const h = c.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};
const grad = (a: number, ...s: [number, string][]) => ({ lin: { a, s } });
const radial = (...s: [number, string][]) => ({ rad: { s: s.map(([p, c]) => [p / SQ2, c]) } }); // elipse «farthest-corner» de CSS

/** Círculo con degradado radial CSS (`circle at cx cy, color, transparent stop%`): radio ya resuelto. */
const circ = (cx: number, cy: number, r: number, color: string, op = 1): N => ({
  k: "radial",
  x: cx - r,
  y: cy - r,
  w: 2 * r,
  h: 2 * r,
  st: {
    fill: {
      rad: {
        s: [
          [0, color],
          [1, "rgba(0,0,0,0)"]
        ]
      }
    },
    op
  }
});

/** SVG del icono del catálogo `key` (para las portadas y otros emisores). */
export function iconSvg(key: string): string {
  const a = iconAsset(key);
  return a.style === "pro"
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}">${a.body}</svg>`
    : readFileSync(a.file, "utf8");
}

class C {
  readonly kids: N[] = [];
  constructor(
    readonly id: string,
    readonly t0: number,
    readonly d: number,
    readonly W: number,
    readonly H: number,
    readonly S: number,
    readonly wide: boolean,
    readonly pal: Pal,
    readonly mood: Mood,
    readonly lang: string
  ) {}
  at(x: number) {
    return r3(this.t0 + x * this.mood.speed);
  }
  du(x: number) {
    return r3(x * this.mood.speed);
  }
  fs(f: number) {
    return R(this.S * f);
  }
  /** Nodos que respiran en una escena larga (placas, iconos sueltos y cifras): se animan al final con `ambient()` si nadie los movió ya. */
  readonly floaters: N[] = [];
  readonly pulsers: N[] = [];
  private readonly moved = new WeakSet<N>();
  add(n: N) {
    this.kids.push(n);
    if (n.k === "counter" || (n.k === "hrow" && n.kids?.some((x) => x.k === "counter"))) this.pulsers.push(n);
    return n;
  }
  /**
   * Movimiento ambiente en escenas que se quedan más de ~3,5 s: las placas e iconos flotan con fases distintas (sube y baja suave) y las cifras
   * laten un 2 %. Son transformaciones analíticas de sprites pequeños (sin remuestrear la escena entera): coste de dibujo ≈ 0.
   */
  ambient() {
    if (this.d < 3.5) return;
    this.floaters.forEach((n, k) => {
      if (this.moved.has(n)) return;
      this.idle(n, 1.3 + k * 0.17, 7 + (k % 3) * 2, 1.3 + (k % 3) * 0.2);
    });
    this.pulsers.forEach((n, k) => {
      const per = 1.2 + (k % 2) * 0.2,
        from = 2.6 + k * 0.1;
      const rep = Math.floor((this.d - from * this.mood.speed) / (per * this.mood.speed)) - 1;
      if (rep >= 1)
        this.to(n, { scale: 1.025, duration: this.du(per), ease: "sine.inOut", yoyo: true, repeat: rep }, from);
    });
  }
  from(n: N, from: Rec, to: Rec, at: number) {
    anim(n, from, to, this.at(at));
  }
  to(n: N, to: Rec, at: number) {
    anim(n, undefined, to, this.at(at));
  }
  idle(n: N, from: number, amp: number, per: number) {
    this.moved.add(n);
    const rep = Math.floor((this.d - from * this.mood.speed) / (per * this.mood.speed)) - 1;
    if (rep >= 1)
      this.to(
        n,
        { y: -amp * this.mood.amp, duration: this.du(per), ease: "sine.inOut", yoyo: true, repeat: rep },
        from
      );
  }
  icon(key: string, x: number, y: number, w: number, h: number, color: string, sh: Rec[] = []): N {
    return { k: "svg", x, y, w, h, st: { svg: iconSvg(key), color, sh } };
  }
  iconColor(cls: string) {
    return cls === "cb" ? this.pal.b : cls === "cw" ? "#ffffff" : cls === "cbad" ? this.pal.bad : this.pal.a;
  }
  /** placa de cristal con un icono (62 %) dentro, o con otro contenido */
  plate(cx: number, cy: number, size: number, inner: ((size: number) => N[]) | undefined, cls = "", entrance = 0.1): N {
    const p = this.pal;
    const border = cls === "b" ? alpha(p.b, "66") : cls === "bad" ? alpha(p.bad, "99") : "rgba(255,255,255,.22)";
    const fill =
      cls === "bad"
        ? grad(150, [0, alpha(p.bad, "33")], [1, "rgba(255,255,255,.04)"])
        : grad(150, [0, "rgba(255,255,255,.17)"], [1, "rgba(255,255,255,.05)"]);
    const shine: N = {
      k: "rect",
      x: 0,
      y: -size * 0.3,
      w: size * 0.36,
      h: size * 1.6,
      ox: 0.5,
      oy: 0.5,
      st: {
        fill: grad(90, [0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,.42)"], [1, "rgba(255,255,255,0)"]),
        skx: -18
      }
    };
    const plate: N = {
      k: "rect",
      x: cx - size / 2,
      y: cy - size / 2,
      w: size,
      h: size,
      st: {
        fill,
        radp: 30,
        bw: 2,
        bc: border,
        sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }],
        hl: "rgba(255,255,255,.3)",
        clip: true
      },
      kids: [...(inner?.(size) ?? []), shine]
    };
    this.from(
      plate,
      { scale: 0.35, rotation: -10, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: this.du(0.6), ease: this.mood.pop },
      entrance
    );
    // xPercent: -200 → 420 (porcentaje del ancho de la franja)
    this.from(
      shine,
      { xPercent: -200 },
      { xPercent: 420, duration: this.du(0.9), ease: "power2.inOut" },
      entrance + 0.45
    );
    this.floaters.push(plate);
    return this.add(plate);
  }
  plateIcon(key: string | undefined, cls = ""): (size: number) => N[] {
    return (size) =>
      key
        ? [
            this.icon(key, size * 0.19, size * 0.19, size * 0.62, size * 0.62, this.iconColor(cls), [
              { dx: 0, dy: 6, b: 14, c: "rgba(0,0,0,.35)" }
            ])
          ]
        : [];
  }
  bare(cx: number, cy: number, size: number, key: string, cls = "", bottomAnchor = false, flip = false): N {
    const n: N = {
      k: "group",
      x: cx - size / 2,
      y: bottomAnchor ? cy - size : cy - size / 2,
      w: size,
      h: size,
      kids: [
        {
          ...this.icon(key, 0, 0, size, size, this.iconColor(cls), [
            { dx: 0, dy: 18, b: 24, c: "rgba(0,0,0,.5)" },
            { dx: 0, dy: 0, b: 30, c: alpha(this.pal.a, "66") }
          ]),
          ...(flip
            ? {
                st: {
                  svg: iconSvg(key),
                  color: this.iconColor(cls),
                  flipx: true,
                  sh: [
                    { dx: 0, dy: 18, b: 24, c: "rgba(0,0,0,.5)" },
                    { dx: 0, dy: 0, b: 30, c: alpha(this.pal.a, "66") }
                  ]
                }
              }
            : {})
        }
      ]
    };
    this.floaters.push(n);
    return this.add(n);
  }
}

/** Transiciones de entrada/salida de cada escena. */
function transition(
  n: N,
  t0: number,
  d: number,
  last: boolean,
  tr: TransitionName,
  W: number,
  mood: Mood,
  slow = false
) {
  if (slow) {
    // clase: fundido encadenado lento (entra y sale en ≈ 0,9 s, el tiempo que se solapa con la siguiente escena)
    anim(n, { opacity: 0 }, { opacity: 1, duration: 0.85, ease: "none" }, t0);
    if (!last) anim(n, undefined, { opacity: 0, duration: 0.85, ease: "none" }, r3(t0 + d - 0.9));
    return;
  }
  const dIn = r3(0.45 * mood.speed),
    tOut = r3(t0 + d - 0.3);
  switch (tr) {
    case "push":
      anim(n, { opacity: 0, x: R(W * 0.1) }, { opacity: 1, x: 0, duration: dIn, ease: mood.ease }, t0);
      if (!last) anim(n, undefined, { opacity: 0, x: -R(W * 0.08), duration: 0.3, ease: "power2.in" }, tOut);
      break;
    case "zoom":
      anim(n, { opacity: 0, scale: 1.14 }, { opacity: 1, scale: 1, duration: dIn, ease: mood.ease }, t0);
      if (!last) anim(n, undefined, { opacity: 0, scale: 0.92, duration: 0.3, ease: "power2.in" }, tOut);
      break;
    case "wipe":
      anim(
        n,
        { clipR: 100, opacity: 1 },
        { clipR: 0, opacity: 1, duration: r3(0.5 * mood.speed), ease: "power3.inOut" },
        t0
      );
      if (!last) anim(n, undefined, { opacity: 0, duration: 0.25, ease: "none" }, tOut);
      break;
    default:
      anim(n, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, t0);
      if (!last) anim(n, undefined, { opacity: 0, duration: 0.25, ease: "none" }, tOut);
  }
}

/** Escena sin cambios más de este tiempo → se parte (cita) o recibe «cambios de la voz» (resto). */
const HOLD_MAX = 9;
const DENSIFY_SKIP = new Set([
  "concept",
  "cta",
  "summary",
  "databars",
  "chart",
  "score",
  "indic",
  "quake",
  "map",
  "local",
  "person",
  "fact",
  "table",
  "round",
  "moves",
  "crests",
  "venue",
  "recap",
  "preview",
  "rank",
  "compare"
]);
/** Parte una frase en cláusulas de ≥ 3 palabras por comas, punto y coma o dos puntos (la primera cláusula es la frase entera si no hay ninguna). */
export function clauses(sentence: string): string[] {
  const raw = sentence
    .split(/(?<=[,;:])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const out: string[] = [];
  let acc = "";
  for (const part of raw) {
    acc = acc ? `${acc} ${part}` : part;
    if (acc.split(/\s+/).length >= 3) {
      out.push(acc);
      acc = "";
    }
  }
  if (acc) out.length ? (out[out.length - 1] += ` ${acc}`) : out.push(acc);
  // la frase completa va primero: marca el inicio de la frase; las cláusulas siguientes (salvo la primera, que coincide) marcan sus propios cambios
  return out.length > 1 ? [out[0]!, ...out.slice(1)] : [sentence];
}

/** Layouts que se pueden repartir en tramos sin datos nuevos (los demás llevan datos reales propios y no se tocan). */
const SPLIT_OK = new Set([
  "hero",
  "travel",
  "stat",
  "alert",
  "crowd",
  "rise",
  "fall",
  "duo",
  "steps",
  "change",
  "place"
]);
/** Una escena que dura más de esto se reparte por frases (tramos de ~2,5-5 s con una idea cada uno). */
const SPLIT_MIN = 5;
/**
 * PLAN DE ESCENAS DETERMINISTA para escenas largas: se corta en las frases que la voz pronuncia (≥ 2,2 s entre cortes) y cada tramo recibe la escena que
 * sugiere SU frase (cifra, icono, alerta…) o, si no sugiere nada, los iconos de la escena madre en otra composición. Nunca dos tramos seguidos con la
 * misma composición e iconos. Solo usa el texto del guion (literal) y tiempos: no cuesta nada al render.
 */
export function relayout(
  sc: PlannedScene,
  starts: { t: number; text: string }[],
  infer?: (sentence: string, span: number) => Omit<PlannedScene, "start" | "end"> | undefined
): PlannedScene[] {
  if (sc.end - sc.start <= SPLIT_MIN || !SPLIT_OK.has(sc.layout) || !infer) return [sc];
  const cuts: { t: number; text: string }[] = [];
  for (const m of starts) {
    const last = cuts.at(-1)?.t ?? sc.start;
    if (m.t >= sc.start + 2 && m.t <= sc.end - 2 && m.t - last >= 2.2) cuts.push(m);
  }
  if (!cuts.length) return [sc];
  const out: PlannedScene[] = [{ ...sc, end: r3(cuts[0]!.t - 0.15) }];
  const alt = ["hero", "duo", "alert"];
  cuts.forEach((m, k) => {
    const next = cuts[k + 1];
    const base = { start: r3(m.t - 0.15), end: next ? r3(next.t - 0.15) : sc.end };
    const prev = out[out.length - 1]!;
    let seg: PlannedScene | undefined;
    const got = infer(m.text, r3((next?.t ?? sc.end) - m.t));
    // los esquemas y ejemplos de código del catálogo también valen como tramo (el que decide si caben es `infer`, con la duración del tramo)
    if (
      got &&
      (SPLIT_OK.has(got.layout) || got.layout === "flow" || got.layout === "code") &&
      !(got.layout === prev.layout && got.icons?.join() === prev.icons.join())
    )
      seg = { ...got, icons: got.icons ?? [], ...base } as PlannedScene;
    if (!seg) {
      // sin idea propia: mismos iconos de la escena madre con otra composición, rotando
      const layout = alt.find((l) => l !== prev.layout) ?? "hero";
      seg = { layout, icons: sc.icons.length ? [...sc.icons].reverse() : [], ...base } as PlannedScene;
    }
    out.push(seg);
  });
  return out;
}

/**
 * Escenas largas con dinamismo: una cita se parte en una cita por frase (cada una entra cuando la voz llega a ella) y las demás reciben «cambios»
 * (la frase corta, literal, que aparece cuando la voz llega a ella). Solo mira tiempos y texto del guion: no cuesta nada al render.
 */
export function densifyScenes(
  scenes: PlannedScene[],
  sentences: string[],
  timeline: { startOf(fragment: string, from?: number): { t: number; pos: number } | undefined },
  /** Escena que sugiere el texto de UNA frase (icono, cifra…; `span` = segundos del tramo); si falta, el tramo nuevo repite los iconos de la escena madre. */
  infer?: (sentence: string, span: number) => Omit<PlannedScene, "start" | "end"> | undefined
): PlannedScene[] {
  const starts: { t: number; text: string }[] = [];
  let from = 0;
  // frases y, dentro de ellas, cláusulas (tras coma, punto y coma o dos puntos): así una escena de una sola frase larga también puede cambiar
  for (const text of sentences.flatMap(clauses)) {
    const h = timeline.startOf(text, from);
    if (!h) continue;
    from = h.pos + 1;
    starts.push({ t: h.t, text });
  }
  const out: PlannedScene[] = [];
  for (const sc0 of scenes) {
    for (const sc of relayout(sc0, starts, infer)) {
      if (sc.end - sc.start <= HOLD_MAX || DENSIFY_SKIP.has(sc.layout)) {
        out.push(sc);
        continue;
      }
      const marks: { t: number; text: string }[] = [];
      for (const m of starts) {
        const last = marks.at(-1)?.t ?? sc.start;
        if (m.t > sc.start + 2.5 && m.t < sc.end - 2 && m.t - last >= 3.5) marks.push(m);
      }
      if (!marks.length) {
        out.push(sc);
        continue;
      }
      if (sc.layout === "quote") {
        const cut = [sc.start, ...marks.map((m) => r3(m.t - 0.2))];
        cut.forEach((a, k) => {
          const b = cut[k + 1];
          const part: PlannedScene = { ...sc, start: a, end: b !== undefined ? r3(b + 0.25) : sc.end };
          if (k > 0) {
            part.text = marks[k - 1]!.text.slice(0, 150);
            delete part.by;
          }
          out.push(part);
        });
      } else {
        out.push({
          ...sc,
          beats: marks.slice(0, 3).map((m) => ({
            t: r3(m.t),
            text: m.text
              .replace(/[.!?…¿¡]+/g, "")
              .split(/\s+/)
              .slice(0, 7)
              .join(" ")
          }))
        });
      }
    }
  }
  return out;
}

const numOf = (s?: string) => {
  const m = s?.match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};
const decOf = (v: number) => Math.min(2, (String(v).split(".")[1] ?? "").length);
const SEP: Record<string, [string, string]> = { es: [",", "."], ca: [",", "."], en: [".", ","] };

/**
 * Capas SVG de tierra firme para una ventana de mapa que puede cruzar la línea de fecha: dibuja el contorno una vez más desplazado
 * ±360° cuando la ventana [x0, x0 + span] se sale de [0, 360], así el Pacífico no se corta.
 */
export function landLayers(landPath: string, x0: number, span: number, style: string): string {
  const copies = [0, ...(x0 < 0 ? [-360] : []), ...(x0 + span > 360 ? [360] : [])];
  return copies.map((dx) => `<path transform="translate(${dx} 0)" d="${landPath}" ${style}/>`).join("");
}

/** «2026-12-03T10:59Z» → «3 dic 2026, 10:59 UTC» en el idioma del vídeo. */
const fmtQuakeTime = (iso: string, lang: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : `${new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(d)} UTC`;
};

/** Zona del vídeo reservada a los clips (marcada a mano por la persona sobre un vídeo de 1080×1920: x 105–957, y 363–1142), proporcional al tamaño. */
export const CLIP_ASPECT = 852 / 779;
export const CLIP_RECT = (w: number, h: number) => ({
  x: R(w * (105 / 1080)),
  y: R(h * (363 / 1920)),
  w: R(w * (852 / 1080)),
  h: R(h * (779 / 1920))
});

/** Escenas de solo icono que un clip de vídeo puede sustituir (las demás llevan datos o significado propio). */
export const CLIPABLE = new Set(["hero", "duo", "crowd", "orbit"]);
/** Escenas sobre las que un clip anclado a un concepto puede superponerse un tramo: ninguna lleva cifras, datos ni un esquema que el clip taparía. */
export const CLIP_OVERLAY = new Set(["hero", "duo", "crowd", "orbit", "travel", "place"]);

/**
 * Reparte los clips entre las escenas de solo icono (≥ 3 s; ni la primera ni la última): primero las más largas, hasta cubrir `share` de la
 * duración del vídeo, y luego los alterna en orden temporal para que dos escenas seguidas no lleven el mismo clip. Devuelve cuántas cubrió.
 */
export function assignClips(
  planned: PlannedScene[],
  clips: { path: string; width: number; height: number; at?: number; ats?: number[] }[],
  duration: number,
  share = 0.6
): number {
  if (!clips.length || duration <= 0) return 0;
  const inner = (n: number) => n > 0 && n < planned.length - 1;
  const eligible = planned
    .map((s, n) => ({ n, d: s.end - s.start }))
    .filter(({ n, d }) => inner(n) && d >= 3 && CLIPABLE.has(planned[n]!.layout))
    .sort((a, b) => b.d - a.d);
  let covered = 0,
    placed = 0;
  const used = new Set<number>();
  // 1) clips con concepto: se prueban, en orden, los instantes en que la voz lo dice; va a la primera escena (sin cifras ni esquema) donde cabe
  //    un tramo de ≥ 1,8 s que no pise otro clip de la misma escena. Si no cabe en ninguna, no se fuerza en otra.
  for (const c of clips) {
    const ats = c.ats ?? (c.at === undefined ? [] : [c.at]);
    for (const at of ats) {
      // la escena que suena cuando se dice; si esa no admite clip (portada, esquema, cifras), la siguiente si empieza ≤ 2,5 s después (el instante es el del inicio del subtítulo, no de la palabra)
      const here = planned.findIndex((x) => x.start - 0.3 <= at && at < x.end);
      const n = [here, here + 1].find(
        (k) =>
          k >= 0 &&
          inner(k) &&
          CLIP_OVERLAY.has(planned[k]!.layout) &&
          (k === here || planned[k]!.start - at <= 2.5) &&
          (planned[k]!.overlays?.length ?? 0) < 2
      );
      if (n === undefined) continue;
      const sc = planned[n]!;
      // si el clip anterior de la escena aún se ve cuando la voz llega a este concepto, este entra justo después (≤ 1,2 s de retraso)
      const prev = Math.max(-Infinity, ...(sc.overlays ?? []).filter((o) => o.win[0] < at).map((o) => o.win[1] + 0.3));
      const w0 = Math.max(sc.start, at - 0.1, prev),
        w1 = Math.min(sc.end, w0 + 4.5);
      if (prev > at && w0 - at > 1.2) continue;
      if (w1 - w0 < 1.8 || w0 - at > 2.6 || (sc.overlays ?? []).some((o) => w0 < o.win[1] + 0.3 && o.win[0] < w1 + 0.3))
        continue;
      (sc.overlays ??= []).push({ path: c.path, width: c.width, height: c.height, win: [r3(w0), r3(w1)] });
      used.add(n);
      covered += w1 - w0;
      placed++;
      break;
    }
  }
  // 2) los clips genéricos (sin concepto) completan hasta `share`, alternados, en escenas de solo icono que aún no llevan clip
  const generic = clips.filter((c) => c.at === undefined && !c.ats);
  const rest: number[] = [];
  for (const e of eligible) {
    if (used.has(e.n)) continue;
    if (!generic.length || covered / duration >= share || placed + rest.length >= 6) break;
    rest.push(e.n);
    covered += e.d;
  }
  rest
    .sort((a, b) => a - b)
    .forEach((n, k) => {
      const c = generic[k % generic.length]!;
      planned[n]!.clip = { path: c.path, width: c.width, height: c.height };
    });
  return placed + rest.length;
}

export function scenesToNodes(
  scenes: PlannedScene[],
  stage: { w: number; h: number },
  pal: Pal,
  mood: Mood,
  tr: TransitionName,
  lang: string,
  captionFs: number,
  /** Plan del camarógrafo (un plano por escena); sin él, las escenas no llevan cámara. */
  shots?: Shot[],
  fxs?: (TransitionFx | undefined)[],
  /** Capa superior (fuera del escenario, que recorta) donde van los clips de vídeo: `rect` es la zona del vídeo que ocupan, en píxeles del vídeo. */
  clipLayer?: { rect: { x: number; y: number; w: number; h: number }; nodes: N[] }
): N[] {
  const { w: W, h: H } = stage;
  const wide = W > H * 1.4;
  const S = wide ? H * 1.1 : Math.min(W, H);
  const out: N[] = [];
  scenes.forEach((sc, n) => {
    const t0 = sc.start,
      d = Math.max(1.2, sc.end - sc.start),
      last = n === scenes.length - 1;
    const c = new C(`sc${n}`, t0, d, W, H, S, wide, pal, mood, lang);
    const K = sc.icons[0],
      K2 = sc.icons[1];
    const cx = W / 2;
    for (const o of clipLayer ? (sc.overlays ?? []) : []) {
      // clip anclado a un concepto: se superpone solo mientras suena la frase que lo dice
      const [w0, w1] = o.win;
      const { x, y, w, h } = clipLayer!.rect;
      const frame: N = {
        k: "group",
        x,
        y,
        w,
        h,
        vis: [r3(w0), r3(w1 + 0.1)],
        st: { clip: true, bw: 3, bc: pal.a, rad: 30 },
        kids: [{ k: "gif", x: 0, y: 0, w, h, vis: [r3(w0), r3(w1 + 0.1)], st: { path: o.path } }]
      };
      clipLayer!.nodes.push(frame);
      anim(frame, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.35, ease: mood.ease }, r3(w0));
      anim(frame, undefined, { opacity: 0, duration: 0.18, ease: "none" }, r3(w1 - 0.18));
    }
    switch (sc.clip && CLIPABLE.has(sc.layout) ? "hero" : sc.layout) {
      case "hero": {
        const ico = S * 0.5,
          cy = H * (wide ? 0.5 : 0.44);
        if (sc.clip && clipLayer) {
          // clip de vídeo en la zona reservada del vídeo (capa superior: la zona sobresale del escenario), en lugar del icono y los anillos
          const { x, y, w, h } = clipLayer.rect;
          const frame: N = {
            k: "group",
            x,
            y,
            w,
            h,
            vis: [r3(t0), r3(t0 + c.d + 0.1)],
            st: { clip: true, bw: 3, bc: pal.a, rad: 30 },
            kids: [{ k: "gif", x: 0, y: 0, w, h, vis: [r3(t0), r3(t0 + c.d + 0.1)], st: { path: sc.clip.path } }]
          };
          clipLayer.nodes.push(frame);
          anim(
            frame,
            { opacity: 0, scale: 0.94 },
            { opacity: 1, scale: 1, duration: c.du(0.45), ease: mood.ease },
            c.at(0)
          );
          anim(frame, undefined, { opacity: 0, duration: 0.18, ease: "none" }, r3(t0 + c.d - 0.18));
          particles(c, 6, 11 + n);
          break;
        }
        for (const [k, f, dashed] of [
          [0, 1.32, false],
          [1, 1.68, true]
        ] as const) {
          const ring = c.add({
            k: "rect",
            x: cx - (ico * f) / 2,
            y: cy - (ico * f) / 2,
            w: ico * f,
            h: ico * f,
            st: { radp: 50, bw: 2, bc: dashed ? pal.b : pal.a, bdash: dashed ? [6, 6] : undefined }
          });
          c.from(
            ring,
            { scale: 0.6, opacity: 0 },
            { scale: 1, opacity: k ? 0.35 : 0.55, duration: c.du(0.8), ease: mood.ease },
            0.1 + k * 0.15
          );
          c.to(ring, { rotation: k ? -50 : 40, duration: c.d, ease: "none" }, 0);
        }
        particles(c, 8, 11 + n);
        const p = c.plate(cx, cy, ico, c.plateIcon(K));
        c.idle(p, 0.9, 14, 1.1);
        break;
      }
      case "travel": {
        const size = S * 0.44,
          road = H * 0.76,
          face = K ? iconFacing(K) : "front";
        const roadN = c.add({
          k: "pattern",
          x: 0,
          y: road,
          w: W,
          h: 10,
          st: { kind: "stripe", color: pal.a, tile: 88, on: 44 }
        });
        c.from(
          roadN,
          { scx: 0, opacity: 0 },
          { scx: face === "front" ? 0 : 264, opacity: 0.55, duration: c.d, ease: "none" },
          0
        );
        if (K && face === "front") {
          const glow = c.add({
            k: "radial",
            x: cx - size * 0.5,
            y: road - size * 0.06,
            w: size,
            h: size * 0.16,
            st: { fill: radial([0, alpha(pal.a, "77")], [0.7, "rgba(0,0,0,0)"]) }
          });
          c.from(glow, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: c.du(0.9), ease: mood.ease }, 0.1);
          const m = c.bare(cx, road + size * 0.04, size, K, "", true);
          c.from(
            m,
            { scale: 0.22, y: -size * 0.1, opacity: 0 },
            { scale: 1, y: 0, opacity: 1, duration: c.du(1.2), ease: mood.ease },
            0.1
          );
          c.idle(m, 1.4, 8, 0.5);
        } else if (K) {
          for (let k = 0; k < 3; k++) {
            const l = c.add({
              k: "rect",
              x: W * 0.05,
              y: road - size * (0.2 + k * 0.22),
              w: size * (0.5 - k * 0.08),
              h: 6,
              st: { fill: grad(90, [0, "rgba(0,0,0,0)"], [1, pal.a]), rad: 3 }
            });
            c.from(
              l,
              { x: -W * 0.1, opacity: 0 },
              { x: W * (0.28 + k * 0.03), opacity: 0.55, duration: c.du(1.4), ease: "power2.out" },
              0.15 + k * 0.1
            );
            c.to(l, { opacity: 0, duration: c.du(0.4) }, 1.7 + k * 0.1);
          }
          const m = c.bare(0, road + size * 0.06, size, K, "", true, face === "left");
          const target = W * (K2 ? 0.46 : 0.54) - size / 2,
            run = Math.min(c.d - 0.5, 3.4);
          anim(m, { x: R(-size * 1.3) }, { x: R(target), duration: r3(run), ease: "power2.out" }, c.at(0.1));
          anim(
            m,
            undefined,
            { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(run / 0.28) - 1) },
            c.at(0.1)
          );
        }
        if (K2) c.plate(W * 0.82, road - size * 0.32, size * 0.6, c.plateIcon(K2), "", 1.0);
        break;
      }
      case "duo": {
        const ico = S * 0.38,
          cy = H * 0.45,
          x0 = W * (wide ? 0.3 : 0.27),
          x1 = W * (wide ? 0.7 : 0.73);
        const link = c.add({
          k: "pattern",
          x: x0 + ico / 2,
          y: cy - 2,
          w: x1 - x0 - ico,
          h: 4,
          ox: 0,
          oy: 0.5,
          st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
        });
        const pulse = c.add({
          k: "rect",
          x: x0 + ico / 2,
          y: cy - S * 0.012,
          w: S * 0.024,
          h: S * 0.024,
          st: { fill: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 18, c: pal.a }] }
        });
        c.from(link, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.7), ease: "power2.inOut" }, 0.6);
        anim(
          pulse,
          { x: 0, opacity: 0 },
          {
            x: R(x1 - x0 - ico),
            opacity: 1,
            duration: c.du(1.2),
            ease: "power1.inOut",
            repeat: Math.max(0, Math.floor(c.d / 1.4) - 1)
          },
          c.at(1.0)
        );
        let p0: N | undefined;
        if (K) p0 = c.plate(x0, cy, ico, c.plateIcon(K), "", 0.1);
        const p1 = c.plate(x1, cy, ico, c.plateIcon(K2 ?? K ?? "star", "cb"), "b", 0.45);
        if (p0) c.idle(p0, 1.2, 10, 1.0);
        c.idle(p1, 1.5, 10, 1.0);
        break;
      }
      case "crowd": {
        const size = S * 0.23,
          rows = wide
            ? [
                { y: H * 0.32, n: 5 },
                { y: H * 0.7, n: 4 }
              ]
            : [
                { y: H * 0.3, n: 4 },
                { y: H * 0.6, n: 3 }
              ];
        let k = 0;
        const nodes: N[] = [];
        for (const row of rows) {
          const gap = W / (row.n + 1);
          for (let m = 0; m < row.n; m++, k++) {
            const b = c.bare(gap * (m + 1), row.y, size, K ?? "user", k % 3 === 1 ? "cb" : k % 3 === 2 ? "cw" : "");
            c.from(
              b,
              { scale: 0, opacity: 0, y: 30 },
              { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: mood.pop },
              0.08 + k * 0.11
            );
            nodes.push(b);
          }
        }
        for (let j = 0; j < k; j += 2) c.idle(nodes[j]!, 1.2 + j * 0.05, 9, 0.9);
        break;
      }
      case "rise":
      case "fall": {
        const up = sc.layout === "rise",
          color = up ? pal.good : pal.bad;
        const ico = S * 0.4,
          ccx = W * 0.27,
          cy = H * 0.46,
          as = Math.min(W * 0.44, H * 0.7),
          ax = W * 0.52,
          ay = cy - as / 2;
        const p = c.plate(ccx, cy, ico, c.plateIcon(K), "", 0.1);
        c.idle(p, 1.2, 12, 1.1);
        const line = up ? "20,250 90,190 140,215 210,120 270,60" : "20,60 90,120 140,95 210,190 270,250";
        const head = up ? "292,30 236,44 284,92" : "292,280 236,266 284,218";
        const sw = (s: string, extra: string) =>
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${extra}${s}</svg>`;
        const grid = [60, 120, 180, 240]
          .map(
            (y) => `<line x1="10" y1="${y}" x2="290" y2="${y}" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>`
          )
          .join("");
        const gradDef = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${up ? 0.45 : 0.05}"/><stop offset="1" stop-color="${color}" stop-opacity="${up ? 0.02 : 0.45}"/></linearGradient></defs>`;
        const base = c.add({ k: "svg", x: ax, y: ay, w: as, h: as, st: { svg: sw(grid, "") } });
        void base;
        const area = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(`<polygon points="${line} ${up ? "270,290 20,290" : "270,10 20,10"}" fill="url(#g)"/>`, gradDef)
          }
        });
        c.from(area, { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "none" }, 0.9);
        const pl = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          st: {
            svg: sw(
              `<polyline points="${line}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`,
              ""
            ),
            clip: true
          },
          kids: []
        });
        // trazo que se dibuja de izquierda a derecha (equivalente visual del stroke-dashoffset)
        const plWrap: N = { k: "group", x: ax, y: ay, w: as, h: as, st: { clip: true }, kids: [{ ...pl, x: 0, y: 0 }] };
        c.kids.splice(c.kids.indexOf(pl), 1);
        c.add(plWrap);
        c.from(plWrap, { clipR: 100 }, { clipR: 0, duration: c.du(0.9), ease: "power2.inOut" }, 0.45);
        const hd = c.add({
          k: "svg",
          x: ax,
          y: ay,
          w: as,
          h: as,
          ox: 0.86,
          oy: up ? 0.28 : 0.72,
          st: { svg: sw(`<polygon points="${head}" fill="${color}"/>`, "") }
        });
        c.from(hd, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.3), ease: "back.out(3)" }, 1.25);
        break;
      }
      case "chart": {
        // gráfico de precios REAL (serie de @cms/market): línea que se dibuja, precio que cuenta del primero al último valor y variación del periodo
        const m = sc.chart;
        if (!m) break;
        const up = m.changePct >= 0,
          color = up ? pal.good : pal.bad;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number, dec: number) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
        const dec = m.decimals ?? (m.last >= 1000 ? 0 : m.last >= 1 ? 2 : 4);
        const sfx = m.unitLabel ? ` ${m.unitLabel}` : "";
        const fd = (iso: string) =>
          new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(
            new Date(`${iso}T00:00:00Z`)
          );
        const px = W * 0.06;
        // marca de la moneda/activo (icono o glifo) en una placa junto al ticker; el texto se desplaza a su derecha
        const coin = c.fs(0.18);
        const mark = m.mark;
        const hasMark = !!(mark?.icon || mark?.glyph);
        const tx = hasMark ? px + coin + W * 0.03 : px;
        if (hasMark) {
          const glyph = mark?.glyph ?? "";
          const inner = mark?.icon
            ? c.plateIcon(mark.icon)
            : (size: number): N[] => [
                {
                  k: "text",
                  x: size / 2,
                  y: size / 2,
                  w: 0,
                  st: {
                    text: glyph,
                    fs: R(size * (glyph.length > 2 ? 0.27 : 0.5)),
                    fw: 900,
                    lh: 1,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
              ];
          c.plate(px + coin / 2, H * 0.04 + coin / 2, coin, inner, "", 0.05);
        }
        const tk = c.add({
          k: "text",
          x: tx,
          y: H * 0.04,
          w: 0,
          st: {
            text: m.ticker,
            fs: c.fs(0.1),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            ha: "left",
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(tk, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const nm = c.add({
          k: "text",
          x: tx,
          y: H * 0.04 + c.fs(0.115),
          w: 0,
          st: {
            text: m.name + (m.proxy ? ` · ${m.proxy}` : ""),
            fs: c.fs(0.05),
            fw: 600,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(nm, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.12);
        const num: N = {
          k: "counter",
          x: px,
          y: H * 0.04 + c.fs(0.2),
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec,
            dsep,
            gsep,
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(color, "88") },
            ha: "left"
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: m.first }, { val: m.last, duration: c.du(1.6), ease: "power2.out" }, c.at(0.4));
        c.add(num);
        if (m.unitLabel) {
          // sufijo del valor (M, K…) a la derecha de la cifra
          const unit = c.add({
            k: "text",
            x: px + R(nf(m.last, dec).length * big * 0.62) + W * 0.015,
            y: H * 0.04 + c.fs(0.2) + big * 0.18,
            w: 0,
            st: { text: m.unitLabel, fs: R(big * 0.45), fw: 800, lh: 1, color: pal.dim, ha: "left" }
          });
          c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
        }
        // variación del periodo (chip)
        const chipFs = c.fs(0.052),
          label = m.changeLabel ?? `${up ? "▲" : "▼"} ${up ? "+" : "−"}${nf(Math.abs(m.changePct), 2)} %`;
        const chipW = R(label.length * chipFs * 0.66 + chipFs * 1.2),
          chipH = R(chipFs * 1.7);
        // si el ticker es largo y la variación se montaría sobre él, baja a la fila del precio (a la derecha)
        const tickerEnd = tx + m.ticker.length * c.fs(0.1) * 0.72;
        const chipY = tickerEnd + W * 0.03 > W * 0.94 - chipW ? H * 0.04 + c.fs(0.2) + big * 0.1 : H * 0.07;
        const chip = c.add({
          k: "group",
          x: W * 0.94 - chipW,
          y: chipY,
          w: chipW,
          h: chipH,
          kids: [
            { k: "rect", x: 0, y: 0, w: chipW, h: chipH, st: { fill: alpha(color, "33"), bw: 3, bc: color, radp: 22 } },
            {
              k: "text",
              x: chipW / 2,
              y: chipH / 2,
              w: 0,
              st: { text: label, fs: chipFs, fw: 800, lh: 1, color, ha: "center", va: "middle" }
            }
          ]
        });
        c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.4);
        // área del gráfico
        const ax = W * 0.05,
          aw = W * 0.9,
          ay = H * 0.41,
          ah = H * 0.36,
          VW = 1000,
          VH = R((1000 * ah) / aw),
          pad = 24; // el viewBox tiene la proporción del área: sin bandas
        const lo = Math.min(...m.points),
          hi = Math.max(...m.points),
          span = hi - lo || 1,
          n = m.points.length;
        const X = (k: number) => R((k / (n - 1)) * VW),
          Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
        const pts = m.points.map((v, k) => `${X(k)},${Y(v)}`).join(" ");
        const sw = (inner: string, defs = "") =>
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
        const grid = [0, 1, 2, 3, 4]
          .map(
            (g) =>
              `<line x1="0" y1="${R(pad + (g * (VH - 2 * pad)) / 4)}" x2="${VW}" y2="${R(pad + (g * (VH - 2 * pad)) / 4)}" stroke="#ffffff" stroke-opacity=".1" stroke-width="2" stroke-dasharray="8 10"/>`
          )
          .join("");
        const g1 = c.add({ k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: sw(grid) } });
        c.from(g1, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.3);
        const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
        const mk = (inner: string, d?: string): N => ({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          st: { clip: true },
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: sw(inner, d) } }]
        });
        const area = c.add(mk(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs));
        c.from(area, { clipR: 100 }, { clipR: 0, duration: c.du(1.4), ease: "power2.inOut" }, 0.5);
        const line = c.add(
          mk(
            `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
          )
        );
        c.from(line, { clipR: 100 }, { clipR: 0, duration: c.du(1.4), ease: "power2.inOut" }, 0.5);
        // punto del último precio (pulsa) y etiquetas de máximo/mínimo
        const dot = S * 0.036,
          dx = ax + (X(n - 1) / VW) * aw,
          dy = ay + (Y(m.last) / VH) * ah;
        const halo = c.add({
          k: "rect",
          x: dx - dot,
          y: dy - dot,
          w: dot * 2,
          h: dot * 2,
          st: { fill: alpha(color, "44"), radp: 50 }
        });
        const pt = c.add({
          k: "rect",
          x: dx - dot / 2,
          y: dy - dot / 2,
          w: dot,
          h: dot,
          st: { fill: "#ffffff", bw: 4, bc: color, radp: 50 }
        });
        c.from(halo, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.95);
        c.to(
          halo,
          {
            scale: 1.5,
            opacity: 0.15,
            duration: c.du(0.8),
            ease: "sine.inOut",
            yoyo: true,
            repeat: Math.max(1, Math.floor((c.d - 2.4) / 0.8))
          },
          2.3
        );
        c.from(pt, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.3), ease: mood.pop }, 1.95);
        // máximo y mínimo REALES de la serie, fechados, y la caída desde el máximo hasta el último cierre (todo calculado de los puntos, nada inventado)
        {
          const iHi = m.points.indexOf(Math.max(...m.points)),
            iLo = m.points.indexOf(Math.min(...m.points));
          const fs = c.fs(0.04),
            r = S * 0.02;
          type Box = { x: number; y: number; w: number; h: number };
          const hit = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
          const taken: Box[] = [];
          // puntos de la línea (4 por tramo) para que la etiqueta no la cruce
          const linePx: [number, number][] = [];
          for (let k = 0; k < n - 1; k++)
            for (let u = 0; u < 4; u++) {
              const v = m.points[k]! + ((m.points[k + 1]! - m.points[k]!) * u) / 4;
              linePx.push([ax + ((X(k) + ((X(k + 1) - X(k)) * u) / 4) / VW) * aw, ay + (Y(v) / VH) * ah]);
            }
          const crosses = (b: Box) =>
            linePx.some(([px2, py2]) => px2 > b.x - 6 && px2 < b.x + b.w + 6 && py2 > b.y - 6 && py2 < b.y + b.h + 6);
          const mkPt = (idx: number, kind: "hi" | "lo") => {
            const x = ax + (X(idx) / VW) * aw,
              y = ay + (Y(m.points[idx]!) / VH) * ah;
            const col = kind === "hi" ? pal.good : pal.bad;
            const dotBox: Box = { x: x - r, y: y - r, w: r * 2, h: r * 2 };
            const d = c.add({
              k: "rect",
              x: x - r,
              y: y - r,
              w: r * 2,
              h: r * 2,
              st: { fill: col, bw: 3, bc: "#ffffff", radp: 50 }
            });
            const txt = `${kind === "hi" ? "Máx" : "Mín"} ${nf(m.points[idx]!, dec)}${sfx} · ${fd(m.dates[idx]!)}`;
            const tw = R(txt.length * fs * 0.6),
              th = fs * 1.2;
            // candidatos (centrada, a la derecha, a la izquierda; por debajo o por encima del punto): el primero que cabe dentro del área y no pisa nada
            const below = y + r * 1.8,
              above = y - r * 1.8 - th;
            const ys = kind === "hi" ? [below, above] : [above, below];
            const xs = [x - tw / 2, x + r * 1.5, x - tw - r * 1.5];
            let best: Box | undefined, fallback: Box | undefined;
            for (const yy of ys)
              for (const xx of xs) {
                const bx: Box = { x: Math.min(Math.max(xx, ax), ax + aw - tw), y: yy, w: tw, h: th };
                if (bx.y < ay || bx.y + bx.h > ay + ah) continue;
                if (hit(bx, dotBox) || taken.some((t) => hit(bx, t))) continue;
                if (!crosses(bx)) best ??= bx;
                else fallback ??= bx;
              }
            best ??= fallback; // sin hueco libre de línea, mejor una etiqueta sobre la línea que ninguna
            taken.push(dotBox);
            const lab = best
              ? c.add({
                  k: "text",
                  x: best.x,
                  y: best.y,
                  w: 0,
                  st: {
                    text: txt,
                    fs,
                    fw: 800,
                    lh: 1.1,
                    color: col,
                    ha: "left",
                    tsh: { dx: 0, dy: 0, b: 12, c: "#000000aa" }
                  }
                })
              : undefined; // sin hueco limpio: solo el punto (los valores ya van en el pie)
            if (best) taken.push(best);
            const at = 1.0 + 0.9 * (idx / Math.max(1, n - 1));
            enter(d, "pop", c.at(at));
            if (lab) enter(lab, "fadeUp", c.at(at + 0.1), { d: 14 });
          };
          mkPt(iHi, "hi");
          if (iLo !== iHi) mkPt(iLo, "lo");
          // caída (o subida) desde el máximo hasta el último cierre: línea discontinua y chip con el porcentaje real
          if (iHi < n - 1 && m.high > 0 && !m.changeLabel) {
            const dd = ((m.last - m.high) / m.high) * 100;
            if (dd <= -3) {
              const fs = c.fs(0.046),
                txt = `▼ ${nf(Math.abs(dd), 1)} % vs máx`;
              const w2 = R(txt.length * fs * 0.62 + fs * 1.2),
                h2 = R(fs * 1.7);
              const chip2 = c.add({
                k: "group",
                x: W * 0.94 - w2,
                y: chipY > H * 0.07 ? chipY + chipH + H * 0.012 : H * 0.04 + c.fs(0.2) + big * 0.12, // en la fila de la cifra, a su derecha
                w: w2,
                h: h2,
                kids: [
                  {
                    k: "rect",
                    x: 0,
                    y: 0,
                    w: w2,
                    h: h2,
                    st: { fill: alpha(pal.bad, "33"), bw: 3, bc: pal.bad, radp: 22 }
                  },
                  {
                    k: "text",
                    x: w2 / 2,
                    y: h2 / 2,
                    w: 0,
                    st: { text: txt, fs, fw: 800, lh: 1, color: pal.bad, ha: "center", va: "middle" }
                  }
                ]
              });
              enter(chip2, "rubber", c.at(2.1));
            }
          }
        }
        const small = c.fs(0.045);
        const foot = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.025,
          w: 0,
          st: {
            text: `${fd(m.dates[0]!)} → ${fd(m.asOf)}   ·   mín ${nf(m.low, dec)}${sfx}   ·   máx ${nf(m.high, dec)}${sfx}`,
            tw: aw,
            fs: small,
            fw: 600,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(foot, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 1.6);
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.025 + small * 1.6,
          w: 0,
          st: {
            text: m.caption ?? `Datos: ${m.source} · ${m.currency} · cierre ${fd(m.asOf)}`,
            tw: aw,
            fs: R(small * 0.85),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            ha: "left"
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        break;
      }
      case "score": {
        // marcador REAL de un partido terminado (de @cms/sports): escudos, nombres, goles que cuentan y el ganador resaltado
        const m = sc.score;
        if (!m) break;
        const winner = m.homeScore > m.awayScore ? "home" : m.awayScore > m.homeScore ? "away" : "draw";
        const fdate = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(
          new Date(`${m.date}T00:00:00Z`)
        );
        const top = c.add({
          k: "text",
          x: cx,
          y: H * 0.05,
          w: 0,
          st: {
            text: m.league || "Fútbol",
            fs: c.fs(0.05),
            fw: 800,
            ls: 0.12,
            upper: true,
            lh: 1.2,
            color: pal.a,
            ha: "center"
          }
        });
        c.from(top, { y: -20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const plate = S * (wide ? 0.32 : 0.27),
          py = H * 0.27,
          dx = W * 0.24;
        const team = (
          side: "home" | "away",
          cxT: number,
          name: string,
          badge: string | undefined,
          delay: number,
          color?: string
        ) => {
          const win = winner === side,
            col = win ? pal.good : "#ffffff";
          const g = c.add({
            k: "group",
            x: cxT - plate / 2,
            y: py - plate / 2,
            w: plate,
            h: plate,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: plate,
                h: plate,
                st: {
                  fill: !badge && color ? color : "rgba(255,255,255,.13)", // sin escudo: el color del club
                  radp: 50,
                  bw: win ? 5 : 2,
                  bc: win ? pal.good : "rgba(255,255,255,.3)",
                  sh: win ? [{ dx: 0, dy: 0, b: 40, c: alpha(pal.good, "88") }] : []
                }
              },
              badge
                ? { k: "img", x: plate * 0.16, y: plate * 0.16, w: plate * 0.68, h: plate * 0.68, st: { path: badge } }
                : {
                    k: "text",
                    x: plate / 2,
                    y: plate / 2,
                    w: 0,
                    st: {
                      text: name.slice(0, 3).toUpperCase(),
                      fs: R(plate * 0.34),
                      fw: 900,
                      lh: 1,
                      color: "#ffffff",
                      ha: "center",
                      va: "middle"
                    }
                  }
            ]
          });
          c.from(
            g,
            { x: side === "home" ? -W * 0.3 : W * 0.3, opacity: 0, scale: 0.7 },
            { x: 0, opacity: 1, scale: 1, duration: c.du(0.7), ease: mood.pop },
            delay
          );
          const nm = c.add({
            k: "text",
            x: cxT,
            y: py + plate / 2 + H * 0.02,
            w: W * 0.4,
            st: {
              text: name,
              fs: c.fs(0.058),
              fw: 800,
              lh: 1.12,
              color: col,
              ha: "center",
              align: "center",
              tw: W * 0.4,
              balance: true
            }
          });
          c.from(nm, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, delay + 0.35);
        };
        team("home", cx - dx, m.home, m.homeBadgePath, 0.2, m.homeColor);
        team("away", cx + dx, m.away, m.awayBadgePath, 0.35, m.awayColor);
        // marcador: los goles cuentan de 0 al resultado; «–» central
        // baloncesto: marcadores de tres cifras (116-78) → cifras más pequeñas y más separadas para que no pisen el guion
        const trio = Math.max(m.homeScore, m.awayScore) >= 100;
        const big = c.fs(wide ? 0.24 : 0.19) * (trio ? 0.8 : 1),
          sy = H * 0.575;
        const mkNum = (v: number, x: number): N => {
          const n: N = {
            k: "counter",
            x,
            y: sy,
            w: 0,
            h: big,
            st: {
              fs: big,
              fw: 900,
              lh: 1,
              color: "#ffffff",
              dec: 0,
              dsep: ",",
              gsep: "",
              ha: "center",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "77") }
            }
          };
          c.from(n, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.0);
          anim(n, { val: 0 }, { val: v, duration: c.du(0.9), ease: "power2.out" }, c.at(1.1));
          return c.add(n);
        };
        mkNum(m.homeScore, cx - W * (trio ? 0.215 : 0.17));
        mkNum(m.awayScore, cx + W * (trio ? 0.215 : 0.17));
        const dash = c.add({
          k: "text",
          x: cx,
          y: sy + big * 0.05,
          w: 0,
          st: { text: "–", fs: big, fw: 800, lh: 1, color: pal.dim, ha: "center" }
        });
        c.from(dash, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 1.0);
        const chipFs = c.fs(0.05),
          label = `${/^(FT|Match Finished|Finished)/i.test(m.status) ? "FINAL" : m.status.toUpperCase()} · ${fdate}`,
          chipW = R(label.length * chipFs * 0.7 + chipFs * 1.6),
          chipH = R(chipFs * 1.8);
        const chipY = sy + big * 1.2,
          chip = c.add({
            k: "group",
            x: cx - chipW / 2,
            y: chipY,
            w: chipW,
            h: chipH,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: chipW,
                h: chipH,
                st: { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 22 }
              },
              {
                k: "text",
                x: chipW / 2,
                y: chipH / 2,
                w: 0,
                st: { text: label, fs: chipFs, fw: 800, lh: 1, color: pal.a, ha: "center", va: "middle" }
              }
            ]
          });
        c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.9);
        const src = c.add({
          k: "text",
          x: cx,
          y: chipY + chipH + H * 0.018,
          w: 0,
          st: { text: `Datos: ${m.source} · ${fdate}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, ha: "center" }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        break;
      }
      case "indic": {
        // indicador REAL (Eurostat / Banco Mundial): cifra del país que cuenta y barras comparadas con la media y dos países de referencia
        const m = sc.indicator;
        if (!m) break;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
        const px = W * 0.06,
          main = m.rows.find((r) => r.main) ?? m.rows[0]!;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: W * 0.88,
          st: {
            text: m.label,
            fs: c.fs(0.065),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: W * 0.88,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: { text: `${m.country} · ${m.period}`, fs: c.fs(0.05), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.17),
          by = H * 0.19;
        const num: N = {
          k: "counter",
          x: px,
          y: by,
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: 1,
            dsep,
            gsep,
            ha: "left",
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "88") }
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: 0 }, { val: main.value, duration: c.du(1.2), ease: "power2.out" }, c.at(0.4));
        c.add(num);
        const unit = c.add({
          k: "text",
          x: px + big * 1.9 + (Math.abs(main.value) >= 10 ? big * 0.55 : 0),
          y: by + big * 0.3,
          w: 0,
          st: { text: m.unit, fs: R(big * 0.4), fw: 800, lh: 1, color: pal.dim, ha: "left" }
        });
        c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
        const rows = [...m.rows],
          max = Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9),
          y0 = H * 0.48,
          rowH = H * 0.1,
          lblW = W * 0.3,
          trackX = px + lblW + W * 0.02,
          trackW = W * 0.94 - trackX - W * 0.17,
          bh = R(rowH * 0.5),
          lf = c.fs(0.046);
        rows.forEach((r, k) => {
          const y = y0 + k * rowH,
            col = r.value < 0 ? pal.bad : r.main ? pal.a : "rgba(255,255,255,.55)";
          const lbl = c.add({
            k: "text",
            x: px,
            y: y + (rowH * 0.5 - lf * 1.1) / 2 + bh * 0.05,
            w: lblW,
            st: {
              text: r.label,
              fs: lf,
              fw: r.main ? 900 : 600,
              lh: 1.1,
              color: r.main ? "#ffffff" : pal.dim,
              tw: lblW
            }
          });
          c.from(
            lbl,
            { x: -20, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease },
            0.9 + k * 0.12
          );
          c.add({ k: "rect", x: trackX, y, w: trackW, h: bh, st: { fill: "rgba(255,255,255,.1)", rad: bh / 2 } });
          const bar = c.add({
            k: "rect",
            x: trackX,
            y,
            w: Math.max(trackW * 0.03, (Math.abs(r.value) / max) * trackW),
            h: bh,
            ox: 0,
            oy: 0.5,
            st: { fill: col, rad: bh / 2, sh: r.main ? [{ dx: 0, dy: 0, b: 24, c: alpha(pal.a, "88") }] : [] }
          });
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.9), ease: "power3.out" }, 1.0 + k * 0.14);
          const val = c.add({
            k: "text",
            x: W * 0.94,
            y: y + (bh - lf * 1.1) / 2,
            w: 0,
            st: { text: `${nf(r.value)} %`, fs: lf, fw: 800, lh: 1.1, color: r.main ? "#ffffff" : pal.dim, ha: "right" }
          });
          c.from(val, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 1.5 + k * 0.14);
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + rows.length * rowH + H * 0.01,
          w: W * 0.88,
          st: {
            text: `Datos: ${m.source}${m.note ? ` (${m.note})` : ""} · ${m.period}`,
            fs: c.fs(0.036),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: W * 0.88
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.1);
        break;
      }
      case "quake": {
        // terremoto REAL (USGS): mapa con el contorno del mundo centrado en el epicentro, ondas que se expanden y sismos recientes del entorno
        const q = sc.quake;
        if (!q) break;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const px = W * 0.06;
        const lab = c.add({
          k: "text",
          x: px,
          y: H * 0.02,
          w: 0,
          st: { text: "TERREMOTO", fs: c.fs(0.05), fw: 900, ls: 0.14, lh: 1.2, color: pal.bad, ha: "left" }
        });
        c.from(lab, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const big = c.fs(0.17);
        const mw = c.add({
          k: "text",
          x: px,
          y: H * 0.1,
          w: 0,
          st: { text: "M", fs: R(big * 0.55), fw: 800, lh: 1, color: pal.dim, ha: "left" }
        });
        c.from(mw, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.2);
        const num: N = {
          k: "counter",
          x: px + big * 0.5,
          y: H * 0.075,
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: 1,
            dsep,
            gsep,
            ha: "left",
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.bad, "99") }
          }
        };
        c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        anim(num, { val: 0 }, { val: q.mag, duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
        c.add(num);
        const placeEs = (p: string) => {
          const m = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(p);
          return m ? `a ${m[1]} km al ${m[2]!.replace(/W/g, "O")} de ${m[3]}` : p;
        };
        const pl = c.add({
          k: "text",
          x: px,
          y: H * 0.075 + big * 1.1,
          w: W * 0.88,
          st: { text: placeEs(q.place), fs: c.fs(0.052), fw: 700, lh: 1.15, color: "#ffffff", tw: W * 0.88 }
        });
        c.from(pl, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.7);
        // mapa
        const ax = W * 0.04,
          aw = W * 0.92,
          ay = H * 0.42,
          ah = H * 0.4;
        const lonSpan = q.mag < 5.5 ? 50 : q.mag < 6.5 ? 75 : 110,
          latSpan = (lonSpan * ah) / aw;
        const x0 = q.lon + 180 - lonSpan / 2,
          y0 = Math.min(Math.max(90 - q.lat - latSpan / 2, 0), 180 - latSpan);
        const grat =
          [...Array(73).keys()]
            .map(
              (k) =>
                `<line x1="${k * 10 - 360}" y1="0" x2="${k * 10 - 360}" y2="180" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("") +
          [...Array(19).keys()]
            .map(
              (k) =>
                `<line x1="-360" y1="${k * 10}" x2="720" y2="${k * 10}" stroke="#ffffff" stroke-opacity=".08" stroke-width=".12"/>`
            )
            .join("");
        const sx = (lon: number) => ax + ((lon + 180 - x0) / lonSpan) * aw,
          sy = (lat: number) => ay + ((90 - lat - y0) / latSpan) * ah;
        const inside = (lon: number, lat: number) =>
          sx(lon) >= ax && sx(lon) <= ax + aw && sy(lat) >= ay && sy(lat) <= ay + ah;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r3(x0)} ${r3(y0)} ${r3(lonSpan)} ${r3(latSpan)}" preserveAspectRatio="none"><rect x="-360" y="0" width="1080" height="180" fill="rgba(255,255,255,.05)"/>${grat}${landLayers(q.landPath, x0, lonSpan, `fill="${alpha(pal.a, "30")}" stroke="${pal.a}" stroke-opacity=".6" stroke-width=".18" stroke-linejoin="round"`)}</svg>`;
        const mapN = c.add({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          st: { clip: true, bw: 2, bc: "rgba(255,255,255,.2)", rad: 14 },
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg } }]
        });
        c.from(
          mapN,
          { opacity: 0, scale: 1.08 },
          { opacity: 1, scale: 1, duration: c.du(0.7), ease: "power2.out" },
          0.3
        );
        q.others
          .filter((o) => inside(o.lon, o.lat))
          .slice(0, 30)
          .forEach((o, k) => {
            const r = S * (0.006 + 0.0035 * Math.max(0, o.mag - 2));
            const d = c.add({
              k: "rect",
              x: sx(o.lon) - r,
              y: sy(o.lat) - r,
              w: 2 * r,
              h: 2 * r,
              st: { fill: "rgba(255,255,255,.7)", radp: 50 }
            });
            c.from(
              d,
              { scale: 0, opacity: 0 },
              { scale: 1, opacity: 1, duration: c.du(0.3), ease: mood.pop },
              1.2 + k * 0.04
            );
          });
        const R0 = S * 0.03 * (1 + Math.max(0, q.mag - 4) * 0.35),
          ex = sx(q.lon),
          ey = sy(q.lat);
        for (let k = 0; k < 3; k++) {
          const ring = c.add({
            k: "rect",
            x: ex - R0,
            y: ey - R0,
            w: 2 * R0,
            h: 2 * R0,
            st: { radp: 50, bw: 4, bc: pal.bad }
          });
          anim(
            ring,
            { scale: 0.3, opacity: 0.9 },
            {
              scale: 2.6,
              opacity: 0,
              duration: r3(1.6 * c.mood.speed),
              ease: "power1.out",
              repeat: Math.max(1, Math.floor((c.d - 1.2) / 1.6))
            },
            c.at(0.9 + k * 0.5)
          );
        }
        const dot = c.add({
          k: "rect",
          x: ex - R0 * 0.5,
          y: ey - R0 * 0.5,
          w: R0,
          h: R0,
          st: { fill: pal.bad, bw: 4, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: alpha(pal.bad, "cc") }] }
        });
        c.from(dot, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 0.9);
        const small = c.fs(0.042);
        const info = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02,
          w: aw,
          st: {
            text: `Profundidad ${q.depthKm} km · ${fmtQuakeTime(q.time, lang)}`,
            fs: small,
            fw: 600,
            lh: 1.2,
            color: pal.ink,
            tw: aw
          }
        });
        c.from(info, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 1.6);
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.02 + small * 1.5,
          w: aw,
          st: {
            text: `Datos: ${q.source}${q.others.length ? ` · ${q.others.length} sismos ≥ 2,5 en los últimos 7 días en el entorno` : ""}`,
            fs: R(small * 0.85),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: aw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        break;
      }
      case "map": {
        // mapa de localización del lugar que nombra la noticia: contorno real (Natural Earth), chincheta que cae y ondas; el rótulo es el literal del texto
        const mp = sc.map;
        if (!mp) break;
        const px = W * 0.06;
        const kick = { es: "UBICACIÓN", ca: "UBICACIÓ", en: "LOCATION" }[lang as "es" | "ca" | "en"] ?? "UBICACIÓN";
        const lab = c.add({
          k: "text",
          x: px,
          y: H * 0.02,
          w: 0,
          st: { text: kick, fs: c.fs(0.045), fw: 900, ls: 0.14, lh: 1.2, color: pal.b, ha: "left" }
        });
        c.from(lab, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const nm = c.add({
          k: "text",
          x: px,
          y: H * 0.088,
          w: W * 0.88,
          st: {
            text: mp.label,
            fs: c.fs(mp.label.length > 14 ? 0.1 : 0.13),
            fw: 900,
            lh: 1.05,
            color: "#ffffff",
            tw: W * 0.88,
            ha: "left"
          }
        });
        c.from(nm, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.15);
        const ax = W * 0.04,
          aw = W * 0.92,
          ay = H * 0.29,
          ah = H * 0.62;
        // varios lugares en la escena (p. ej. «Ceuta … Asturias y Melilla»): se enmarcan todos y cada uno lleva su chincheta con su rótulo
        const pins = mp.pins ?? [];
        const pts = pins.length ? pins : [{ label: mp.label, lat: mp.lat, lon: mp.lon }];
        const lonsP = pts.map((q) => q.lon),
          latsP = pts.map((q) => q.lat);
        const cLon = pins.length ? (Math.min(...lonsP) + Math.max(...lonsP)) / 2 : mp.lon,
          cLat = pins.length ? (Math.min(...latsP) + Math.max(...latsP)) / 2 : mp.lat;
        const aspect = ah / aw;
        const lonSpan = pins.length
          ? Math.min(
              70,
              Math.max(
                (Math.max(...lonsP) - Math.min(...lonsP)) * 1.6,
                ((Math.max(...latsP) - Math.min(...latsP)) * 1.6) / aspect,
                mp.kind === "country" ? 10 : 8
              )
            )
          : mp.span;
        const latSpan = lonSpan * aspect;
        const x0 = cLon + 180 - lonSpan / 2,
          y0 = Math.min(Math.max(90 - cLat - latSpan / 2, 0), 180 - latSpan);
        const step = lonSpan > 40 ? 10 : 2;
        const grat =
          [...Array(Math.ceil(720 / step)).keys()]
            .map(
              (k) =>
                `<line x1="${k * step - 360}" y1="0" x2="${k * step - 360}" y2="180" stroke="#ffffff" stroke-opacity=".07" stroke-width="${r3(lonSpan / 700)}"/>`
            )
            .join("") +
          [...Array(Math.ceil(180 / step) + 1).keys()]
            .map(
              (k) =>
                `<line x1="-360" y1="${k * step}" x2="720" y2="${k * step}" stroke="#ffffff" stroke-opacity=".07" stroke-width="${r3(lonSpan / 700)}"/>`
            )
            .join("");
        const sx = (lon: number) => ax + ((lon + 180 - x0) / lonSpan) * aw,
          sy = (lat: number) => ay + ((90 - lat - y0) / latSpan) * ah;
        const sw = r3(lonSpan / 420);
        // sin recuadro ni borde: la tierra y la cuadrícula se difuminan hacia los lados con una máscara radial y el mapa se integra en el fondo
        const lw = (r: number) => r3(r);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r3(x0)} ${r3(y0)} ${r3(lonSpan)} ${r3(latSpan)}" preserveAspectRatio="none"><defs><radialGradient id="f" cx="50%" cy="50%" r="50%"><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="m" maskUnits="userSpaceOnUse" x="${lw(x0)}" y="${lw(y0)}" width="${lw(lonSpan)}" height="${lw(latSpan)}"><rect x="${lw(x0)}" y="${lw(y0)}" width="${lw(lonSpan)}" height="${lw(latSpan)}" fill="url(#f)"/></mask></defs><g mask="url(#m)">${grat}${landLayers(mp.landPath, x0, lonSpan, `fill="${alpha(pal.a, "38")}" stroke="${pal.a}" stroke-opacity=".75" stroke-width="${sw}" stroke-linejoin="round"`)}</g></svg>`;
        const mapN = c.add({
          k: "group",
          x: ax,
          y: ay,
          w: aw,
          h: ah,
          kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg } }]
        });
        c.from(
          mapN,
          { opacity: 0, scale: 1.14 },
          { opacity: 1, scale: 1, duration: c.du(0.9), ease: "power2.out" },
          0.2
        );
        const many = pins.length > 0;
        const R0 = S * (many ? 0.02 : mp.kind === "city" ? 0.03 : 0.04);
        const lf = c.fs(0.036);
        const used: { side: number; y: number }[] = [];
        const order = [...pts].sort((p1, p2) => p1.lon - p2.lon);
        const rank = (lon: number) => order.findIndex((o) => o.lon === lon) + 0.5;
        pts.forEach((q, k) => {
          const ex = sx(q.lon),
            ey = sy(q.lat),
            t = 0.9 + k * 0.45;
          for (let r = 0; r < 2; r++) {
            const ring = c.add({
              k: "rect",
              x: ex - R0,
              y: ey - R0,
              w: 2 * R0,
              h: 2 * R0,
              st: { radp: 50, bw: 4, bc: pal.b }
            });
            anim(
              ring,
              { scale: 0.3, opacity: 0.9 },
              {
                scale: 2.8,
                opacity: 0,
                duration: r3(1.6 * c.mood.speed),
                ease: "power1.out",
                repeat: Math.max(1, Math.floor((c.d - t - 0.3) / 1.6))
              },
              c.at(t + 0.1 + r * 0.6)
            );
          }
          const dot = c.add({
            k: "rect",
            x: ex - R0 * 0.5,
            y: ey - R0 * 0.5,
            w: R0,
            h: R0,
            st: { fill: pal.b, bw: 4, bc: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 0, b: 30, c: alpha(pal.b, "cc") }] }
          });
          c.from(
            dot,
            { scale: 0, opacity: 0, y: -ah * 0.12 },
            { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: mood.pop },
            t
          );
          if (many) {
            // rótulo literal junto a la chincheta, hacia el lado con más sitio y sin pisar al de otra chincheta
            const side = rank(q.lon) < pts.length / 2 ? -1 : 1;
            let ly = ey - lf * 0.6;
            for (const u of used) if (u.side === side && Math.abs(u.y - ly) < lf * 1.25) ly = u.y + lf * 1.3;
            used.push({ side, y: ly });
            const tl = c.add({
              k: "text",
              x: ex + side * (R0 * 0.9 + 10),
              y: ly,
              w: 0,
              st: {
                text: q.label,
                fs: lf,
                fw: 800,
                lh: 1.1,
                color: "#ffffff",
                ha: side > 0 ? "left" : "right",
                tsh: { dx: 0, dy: 2, b: 8, c: "rgba(0,0,0,.65)" }
              }
            });
            c.from(
              tl,
              { opacity: 0, x: side * 12 },
              { opacity: 1, x: 0, duration: c.du(0.4), ease: mood.ease },
              t + 0.15
            );
          }
        });
        const src = c.add({
          k: "text",
          x: ax,
          y: ay + ah + H * 0.015,
          w: aw,
          st: { text: `Mapa: ${mp.source}`, fs: c.fs(0.032), fw: 500, lh: 1.2, color: pal.dim, tw: aw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.4);
        break;
      }
      case "concept": {
        // concepto de bolsa ilustrado (velas con sus niveles, medias o indicadores); el rótulo es el literal del texto
        const cp = sc.concept;
        if (!cp) break;
        c.add(conceptScene({ W, H, pal }, c.at(0), c.at(0) + c.d, cp));
        break;
      }
      case "local": {
        // tiempo o calidad del aire REAL (Open-Meteo) de la ciudad de la noticia
        const m = sc.local;
        if (!m) break;
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const nf = (v: number, d = 0) =>
          new Intl.NumberFormat(lang, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
        const px = W * 0.06;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.03,
          w: W * 0.88,
          st: { text: m.place, fs: c.fs(0.075), fw: 900, lh: 1.1, color: "#ffffff", tw: W * 0.88 }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.03 + c.fs(0.095),
          w: W * 0.88,
          st: {
            text: [m.region, m.kind === "air" ? "Calidad del aire" : "Tiempo ahora"].filter(Boolean).join(" · "),
            fs: c.fs(0.044),
            fw: 600,
            lh: 1.2,
            color: pal.a,
            tw: W * 0.88
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const big = c.fs(0.2);
        const top = H * (m.kind === "weather" ? 0.2 : 0.17);
        if (m.kind === "weather" && m.weather) {
          const w = m.weather;
          const plate = c.fs(0.3);
          c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon(w.icon), "", 0.1);
          const num: N = {
            k: "counter",
            x: px + plate + W * 0.04,
            y: top + plate * 0.08,
            w: 0,
            h: big,
            st: {
              fs: big,
              fw: 900,
              lh: 1,
              ls: -0.03,
              color: "#ffffff",
              dec: 0,
              dsep,
              gsep,
              ha: "left",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "88") }
            }
          };
          c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
          anim(num, { val: 0 }, { val: Math.round(w.temp), duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
          c.add(num);
          const unit = c.add({
            k: "text",
            x: px + plate + W * 0.04 + big * (Math.abs(w.temp) >= 10 ? 1.25 : 0.65),
            y: top + plate * 0.08 + big * 0.12,
            w: 0,
            st: { text: "°C", fs: R(big * 0.4), fw: 800, lh: 1, color: pal.dim, ha: "left" }
          });
          c.from(unit, { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.9);
          const lab = c.add({
            k: "text",
            x: px + plate + W * 0.04,
            y: top + plate * 0.08 + big * 1.08,
            w: W * 0.4,
            st: {
              text: `${w.label}\nViento ${nf(w.wind)} km/h`,
              fs: c.fs(0.048),
              fw: 700,
              lh: 1.25,
              color: "#ffffff",
              tw: W * 0.4
            }
          });
          c.from(lab, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.8);
          // próximos días: una tarjeta por día con su icono, máxima y mínima
          const days = w.days.slice(0, 3);
          const gap = W * 0.025;
          const cw = (W * 0.88 - gap * (days.length - 1)) / days.length;
          const cy = top + plate + H * 0.085;
          const ch = H * 0.27;
          days.forEach((d, k) => {
            const x = px + k * (cw + gap);
            const wd = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(
              new Date(`${d.date}T12:00:00Z`)
            );
            const g = c.add({
              k: "group",
              x,
              y: cy,
              w: cw,
              h: ch,
              st: { clip: false },
              kids: [
                {
                  k: "rect",
                  x: 0,
                  y: 0,
                  w: cw,
                  h: ch,
                  st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 12 }
                },
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.07,
                  w: 0,
                  st: {
                    text: k === 0 ? "Hoy" : wd,
                    fs: R(cw * 0.15),
                    fw: 800,
                    lh: 1.1,
                    color: pal.a,
                    ha: "center",
                    upper: true
                  }
                },
                c.icon(d.icon, cw * 0.32, ch * 0.2, cw * 0.36, cw * 0.36, "#ffffff"),
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.55,
                  w: 0,
                  st: { text: `${nf(d.max)}°`, fs: R(cw * 0.2), fw: 900, lh: 1, color: pal.bad, ha: "center" }
                },
                {
                  k: "text",
                  x: cw / 2,
                  y: ch * 0.79,
                  w: 0,
                  st: { text: `${nf(d.min)}°`, fs: R(cw * 0.15), fw: 700, lh: 1, color: pal.dim, ha: "center" }
                }
              ]
            });
            c.from(
              g,
              { y: 40, opacity: 0 },
              { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease },
              1.1 + k * 0.15
            );
          });
          const rain = Math.max(...days.map((d) => d.rain));
          const src = c.add({
            k: "text",
            x: px,
            y: cy + ch + H * 0.02,
            w: W * 0.88,
            st: {
              text: `Datos: ${m.source}${rain > 0 ? ` · lluvia prevista hasta ${nf(rain, 1)} mm` : ""}`,
              fs: c.fs(0.036),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              tw: W * 0.88
            }
          });
          c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        } else if (m.kind === "air" && m.air) {
          const a = m.air;
          // colores del índice europeo (EAQI): bueno → extremadamente malo
          const tones: Record<string, string> = {
            good: "#34d399",
            fair: "#a3e635",
            moderate: "#fbbf24",
            poor: "#fb923c",
            verypoor: "#fb7185",
            extreme: "#c084fc"
          };
          const col = tones[a.level.key] ?? pal.a;
          const num: N = {
            k: "counter",
            x: px,
            y: top,
            w: 0,
            h: big,
            st: {
              fs: big * 1.2,
              fw: 900,
              lh: 1,
              ls: -0.03,
              color: "#ffffff",
              dec: 0,
              dsep,
              gsep,
              ha: "left",
              tsh: { dx: 0, dy: 0, b: 40, c: alpha(col, "99") }
            }
          };
          c.from(num, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
          anim(num, { val: 0 }, { val: a.aqi, duration: c.du(1.2), ease: "power2.out" }, c.at(0.35));
          c.add(num);
          const lv = c.add({
            k: "text",
            x: px,
            y: top + big * 1.3,
            w: W * 0.88,
            st: {
              text: `Calidad ${a.level.label.toLowerCase()}`,
              fs: c.fs(0.075),
              fw: 900,
              lh: 1.1,
              color: col,
              tw: W * 0.88
            }
          });
          c.from(lv, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.9);
          // escala de seis tramos con el marcador en el valor actual (0 – 120)
          const barY = top + big * 1.3 + c.fs(0.12);
          const barW = W * 0.88;
          const seg = barW / 6;
          Object.values(tones).forEach((tone, k) => {
            const r = c.add({
              k: "rect",
              x: px + k * seg,
              y: barY,
              w: seg - 4,
              h: c.fs(0.035),
              st: { fill: tone, rad: 4, op: 0.9 }
            });
            c.from(r, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.4), ease: "power2.out" }, 1.0 + k * 0.08);
          });
          const pos = Math.min(1, a.aqi / 120) * barW;
          const mk = c.add({
            k: "rect",
            x: px + pos - c.fs(0.02),
            y: barY - c.fs(0.02),
            w: c.fs(0.04),
            h: c.fs(0.075),
            st: { fill: "#ffffff", bw: 3, bc: "#000000", radp: 30 }
          });
          c.from(mk, { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.pop }, 1.6);
          const chips = [
            a.pm25 !== undefined ? `PM2,5: ${nf(a.pm25, 1)} µg/m³` : "",
            a.pm10 !== undefined ? `PM10: ${nf(a.pm10, 1)} µg/m³` : ""
          ]
            .filter(Boolean)
            .join("   ·   ");
          const pm = c.add({
            k: "text",
            x: px,
            y: barY + c.fs(0.11),
            w: W * 0.88,
            st: { text: chips, fs: c.fs(0.05), fw: 700, lh: 1.2, color: "#ffffff", tw: W * 0.88 }
          });
          c.from(pm, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 1.8);
          const src = c.add({
            k: "text",
            x: px,
            y: barY + c.fs(0.19),
            w: W * 0.88,
            st: {
              text: `Datos: ${m.source} · índice europeo de calidad del aire (EAQI) · ${m.time.replace("T", " ")}`,
              fs: c.fs(0.036),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              tw: W * 0.88
            }
          });
          c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.0);
        }
        break;
      }
      case "person": {
        // ficha de persona pública (Wikidata): sin foto, con su cargo y partido
        const m = sc.person;
        if (!m) break;
        const px = W * 0.06;
        const top = H * 0.06;
        const plate = c.fs(0.22);
        c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon(m.icon ?? "user-circle"), "", 0.1);
        const nameFs = c.fs(m.name.length > 22 ? 0.07 : 0.085);
        const name = c.add({
          k: "text",
          x: px + plate + W * 0.04,
          y: top + plate / 2,
          w: W * 0.88 - plate - W * 0.04,
          st: {
            text: m.name,
            fs: nameFs,
            fw: 900,
            lh: 1.08,
            color: "#ffffff",
            va: "middle",
            tw: W * 0.88 - plate - W * 0.04,
            balance: true,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(name, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        if (m.description) {
          const ds = c.add({
            k: "text",
            x: px,
            y: top + plate + H * 0.03,
            w: W * 0.88,
            st: { text: m.description, fs: c.fs(0.048), fw: 600, lh: 1.2, color: pal.dim, tw: W * 0.88 }
          });
          c.from(ds, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.6);
        }
        const cy = top + plate + H * (m.description ? 0.13 : 0.06);
        if (m.office) {
          const ch = H * 0.31;
          const card = c.add({
            k: "group",
            x: px,
            y: cy,
            w: W * 0.88,
            h: ch,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: W * 0.88,
                h: ch,
                st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 8 }
              },
              { k: "rect", x: 0, y: 0, w: W * 0.012, h: ch, st: { fill: pal.a } },
              {
                k: "text",
                x: W * 0.04,
                y: ch * 0.12,
                w: 0,
                st: {
                  text: m.kicker ?? (m.office.current ? "CARGO ACTUAL" : "ÚLTIMO CARGO"),
                  fs: c.fs(0.038),
                  fw: 800,
                  ls: 0.12,
                  lh: 1,
                  color: pal.a
                }
              },
              {
                k: "text",
                x: W * 0.04,
                y: ch * 0.3,
                w: W * 0.8,
                st: { text: m.office.label, fs: c.fs(0.062), fw: 900, lh: 1.1, color: "#ffffff", tw: W * 0.8 }
              },
              ...(m.office.sinceYear
                ? [
                    {
                      k: "text",
                      x: W * 0.04,
                      y: ch * 0.8,
                      w: 0,
                      st: {
                        text: `${m.sinceLabel ?? "Desde"} ${m.office.sinceYear}`,
                        fs: c.fs(0.044),
                        fw: 700,
                        lh: 1,
                        color: pal.dim
                      }
                    } as N
                  ]
                : [])
            ]
          });
          c.from(card, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.9);
        }
        if (m.party) {
          const pf = c.fs(0.05);
          const pw = R(Math.min(W * 0.88, m.party.length * pf * 0.5 + pf * 1.6));
          const chip = c.add({
            k: "group",
            x: px,
            y: cy + H * 0.34,
            w: pw,
            h: pf * 1.8,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: pw,
                h: pf * 1.8,
                st: { fill: alpha(pal.b, "33"), bw: 3, bc: pal.b, radp: 25 }
              },
              {
                k: "text",
                x: pw / 2,
                y: (pf * 1.8) / 2,
                w: 0,
                st: { text: m.party, fs: pf, fw: 800, lh: 1, color: "#ffffff", ha: "center", va: "middle" }
              }
            ]
          });
          c.from(chip, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.4), ease: mood.pop }, 1.5);
        }
        const src = c.add({
          k: "text",
          x: px,
          y: cy + H * (m.party ? 0.46 : 0.36),
          w: W * 0.88,
          st: {
            text: m.qid ? `Datos: ${m.source} (${m.qid})` : `Datos: ${m.source}`,
            fs: c.fs(0.036),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: W * 0.88
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.9);
        break;
      }
      case "fact": {
        // dato contrastado: qué es lo que se nombra, con el resumen literal de Wikipedia y su fuente (CC BY-SA)
        const m = sc.fact;
        if (!m) break;
        const px = W * 0.06,
          fw = W * 0.88,
          top = H * 0.06,
          plate = c.fs(0.2);
        c.plate(px + plate / 2, top + plate / 2, plate, c.plateIcon("book-open"), "", 0.1);
        const name = c.add({
          k: "text",
          x: px + plate + W * 0.04,
          y: top + plate / 2,
          w: fw - plate - W * 0.04,
          st: {
            text: m.title,
            fs: c.fs(m.title.length > 22 ? 0.065 : 0.08),
            fw: 900,
            lh: 1.08,
            color: "#ffffff",
            va: "middle",
            tw: fw - plate - W * 0.04,
            balance: true,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(name, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.2);
        const cy = top + plate + H * 0.035,
          ch = H * 0.3;
        const card = c.add({
          k: "group",
          x: px,
          y: cy,
          w: fw,
          h: ch,
          kids: [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: { fill: "rgba(255,255,255,.1)", bw: 2, bc: "rgba(255,255,255,.22)", radp: 6 }
            },
            { k: "rect", x: 0, y: 0, w: W * 0.012, h: ch, st: { fill: pal.a } },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.07,
              w: 0,
              st: {
                text: "DATO CONTRASTADO",
                fs: c.fs(0.032),
                fw: 800,
                ls: 0.1,
                lh: 1,
                color: pal.a
              }
            },
            {
              k: "text",
              x: W * 0.04,
              y: ch * 0.2,
              w: fw - W * 0.08,
              st: { text: m.summary, fs: c.fs(0.04), fw: 600, lh: 1.25, color: "#ffffff", tw: fw - W * 0.08 }
            }
          ]
        });
        c.from(card, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.7);
        const src = c.add({
          k: "text",
          x: px,
          y: cy + ch + H * 0.015,
          w: fw,
          st: {
            text: `Fuente: ${m.source} (CC BY-SA 4.0) · ${m.url.replace(/^https:\/\//, "")}`,
            fs: c.fs(0.03),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        break;
      }
      case "table": {
        // clasificación REAL: puesto, escudo, club, partidos, diferencia de goles y puntos; el club de la noticia va resaltado
        const m = sc.table;
        if (!m) break;
        const px = W * 0.06,
          fw = W * 0.88;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `CLASIFICACIÓN · ${m.league.toUpperCase()}`,
            fs: c.fs(m.league.length > 14 ? 0.044 : 0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: {
            text: `${/^\d{4}/.test(m.season) && !m.season.includes("·") ? "Temporada " : ""}${m.season}${m.asOf ? ` · a ${m.asOf}` : ""}`,
            fs: c.fs(0.04),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const y0 = H * 0.23,
          rowH = Math.min(H * 0.115, (H * 0.66) / Math.max(1, m.rows.length)),
          bh = rowH * 0.9,
          plate = bh * 0.78,
          midTxt = m.rows.some((r) => (r.mid ?? "").length > 5 || r.pts >= 1000), // columna central con texto (equipo de F1…): más sitio
          cols = midTxt
            ? { pj: fw * 0.5, dg: fw * 0.7, pts: fw * 0.94 }
            : { pj: fw * 0.6, dg: fw * 0.76, pts: fw * 0.93 };
        const head = (txt: string, x: number) =>
          c.add({
            k: "text",
            x: px + x,
            y: y0 - H * 0.035,
            w: 0,
            st: { text: txt, fs: c.fs(0.03), fw: 800, ls: 0.08, lh: 1, color: pal.dim, ha: "center" }
          });
        head(m.heads?.[0] ?? "PJ", cols.pj);
        head(m.heads?.[1] ?? "DG", cols.dg);
        head(m.heads?.[2] ?? "PTS", cols.pts);
        m.rows.forEach((r, k) => {
          const y = y0 + k * rowH;
          const crest: N = {
            k: "img",
            x: fw * 0.1 + plate * 0.14,
            y: (bh - plate) / 2 + plate * 0.14,
            w: plate * 0.72,
            h: plate * 0.72,
            ox: 0.5,
            oy: 0.5,
            st: { path: r.badgePath ?? "" }
          };
          if (r.badgePath)
            c.from(
              crest,
              { scale: 0, opacity: 0 },
              { scale: 1, opacity: 1, duration: c.du(0.45), ease: "back.out(3)" },
              0.75 + k * 0.14
            );
          // puntos que suben contando y barra proporcional a los del líder (la longitud la pone la API, no se inventa nada)
          const ptsN: N = {
            k: "counter",
            x: cols.pts - fw * 0.07,
            y: bh / 2 - c.fs(0.025),
            w: fw * 0.14,
            h: c.fs(0.05),
            st: {
              fs: c.fs(0.05),
              fw: 900,
              lh: 1,
              color: r.main ? pal.a : "#ffffff",
              dec: 0,
              dsep: ",",
              gsep: "",
              ha: "center"
            }
          };
          c.from(ptsN, { val: 0 }, { val: r.pts, duration: c.du(1.2), ease: "power2.out" }, 0.8 + k * 0.14);
          const top = Math.max(...m.rows.map((x) => x.pts), 1);
          const barW = (fw - fw * 0.1 - plate - fw * 0.04) * (r.pts / top);
          const bar: N = {
            k: "rect",
            x: fw * 0.1 + plate + fw * 0.03,
            y: bh - bh * 0.12,
            w: Math.max(4, barW * 0.5),
            h: Math.max(3, bh * 0.045),
            ox: 0,
            oy: 0.5,
            st: { fill: r.main ? pal.a : "rgba(255,255,255,.35)", radp: 50 }
          };
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.9), ease: "power3.out" }, 0.9 + k * 0.14);
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 10 }
                : { fill: "rgba(255,255,255,.08)", bw: 2, bc: "rgba(255,255,255,.16)", radp: 10 }
            },
            {
              k: "text",
              x: fw * 0.05,
              y: bh / 2,
              w: 0,
              st: {
                text: String(r.pos),
                fs: c.fs(0.05),
                fw: 900,
                lh: 1,
                color: r.main ? pal.a : pal.dim,
                ha: "center",
                va: "middle"
              }
            },
            {
              k: "rect",
              x: fw * 0.1,
              y: (bh - plate) / 2,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            r.badgePath
              ? crest
              : {
                  k: "text",
                  x: fw * 0.1 + plate / 2,
                  y: bh / 2,
                  w: 0,
                  st: {
                    text: initials(r.team),
                    fs: R(plate * 0.3),
                    fw: 900,
                    lh: 1,
                    color: "#ffffff",
                    ha: "center",
                    va: "middle"
                  }
                },
            {
              k: "text",
              x: fw * 0.1 + plate + fw * 0.03,
              y: bh / 2,
              w: fw * 0.3,
              st: {
                text: r.team,
                fs: c.fs(0.04),
                fw: r.main ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: fw * (midTxt ? 0.26 : 0.3)
              }
            },
            ...(
              [
                [String(r.played), cols.pj, 600],
                [r.mid ?? (r.gd > 0 ? `+${r.gd}` : String(r.gd)), cols.dg, 600]
              ] as const
            ).map(([txt, x, w]): N => ({
              k: "text",
              x,
              y: bh / 2,
              w: 0,
              st: {
                text: txt,
                fs: c.fs(midTxt && txt.length > 5 ? 0.034 : 0.04),
                fw: w,
                lh: 1,
                color: pal.dim,
                ha: "center",
                va: "middle"
              }
            })),
            ptsN,
            bar
          ];
          const row = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(
            row,
            { x: -90, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.55), ease: "back.out(1.6)" },
            0.5 + k * 0.14
          );
          // el club de la noticia «late» dos veces tras entrar: el ojo va a él
          if (r.main) {
            const glow = c.add({
              k: "rect",
              x: px,
              y,
              w: fw,
              h: bh,
              st: { fill: alpha(pal.a, "55"), radp: 10 }
            });
            c.from(glow, { opacity: 0 }, { opacity: 0.9, duration: c.du(0.35), ease: "power2.out" }, 1.6 + k * 0.14);
            c.to(glow, { opacity: 0, duration: c.du(0.5), ease: "power2.in" }, 1.95 + k * 0.14);
            c.to(glow, { opacity: 0.7, duration: c.du(0.35), ease: "power2.out" }, 2.6 + k * 0.14);
            c.to(glow, { opacity: 0, duration: c.du(0.6), ease: "power2.in" }, 2.95 + k * 0.14);
          }
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + m.rows.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        break;
      }
      case "crests": {
        // escudos de los equipos que nombra la noticia, en rejilla y por orden de aparición; cada uno «salta» a su sitio
        const m = sc.crests;
        if (!m) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: m.title.toUpperCase(),
            fs: c.fs(0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.082),
          w: 0,
          st: { text: "Los equipos de esta noticia", fs: c.fs(0.038), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.teams.slice(0, 8);
        const cols = list.length <= 4 ? 2 : 3,
          rows = Math.ceil(list.length / cols);
        const cw = fw / cols,
          ch = Math.min(H * 0.24, (H * 0.68) / rows);
        const plate = R(Math.min(cw * 0.86, ch * 0.62));
        const y0 = H * 0.18;
        list.forEach((tm, k) => {
          const row = Math.floor(k / cols),
            inRow = Math.min(cols, list.length - row * cols);
          const cx = px + (cols - inRow) * cw * 0.5 + cw * ((k % cols) + 0.5), // la última fila, si no está completa, va centrada
            cy = y0 + ch * (row + 0.5) - ch * 0.08;
          const at = 0.45 + k * 0.16;
          const base = c.add({
            k: "rect",
            x: cx - plate / 2,
            y: cy - plate / 2,
            w: plate,
            h: plate,
            ox: 0.5,
            oy: 0.5,
            st: { fill: "rgba(255,255,255,.13)", bw: 2, bc: "rgba(255,255,255,.2)", radp: 50 }
          });
          c.from(
            base,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.6)" },
            at
          );
          const mark: N = tm.badgePath
            ? {
                k: "img",
                x: cx - plate * 0.36,
                y: cy - plate * 0.36,
                w: plate * 0.72,
                h: plate * 0.72,
                ox: 0.5,
                oy: 0.5,
                st: { path: tm.badgePath }
              }
            : {
                k: "text",
                x: cx,
                y: cy,
                w: 0,
                st: {
                  text: initials(tm.name),
                  fs: R(plate * 0.3),
                  fw: 900,
                  lh: 1,
                  color: "#ffffff",
                  ha: "center",
                  va: "middle"
                }
              };
          c.add(mark);
          c.from(
            mark,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.6)" },
            at + 0.08
          );
          const nm = c.add({
            k: "text",
            x: cx - cw * 0.48,
            y: cy + plate / 2 + ch * 0.04,
            w: cw * 0.96,
            st: { text: tm.name, fs: c.fs(0.03), fw: 800, lh: 1.1, color: "#ffffff", align: "center", tw: cw * 0.96 }
          });
          c.from(nm, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, at + 0.2);
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: { text: `Escudos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.8);
        break;
      }
      case "venue": {
        const v = sc.venue;
        if (!v) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: v.title.toUpperCase(),
            fs: c.fs(v.title.length > 18 ? 0.05 : 0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        if (v.subtitle) {
          const t2 = c.add({
            k: "text",
            x: px,
            y: H * 0.04 + c.fs(0.082),
            w: 0,
            st: { text: v.subtitle, fs: c.fs(0.038), fw: 600, lh: 1.2, color: pal.a }
          });
          c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        }
        const ay = H * 0.17,
          ah = H * 0.69;
        if (v.kind === "circuit" && v.track && v.aspect) {
          const aspect = Math.max(0.2, Math.min(5, v.aspect));
          const w = Math.min(fw, ah * aspect),
            h = w / aspect;
          const x = px + (fw - w) / 2,
            y = ay + (ah - h) / 2;
          const pad = 40,
            pts = v.track;
          const d = (a: number, b: number) =>
            pts
              .slice(a, b + 1)
              .map((p, k) => `${k ? "L" : "M"}${p[0] + pad} ${p[1] + pad}`)
              .join("");
          const svgOf = (inner: string) =>
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${1000 + 2 * pad} ${1000 + 2 * pad}" preserveAspectRatio="none">${inner}</svg>`;
          const sw = 14;
          // el asfalto (tenue) y, encima, la línea de carrera que se dibuja tramo a tramo
          const base = c.add({
            k: "svg",
            x,
            y,
            w,
            h,
            st: {
              svg: svgOf(
                `<path d="${d(0, pts.length - 1)}Z" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="${sw + 10}" stroke-linejoin="round" stroke-linecap="round"/>`
              )
            }
          });
          c.from(base, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.2);
          const N = 14,
            per = Math.ceil(pts.length / N);
          for (let k = 0; k < N; k++) {
            const a = Math.max(0, k * per - 1),
              b = Math.min(pts.length - 1, (k + 1) * per);
            if (b <= a) break;
            const seg = c.add({
              k: "svg",
              x,
              y,
              w,
              h,
              st: {
                svg: svgOf(
                  `<path d="${d(a, b)}${b === pts.length - 1 ? `L${pts[0]![0] + pad} ${pts[0]![1] + pad}` : ""}" fill="none" stroke="${pal.a}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`
                )
              }
            });
            c.from(seg, { opacity: 0 }, { opacity: 1, duration: c.du(0.18), ease: "none" }, 0.5 + k * 0.1);
          }
          // salida/meta
          const s0 = pts[0]!;
          const flag = c.add({
            k: "rect",
            x: x + ((s0[0] + pad) / (1000 + 2 * pad)) * w - S * 0.012,
            y: y + ((s0[1] + pad) / (1000 + 2 * pad)) * h - S * 0.012,
            w: S * 0.024,
            h: S * 0.024,
            ox: 0.5,
            oy: 0.5,
            st: { fill: "#ffffff", rad: S * 0.004, bw: 3, bc: pal.a }
          });
          c.from(
            flag,
            { opacity: 0, scale: 0.2 },
            { opacity: 1, scale: 1, duration: c.du(0.4), ease: "back.out(2)" },
            0.45
          );
        } else if (v.kind !== "circuit") {
          const ratio = v.kind === "football" ? 107 / 70 : v.kind === "basketball" ? 29.2 / 16.2 : 25.37 / 12.57;
          const h = Math.min(ah, fw * 0.95 * ratio),
            w = h / ratio;
          const court = c.add({
            k: "group",
            x: px + (fw - w) / 2,
            y: ay + (ah - h) / 2,
            w,
            h,
            ox: 0.5,
            oy: 0.5,
            st: { clip: true, bw: 2, bc: "rgba(255,255,255,.2)", rad: 14 },
            kids: [
              { k: "svg", x: 0, y: 0, w, h, st: { svg: courtSvg(v.kind, "rgba(255,255,255,.92)", alpha(pal.a, "1c")) } }
            ]
          });
          c.from(
            court,
            { opacity: 0, scale: 0.9 },
            { opacity: 1, scale: 1, duration: c.du(0.7), ease: "power2.out" },
            0.3
          );
        }
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: {
            text: `${v.kind === "circuit" ? "Trazado" : "Esquema"}: ${v.source}`,
            fs: c.fs(0.034),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.4);
        break;
      }
      case "recap": {
        const m = sc.recap;
        if (!m) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `EL RESUMEN · ${m.league.toUpperCase()}`,
            fs: c.fs(m.league.length > 14 ? 0.046 : 0.056),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const list = m.matches.slice(0, 3);
        const y0 = H * 0.13,
          gap = H * 0.016,
          ch = Math.min(H * 0.25, (H * 0.72 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.27,
          nameW = fw * 0.25,
          lineH = Math.min(c.fs(0.03) * 1.32, (ch * 0.58) / 4);
        const suffix = (e: { kind: string }) => (e.kind === "pen" ? " (p.)" : e.kind === "own" ? " (p.p.)" : "");
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const hw = r.homeScore > r.awayScore,
            aw = r.awayScore > r.homeScore;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: ch * 0.06,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: ch * 0.06 + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: ch * 0.06 + plate / 2,
                  w: 0,
                  st: {
                    text: initials(team),
                    fs: R(plate * 0.3),
                    fw: 900,
                    lh: 1,
                    color: "#ffffff",
                    ha: "center",
                    va: "middle"
                  }
                }
          ];
          const col = (side: "home" | "away"): N[] => {
            const all = r.events.filter((e) => e.team === side);
            const shown = all.length > 4 ? all.slice(0, 3) : all;
            const lines = shown.map((e) => ({
              text: side === "home" ? `${e.minute} ${e.who}${suffix(e)}` : `${e.who}${suffix(e)} ${e.minute}`,
              color: e.kind === "red" ? "#ff6b6b" : e.kind === "own" ? pal.dim : "#ffffff",
              w: e.kind === "red" ? 800 : 600
            }));
            if (all.length > 4) lines.push({ text: `+${all.length - 3} más`, color: pal.dim, w: 600 });
            return lines.map((l, j) => ({
              k: "text",
              x: side === "home" ? fw * 0.04 : fw * 0.96 - fw * 0.44,
              y: ch * 0.4 + j * lineH,
              w: fw * 0.44,
              st: {
                text: l.text,
                fs: c.fs(0.03),
                fw: l.w,
                lh: 1,
                color: l.color,
                align: side === "home" ? "left" : "right",
                tw: fw * 0.44
              }
            }));
          };
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 6 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 6 }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.1),
            {
              k: "text",
              x: fw * 0.1 + plate * 0.62,
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.home,
                fs: c.fs(0.03),
                fw: hw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: nameW
              }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: ch * 0.06 + plate / 2,
              w: 0,
              st: {
                text: `${r.homeScore} - ${r.awayScore}`,
                fs: c.fs(r.homeScore >= 100 || r.awayScore >= 100 ? 0.046 : 0.062),
                fw: 900,
                lh: 1,
                color: r.main ? pal.a : "#ffffff",
                ha: "center",
                va: "middle"
              }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: ch * 0.06 + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: aw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...(r.leaders
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.62,
                    w: 0,
                    st: {
                      text: `Máximo anotador: ${r.leaders}`,
                      fs: c.fs(0.036),
                      fw: 700,
                      lh: 1.1,
                      color: pal.a,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : []),
            ...col("home"),
            ...col("away")
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.45
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.88,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.6);
        break;
      }
      case "preview": {
        const m = sc.preview;
        if (!m) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `LA PREVIA · ${m.league.toUpperCase()}`,
            fs: c.fs(0.056),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.08),
          w: 0,
          st: { text: "Estimación propia · no son cuotas", fs: c.fs(0.036), fw: 700, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.matches.slice(0, 4);
        const y0 = H * 0.17,
          gap = H * 0.014,
          ch = Math.min(H * 0.21, (H * 0.66 - gap * (list.length - 1)) / Math.max(1, list.length));
        const plate = ch * 0.32,
          nameW = fw * 0.27;
        const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
        list.forEach((r, k) => {
          const y = y0 + k * (ch + gap);
          const rowY = ch * 0.07;
          const badge = (path: string | undefined, team: string, cx: number): N[] => [
            {
              k: "rect",
              x: cx - plate / 2,
              y: rowY,
              w: plate,
              h: plate,
              st: { fill: "rgba(255,255,255,.13)", radp: 50 }
            },
            path
              ? {
                  k: "img",
                  x: cx - plate * 0.36,
                  y: rowY + plate * 0.14,
                  w: plate * 0.72,
                  h: plate * 0.72,
                  st: { path }
                }
              : {
                  k: "text",
                  x: cx,
                  y: rowY + plate / 2,
                  w: 0,
                  st: {
                    text: initials(team),
                    fs: R(plate * 0.3),
                    fw: 900,
                    lh: 1,
                    color: "#ffffff",
                    ha: "center",
                    va: "middle"
                  }
                }
          ];
          const parts = [
            { p: r.pHome, color: pal.a, label: `${r.pHome} %`, ink: "#ffffff" },
            ...(r.pDraw !== undefined
              ? [{ p: r.pDraw, color: "rgba(255,255,255,.35)", label: `${r.pDraw} %`, ink: pal.dim }]
              : []),
            { p: r.pAway, color: "rgba(255,255,255,.85)", label: `${r.pAway} %`, ink: "#ffffff" }
          ];
          const barY = ch * 0.44,
            barH = ch * 0.14;
          let acc = 0;
          const bar: N[] = [];
          parts.forEach((q) => {
            const w0 = (fw * 0.92 * q.p) / 100;
            bar.push({
              k: "rect",
              x: fw * 0.04 + (fw * 0.92 * acc) / 100,
              y: barY,
              w: Math.max(2, w0 - 2),
              h: barH,
              st: { fill: q.color, radp: 30 }
            });
            if (q.p >= 9)
              bar.push({
                k: "text",
                x: fw * 0.04 + (fw * 0.92 * (acc + q.p / 2)) / 100,
                y: barY + barH + ch * 0.1,
                w: 0,
                st: { text: q.label, fs: c.fs(0.034), fw: 800, lh: 1, color: q.ink, ha: "center", va: "middle" }
              });
            acc += q.p;
          });
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: ch,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 6 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 6 }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.1),
            {
              k: "text",
              x: fw * 0.1 + plate * 0.62,
              y: rowY + plate / 2,
              w: nameW,
              st: { text: r.home, fs: c.fs(0.03), fw: 700, lh: 1.05, color: "#ffffff", va: "middle", tw: nameW }
            },
            {
              k: "text",
              x: fw * 0.5,
              y: rowY + plate / 2,
              w: 0,
              st: { text: fmt(r.date), fs: c.fs(0.036), fw: 800, lh: 1, color: pal.dim, ha: "center", va: "middle" }
            },
            {
              k: "text",
              x: fw * 0.9 - plate * 0.62 - nameW,
              y: rowY + plate / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.03),
                fw: 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.awayBadgePath, r.away, fw * 0.9),
            ...bar,
            ...(r.xgHome !== undefined
              ? ([
                  {
                    k: "text",
                    x: fw * 0.5,
                    y: ch * 0.9,
                    w: 0,
                    st: {
                      text: `Goles esperados ${String(r.xgHome).replace(".", ",")} - ${String(r.xgAway).replace(".", ",")}`,
                      fs: c.fs(0.026),
                      fw: 600,
                      lh: 1,
                      color: pal.dim,
                      ha: "center",
                      va: "middle"
                    }
                  }
                ] as N[])
              : [])
          ];
          const card = c.add({ k: "group", x: px, y, w: fw, h: ch, kids });
          c.from(
            card,
            { y: 60, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.6), ease: "back.out(1.4)" },
            0.3 + k * 0.4
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.86,
          w: fw,
          st: { text: m.method, fs: c.fs(0.03), fw: 500, lh: 1.25, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.9, duration: c.du(0.5), ease: "none" }, 1.6);
        break;
      }
      case "moves": {
        // ascensos y descensos REALES: dos bandas (suben en verde, bajan en rojo) con el escudo y el nombre de cada equipo
        const m = sc.moves;
        if (!m) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: `${m.league.toUpperCase()} ${m.season}`,
            fs: c.fs(0.06),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.082),
          w: 0,
          st: {
            text: `Quién sube y quién baja respecto a ${m.prevSeason}`,
            fs: c.fs(0.038),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const band = (
          label: string,
          teams: { name: string; badgePath?: string }[],
          y: number,
          col: string,
          at: number
        ) => {
          const n = Math.max(1, Math.min(4, teams.length));
          const bh = H * 0.31;
          const cell = fw / n;
          const plate = R(Math.min(cell * 0.62, bh * 0.42));
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: { fill: alpha(col, "1f"), bw: 3, bc: alpha(col, "88"), radp: 6 }
            },
            {
              k: "text",
              x: fw * 0.04,
              y: bh * 0.07,
              w: fw * 0.92,
              st: { text: label, fs: c.fs(0.04), fw: 900, ls: 0.08, lh: 1, color: col, tw: fw * 0.92 }
            }
          ];
          if (!teams.length)
            kids.push({
              k: "text",
              x: fw * 0.04,
              y: bh * 0.5,
              w: fw * 0.92,
              st: { text: "Ninguno", fs: c.fs(0.04), fw: 700, lh: 1.1, color: pal.dim }
            });
          teams.slice(0, 4).forEach((tm, k) => {
            const cx = cell * (k + 0.5),
              cy = bh * 0.5;
            kids.push(
              {
                k: "rect",
                x: cx - plate / 2,
                y: cy - plate / 2,
                w: plate,
                h: plate,
                st: { fill: "rgba(255,255,255,.13)", radp: 50 }
              },
              tm.badgePath
                ? {
                    k: "img",
                    x: cx - plate * 0.36,
                    y: cy - plate * 0.36,
                    w: plate * 0.72,
                    h: plate * 0.72,
                    st: { path: tm.badgePath }
                  }
                : {
                    k: "text",
                    x: cx,
                    y: cy,
                    w: 0,
                    st: {
                      text: initials(tm.name),
                      fs: R(plate * 0.3),
                      fw: 900,
                      lh: 1,
                      color: "#ffffff",
                      ha: "center",
                      va: "middle"
                    }
                  },
              {
                k: "text",
                x: cx - cell * 0.48,
                y: cy + plate / 2 + bh * 0.04,
                w: cell * 0.96,
                st: {
                  text: tm.name,
                  fs: c.fs(0.03),
                  fw: 800,
                  lh: 1.1,
                  color: "#ffffff",
                  align: "center",
                  tw: cell * 0.96
                }
              }
            );
          });
          const g = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(g, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, at);
        };
        band("▲ SUBEN A PRIMERA", m.promoted, H * 0.2, pal.good, 0.5);
        band("▼ BAJAN DE PRIMERA", m.relegated, H * 0.54, pal.bad, 1.4);
        const src = c.add({
          k: "text",
          x: px,
          y: H * 0.87,
          w: fw,
          st: {
            text: `Siguen ${m.stay} equipos · Datos: ${m.source}`,
            fs: c.fs(0.034),
            fw: 500,
            lh: 1.2,
            color: pal.dim,
            tw: fw
          }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 2.2);
        break;
      }
      case "round": {
        // jornada REAL de una liga: escudo, marcador (o fecha si está por jugar) y escudo; los partidos de los clubes de la noticia, resaltados
        const m = sc.round;
        if (!m) break;
        const px = W * 0.05,
          fw = W * 0.9;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text:
              m.round > 0 ? `JORNADA ${m.round} · ${m.league.toUpperCase()}` : `RESULTADOS · ${m.league.toUpperCase()}`,
            fs: c.fs(0.058),
            fw: 900,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.082),
          w: 0,
          st: {
            text:
              m.round > 0
                ? `${m.kind === "results" ? "Resultados" : "Próximos partidos"} · temporada ${m.season}`
                : m.season,
            fs: c.fs(0.038),
            fw: 600,
            lh: 1.2,
            color: pal.a
          }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const list = m.matches.slice(0, 10);
        const y0 = H * 0.17,
          rowH = Math.min(H * 0.072, (H * 0.72) / Math.max(1, list.length)),
          bh = rowH * 0.88,
          plate = bh * 0.8,
          nameW = fw * 0.3,
          mid = fw * 0.5,
          sw = fw * 0.15;
        const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
        const badge = (path: string | undefined, team: string, cx: number): N[] => [
          {
            k: "rect",
            x: cx - plate / 2,
            y: (bh - plate) / 2,
            w: plate,
            h: plate,
            st: { fill: "rgba(255,255,255,.13)", radp: 50 }
          },
          path
            ? {
                k: "img",
                x: cx - plate * 0.36,
                y: (bh - plate) / 2 + plate * 0.14,
                w: plate * 0.72,
                h: plate * 0.72,
                st: { path }
              }
            : {
                k: "text",
                x: cx,
                y: bh / 2,
                w: 0,
                st: {
                  text: initials(team),
                  fs: R(plate * 0.3),
                  fw: 900,
                  lh: 1,
                  color: "#ffffff",
                  ha: "center",
                  va: "middle"
                }
              }
        ];
        list.forEach((r, k) => {
          const y = y0 + k * rowH;
          const done = r.homeScore !== undefined && r.awayScore !== undefined;
          const hw = done && r.homeScore! > r.awayScore!,
            aw = done && r.awayScore! > r.homeScore!;
          const kids: N[] = [
            {
              k: "rect",
              x: 0,
              y: 0,
              w: fw,
              h: bh,
              st: r.main
                ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 12 }
                : { fill: "rgba(255,255,255,.07)", bw: 2, bc: "rgba(255,255,255,.14)", radp: 12 }
            },
            {
              k: "text",
              x: fw * 0.02,
              y: bh / 2,
              w: nameW,
              st: {
                text: r.home,
                fs: c.fs(0.032),
                fw: hw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                align: "right",
                tw: nameW
              }
            },
            ...badge(r.homeBadgePath, r.home, fw * 0.02 + nameW + plate * 0.7),
            {
              k: "text",
              x: mid,
              y: bh / 2,
              w: 0,
              st: {
                text: done ? `${r.homeScore} - ${r.awayScore}` : fmt(r.date),
                fs: c.fs(done ? 0.046 : 0.036),
                fw: 900,
                lh: 1,
                color: done ? (r.main ? pal.a : "#ffffff") : pal.dim,
                ha: "center",
                va: "middle"
              }
            },
            ...badge(r.awayBadgePath, r.away, fw - (fw * 0.02 + nameW + plate * 0.7)),
            {
              k: "text",
              x: fw - fw * 0.02 - nameW,
              y: bh / 2,
              w: nameW,
              st: {
                text: r.away,
                fs: c.fs(0.032),
                fw: aw ? 900 : 700,
                lh: 1.05,
                color: "#ffffff",
                va: "middle",
                tw: nameW
              }
            }
          ];
          void sw;
          const row = c.add({ k: "group", x: px, y, w: fw, h: bh, kids });
          c.from(
            row,
            { y: 30, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.4), ease: mood.ease },
            0.45 + k * 0.12
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + list.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source}`, fs: c.fs(0.034), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.8);
        break;
      }
      case "rank": {
        // portada REAL de Hacker News: puesto, título, puntos y comentarios; la historia de la noticia va resaltada
        const m = sc.rank;
        if (!m) break;
        const px = W * 0.06,
          fw = W * 0.88;
        const t1 = c.add({
          k: "text",
          x: px,
          y: H * 0.04,
          w: fw,
          st: {
            text: "HACKER NEWS · PORTADA",
            fs: c.fs(0.06),
            fw: 900,
            ls: 0.04,
            lh: 1.1,
            color: "#ffffff",
            tw: fw,
            tsh: { dx: 0, dy: 0, b: 30, c: alpha(pal.a, "66") }
          }
        });
        c.from(t1, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const t2 = c.add({
          k: "text",
          x: px,
          y: H * 0.04 + c.fs(0.085),
          w: 0,
          st: { text: "Historias de ahora, ordenadas por puntos", fs: c.fs(0.04), fw: 600, lh: 1.2, color: pal.a }
        });
        c.from(t2, { opacity: 0 }, { opacity: 1, duration: c.du(0.5), ease: "none" }, 0.25);
        const y0 = H * 0.19,
          rowH = H * 0.13,
          nf = new Intl.NumberFormat(lang);
        m.rows.forEach((r, k) => {
          const y = y0 + k * rowH,
            bw = W * 0.12,
            tx = px + bw + W * 0.03;
          const row = c.add({
            k: "group",
            x: px,
            y,
            w: fw,
            h: rowH * 0.9,
            kids: [
              {
                k: "rect",
                x: 0,
                y: 0,
                w: fw,
                h: rowH * 0.9,
                st: r.main
                  ? { fill: alpha(pal.a, "33"), bw: 3, bc: pal.a, radp: 10 }
                  : { fill: "rgba(255,255,255,.08)", bw: 2, bc: "rgba(255,255,255,.16)", radp: 10 }
              },
              {
                k: "text",
                x: bw / 2 + W * 0.01,
                y: (rowH * 0.9) / 2,
                w: 0,
                st: {
                  text: `#${r.rank}`,
                  fs: c.fs(0.052),
                  fw: 900,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim,
                  ha: "center",
                  va: "middle"
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.12,
                w: fw - (tx - px) - W * 0.02,
                st: {
                  text: r.title.length > 36 ? `${r.title.slice(0, 35).trimEnd()}…` : r.title,
                  fs: c.fs(0.036),
                  fw: r.main ? 900 : 700,
                  lh: 1.1,
                  color: "#ffffff",
                  tw: fw - (tx - px) - W * 0.02
                }
              },
              {
                k: "text",
                x: tx - px,
                y: rowH * 0.62,
                w: 0,
                st: {
                  text: `▲ ${nf.format(r.points)} puntos · ${nf.format(r.comments)} comentarios`,
                  fs: c.fs(0.033),
                  fw: 700,
                  lh: 1,
                  color: r.main ? pal.a : pal.dim
                }
              }
            ]
          });
          c.from(
            row,
            { x: -40, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.5 + k * 0.15
          );
        });
        const src = c.add({
          k: "text",
          x: px,
          y: y0 + m.rows.length * rowH + H * 0.005,
          w: fw,
          st: { text: `Datos: ${m.source} · ${m.asOf}`, fs: c.fs(0.036), fw: 500, lh: 1.2, color: pal.dim, tw: fw }
        });
        c.from(src, { opacity: 0 }, { opacity: 0.85, duration: c.du(0.5), ease: "none" }, 1.5);
        break;
      }
      case "place": {
        const cy = H * 0.6,
          pin = S * 0.3;
        const g = c.add({
          k: "pattern",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: {
            kind: "grid",
            color: alpha(pal.a, "30"),
            tile: 72,
            lw: 1,
            bake: true,
            mask: {
              cx: W * 0.5,
              cy: H * 0.58,
              rx: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              ry: Math.hypot(Math.max(W * 0.5, W * 0.5), Math.max(H * 0.58, H * 0.42)),
              stop: 0.68
            }
          }
        });
        const rip: N[] = [];
        for (let k = 0; k < 3; k++)
          rip.push(
            c.add({
              k: "rect",
              x: cx - S * 0.25,
              y: cy - S * 0.25,
              w: S * 0.5,
              h: S * 0.5,
              st: { radp: 50, bw: 5, bc: pal.a }
            })
          );
        const m = c.bare(cx, cy, pin, K ?? "pin", "cb", true);
        c.from(g, { opacity: 0 }, { opacity: 0.5, duration: c.du(0.6), ease: "none" }, 0);
        c.from(m, { y: -S * 0.7, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "bounce.out" }, 0.2);
        for (let k = 0; k < 3; k++) {
          const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
          anim(
            rip[k]!,
            { scale: 0.15, opacity: 0.8 },
            { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: rep },
            c.at(1.0 + k * 0.45)
          );
        }
        if (K2 && K2 !== "pin") c.plate(W * 0.82, cy - S * 0.1, S * 0.28, c.plateIcon(K2, "cb"), "b", 0.9);
        break;
      }
      case "change": {
        // «pasó de 503.000 a más de 766.000»: dos barras (antes/después) con el crecimiento animado, el contador del valor final y una flecha.
        // Solo se dibujan cifras del guion (con su unidad); la altura de las barras es proporcional, sin cálculos mostrados.
        const from = sc.from ?? 0,
          to = sc.value ?? 0,
          up = to >= from,
          unit = sc.unit ?? "";
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        const fmtN = (v: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(v);
        const col = up ? pal.good : pal.bad;
        const delay = Math.max(0.5, sc.delay ?? 1.2);
        const mx = Math.max(Math.abs(from), Math.abs(to), 1e-9);
        const baseY = H * 0.82,
          hMax = H * (sc.label ? 0.4 : 0.48), // deja sitio al contador (y a la tapa del prisma) bajo el título
          bw = W * 0.24,
          cxA = W * 0.27,
          cxB = W * 0.73;
        const hA = Math.max(16, (Math.abs(from) / mx) * hMax),
          hB = Math.max(16, (Math.abs(to) / mx) * hMax);
        if (sc.label) {
          const t = c.add({
            k: "text",
            x: W * 0.05,
            y: H * 0.085, // margen superior: con la cámara (zoom) el escenario recorta lo que está pegado al borde
            w: W * 0.9,
            st: { text: sc.label, fs: c.fs(0.062), fw: 800, ls: 0.04, color: pal.ink, align: "center", tw: W * 0.9 }
          });
          c.from(t, { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.05);
        }
        const base = c.add({
          k: "rect",
          x: W * 0.08,
          y: baseY,
          w: W * 0.84,
          h: 3,
          st: { fill: "rgba(255,255,255,.35)" }
        });
        c.from(base, { opacity: 0 }, { opacity: 1, duration: c.du(0.3), ease: "none" }, 0);
        // columnas «3D» (prisma isométrico: cara frontal, lateral más oscura y tapa más clara) con su sombra en el suelo. Un solo SVG por
        // columna (se rasteriza una vez); crece desde la base con la escala vertical del grupo
        const dep = bw * 0.3,
          rise = dep * 0.55;
        const prism = (x: number, h: number, front: string, side: string, top: string, glow?: string): N => ({
          k: "svg",
          x: x,
          y: baseY - h - rise,
          w: bw + dep,
          h: h + rise,
          ox: 0.5,
          oy: 1,
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(bw + dep)} ${r3(h + rise)}"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${front}"/><stop offset="1" stop-color="${front}" stop-opacity=".7"/></linearGradient></defs><polygon points="${r3(bw)},${r3(rise)} ${r3(bw + dep)},0 ${r3(bw + dep)},${r3(h)} ${r3(bw)},${r3(h + rise)}" fill="${side}"/><polygon points="0,${r3(rise)} ${r3(dep)},0 ${r3(bw + dep)},0 ${r3(bw)},${r3(rise)}" fill="${top}"/><rect x="0" y="${r3(rise)}" width="${r3(bw)}" height="${r3(h)}" fill="url(#f)"/><rect x="0" y="${r3(rise)}" width="${r3(bw * 0.16)}" height="${r3(h)}" fill="#ffffff" fill-opacity=".14"/></svg>`,
            ...(glow ? { sh: [{ dx: 0, dy: 0, b: 30, c: glow }] } : {})
          }
        });
        const floor = (x: number) =>
          c.add({
            k: "radial",
            x: x - bw * 0.15,
            y: baseY - rise * 0.6,
            w: bw * 1.6,
            h: rise * 2.2,
            st: {
              fill: {
                rad: {
                  s: [
                    [0, "rgba(0,0,0,.45)"],
                    [1, "rgba(0,0,0,0)"]
                  ]
                }
              }
            }
          });
        c.from(floor(cxA - bw / 2), { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.2);
        c.from(floor(cxB - bw / 2), { opacity: 0 }, { opacity: 1, duration: c.du(0.4), ease: "none" }, 0.3);
        const barA = c.add(
          prism(cxA - bw / 2, hA, "rgba(255,255,255,.55)", "rgba(255,255,255,.22)", "rgba(255,255,255,.75)")
        );
        c.from(barA, { scaleY: 0 }, { scaleY: 1, duration: c.du(0.7), ease: "power3.out" }, 0.2);
        // la barra del valor final nace a la altura de la primera y, cuando el guion dice el segundo valor, crece hasta el suyo
        const r0 = Math.min(1, hA / hB);
        const barB = c.add(
          prism(cxB - bw / 2, hB, col, mixHex(col, "#000000", 0.45), mixHex(col, "#ffffff", 0.35), alpha(col, "77"))
        );
        c.from(
          barB,
          { scaleY: 0, opacity: 0 },
          { scaleY: r0, opacity: 1, duration: c.du(0.7), ease: "power3.out" },
          0.3
        );
        c.to(barB, { scaleY: 1, duration: c.du(1.1), ease: "power3.out" }, delay);
        const vf = c.fs(0.085);
        // el valor inicial va BAJO su columna (la flecha sale de la tapa y nunca lo pisa)
        const labA = c.add({
          k: "text",
          x: cxA + dep / 2,
          y: baseY + 18,
          w: 0,
          st: {
            text: `${fmtN(from)}${unit ? ` ${unit}` : ""}`,
            fs: Math.round(vf * 0.62),
            fw: 800,
            lh: 1.1,
            color: pal.dim,
            ha: "center"
          }
        });
        c.from(labA, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.7);
        const num: N = {
          k: "counter",
          x: 0,
          y: 0,
          w: 0,
          h: vf,
          st: {
            fs: vf,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: decOf(to),
            dsep,
            gsep,
            tsh: { dx: 0, dy: 6, b: 24, c: alpha(col, "99") },
            ha: "left"
          }
        };
        c.from(num, { val: from }, { val: to, duration: c.du(1.1), ease: "power2.out" }, delay);
        const parts: N[] = [num];
        if (unit)
          parts.push({
            k: "text",
            x: 0,
            y: 0,
            w: 0,
            st: { text: unit, fs: Math.round(vf * 0.5), fw: 800, lh: 1.21, color: col, ha: "left" }
          });
        // el valor final se alinea al borde izquierdo de su barra (la flecha llega por la izquierda y nunca lo tapa); anchura estimada del
        // texto: ≈ 0,58 de su cuerpo por carácter más la unidad
        const estW = fmtN(to).length * vf * 0.58 + (unit ? vf * 0.5 * (unit.length * 0.62 + 0.9) : 0);
        const valBx = Math.min(cxB - bw / 2 + estW / 2, W * 0.97 - estW / 2);
        const valB = c.add({
          k: "hrow",
          x: valBx,
          y: baseY - hB - rise - vf * 1.6,
          w: 0,
          h: vf,
          st: { gap: 8, align: "baseline" },
          kids: parts
        });
        c.from(
          valB,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease },
          Math.min(delay, 0.9)
        );
        // flecha curva de la cima de la primera barra a la de la segunda (se traza al decir el segundo valor)
        const ax = cxA + dep / 2,
          ay = baseY - hA - rise - 14,
          bx = cxB - bw / 2 - 12,
          by = baseY - hB - rise * 0.5,
          cy2 = Math.min(ay, by) - H * 0.12;
        // punta de la flecha: dos trazos de 30 px a ±28° de la tangente de la curva en su extremo (derivada de la cuadrática = destino − control),
        // para que siga siempre la dirección real de la curva, suba o baje
        const qx = (ax + bx) / 2;
        const ang = Math.atan2(by - cy2, bx - qx);
        const hl = 30,
          sp = (28 * Math.PI) / 180;
        const hx1 = bx - hl * Math.cos(ang - sp),
          hy1 = by - hl * Math.sin(ang - sp),
          hx2 = bx - hl * Math.cos(ang + sp),
          hy2 = by - hl * Math.sin(ang + sp);
        const arrow = c.add({
          k: "group",
          x: 0,
          y: 0,
          w: W,
          h: H,
          st: { clip: true },
          kids: [
            {
              k: "svg",
              x: 0,
              y: 0,
              w: W,
              h: H,
              st: {
                svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(W)} ${r3(H)}"><path d="M ${r3(ax)} ${r3(ay)} Q ${r3(qx)} ${r3(cy2)} ${r3(bx)} ${r3(by)}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round"/><path d="M ${r3(hx1)} ${r3(hy1)} L ${r3(bx)} ${r3(by)} L ${r3(hx2)} ${r3(hy2)}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`
              }
            }
          ]
        });
        c.from(arrow, { clipR: 100 }, { clipR: 0, duration: c.du(0.9), ease: "power2.inOut" }, delay);
        break;
      }
      case "summary": {
        // cierre 1/3 · RESUMEN: hasta tres cifras clave, una por fila, dentro de la zona de escena
        const rows = (sc.items ?? []).slice(0, 3);
        const hf = c.fs(0.05);
        const head = c.add({
          k: "text",
          x: cx,
          y: H * 0.04,
          w: 0,
          st: { text: sc.text ?? "", fs: hf, fw: 900, ls: 0.14, color: pal.a, ha: "center" }
        });
        c.from(head, { opacity: 0, y: -16 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.05);
        const top = H * 0.15,
          rh = (H * 0.84) / Math.max(rows.length, 1),
          gap = 16;
        const cards: N[] = [],
          bars: N[] = [],
          vals: N[] = [],
          labs: N[] = [];
        rows.forEach((it, k) => {
          const y = top + k * rh,
            h = rh - gap,
            cy = y + h / 2;
          const card = c.add({
            k: "rect",
            x: W * 0.03,
            y,
            w: W * 0.94,
            h,
            st: {
              fill: grad(150, [0, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,.05)"]),
              rad: 22,
              bw: 2,
              bc: "rgba(255,255,255,.2)"
            }
          });
          const bar = c.add({ k: "rect", x: W * 0.03, y, w: 10, h, st: { fill: k % 2 ? pal.b : pal.a, rad: 5 } });
          // el valor ocupa la columna izquierda (hasta el rótulo, en x = 0,52 W): una cifra larga («1.234.567.890 €») se achica para no pisarlo
          const valText = `${it.value ?? ""}${it.unit ?? ""}`;
          const baseFs = c.fs(Math.min(0.12, 0.34 / Math.max(rows.length, 1)));
          const vf = Math.max(
            R(baseFs * 0.45),
            Math.min(baseFs, Math.floor((W * 0.42) / Math.max(1, valText.length * 0.62)))
          );
          const val = c.add({
            k: "text",
            x: W * 0.08,
            y: cy,
            w: 0,
            st: {
              text: valText,
              fs: vf,
              fw: 900,
              lh: 1,
              color: "#ffffff",
              va: "middle",
              tsh: { dx: 0, dy: 6, b: 22, c: "rgba(0,0,0,.55)" }
            }
          });
          const lab = c.add({
            k: "text",
            x: W * 0.52,
            y: cy,
            w: W * 0.4,
            st: { text: it.label, fs: c.fs(0.048), fw: 700, lh: 1.15, color: pal.ink, va: "middle", tw: W * 0.4 }
          });
          cards.push(card);
          bars.push(bar);
          vals.push(val);
          labs.push(lab);
        });
        // una fila tras otra (stagger): tarjeta y barra, luego el valor con rebote y por último el rótulo
        const sp = mood.speed;
        enterStagger(cards, "fadeUp", c.at(0.25), { each: 0.22 * sp, d: 30, speed: sp });
        enterStagger(bars, "fadeUp", c.at(0.25), { each: 0.22 * sp, d: 30, speed: sp });
        enterStagger(
          vals,
          {
            from: { opacity: 0, scale: 0.7, y: 30 },
            to: { opacity: 1, scale: 1, y: 0 },
            duration: 0.5,
            ease: "back.out(2)"
          },
          c.at(0.33),
          { each: 0.22 * sp, speed: sp }
        );
        enterStagger(labs, "fadeUp", c.at(0.39), { each: 0.22 * sp, d: 30, speed: sp });
        break;
      }
      case "databars":
        // cierre 2/3 · COMPARACIÓN con 3 o más cifras: el gráfico de barras (chartNode) ocupa esta ventana; la escena queda vacía a propósito
        break;
      case "cta": {
        // cierre 3/3 · LLAMADA A LA ACCIÓN: pregunta que abre el debate + «guárdalo / compártelo»
        const q = c.add({
          k: "label",
          x: cx,
          y: H * 0.3,
          w: 0,
          st: {
            text: sc.text ?? "",
            fs: c.fs(0.075),
            fw: 800,
            color: "#04110d",
            py: 26,
            px: 40,
            rad: 44,
            fill: pal.a,
            ha: "center",
            fixedw: W * 0.94,
            align: "center",
            sh: [{ dx: 0, dy: 18, b: 40, c: "rgba(0,0,0,.45)" }]
          }
        });
        // la etiqueta va bajo la caja según sus líneas (≈ 0,55 del cuerpo por carácter): un cierre de 3 líneas no la pisa
        const qFs = c.fs(0.075),
          perLine = Math.max(8, Math.floor((W * 0.94 - 80) / (qFs * 0.55))),
          qLines = Math.max(2, Math.ceil((sc.text ?? "").length / perLine));
        const sv = c.add({
          k: "label",
          x: cx,
          y: H * 0.3 + Math.max(c.fs(0.3), R((qLines + 0.9) * qFs * 1.25 + 52 + c.fs(0.06))),
          w: 0,
          st: {
            text: sc.label ?? "",
            fs: c.fs(0.05),
            fw: 700,
            color: "#ffffff",
            py: 14,
            px: 34,
            radp: 50,
            bw: 3,
            bc: pal.a,
            fill: "rgba(6,12,24,.78)",
            ha: "center"
          }
        });
        c.from(
          q,
          { scale: 0.6, opacity: 0 },
          { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.4)" },
          0.1
        );
        c.to(q, { scale: 1.03, duration: c.du(0.5), ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.7);
        c.from(sv, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.45), ease: "power3.out" }, 0.45);
        break;
      }
      case "stat": {
        const v = sc.value ?? 0,
          cy = H * (K ? 0.5 : 0.46);
        const [dsep, gsep] = SEP[lang] ?? SEP.es!;
        // que el número y su unidad QUEPAN: una unidad larga («millones de €») va en su propia línea bajo el número y el cuerpo baja
        // si el número sigue sin caber (≈ 0,6 del cuerpo por carácter; el contador pasa por valores con los mismos dígitos)
        const digits = new Intl.NumberFormat(lang, { maximumFractionDigits: decOf(v) }).format(v).length;
        const unitInline = !sc.unit || sc.unit.length <= 4;
        let big = c.fs(wide ? 0.34 : 0.3);
        const fitW = W * 0.92;
        const rowW = (b: number) =>
          digits * 0.6 * b + (sc.unit && unitInline ? 16 + sc.unit.length * 0.62 * R(b * 0.34) : 0);
        if (rowW(big) > fitW) big = Math.floor(big * (fitW / rowW(big)));
        if (K) c.plate(cx, H * 0.2, S * 0.2, c.plateIcon(K), "", 0.05);
        const top = cy - big * 0.6;
        const unitFs = unitInline
          ? R(big * 0.34)
          : Math.min(R(big * 0.34), Math.floor(fitW / (sc.unit!.length * 0.62)));
        const num: N = {
          k: "counter",
          x: 0,
          y: 0,
          w: 0,
          h: big,
          st: {
            fs: big,
            fw: 900,
            lh: 1,
            ls: -0.03,
            color: "#ffffff",
            dec: decOf(v),
            dsep,
            gsep,
            tsh: { dx: 0, dy: 0, b: 40, c: alpha(pal.a, "77") },
            ha: "left"
          }
        };
        c.from(num, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: mood.ease }, 0.15);
        anim(num, { val: 0 }, { val: v, duration: c.du(1.4), ease: "power2.out" }, c.at(0.3));
        const kids: N[] = [num];
        if (sc.unit && unitInline) {
          const u: N = {
            k: "text",
            x: 0,
            y: 0,
            w: 0,
            st: { text: sc.unit, fs: unitFs, fw: 700, lh: 1.21, color: pal.a, ha: "left" }
          };
          c.from(u, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
          kids.push(u);
        }
        // el hrow centra a sus hijos sobre x (left:true las alinea a la izquierda), así que el par número+unidad queda en el eje
        c.add({ k: "hrow", x: cx, y: top, w: 0, h: big, st: { gap: 16, align: "baseline" }, kids });
        let y = top + big;
        if (sc.unit && !unitInline) {
          const u = c.add({
            k: "text",
            x: cx,
            y: y + 6,
            w: 0,
            st: { text: sc.unit, fs: unitFs, fw: 800, lh: 1.21, color: pal.a, ha: "center" }
          });
          c.from(u, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
          y += 6 + unitFs * 1.21;
        }
        if (sc.label) {
          const lf = c.fs(0.07);
          const l = c.add({
            k: "text",
            x: cx,
            y: y + 14,
            w: 0,
            st: { text: sc.label, fs: lf, fw: 600, lh: 1.21, color: pal.dim, ha: "center" }
          });
          c.from(l, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.7);
          y += 14 + lf * 1.21;
        }
        // equivalente absoluto de la cifra (p. ej. «≈ 27 M de personas» bajo un «56 %»)
        if (sc.context) {
          const cf = c.fs(0.052);
          const ctxN: N = {
            k: "text",
            x: cx,
            y: y + 12,
            w: 0,
            st: { text: sc.context, fs: cf, fw: 700, lh: 1.21, color: pal.a, ha: "center", tw: W * 0.84 }
          };
          c.from(ctxN, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 1.1);
          y += 12 + cf * 1.21;
        }
        {
          const bar = c.add({
            k: "rect",
            x: cx - W * 0.25,
            y: y + 26,
            w: W * 0.5,
            h: 10,
            ox: 0,
            oy: 0.5,
            st: { fill: grad(90, [0, pal.a], [1, pal.b]), rad: 5 }
          });
          c.from(bar, { scaleX: 0 }, { scaleX: 1, duration: c.du(1.4), ease: "power2.out" }, 0.4);
        }
        break;
      }
      case "compare": {
        const items = (sc.items ?? []).slice(0, 2);
        const cw = W * (wide ? 0.36 : 0.4),
          ch = H * (wide ? 0.82 : 0.66),
          top = H * (wide ? 0.09 : 0.14);
        const vals = items.map((it) => numOf(it.value)),
          mx = Math.max(...vals.map((v) => Math.abs(v ?? 0)), 1e-9);
        items.forEach((it, k) => {
          const x = W * (k ? 0.73 : 0.27),
            left = x - cw / 2;
          const pct = vals[k] !== undefined ? Math.max(8, (Math.abs(vals[k]!) / mx) * 100) : undefined;
          const col = k ? pal.b : pal.a;
          // la unidad viaja en el item; si no, un número puro de 0-100 en un compare se lee como porcentaje
          const unitTxt =
            it.unit ??
            (numOf(it.value) !== undefined && /^\d{1,3}([.,]\d+)?$/.test(it.value ?? "") && numOf(it.value)! <= 100
              ? "%"
              : "");
          const kidsN: N[] = [];
          let y = ch * 0.5;
          // etiqueta: mismo tamaño en las dos tarjetas (el del texto más largo, hasta 2 líneas) y misma altura de bloque,
          // para que los valores queden alineados y ninguna etiqueta quede diminuta frente a la otra
          const lab0 = c.fs(0.062),
            cpl = (fs: number) => Math.max(1, Math.floor((cw * 0.88) / (fs * 0.62)));
          const longest = Math.max(...(sc.items ?? [it]).map((x) => x.label.length));
          let labelFs = lab0;
          while (Math.ceil(longest / cpl(labelFs)) > 2 && labelFs > lab0 * 0.55) labelFs = Math.floor(labelFs * 0.94);
          // una palabra suelta más ancha que la tarjeta («respectivamente») se cortaría por los dos lados: se reduce hasta que quepa
          const longestWord = Math.max(
            ...(sc.items ?? [it]).flatMap((x) => x.label.split(/\s+/).map((w) => w.length)),
            1
          );
          while (longestWord * labelFs * 0.6 > cw * 0.9 && labelFs > lab0 * 0.4) labelFs = Math.floor(labelFs * 0.94);
          const labLines = Math.min(2, Math.max(1, Math.ceil(longest / cpl(labelFs))));
          // el valor se mide CON su unidad (p. ej. «27,85%») y con el texto más largo del par, con cifras en negrita (≈ 0,7 em por carácter):
          // las dos tarjetas comparten tamaño y ninguna cifra se sale por el borde
          const shownLen = Math.max(
            ...(sc.items ?? [it]).map((x) => {
              const u =
                x.unit ??
                (numOf(x.value) !== undefined && /^\d{1,3}([.,]\d+)?$/.test(x.value ?? "") && numOf(x.value)! <= 100
                  ? "%"
                  : "");
              return `${x.value ?? ""}${u}`.length;
            })
          );
          const valFs = it.value
              ? Math.min(c.fs(wide ? 0.12 : 0.105), Math.floor((cw * 0.86) / Math.max(1, shownLen * 0.7)))
              : c.fs(0.105),
            icoS = cw * 0.26;
          const blocks: { h: number; mk: (y: number) => N }[] = [];
          if (it.icon) blocks.push({ h: icoS, mk: (yy) => c.icon(it.icon!, (cw - icoS) / 2, yy, icoS, icoS, col) });
          blocks.push({
            h: labelFs * 1.21 * labLines,
            mk: (yy) => ({
              k: "text",
              x: cw / 2,
              y: yy,
              w: cw * 0.9,
              st: {
                text: it.label,
                fs: labelFs,
                fw: 700,
                lh: 1.21,
                color: pal.dim,
                align: "center",
                ha: "center",
                tw: cw * 0.9
              }
            })
          });
          if (it.value)
            blocks.push({
              h: valFs * 1.21,
              mk: (yy) => ({
                k: "text",
                x: cw / 2,
                y: yy,
                w: cw * 0.9,
                st: {
                  text: `${it.value}${unitTxt}`,
                  fs: valFs,
                  fw: 900,
                  lh: 1.21,
                  color: col,
                  align: "center",
                  ha: "center",
                  tw: cw * 0.9
                }
              })
            });
          if (pct !== undefined)
            blocks.push({
              h: 16,
              mk: (yy) => ({
                k: "group",
                x: cw * 0.05,
                y: yy,
                w: cw * 0.9,
                h: 16,
                st: { clip: true, rad: 8, fill: "rgba(255,255,255,.12)" },
                kids: []
              })
            });
          const gap = ch * 0.03,
            total = blocks.reduce((s, b) => s + b.h, 0) + gap * (blocks.length - 1);
          y = (ch - total) / 2;
          let barN: N | undefined;
          for (const b of blocks) {
            const nn = b.mk(y);
            kidsN.push(nn);
            if (nn.k === "group" && nn.h === 16) {
              barN = {
                k: "rect",
                x: 0,
                y: 0,
                w: cw * 0.9 * (pct! / 100),
                h: 16,
                ox: 0,
                oy: 0.5,
                st: { fill: col, rad: 8 }
              };
              nn.kids = [
                { k: "rect", x: 0, y: 0, w: cw * 0.9, h: 16, st: { fill: "rgba(255,255,255,.12)", rad: 8 } },
                barN
              ];
              nn.st = { clip: true, rad: 8 };
            }
            y += b.h + gap;
          }
          const card = c.add({
            k: "rect",
            x: left,
            y: top,
            w: cw,
            h: ch,
            st: {
              fill: grad(160, [0, "rgba(255,255,255,.14)"], [1, "rgba(255,255,255,.04)"]),
              rad: 36,
              bw: 2,
              bc: "rgba(255,255,255,.2)",
              sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }]
            },
            kids: kidsN
          });
          c.from(
            card,
            { y: 50, opacity: 0, scale: 0.94 },
            { y: 0, opacity: 1, scale: 1, duration: c.du(0.6), ease: mood.ease },
            0.1 + k * 0.25
          );
          if (barN) c.from(barN, { scaleX: 0 }, { scaleX: 1, duration: c.du(1.0), ease: "power3.out" }, 0.8 + k * 0.2);
        });
        const vsS = c.fs(0.12);
        const vs = c.add({
          k: "rect",
          x: cx - vsS / 2,
          y: top + ch / 2 - vsS / 2,
          w: vsS,
          h: vsS,
          st: { fill: "#ffffff", radp: 50, sh: [{ dx: 0, dy: 10, b: 30, c: "rgba(0,0,0,.45)" }] },
          kids: [
            {
              k: "text",
              x: vsS / 2,
              y: vsS / 2,
              w: 0,
              st: { text: "VS", fs: c.fs(0.045), fw: 900, lh: 1.21, color: "#0b1220", ha: "center", va: "middle" }
            }
          ]
        });
        c.from(
          vs,
          { scale: 0, rotation: -90 },
          { scale: 1, rotation: 0, duration: c.du(0.5), ease: "back.out(2.5)" },
          0.5
        );
        if (sc.context) {
          const cf = c.fs(0.042);
          const ctxN: N = {
            k: "text",
            x: cx,
            y: top + ch / 2 + vsS / 2 + 30,
            w: 0,
            st: { text: sc.context, fs: cf, fw: 700, lh: 1.21, color: pal.ink, ha: "center", tw: W * 0.86, op: 0.92 }
          };
          c.from(ctxN, { opacity: 0 }, { opacity: 0.92, duration: c.du(0.5), ease: "none" }, 1.0);
        }
        break;
      }
      case "steps": {
        const items = (sc.items ?? []).slice(0, 4),
          nn = items.length;
        const psize = S * (wide ? 0.3 : 0.2);
        items.forEach((it, k) => {
          const px_ = wide ? W * ((k + 1) / (nn + 1)) : W * 0.2;
          const py_ = wide ? H * 0.4 : H * (nn > 1 ? 0.15 + (k * 0.7) / (nn - 1) : 0.5);
          if (k < nn - 1) {
            const nx = wide ? W * ((k + 2) / (nn + 1)) : W * 0.2,
              ny = wide ? H * 0.4 : H * (0.15 + ((k + 1) * 0.7) / (nn - 1));
            const ln = c.add(
              wide
                ? {
                    k: "pattern",
                    x: px_ + psize / 2,
                    y: py_ - 2,
                    w: nx - px_ - psize,
                    h: 4,
                    ox: 0,
                    oy: 0.5,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14 }
                  }
                : {
                    k: "pattern",
                    x: px_ - 2,
                    y: py_ + psize / 2,
                    w: 4,
                    h: ny - py_ - psize,
                    ox: 0.5,
                    oy: 0,
                    st: { kind: "stripe", color: pal.a, tile: 26, on: 14, dir: "v" }
                  }
            );
            c.from(
              ln,
              wide ? { scaleX: 0 } : { scaleY: 0 },
              wide
                ? { scaleX: 1, duration: c.du(0.5), ease: "power2.inOut" }
                : { scaleY: 1, duration: c.du(0.5), ease: "power2.inOut" },
              0.5 + k * 0.45
            );
          }
          const inner = it.icon
            ? c.plateIcon(it.icon, k % 2 ? "cb" : "")
            : (size: number): N[] => [
                {
                  k: "text",
                  x: size / 2,
                  y: size / 2,
                  w: size,
                  st: {
                    text: String(k + 1),
                    fs: R(size * 0.5),
                    fw: 900,
                    lh: 1.21,
                    color: pal.a,
                    ha: "center",
                    va: "middle"
                  }
                }
              ];
          c.plate(px_, py_, psize, inner, k % 2 ? "b" : "", 0.1 + k * 0.45);
          const tf = c.fs(wide ? 0.088 : 0.062);
          const t = c.add(
            wide
              ? {
                  k: "text",
                  x: px_,
                  y: py_ + psize / 2 + 14,
                  w: W / (nn + 1),
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "center",
                    ha: "center",
                    tw: W / (nn + 1),
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
              : {
                  k: "text",
                  x: W * 0.2 + psize / 2 + 28,
                  y: py_ - c.fs(0.04),
                  w: W * 0.7 - psize,
                  st: {
                    text: it.label,
                    fs: tf,
                    fw: 700,
                    lh: 1.15,
                    color: "#ffffff",
                    align: "left",
                    tw: W * 0.7 - psize,
                    tsh: { dx: 0, dy: 2, b: 12, c: "rgba(0,0,0,.6)" }
                  }
                }
          );
          c.from(
            t,
            { y: 24, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.45), ease: mood.ease },
            0.35 + k * 0.45
          );
        });
        break;
      }
      case "quote": {
        const t = sc.text ?? "",
          len = t.length;
        const f = len <= 60 ? 0.078 : len <= 110 ? 0.064 : 0.052,
          fsz = c.fs(wide ? f * 1.3 : f);
        const qm = c.add({
          k: "text",
          x: W * 0.06,
          y: H * 0.04,
          w: 0,
          st: { text: "“", fs: c.fs(wide ? 0.4 : 0.3), fw: 900, lh: 0.8, color: pal.a }
        });
        c.from(qm, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 0.9, duration: c.du(0.6), ease: mood.pop }, 0.05);
        revealWords(
          c,
          t,
          {
            x: W * 0.07,
            y: H * (wide ? 0.2 : 0.24),
            width: W * 0.86,
            fs: fsz,
            fw: 700,
            lh: 1.2,
            color: "#ffffff",
            tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.6)" }
          },
          0.3,
          0.05
        );
        if (sc.by) {
          const by = c.add({
            k: "text",
            x: W * 0.07,
            y: H * 0.94,
            w: 0,
            st: { text: `— ${sc.by}`, fs: c.fs(wide ? 0.07 : 0.05), fw: 700, lh: 1.21, color: pal.a, va: "bottom" }
          });
          c.from(
            by,
            { x: -30, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease },
            0.3 + Math.min(t.split(/\s+/).length, 20) * 0.05 + 0.2
          );
        }
        break;
      }
      case "headline": {
        const t = sc.text ?? "",
          len = t.length,
          f = len <= 14 ? 0.2 : len <= 28 ? 0.14 : 0.1;
        const ws = t.split(/\s+/).filter(Boolean),
          accent = ws.reduce((best, w, k) => (w.length >= (ws[best]?.length ?? 0) ? k : best), 0);
        revealWords(
          c,
          t,
          {
            x: W * 0.06,
            y: H * (wide ? 0.12 : 0.2),
            width: W * 0.88,
            fs: c.fs(wide ? f * 0.85 : f),
            fw: 900,
            lh: 1.02,
            ls: -0.02,
            upper: true,
            color: "#ffffff",
            accentIdx: accent,
            accent: pal.a,
            tsh: { dx: 0, dy: 4, b: 24, c: "rgba(0,0,0,.5)" }
          },
          0.15,
          0.14,
          { rotate: true }
        );
        const u = c.add({
          k: "rect",
          x: W * 0.06,
          y: H * 0.82 - 10,
          w: W * 0.3,
          h: 10,
          ox: 0,
          oy: 0.5,
          st: { fill: grad(90, [0, pal.a], [1, pal.b]), rad: 5 }
        });
        c.from(u, { scaleX: 0 }, { scaleX: 1, duration: c.du(0.8), ease: "power3.out" }, 0.5 + ws.length * 0.14);
        break;
      }
      case "orbit": {
        const cy = H * 0.47,
          Rr = wide ? H * 0.36 : S * 0.34,
          sat = sc.icons.slice(1, 5),
          center = S * (wide ? 0.34 : 0.3),
          ps = S * (wide ? 0.22 : 0.19);
        const orb: N = {
          k: "group",
          x: cx - Rr,
          y: cy - Rr,
          w: Rr * 2,
          h: Rr * 2,
          kids: [{ k: "rect", x: 0, y: 0, w: Rr * 2, h: Rr * 2, st: { radp: 50, bw: 2, bc: pal.b, bdash: [6, 6] } }]
        };
        sat.forEach((key, k) => {
          const ang = (k / sat.length) * Math.PI * 2 - Math.PI / 2,
            x = Rr + Math.cos(ang) * Rr,
            y = Rr + Math.sin(ang) * Rr;
          const border = alpha(pal.b, "66");
          const s: N = {
            k: "rect",
            x: x - ps / 2,
            y: y - ps / 2,
            w: ps,
            h: ps,
            st: {
              fill: grad(150, [0, "rgba(255,255,255,.17)"], [1, "rgba(255,255,255,.05)"]),
              radp: 30,
              bw: 2,
              bc: border,
              sh: [{ dx: 0, dy: 30, b: 70, c: "rgba(0,0,0,.45)" }],
              hl: "rgba(255,255,255,.3)",
              clip: true
            },
            kids: c.plateIcon(key, k % 2 ? "cb" : "")(ps)
          };
          c.from(
            s,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: mood.pop },
            0.5 + k * 0.15
          );
          c.to(s, { rotation: -60, duration: c.d, ease: "none" }, 0);
          orb.kids!.push(s);
        });
        c.add(orb);
        c.from(orb, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: c.du(0.7), ease: mood.ease }, 0.2);
        c.to(orb, { rotation: 60, duration: c.d, ease: "none" }, 0);
        c.plate(cx, cy, center, c.plateIcon(K), "", 0.05);
        break;
      }
      case "flow": {
        const fl = sc.flow;
        if (!fl) break;
        type Pt = { x: number; y: number };
        const nn = fl.nodes.length;
        const hub = fl.shape === "hub",
          bars = fl.shape === "bars",
          cyc = fl.shape === "cycle";
        const psize = R(
          Math.min(
            S * (wide ? 0.22 : 0.19),
            H * (wide ? 0.4 : hub ? 0.15 : cyc ? 0.13 : 0.17),
            !wide && !hub && !cyc && nn > 3 ? ((H * 0.47) / (nn - 1)) * 0.8 : 1e9
          )
        );
        const outer = nn - 1; // concentrador: nodos de abajo
        // posición del centro de cada nodo
        const pos = (k: number): Pt => {
          if (hub) return k === 0 ? { x: W * 0.5, y: H * 0.3 } : { x: W * (k / (outer + 1)), y: H * 0.7 };
          if (cyc) {
            const an = -Math.PI / 2 + (k * 2 * Math.PI) / nn;
            return { x: W * 0.5 + Math.cos(an) * W * 0.3, y: H * 0.47 + Math.sin(an) * H * (wide ? 0.2 : 0.17) };
          }
          return wide
            ? { x: W * ((k + 1) / (nn + 1)), y: H * 0.46 }
            : { x: W * 0.28, y: H * (0.27 + (k * 0.47) / Math.max(1, nn - 1)) };
        };
        const busY = H * 0.5;
        const ttl = c.add({
          k: "text",
          x: W * 0.05,
          y: H * 0.05,
          w: W * 0.9,
          st: { text: fl.title, fs: c.fs(0.048), fw: 800, lh: 1.2, color: "#ffffff", align: "center" }
        });
        c.from(ttl, { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: c.du(0.5), ease: mood.ease }, 0.05);
        const rectLine = (x: number, y: number, w: number, h: number, delay: number, grow: "x" | "y") => {
          const ln = c.add({
            k: "rect",
            x,
            y,
            w,
            h,
            ox: grow === "x" ? 0 : 0.5,
            oy: grow === "y" ? 0 : 0.5,
            st: { fill: "rgba(255,255,255,.28)", radp: 50 }
          });
          c.from(
            ln,
            grow === "x" ? { scaleX: 0 } : { scaleY: 0 },
            grow === "x"
              ? { scaleX: 1, duration: c.du(0.45), ease: "power2.inOut" }
              : { scaleY: 1, duration: c.du(0.45), ease: "power2.inOut" },
            delay
          );
        };
        // «antes / después»: dos barras (la segunda más corta, en verde) con su icono y rótulo; nada de cifras inventadas
        if (bars) {
          const bw = W * 0.82,
            bh = R(H * 0.07),
            bx = W * 0.09;
          [0, 1].forEach((k) => {
            const y = H * (0.3 + k * 0.28);
            const tone = fl.bars?.tone[k] ?? (k === 0 ? "bad" : "good");
            const col = tone === "bad" ? pal.bad : tone === "good" ? pal.good : pal.a;
            const lb = c.add({
              k: "text",
              x: bx,
              y: y - c.fs(0.062) * 1.6,
              w: bw,
              st: { text: fl.nodes[k]!.label, fs: c.fs(0.062), fw: 800, lh: 1.2, color: "#ffffff" }
            });
            c.from(
              lb,
              { opacity: 0, x: -30 },
              { opacity: 1, x: 0, duration: c.du(0.45), ease: mood.ease },
              0.3 + k * 1.2
            );
            c.add({ k: "rect", x: bx, y, w: bw, h: bh, st: { fill: "rgba(255,255,255,.10)", radp: 50 } });
            const bar = c.add({
              k: "rect",
              x: bx,
              y,
              w: bw * (fl.bars?.len[k] ?? (k === 0 ? 1 : 0.34)),
              h: bh,
              ox: 0,
              oy: 0.5,
              st: {
                fill: grad(90, [0, alpha(col, "cc")], [1, col]),
                radp: 50,
                sh: [{ dx: 0, dy: 0, b: 30, c: alpha(col, "88") }]
              }
            });
            c.from(
              bar,
              { scaleX: 0 },
              { scaleX: 1, duration: c.du(k === 0 ? 1.3 : 0.8), ease: "power2.out" },
              0.5 + k * 1.2
            );
            const pl = c.plate(
              bx + bw - psize * 0.4,
              y - c.fs(0.062) * 0.9,
              R(psize * 0.7),
              c.plateIcon(fl.nodes[k]!.icon, tone === "bad" ? "cbad" : k ? "cb" : ""),
              tone === "bad" ? "bad" : k ? "b" : "",
              0.4 + k * 1.2
            );
            c.floaters.splice(c.floaters.indexOf(pl), 1);
          });
        }
        // conexiones
        if (hub) {
          const c0 = pos(0),
            xs = fl.nodes.slice(1).map((_, k) => pos(k + 1).x);
          rectLine(c0.x - 2, c0.y + psize / 2, 4, busY - c0.y - psize / 2, 0.5, "y");
          rectLine(Math.min(...xs), busY - 2, Math.max(...xs) - Math.min(...xs) || 4, 4, 0.8, "x");
          xs.forEach((x, k) => rectLine(x - 2, busY, 4, pos(k + 1).y - psize / 2 - busY, 1 + k * 0.15, "y"));
        } else if (cyc) {
          // puntos tenues a lo largo de cada cuerda del ciclo
          for (let k = 0; k < nn; k++) {
            const a = pos(k),
              b = pos((k + 1) % nn);
            for (let j = 1; j <= 4; j++) {
              const q = j / 5,
                dsz = R(S * 0.014);
              const dt = c.add({
                k: "rect",
                x: a.x + (b.x - a.x) * q - dsz / 2,
                y: a.y + (b.y - a.y) * q - dsz / 2,
                w: dsz,
                h: dsz,
                st: { fill: "rgba(255,255,255,.35)", radp: 50 }
              });
              c.from(dt, { opacity: 0 }, { opacity: 1, duration: c.du(0.2) }, 0.5 + k * 0.45 + j * 0.06);
            }
          }
        } else if (!bars) {
          for (let k = 0; k < nn - 1; k++) {
            const a = pos(k),
              b = pos(k + 1);
            if (wide) rectLine(a.x + psize / 2, a.y - 2, b.x - a.x - psize, 4, 0.5 + k * 0.45, "x");
            else rectLine(a.x - 2, a.y + psize / 2, 4, b.y - a.y - psize, 0.5 + k * 0.45, "y");
          }
        }
        // nodos: placa con icono y rótulo
        if (!bars)
          fl.nodes.forEach((nd, k) => {
            const p = pos(k);
            const pl = c.plate(
              p.x,
              p.y,
              psize,
              c.plateIcon(nd.icon, k % 2 ? "cb" : ""),
              k % 2 ? "b" : "",
              0.2 + k * 0.45
            );
            c.floaters.splice(c.floaters.indexOf(pl), 1); // los paquetes viajan en línea recta: las placas no flotan
            const lf = c.fs(hub || cyc ? 0.04 : wide ? 0.052 : 0.06);
            const below = wide || cyc || (hub && k > 0);
            const lb = c.add(
              hub && k === 0
                ? {
                    k: "text",
                    x: p.x + psize / 2 + 24,
                    y: p.y - lf * 0.6,
                    w: W * 0.45,
                    st: { text: nd.label, fs: c.fs(0.052), fw: 800, lh: 1.2, color: "#ffffff" }
                  }
                : below
                  ? {
                      k: "text",
                      x: p.x - W * (cyc ? 0.19 : 0.14),
                      y: p.y + psize / 2 + 14,
                      w: W * (cyc ? 0.38 : 0.28),
                      st: { text: nd.label, fs: lf, fw: 800, lh: 1.2, color: "#ffffff", align: "center" }
                    }
                  : {
                      k: "text",
                      x: p.x + psize / 2 + 28,
                      y: p.y - lf * 0.6,
                      w: W * 0.95 - (p.x + psize / 2 + 28),
                      st: { text: nd.label, fs: lf, fw: 800, lh: 1.2, color: "#ffffff" }
                    }
            );
            c.from(
              lb,
              { opacity: 0, x: below ? 0 : 36, y: below ? 24 : 0 },
              { opacity: 1, x: 0, y: 0, duration: c.du(0.45), ease: mood.ease },
              0.45 + k * 0.45
            );
          });
        // paquetes: viajan por las conexiones (en línea recta o por el «bus» del concentrador) en ciclos hasta el final de la escena
        type Hop = { path: Pt[]; text: string; color: string };
        const hops: Hop[] = [];
        if (hub) {
          const c0 = pos(0);
          for (let k = 1; k < nn; k++) {
            const o = pos(k);
            const path: Pt[] = [o, { x: o.x, y: busY }, { x: c0.x, y: busY }, c0];
            hops.push({ path: fl.dir === "out" ? [...path].reverse() : path, text: fl.go[k - 1] ?? "", color: pal.a });
          }
        } else if (cyc) {
          for (let k = 0; k < nn; k++) hops.push({ path: [pos(k), pos((k + 1) % nn)], text: "", color: pal.a });
        } else if (!bars) {
          fl.nodes
            .slice(0, -1)
            .forEach((_, k) => hops.push({ path: [pos(k), pos(k + 1)], text: fl.go[k] ?? "", color: pal.a }));
          if (fl.back.some(Boolean))
            for (let k = nn - 2; k >= 0; k--)
              hops.push({ path: [pos(k + 1), pos(k)], text: fl.back[k] ?? "", color: pal.good });
        }
        const seg = 0.95,
          gap = 0.55;
        const cycle = hops.length * (seg + 0.08) + gap;
        const start0 = 0.5 + nn * 0.45 + 0.3;
        const dot = R(S * 0.05);
        for (let cy = 0; hops.length && start0 + cy * cycle + cycle * 0.6 < d / mood.speed - 0.4; cy++) {
          hops.forEach((h, j) => {
            const t = start0 + cy * cycle + j * (seg + 0.08);
            if (t + seg > d / mood.speed - 0.2) return;
            const a = h.path[0]!;
            const pk = c.add({
              k: "group",
              x: a.x - dot / 2,
              y: a.y - dot / 2,
              w: dot,
              h: dot,
              kids: [
                {
                  k: "rect",
                  x: 0,
                  y: 0,
                  w: dot,
                  h: dot,
                  st: { fill: h.color, radp: 50, sh: [{ dx: 0, dy: 0, b: 26, c: h.color }] }
                },
                ...(h.text
                  ? [
                      {
                        k: "text",
                        // en vertical, a la izquierda (a la derecha están los rótulos de los nodos)
                        x: wide ? dot + 14 : -(W * 0.3) - 14,
                        y: -c.fs(0.034) * 0.1,
                        w: wide ? W * 0.4 : W * 0.3,
                        st: {
                          text: h.text,
                          fs: c.fs(0.04),
                          fw: 800,
                          lh: 1.2,
                          color: h.color,
                          ...(wide ? {} : { align: "right" })
                        }
                      } as N
                    ]
                  : [])
              ]
            });
            // tramos del recorrido: la duración se reparte según su longitud
            const lens = h.path.slice(1).map((p, i) => Math.hypot(p.x - h.path[i]!.x, p.y - h.path[i]!.y));
            const tot = lens.reduce((s, v) => s + v, 0) || 1;
            c.from(pk, { x: 0, y: 0, opacity: 0 }, { opacity: 1, duration: 0.01 }, t);
            let at = t;
            h.path.slice(1).forEach((p, i) => {
              const dur = r3((seg * lens[i]!) / tot);
              c.from(
                pk,
                { x: h.path[i]!.x - a.x, y: h.path[i]!.y - a.y },
                { x: p.x - a.x, y: p.y - a.y, duration: c.du(dur), ease: "none" },
                at
              );
              at = r3(at + dur);
            });
            c.to(pk, { opacity: 0, duration: c.du(0.14) }, t + seg - 0.1);
          });
        }
        const tg = c.add({
          k: "label",
          x: W * 0.05,
          y: H * 0.93,
          w: W * 0.9,
          st: {
            text: "ILUSTRACIÓN · " + fl.title,
            fixedw: W * 0.9,
            fs: c.fs(0.03),
            fw: 800,
            ls: 0.06,
            color: pal.a,
            upper: true,
            px: 22,
            py: 10,
            rad: 14,
            fill: alpha(pal.a, "22"),
            align: "center",
            va: "bottom"
          }
        });
        c.from(tg, { opacity: 0 }, { opacity: 1, duration: c.du(0.4) }, 0.8);
        break;
      }
      case "code": {
        const cs = sc.code;
        if (!cs) break;
        const MONO_W = 0.6; // avance de JetBrains Mono (600/1000 em)
        const maxCols = Math.max(
          24,
          ...cs.lines.map((ln) => ln.reduce((a, t) => a + t.t.length, 0)),
          ...(cs.output ?? []).map((o) => o.length + 2)
        );
        const winW = W * 0.9,
          pad = S * 0.035,
          gutterCols = cs.term ? 0.4 : 3;
        const cell = Math.min((winW - pad * 2) / (maxCols + gutterCols), S * 0.07 * MONO_W);
        const cfs = R(cell / MONO_W),
          lh = R(cfs * 1.55);
        const barH = R(S * 0.075);
        const outN = cs.output?.length ?? 0;
        const winH = R(barH + pad * 1.6 + lh * (cs.lines.length + (outN ? outN + 0.7 : 0)));
        const wx = (W - winW) / 2,
          wy = R(Math.max(H * 0.06, (H - winH) / 2 - H * 0.04));
        const COL: Record<string, string> = {
          kw: "#ff7b72",
          str: "#a5d6ff",
          num: "#79c0ff",
          com: "#8b949e",
          fn: "#d2a8ff",
          ty: "#ffa657",
          pl: "#e6edf3",
          add: "#7ee787",
          del: "#ff9492",
          prm: "#7ee787"
        };
        const win = c.add({
          k: "group",
          x: wx,
          y: wy,
          w: winW,
          h: winH,
          st: { clip: true, rad: R(S * 0.028), bw: 2, bc: "rgba(255,255,255,.16)" },
          kids: [
            { k: "rect", x: 0, y: 0, w: winW, h: winH, st: { fill: "#0d1117f2" } },
            { k: "rect", x: 0, y: 0, w: winW, h: barH, st: { fill: "#161b22" } },
            ...["#ff5f56", "#ffbd2e", "#27c93f"].map((col, k): N => ({
              k: "rect",
              x: pad + k * barH * 0.5,
              y: barH * 0.32,
              w: barH * 0.36,
              h: barH * 0.36,
              st: { fill: col, radp: 50 }
            })),
            {
              k: "text",
              x: pad + barH * 1.7,
              y: R(barH * 0.5 - cfs * 0.82 * 0.6),
              w: winW - pad * 2 - barH * 1.7,
              st: { text: cs.file, fs: R(cfs * 0.82), fw: 400, lh: 1.2, color: "#8b949e", mono: true }
            } as N
          ]
        });
        c.from(
          win,
          { y: 60, opacity: 0, scale: 0.94 },
          { y: 0, opacity: 1, scale: 1, duration: c.du(0.55), ease: "back.out(1.3)" },
          0.1
        );
        // tiempos de escritura: caracteres por segundo según lo que dure la escena (entre 14 y 48), repartidos por longitud de línea
        const lens = cs.lines.map((ln) => ln.reduce((a, t) => a + t.t.length, 0));
        // velocidad: la más lenta (≥ 14 car/s) con la que, contando la pausa entre líneas, todo queda escrito con ~1 s de lectura al final
        const avail = Math.max(1.2, d - 0.7 - (outN ? 1.9 : 0.9));
        const timeAt = (v: number) => lens.reduce((a, l) => a + (l ? Math.max(0.25, l / v) : 0) + 0.12, 0);
        let cps = 14;
        while (cps < 70 && timeAt(cps) > avail) cps += 2;
        const x0 = wx + pad + cell * gutterCols,
          y0 = wy + barH + pad * 0.8;
        let t = 0.7;
        const cur = c.add({
          k: "rect",
          x: x0,
          y: y0 + lh * 0.12,
          w: Math.max(3, R(cell * 0.14)),
          h: R(lh * 0.76),
          st: { fill: pal.a }
        });
        c.from(cur, { opacity: 0 }, { opacity: 1, duration: 0.01 }, 0.6);
        cs.lines.forEach((ln, k) => {
          const ly = y0 + k * lh;
          // número de línea
          if (!cs.term) {
            const num = c.add({
              k: "text",
              x: wx + pad,
              y: ly,
              w: cell * gutterCols,
              st: { text: String(k + 1), fs: cfs, fw: 400, lh: 1.55, color: "#484f58", mono: true }
            });
            c.from(num, { opacity: 0 }, { opacity: 1, duration: c.du(0.2) }, t);
          }
          if (!lens[k]) {
            t += 0.12;
            return;
          }
          // diff: franja verde/roja detrás de la línea; línea activa: franja suave que acompaña a la escritura y se apaga al terminar
          const dk = ln[0]?.k === "add" || ln[0]?.k === "del" ? ln[0].k : undefined;
          if (dk)
            c.from(
              c.add({
                k: "rect",
                x: wx,
                y: ly,
                w: winW,
                h: lh,
                st: { fill: dk === "add" ? "rgba(46,160,67,.20)" : "rgba(248,81,73,.20)" }
              }),
              { opacity: 0 },
              { opacity: 1, duration: c.du(0.25) },
              t
            );
          const band = c.add({ k: "rect", x: wx, y: ly, w: winW, h: lh, st: { fill: "rgba(255,255,255,.07)" } });
          c.from(band, { opacity: 0 }, { opacity: 1, duration: 0.12 }, t);
          c.to(band, { opacity: 0, duration: 0.2 }, t + lens[k]! / cps + 0.15);
          let col = 0;
          const kids: N[] = [];
          for (const tk of ln) {
            const lead = tk.t.length - tk.t.trimStart().length,
              body = tk.t.trim();
            if (body)
              kids.push({
                k: "text",
                x: (col + lead) * cell,
                y: 0,
                w: (body.length + 2) * cell,
                st: {
                  text: body,
                  fs: cfs,
                  fw: tk.k === "kw" || tk.k === "fn" ? 700 : 400,
                  lh: 1.55,
                  color: COL[tk.k] ?? COL.pl!,
                  mono: true
                }
              });
            col += tk.t.length;
          }
          const line = c.add({ k: "group", x: x0, y: ly, w: lens[k]! * cell, h: lh, kids });
          const dur = r3(Math.max(0.25, lens[k]! / cps));
          c.from(line, { clipR: 100 }, { clipR: 0, duration: dur, ease: "none" }, t);
          c.from(cur, { x: 0, y: k * lh }, { x: lens[k]! * cell, y: k * lh, duration: dur, ease: "none" }, t);
          t = r3(t + dur + 0.12);
        });
        // cursor parpadeando al terminar (si queda tiempo)
        const left = d - t - 0.3;
        if (left > 0.6)
          c.to(cur, { opacity: 0.1, duration: 0.45, ease: "none", yoyo: true, repeat: Math.floor(left / 0.45) - 1 }, t);
        // salida del programa (solo la que se deduce del propio código): aparece al terminar de escribir
        if (outN) {
          const oy = y0 + cs.lines.length * lh + lh * 0.7;
          const sep = c.add({
            k: "rect",
            x: wx + pad,
            y: oy - lh * 0.35,
            w: winW - pad * 2,
            h: 2,
            st: { fill: "rgba(255,255,255,.14)" }
          });
          c.from(sep, { opacity: 0 }, { opacity: 1, duration: c.du(0.3) }, t + 0.2);
          cs.output!.forEach((o, k) => {
            const ot = c.add({
              k: "text",
              x: x0,
              y: oy + k * lh,
              w: (o.length + 4) * cell,
              st: { text: "› " + o, fs: cfs, fw: 400, lh: 1.55, color: "#7ee787", mono: true }
            });
            c.from(
              ot,
              { opacity: 0, x: -20 },
              { opacity: 1, x: 0, duration: c.du(0.35), ease: "power2.out" },
              t + 0.35 + k * 0.2
            );
          });
        }
        const tagText =
          cs.kind === "docs"
            ? `Código de ${cs.source?.name ?? "la documentación"}`
            : cs.kind === "article"
              ? `Código de la noticia · ${cs.lang}`
              : "EJEMPLO ILUSTRATIVO · " + cs.lang;
        if (cs.kind === "docs" && cs.source?.url) {
          const un = c.add({
            k: "text",
            x: W * 0.05,
            y: wy + winH + S * 0.045 + c.fs(0.036) * 2.6,
            w: W * 0.9,
            st: {
              text: cs.source.url.replace(/^https?:\/\//, ""),
              fs: c.fs(0.028),
              fw: 500,
              lh: 1.2,
              color: pal.dim,
              align: "center"
            }
          });
          c.from(un, { opacity: 0 }, { opacity: 1, duration: c.du(0.4) }, 1.1);
        }
        const tag = c.add({
          k: "label",
          x: W * 0.05,
          y: wy + winH + S * 0.045,
          w: W * 0.9,
          st: {
            text: tagText,
            fixedw: W * 0.9,
            fs: c.fs(0.036),
            fw: 800,
            ls: 0.06,
            color: pal.a,
            upper: true,
            px: 22,
            py: 10,
            rad: 14,
            fill: alpha(pal.a, "22"),
            align: "center"
          }
        });
        c.from(tag, { opacity: 0, y: S * 0.04 }, { opacity: 1, y: 0, duration: c.du(0.4), ease: mood.ease }, 0.9);
        break;
      }
      case "alert": {
        const cy = H * (sc.text ? 0.38 : 0.46),
          size = S * 0.38;
        for (let k = 0; k < 3; k++) {
          const rp = c.add({
            k: "rect",
            x: cx - size * 0.9,
            y: cy - size * 0.9,
            w: size * 1.8,
            h: size * 1.8,
            st: { radp: 50, bw: 5, bc: pal.bad }
          });
          const rep = Math.max(0, Math.floor((d - 0.3 - k * 0.35) / 1.1) - 1);
          anim(
            rp,
            { scale: 0.4, opacity: 0.8 },
            { scale: 1.2, opacity: 0, duration: 1.1, ease: "power1.out", repeat: rep },
            c.at(0.2 + k * 0.35)
          );
        }
        const p = c.plate(cx, cy, size, c.plateIcon(K ?? "siren", "cbad"), "bad", 0.05);
        anim(
          p,
          undefined,
          {
            scale: 1.06,
            duration: 0.3,
            ease: "sine.inOut",
            yoyo: true,
            repeat: Math.max(1, Math.floor((d - 0.8) / 0.3) - 1)
          },
          c.at(0.7)
        );
        if (sc.text) {
          const bf = c.fs(0.062);
          const bn = c.add({
            k: "label",
            x: W * 0.06,
            y: H * 0.92,
            w: W * 0.88,
            st: {
              text: sc.text,
              fs: bf,
              fw: 800,
              ls: 0.04,
              color: "#ffffff",
              upper: true,
              py: 18,
              px: 28,
              rad: 18,
              fill: grad(135, [0, alpha(pal.bad, "ee")], [1, alpha(pal.bad, "b0")]),
              va: "bottom",
              fixedw: W * 0.88,
              align: "center",
              sh: [{ dx: 0, dy: 20, b: 50, c: "rgba(0,0,0,.4)" }]
            }
          });
          c.from(bn, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: mood.ease }, 0.5);
        }
        break;
      }
    }
    c.ambient();
    // cambios de la voz en una escena larga: una frase corta que entra con un rebote cuando la voz llega a ella y sale antes de la siguiente
    (sc.beats ?? []).forEach((b, k) => {
      if (!b.text) return;
      const at = r3(b.t);
      const end = r3((sc.beats?.[k + 1]?.t ?? t0 + d) - 0.35);
      // la frase cabe SIEMPRE en una línea (sin «…»): se recorta por palabras enteras según el ancho disponible
      const chipFs = R(captionFs * 0.72),
        maxChars = Math.max(8, Math.floor((W - 48 - 52 - 12) / (chipFs * 0.58)));
      const bw = b.text.split(/\s+/);
      while (bw.length > 2 && bw.join(" ").length > maxChars) bw.pop();
      const beatText = bw.join(" ").replace(/[,;:]+$/, "");
      const chip: N = {
        k: "label",
        x: cx,
        y: H * 0.05,
        w: W - 48,
        st: {
          text: beatText,
          fs: chipFs,
          fw: 800,
          color: "#ffffff",
          py: 9,
          px: 26,
          radp: 50,
          bw: 3,
          bc: pal.a,
          fill: "rgba(6,12,24,.8)",
          ha: "center",
          va: "top",
          maxw: W - 48
        }
      };
      enter(chip, "rubber", at);
      if (end > at + 0.8) anim(chip, undefined, { opacity: 0, y: -14, duration: 0.25, ease: "power2.in" }, end);
      c.add(chip);
    });
    if (sc.keyword && !["quote", "headline", "stat", "compare", "steps"].includes(sc.layout)) {
      const big = sc.layout === "place";
      const chipN: N = {
        k: "label",
        x: cx,
        y: H - (big ? 6 : 14),
        w: W - 48,
        st: {
          text: sc.keyword,
          fs: R(captionFs * (big ? 0.95 : 0.78)),
          fw: 800,
          color: "#ffffff",
          py: 10,
          px: 30,
          radp: 50,
          bw: 3,
          bc: pal.a,
          fill: "rgba(6,12,24,.78)",
          ha: "center",
          va: "bottom",
          maxw: W - 48,
          big
        }
      };
      c.from(chipN, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.42), ease: mood.ease }, 0.55);
      c.add(chipN);
    }
    const scene: N = {
      k: "group",
      x: 0,
      y: 0,
      w: W,
      h: H,
      st: { layer: true },
      vis: [r3(t0), r3(t0 + d)],
      kids: c.kids
    };
    transition(scene, r3(t0), d, last, tr, W, mood, sc.layout === "concept");
    const shot = shots?.[n];
    if (shot) {
      // la cámara es SOLO una transformación animada de un grupo envolvente (escala, desplazamiento, rotación): sin coste por píxel
      const { from, to } = settlePoses(shot, W, H);
      // st.cam (solo escenas de concepto, que llevan varios sprites grandes: panel, velas y líneas): el motor dibuja a escala 1 lo que hay dentro y transforma
      // la capa una sola vez (ver draw.rs). Medido: −20 % por fotograma en esas escenas; en las de iconos y en el dossier sería más lento y no se usa.
      const cam: N = {
        k: "group",
        x: 0,
        y: 0,
        w: W,
        h: H,
        vis: [r3(t0), r3(t0 + d)],
        ...(sc.layout === "concept" ? { st: { cam: true } } : {}),
        kids: [scene]
      };
      const rec = (p: typeof from) => ({
        scale: p.scale,
        scaleY: p.scaleY,
        x: r3(p.x),
        y: r3(p.y),
        rotation: r3(p.rotation)
      });
      const f = rec(from),
        t = rec(to);
      for (const k of ["scale", "scaleY", "x", "y", "rotation"] as const) {
        const ident = k === "scale" || k === "scaleY" ? 1 : 0;
        if (f[k] === ident && t[k] === ident) continue;
        // llegada: ≈ 1 s hasta asentarse en el encuadre completo (ver settlePoses); después queda quieto y sin remuestreo
        anim(cam, { [k]: f[k] }, { [k]: t[k], duration: r3(Math.min(1.1, d * 0.45)), ease: "power2.out" }, r3(t0));
      }
      out.push(cam);
    } else out.push(scene);
  });
  // transiciones especiales en cada cambio de escena (las elige el camarógrafo): nodos efecto/superposición con ventana propia
  fxs?.forEach((fx, n) => {
    if (fx && scenes[n]) out.push(...transitionFx(fx, scenes[n]!.start, W, H, mood));
  });
  return out;
}

/**
 * Nodo de una transición especial centrada en el instante `b` (cuando entra la escena): la intensidad `val` sube hasta el pico y baja.
 * Es SIEMPRE un efecto de lienzo completo de Rust (nodo `fx`), nunca un rectángulo dibujado: así no aparece ninguna forma geométrica
 * en la zona de escena y la intensidad máxima (topada en Rust) nunca deja un fotograma liso.
 */
export function transitionFx(fx: TransitionFx, b: number, W: number, H: number, mood: Mood): N[] {
  const h = r3(0.3 * mood.speed),
    t0 = r3(Math.max(0, b - h)),
    kind = { "dip-white": "white", "dip-black": "black" }[fx as string] ?? fx;
  const n: N = { k: "fx", x: 0, y: 0, w: W, h: H, vis: [t0, r3(b + h)], st: { kind } };
  anim(n, { val: 0 }, { val: 1, duration: h, ease: "power2.in" }, t0);
  anim(n, undefined, { val: 0, duration: h, ease: "power2.out" }, r3(t0 + h));
  return [n];
}

function particles(c: C, count: number, seed: number) {
  const rnd = seeded(seed);
  for (let k = 0; k < count; k++) {
    const x = rnd() * c.W,
      y = c.H * (0.15 + rnd() * 0.7),
      s = c.S * (0.012 + rnd() * 0.014);
    const p = c.add({ k: "rect", x, y, w: s, h: s, st: { fill: c.pal.a, radp: 50 } });
    const at = 0.3 + rnd() * 0.8,
      drift = c.S * (0.05 + rnd() * 0.08),
      total = Math.max(1.2, c.d / c.mood.speed - at);
    c.from(p, { y: 0 }, { y: -drift, duration: c.du(total), ease: "sine.out" }, at);
    c.from(p, { opacity: 0 }, { opacity: 0.7, duration: c.du(0.4), ease: "none" }, at);
    c.to(p, { opacity: 0, duration: c.du(0.5) }, Math.max(at + 0.6, c.d / c.mood.speed - 0.8));
  }
}

/** Texto que se revela palabra a palabra (cada palabra sube desde una máscara). Rust coloca las palabras (kind «flow»). */
function revealWords(
  c: C,
  text: string,
  o: {
    x: number;
    y: number;
    width: number;
    fs: number;
    fw: number;
    lh: number;
    ls?: number;
    upper?: boolean;
    color: string;
    accentIdx?: number;
    accent?: string;
    tsh?: Rec;
  },
  at: number,
  stagger: number,
  opt: { rotate?: boolean } = {}
) {
  const ws = text.split(/\s+/).filter(Boolean);
  const flow: N = {
    k: "flow",
    x: o.x,
    y: o.y,
    w: o.width,
    st: {
      words: ws,
      fs: o.fs,
      fw: o.fw,
      lh: o.lh,
      ls: o.ls ?? 0,
      upper: !!o.upper,
      color: o.color,
      tw: o.width,
      accentIdx: o.accentIdx ?? -1,
      accent: o.accent,
      tsh: o.tsh
    },
    kids: []
  };
  ws.forEach((_, k) => {
    const wn: N = { k: "flowword", st: { i: k } };
    anim(
      wn,
      opt.rotate ? { yPercent: 120, rotation: 4, opacity: 0 } : { yPercent: 115, opacity: 0 },
      { yPercent: 0, rotation: 0, opacity: 1, duration: c.du(opt.rotate ? 0.55 : 0.5), ease: c.mood.ease },
      c.at(at + k * stagger)
    );
    if (!opt.rotate) wn.tw = wn.tw!.filter((t) => t.p !== "rot");
    flow.kids!.push(wn);
  });
  c.add(flow);
}

// ---------------- fondos ----------------
function backdrop(style: string, pal: Pal, W: number, H: number, total: number): N[] {
  const S = Math.min(W, H);
  // fondo menos oscuro: un toque del color de acento en los dos extremos del degradado
  pal = { ...pal, bg0: mixHex(pal.bg0, pal.a, 0.12), bg1: mixHex(pal.bg1, pal.a, 0.26) };
  const base: N = {
    k: "rect",
    x: 0,
    y: 0,
    w: W,
    h: H,
    st: { fill: grad(165, [0, pal.bg0], [1, pal.bg1]), opaque: true }
  };
  const out: N[] = [base];
  const lin = (n: N, p: string, f: number, t: number, e = "none") =>
    anim(n, { [p]: f }, { [p]: t, duration: total, ease: e }, 0);
  switch (style) {
    case "grid": {
      const tile = R(S * 0.09);
      const g: N = {
        k: "pattern",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          kind: "grid",
          color: alpha(pal.a, "26"),
          tile,
          lw: 2,
          mask: {
            cx: W * 0.5,
            cy: H * 0.55,
            rx: SQ2 * Math.max(W * 0.5, W * 0.5),
            ry: SQ2 * Math.max(H * 0.55, H * 0.45),
            stop: 0.75
          }
        }
      };
      anim(g, { scx: 0, scy: 0 }, { scx: tile * 4, scy: tile * 4, duration: total, ease: "none" }, 0);
      out.push(g, circ(W * 0.5, H, Math.hypot(W * 0.5, H) * 0.55, alpha(pal.b, "55")));
      break;
    }
    case "rays": {
      const big = Math.max(W, H) * 2.4;
      const r: N = {
        k: "wedges",
        x: W / 2 - big / 2,
        y: H * 0.3 - big / 2,
        w: big,
        h: big,
        st: {
          color: alpha(pal.a, "30"),
          from: 0,
          on: 7,
          period: 22,
          r: big / 2,
          mask: { cx: W / 2, cy: H * 0.3, rx: (big / 2) * SQ2 * 0.55, ry: (big / 2) * SQ2 * 0.55, stop: 1 }
        }
      };
      lin(r, "rotation", 0, 60);
      out.push(r, circ(W * 0.5, H * 0.28, Math.hypot(W * 0.5, H * 0.72) * 0.5, alpha(pal.b, "40")));
      break;
    }
    case "dots": {
      const tile = R(S * 0.06);
      const g: N = {
        k: "pattern",
        x: 0,
        y: 0,
        w: W,
        h: H,
        st: {
          kind: "dots",
          color: alpha(pal.a, "55"),
          tile,
          r: 3,
          mask: { cx: W * 0.5, cy: H * 0.5, rx: SQ2 * W * 0.5, ry: SQ2 * H * 0.5, stop: 0.8 }
        }
      };
      anim(g, { scx: 0, scy: 0 }, { scx: tile * 6, scy: tile * 3, duration: total, ease: "none" }, 0);
      out.push(g, circ(W * 0.8, H * 0.15, Math.hypot(W * 0.8, H * 0.85) * 0.45, alpha(pal.b, "40")));
      break;
    }
    case "waves": {
      const w = W;
      const wave = (k: number, y: number, amp: number) => {
        const path = `M0 100 ${Array.from({ length: 8 }, (_, j) => `Q ${(j * 2 + 1) * (w / 4)} ${100 + (j % 2 ? amp : -amp)} ${(j + 1) * (w / 4)} 100`).join(" ")} L ${w * 2} 200 L 0 200 Z`;
        const col = k === 0 ? alpha(pal.a, "22") : k === 1 ? alpha(pal.b, "22") : alpha(pal.a, "18");
        const n: N = {
          k: "svg",
          x: 0,
          y: R(H * y),
          w: w * 2,
          h: R(H * 0.3),
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 2} 200" preserveAspectRatio="none"><path d="${path}" fill="${col}"/></svg>`,
            stretch: true
          }
        };
        anim(n, { x: k % 2 ? -W : 0 }, { x: k % 2 ? 0 : -W, duration: total, ease: "none" }, 0);
        return n;
      };
      out.push(wave(0, 0.55, 60), wave(1, 0.65, 50), wave(2, 0.76, 40));
      break;
    }
    case "spotlight": {
      const sr = W * 0.65 * SQ2 * 0.62,
        s = circ(-W * 0.15 + W * 0.65, H * 0.1 + W * 0.65, sr, alpha(pal.a, "33"));
      anim(s, { x: R(-W * 0.1), y: 0 }, { x: R(W * 0.15), y: R(H * 0.12), duration: total, ease: "sine.inOut" }, 0);
      out.push(s);
      break;
    }
    default: {
      const b0: N = {
        k: "radial",
        x: -W * 0.1,
        y: H * 0.08,
        w: W * 0.7,
        h: W * 0.7,
        st: { fill: pal.a, blur: 90, op: 0.5 }
      };
      const b1: N = {
        k: "radial",
        x: W * 1.15 - W * 0.55,
        y: H * 0.52,
        w: W * 0.55,
        h: W * 0.55,
        st: { fill: pal.b, blur: 90, op: 0.5 }
      };
      anim(b0, undefined, { x: 120, y: 90, duration: total, ease: "none" }, 0);
      anim(b1, undefined, { x: -140, y: -80, duration: total, ease: "none" }, 0);
      out.push(b0, b1);
    }
  }
  return out;
}

/** Textos fijos del cierre (resumen → comparación → llamada a la acción). */
const CLOSING: Record<string, { summary: string; datum: string }> = {
  es: { summary: "EN RESUMEN", datum: "Dato" },
  ca: { summary: "EN RESUM", datum: "Dada" },
  en: { summary: "IN SHORT", datum: "Figure" }
};
const CTA: Record<string, { q: Record<string, string>; save: string }> = {
  es: {
    save: "Guárdalo · Compártelo",
    q: {
      economy: "¿Te afecta? Cuéntalo en comentarios",
      politics: "¿Qué opinas? Debátelo en comentarios",
      society: "¿Te identificas? Cuéntalo en comentarios",
      local: "¿Pasa lo mismo en tu ciudad?",
      sports: "¿Quién gana? Dilo en comentarios",
      technology: "¿Lo usarías? Cuéntalo en comentarios",
      world: "¿Qué opinas? Comenta",
      culture: "¿Lo verías? Comenta",
      science: "¿Te sorprende? Comenta",
      other: "¿Qué te parece? Comenta"
    }
  },
  ca: {
    save: "Guarda'l · Comparteix-lo",
    q: {
      economy: "T'afecta? Explica-ho als comentaris",
      politics: "Què en penses? Comenta",
      society: "T'hi identifiques? Comenta",
      local: "Passa el mateix a la teva ciutat?",
      sports: "Qui guanya? Digues-ho als comentaris",
      technology: "L'usaries? Comenta",
      world: "Què en penses? Comenta",
      culture: "El miraries? Comenta",
      science: "Et sorprèn? Comenta",
      other: "Què et sembla? Comenta"
    }
  },
  en: {
    save: "Save it · Share it",
    q: {
      economy: "Does this affect you? Tell us below",
      politics: "What do you think? Join the debate",
      society: "Can you relate? Tell us below",
      local: "Is it the same in your city?",
      sports: "Who wins? Tell us below",
      technology: "Would you use it? Tell us below",
      world: "What do you think? Comment",
      culture: "Would you watch it? Comment",
      science: "Surprised? Comment",
      other: "What do you think? Comment"
    }
  }
};

/** Frase de gancho: la primera frase del guion (≤ 14 palabras; si es más larga, sus 12 primeras). */
/** Inserta la escena de gráfico con datos reales: sustituye una ilustración genérica de subida/bajada o se añade tras la primera escena. */
/** Escenas de datos reales (una por vídeo) y cómo se informa de ellas en el resultado del render. */
/** Iniciales de un club para el respaldo sin escudo: «Real Madrid» → RM, «Sevilla» → SEV. */
const initials = (name: string) => {
  const w = name.split(/\s+/).filter(Boolean);
  return (
    w.length > 1
      ? w
          .map((x) => x[0])
          .join("")
          .slice(0, 3)
      : name.slice(0, 3)
  ).toUpperCase();
};
const DATA_SCENES = [
  "chart",
  "score",
  "indic",
  "quake",
  "map",
  "concept",
  "local",
  "person",
  "rank",
  "table",
  "round",
  "moves",
  "crests",
  "venue",
  "recap",
  "preview",
  "fact"
] as const;
const DATA_SCENE_RESULT = {
  chart: "line",
  score: "score",
  indic: "indic",
  quake: "quake",
  map: "map",
  concept: "concept",
  local: "local",
  person: "person",
  rank: "rank",
  table: "table",
  round: "round",
  moves: "moves",
  crests: "crests",
  venue: "venue",
  recap: "recap",
  preview: "preview",
  fact: "fact"
} as const;

export function withChart(specs: SceneBase[], market: ChartSeries): SceneBase[] {
  return withScene(specs, { layout: "chart", icons: [], chart: market });
}
/** Inserta una escena de datos reales: sustituye una ilustración de subida/bajada o se añade tras la primera escena (máx. 8). */
/** Capas de «solo un icono con su placa»: lo contrario de las escenas que enseñan algo (esquemas, código, datos, gráficos, conceptos). */
const ICON_ONLY = new Set([
  "hero",
  "duo",
  "crowd",
  "orbit",
  "travel",
  "place",
  "alert",
  "rise",
  "fall",
  "quote",
  "headline"
]);
/** Fracción (0-1) del tiempo de escenas que es solo icono: la métrica para saber cuánto del vídeo es animación con contenido. */
export function iconShare(planned: { layout: string; start: number; end: number }[]): number {
  const total = planned.reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
  if (!total) return 0;
  const icon = planned.filter((s) => ICON_ONLY.has(s.layout)).reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
  return Math.round((icon / total) * 100) / 100;
}

export function withScene(specs: SceneBase[], base: SceneBase): SceneBase[] {
  const k = specs.findIndex((x) => x.layout === "rise" || x.layout === "fall");
  if (k >= 0)
    return specs.map((x, j) =>
      j === k ? { ...base, anchor: base.anchor ?? x.anchor, keyword: base.keyword ?? x.keyword } : x
    );
  if (specs.length < 8) return [...specs.slice(0, 1), base, ...specs.slice(1)];
  const h = specs.findIndex((x) => x.layout === "hero" || x.layout === "duo");
  return specs.map((x, j) => (j === (h >= 0 ? h : 1) ? base : x));
}

/** Etiqueta del siguiente capítulo en el cierre. */
const NEXT_LABEL: Record<string, string> = { es: "Siguiente", ca: "Següent", en: "Next" };
/** Devuelve `t` (recortado) solo si aparece literalmente en el guion (sin distinguir mayúsculas ni espacios repetidos). */
export function literalIn(script: string, t: string | undefined): string | undefined {
  const n = (x: string) => x.replace(/\s+/g, " ").trim().toLowerCase();
  return t && n(t) && n(script).includes(n(t)) ? t.replace(/\s+/g, " ").trim() : undefined;
}

export function hookPhrase(script: string): string {
  const first = (script
    .replace(/\s+/g, " ")
    .trim()
    .match(/[^.!?…]+/) ?? [""])[0]!.trim();
  const w = first.split(" ").filter(Boolean);
  return (w.length <= 14 ? w : w.slice(0, 12)).join(" ");
}

export interface NativeBuildOut {
  plan: NativePlan;
  result: BuildResult;
}

/** Construye el plan nativo. Misma entrada y misma salida informativa que `buildProject`. */

const COVER_STOP = new Set(
  "el la los las un una unos unas de del al a en y e o u que se su sus por para con sin sobre entre tras como más mas pero si no ya es son fue ha han hay lo le les me te nos este esta estos estas ese esa eso aquel desde hasta ante bajo según cada todo toda todos todas muy ni ser the of to in on at and or for with from by is are was be it its this that as an els les dels amb per un una i o".split(
    " "
  )
);
export interface CoverKey {
  /** Texto a mostrar (p. ej. «11,9 %»). */
  text: string;
  /** Posición (índices de palabra del titular, ambos incluidos). */
  from: number;
  to: number;
}
/**
 * Palabras principales del titular para la portada «por fases»: primero las cifras (con su «%» o unidad pegada), luego los nombres
 * propios y, si no hay, la palabra con más peso. Máximo 2, la de más peso primero. Todo es literal del titular.
 */
export function keyWords(title: string): CoverKey[] {
  const ws = title.split(/\s+/).filter(Boolean);
  const cand: (CoverKey & { score: number })[] = [];
  for (let k = 0; k < ws.length; k++) {
    const w = ws[k]!.replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
    if (!w) continue;
    if (/\d/.test(w)) {
      // «11,9 %» / «11,9 millones» / «3.000 €»: la unidad se queda con su cifra
      const next = ws[k + 1]?.replace(/[.,;:!?)"”»]+$/g, "") ?? "";
      const unit = /^(%|€|\$|£|millones|millón|mil|euros|dólares|puntos|años|meses|días)$/i.test(next) ? next : "";
      // «IBEX 35», «COVID 19»: una sigla en mayúsculas pegada a la cifra es su nombre, no una cifra suelta
      const prev = (ws[k - 1] ?? "").replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
      const tag = !unit && /^[A-ZÁÉÍÓÚÑÜ]{2,}$/.test(prev) ? prev : "";
      cand.push({
        text: `${tag ? `${tag} ` : ""}${w}${unit ? ` ${unit}` : ""}`,
        from: tag ? k - 1 : k,
        to: unit ? k + 1 : k,
        score: 100 + w.length
      });
      if (unit) k++;
      continue;
    }
    if (COVER_STOP.has(w.toLowerCase()) || w.length < 3) continue;
    if (/^[A-ZÁÉÍÓÚÑÜ]{2,}$/.test(w) && /\d/.test(ws[k + 1] ?? "")) continue; // la sigla va con su cifra
    // mayúscula tras «:», «.», «!», «?» o «·» = inicio de frase, no nombre propio («Serie 4: Deja de usar enum»)
    const sentenceStart = k === 0 || /[:.!?…·]$/.test(ws[k - 1]!);
    const proper = !sentenceStart && /^[A-ZÁÉÍÓÚÑÜ]/.test(w);
    cand.push({ text: w, from: k, to: k, score: (proper ? 40 : 0) + w.length });
  }
  if (!cand.length) return [];
  const best = [...cand].sort((a, b) => b.score - a.score).slice(0, 2);
  // la 2.ª solo si merece un golpe propio (cifra, nombre propio o palabra larga)
  const picked = best.filter((c, k) => k === 0 || c.score >= 7);
  // la de más peso (la cifra, si la hay) va primera y es la más grande
  return picked.map(({ text, from, to }) => ({ text, from, to }));
}

/** Segundos que la miniatura ocupa la apertura antes de que la cámara la atraviese (el titular disruptivo arranca entonces). */
export const OPENER_LEAD = 0.9;
/**
 * Apertura «épica» con la MINIATURA (ver `BuildProjectInput.opener`): el primer fotograma ES la portada (lo que la plataforma enseña de
 * vista previa), a los 0,45 s «golpea» (contrae con un temblor corto y destello de acento) y a los 0,6 s la cámara la atraviesa
 * (zoom ×1,9 y fundido, despejado a 0,94 s) hasta el titular, que entra justo debajo. Una portada apaisada va como tarjeta sobre su propia foto desenfocada.
 */
function openerGroup(
  o: NonNullable<BuildProjectInput["opener"]>,
  width: number,
  height: number,
  pal: Pal
): N | undefined {
  const lead = OPENER_LEAD;
  const g: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    vis: [0, r3(lead + 0.05)],
    st: { layer: true },
    kids: []
  };
  const inner: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  if (o.image) {
    const ar = o.image.width / Math.max(1, o.image.height);
    if (Math.abs(ar - width / height) < 0.05)
      inner.kids!.push({ k: "img", x: 0, y: 0, w: width, h: height, st: { path: o.image.path } });
    else {
      // apaisada en vídeo vertical: tarjeta centrada (sin recortar el título de la portada) sobre la misma foto desenfocada y oscurecida
      inner.kids!.push({ k: "img", x: 0, y: 0, w: width, h: height, st: { path: o.image.path, blur: 24 } });
      inner.kids!.push({ k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: "rgba(0,0,0,.45)" } });
      const cw = Math.round(width * 0.92),
        ch = Math.round(cw / ar);
      const cx = Math.round((width - cw) / 2),
        cy = Math.round((height - ch) / 2);
      inner.kids!.push({
        k: "rect",
        x: cx,
        y: cy,
        w: cw,
        h: ch,
        st: { fill: "#000000", rad: 18, sh: [{ dx: 0, dy: 18, b: 50, c: "rgba(0,0,0,.6)" }] }
      });
      inner.kids!.push({ k: "img", x: cx, y: cy, w: cw, h: ch, st: { path: o.image.path, rad: 18 } });
    }
  } else if (o.plan && typeof o.plan === "object") inner.kids!.push(o.plan as N);
  else return undefined;
  g.kids!.push(inner);
  // golpe: contracción breve con temblor (offsets relativos que vuelven a 0) y la cámara atraviesa la portada
  anim(inner, undefined, { scale: 0.95, duration: 0.12, ease: "power2.in" }, 0.45);
  [
    [14, 0.035],
    [-11, 0.035],
    [7, 0.035],
    [0, 0.04]
  ].reduce((t, [dx, d]) => {
    anim(inner, undefined, { x: dx!, duration: d!, ease: "none" }, r3(t));
    return t + d!;
  }, 0.47);
  anim(inner, undefined, { scale: 1.9, duration: 0.38, ease: "power3.in" }, 0.6);
  anim(g, undefined, { opacity: 0, duration: 0.22, ease: "power2.in" }, 0.72);
  const flash: N = { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: alpha(pal.a, "55") } };
  anim(flash, { opacity: 0 }, { opacity: 1, duration: 0.08, ease: "none" }, 0.45);
  anim(flash, undefined, { opacity: 0, duration: 0.25, ease: "power2.out" }, 0.53);
  g.kids!.push(flash);
  return g;
}

/**
 * Portada de apertura «disruptiva». El PRIMER fotograma ya trae contenido (no hay entrada desde vacío):
 *  fase 1 (0 s)   : la palabra/cifra principal enorme, con golpe de escala y destello de acento;
 *  fase 2 (0,45 s): la segunda palabra principal, si la hay;
 *  fase 3 (0,9 s) : el titular completo, palabra a palabra, debajo, con la principal resaltada.
 */
function coverGroup(o: {
  title: string;
  kicker?: string;
  width: number;
  height: number;
  pad: number;
  pal: Pal;
  intro: number;
  center: number;
  /** Grano sobre el fondo de la portada (por defecto sí). */
  grain?: boolean;
  /** Inicio de las fases (s): con apertura de miniatura, el titular arranca cuando la cámara la atraviesa. */
  t0?: number;
}): N {
  const { width, height, pal, intro } = o;
  const t0 = o.t0 ?? 0;
  const step = t0 ? 0.07 : 0.1; // con miniatura delante, el titular se forma algo más rápido (misma duración total de la portada)
  const ws = o.title.split(/\s+/).filter(Boolean);
  const keys = keyWords(o.title);
  // con miniatura delante (t0 > 0), esta portada está TAPADA por completo hasta que la miniatura se contrae (0,45 s): no se dibuja (rendimiento)
  const g: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    vis: [t0 ? 0.44 : 0, r3(intro + 0.05)],
    st: { layer: true },
    kids: []
  };
  g.kids!.push({
    k: "rect",
    x: 0,
    y: 0,
    w: width,
    h: height,
    st: { fill: grad(180, [0, mixHex(pal.bg0, pal.a, 0.12)], [1, mixHex(pal.bg1, pal.a, 0.26)]), opaque: true }
  });
  g.kids!.push(circ(width / 2, height * 0.3, width * 0.95, pal.a, 0.18));
  const grainC = o.grain === false ? undefined : grainNode(width, height, 0.55);
  if (grainC) g.kids!.push(grainC);
  // destello de acento en el primer instante: el golpe que para el scroll
  const flash: N = { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: alpha(pal.a, "44") } };
  anim(flash, { opacity: 1 }, { opacity: 0, duration: 0.3, ease: "power2.out" }, t0);
  g.kids!.push(flash);

  const avail = (width - 2 * o.pad) * 0.9; // el golpe de escala (1,12×) sigue cabiendo en el ancho
  const sizes = keys.map((kw, n) =>
    Math.max(56, Math.min(n === 0 ? 290 : 190, Math.floor(avail / (kw.text.length * 0.6))))
  );
  const rest = ws.some((_, k) => !keys.some((kw) => k >= kw.from && k <= kw.to));
  const fsz = ws.length <= 4 ? 112 : ws.length <= 7 ? 96 : ws.length <= 11 ? 80 : 64;
  const flowLines = Math.max(1, Math.ceil((o.title.length * fsz * 0.56) / (width - 2 * o.pad)));
  const keysH = sizes.reduce((a, f) => a + f * 1.05, 0);
  const blockH = keysH + (rest ? 50 + flowLines * fsz * 1.1 : 0);
  // el bloque entero va centrado en la zona alta/media del lienzo (la portada llena la pantalla)
  let y = Math.max(height * 0.14, height * 0.45 - blockH / 2);
  if (o.kicker) {
    g.kids!.push({
      k: "text",
      x: width / 2,
      y: r3(y - 70),
      w: 0,
      st: { text: o.kicker, fs: 40, fw: 800, ls: 0.14, color: pal.a, ha: "center" }
    });
  }
  keys.forEach((kw, n) => {
    const fs = sizes[n]!;
    const node: N = {
      k: "text",
      x: width / 2,
      y: r3(y),
      w: 0,
      st: {
        text: kw.text,
        fs,
        fw: 900,
        lh: 1,
        ls: -0.03,
        color: n === 0 ? pal.a : "#ffffff",
        ha: "center",
        tsh: n === 0 ? { dx: 0, dy: 8, b: 50, c: alpha(pal.a, "aa") } : { dx: 0, dy: 10, b: 36, c: "rgba(0,0,0,.6)" }
      }
    };
    // «glitch» de entrada: la palabra vibra unos fotogramas al golpear (offsets relativos en x, vuelven a 0)
    const glitch = (at: number) =>
      [
        [10, 0.04],
        [-8, 0.04],
        [5, 0.04],
        [0, 0.05]
      ].reduce((t, [dx, d]) => {
        anim(node, undefined, { x: dx!, duration: d!, ease: "none" }, r3(t));
        return t + d!;
      }, at);
    if (n === 0) {
      anim(node, { scale: 1.12 }, { scale: 1, duration: 0.3, ease: "back.out(1.7)" }, t0);
      glitch(t0 + 0.02);
    } else {
      anim(
        node,
        { opacity: 0, scale: 1.12 },
        { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(1.7)" },
        r3(t0 + 0.45)
      );
      glitch(t0 + 0.47);
    }
    g.kids!.push(node);
    y += fs * 1.05;
  });
  if (rest || !keys.length) {
    const flow: N = {
      k: "flow",
      x: o.pad,
      y: Math.round(keys.length ? y + 50 : height * 0.36),
      w: width - 2 * o.pad,
      st: {
        words: ws,
        fs: fsz,
        fw: 800,
        lh: 1.1,
        ls: -0.01,
        align: "center",
        color: "#ffffff",
        tw: width - 2 * o.pad,
        accentIdx: keys[0]?.from ?? 0,
        accent: pal.a,
        tsh: { dx: 0, dy: 6, b: 30, c: "rgba(0,0,0,.6)" }
      },
      kids: []
    };
    const tw = t0 + (keys.length ? 0.9 : 0.15);
    ws.forEach((_, k) => {
      const wn: N = { k: "flowword", st: { i: k } };
      anim(
        wn,
        { yPercent: 115, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: 0.5, ease: "power3.out" },
        r3(tw + k * step)
      );
      flow.kids!.push(wn);
    });
    g.kids!.push(flow);
  }
  anim(g, { opacity: 1, scale: 1 }, { opacity: 0, scale: 1.06, duration: 0.5, ease: "power2.in" }, intro - 0.5);
  return g;
}

/** Mezcla dos colores «#rrggbb» (t = 0 → a, t = 1 → b). */
function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${[0, 1, 2]
    .map((k) =>
      Math.round(x[k]! + (y[k]! - x[k]!) * t)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}

/** Grano de película: `cms-render` repite un mosaico de 256×256 y lo suma al lienzo (paso vectorizado, ≈ 1 ms por fotograma). */
function grainNode(width: number, height: number, opacity = 0.5): N | undefined {
  const file = grainFile();
  return file ? { k: "grain", x: 0, y: 0, w: width, h: height, st: { path: file, amount: opacity } } : undefined;
}

export function buildNativePlan(i: BuildProjectInput): NativeBuildOut {
  // tutorial de conceptos (tema libre): los números del texto son parámetros, no datos, y no hay lugar que localizar
  if (i.tutorial) i = { ...i, dataPoints: [], location: undefined, sourceText: undefined };
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const P = LAYOUT[i.template];
  const lang = (i.language ?? "es").slice(0, 2).toLowerCase();
  const L = LABELS[lang] ?? LABELS.es!;
  const cats = [
    "economy",
    "politics",
    "society",
    "local",
    "sports",
    "technology",
    "world",
    "culture",
    "science",
    "other"
  ];
  const cat = (i.category && cats.includes(i.category) ? i.category : "other") as keyof typeof L;
  if (i.dossier && width < height) return buildDossierNativePlan(i, { width, height, lang });
  const breaking = (i.urgency ?? 0) >= 0.8;
  const pal = pickPalette(i.direction?.palette, cat, breaking);
  const mood = pickMood(i.direction?.mood, cat, i.urgency ?? 0);
  const tr = pickTransition(i.direction?.transition, mood);
  const backdropName = pickBackdrop(i.direction?.background, mood);
  const duration = r3(i.audioDurationSec + 1);
  const root: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  const K = root.kids!;
  const viral = { hook: true, punch: true, sfx: true, cta: true, ...(i.viral ?? {}) };
  const bgGroup: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    kids: backdrop(backdropName, pal, width, height, duration)
  };
  K.push(bgGroup);

  // fotos con movimiento
  const imgs = (i.images ?? []).slice(0, 3);
  const slot = imgs.length ? duration / imgs.length : duration;
  // Rendimiento: con fotos a pantalla completa (opacas, y cada una se solapa con la siguiente) el fondo animado nunca se ve; solo se dibuja en el
  // primer instante, mientras entra la primera foto. Ahorra ≈ 15 % por fotograma (el fondo era el segundo nodo más caro tras la foto).
  if (imgs.length) bgGroup.vis = [0, 0.1];
  imgs.forEach((im, n) => {
    const start = r3(n * slot),
      dur = r3(n === imgs.length - 1 ? duration - start : slot + 0.6),
      dir = n % 2 === 0 ? 1 : -1;
    const ph: N = {
      k: "group",
      x: 0,
      y: 0,
      w: width,
      h: height,
      vis: [start, r3(start + dur)],
      st: { clip: true },
      kids: []
    };
    // «cristal esmerilado» a pantalla completa: foto con un desenfoque sutil (una sola vez al cargar) bajo un sombreado algo más oscuro
    // Con mapa de profundidad (parallax): la foto se mueve por capas y se ilumina con una luz que se desplaza (nodo «par», en CPU); el
    // zoom es más suave porque el movimiento lo pone el propio parallax. Sin mapa: el movimiento de siempre.
    const pic: N = im.depthPath
      ? {
          k: "par",
          x: 0,
          y: 0,
          w: width,
          h: height,
          st: {
            path: im.path,
            depth: im.depthPath,
            amp: Math.round(width * 0.026),
            cam: dir > 0 ? [-1, -0.4, 1, 0.4] : [1, -0.4, -1, 0.4],
            light: dir > 0 ? [-0.7, -0.6, 0.7, -0.2] : [0.7, -0.6, -0.7, -0.2],
            lit: 0.5,
            fog: 0.25
          }
        }
      : { k: "img", x: 0, y: 0, w: width, h: height, st: { path: im.path, blur: 6 } };
    anim(ph, { opacity: 0 }, { opacity: 1, duration: n === 0 ? 0.01 : 0.6, ease: "none" }, start);
    if (im.depthPath) {
      anim(pic, { val: 0 }, { val: 1, duration: dur, ease: "none" }, start);
      anim(pic, { scale: 1.06 }, { scale: 1.14, duration: dur, ease: "none" }, start);
    } else
      anim(
        pic,
        { scale: 1.02, x: -20 * dir, y: 0 },
        { scale: 1.16, x: 28 * dir, y: -18, duration: dur, ease: "none" },
        start
      );
    ph.kids!.push(pic);
    K.push(ph);
  });
  // Contraste (accesibilidad): sobre una foto, la banda central —donde van iconos, cifras y lugares— necesita ≥ 3:1 frente a cualquier fondo,
  // y los subtítulos ≥ 4,5:1. Velo vertical más denso en el centro + «escenario» elíptico oscuro bajo los iconos (coste: 1 nodo estático).
  K.push({
    k: "darken",
    x: 0,
    y: 0,
    w: width,
    h: height,
    st: {
      stops: imgs.length
        ? [
            [0, 0.5],
            [0.3, 0.3],
            [0.56, 0.3],
            [1, 0.72]
          ]
        : [
            [0, 0.4],
            [0.34, 0.05],
            [0.52, 0.05],
            [1, 0.6]
          ]
    }
  });
  if (imgs.length)
    K.push({
      k: "radial",
      x: -width * 0.15,
      y: height * 0.2,
      w: width * 1.3,
      h: height * 0.42,
      st: {
        fill: {
          rad: {
            s: [
              [0, "rgba(4,8,18,0.36)"],
              [0.75, "rgba(4,8,18,0.2)"],
              [1, "rgba(4,8,18,0)"]
            ]
          }
        }
      }
    });

  // subtítulos
  const { chunks, timeline } = alignCaptions(
    i.script,
    i.cues ?? [],
    i.audioDurationSec,
    i.template === "news-vertical" ? 70 : 110
  );
  const spoken = (pts: { value: number }[]) =>
    timeline.find(
      pts.flatMap((p) => [
        new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(p.value),
        String(p.value).replace(".", ","),
        String(p.value)
      ])
    );

  // escenas
  const given = (i.scenes ?? []).map(normalizeScene).filter((x): x is SceneBase => !!x);
  const scenesInferred = given.length < 2;
  let specs: SceneBase[] = (
    scenesInferred
      ? inferScenes(i.script, { language: lang, category: cat, location: i.location })
          .map((x) => normalizeScene(x))
          .filter((x): x is SceneBase => !!x)
      : given
  ).slice(0, 8);
  // conceptos de bolsa explicados (elegidos a mano o nombrados en el guion; solo en economía o en un tutorial, para no confundir «soporte» o «resistencia» de otras noticias)
  let conceptList =
    i.concepts?.length || i.tutorial || cat === "economy" ? selectConcepts(`${i.script} ${i.title}`, i.concepts) : [];
  // noticia de economía sin conceptos técnicos: «el euríbor sube», «el Ibex cae» → ilustración de tendencia (la dirección la marca el verbo)
  if (!conceptList.length && cat === "economy" && !i.tutorial && !i.market) conceptList = detectMacroMoves(i.script, 2);
  // la escena entra cuando la voz EMPIEZA a explicar el concepto: ancla = primeras palabras de esa frase («El MACD resta…»), no la primera mención (el gancho
  // los nombra a todos de pasada); además se calculan los tiempos de aparición de cada elemento según la narración de su bloque
  const sentences = splitSentences(i.script);
  // el orden de las escenas es el de las EXPLICACIONES (no el de las menciones del gancho)
  conceptList.sort((a, b) => {
    const x = conceptSentence(sentences, a.label),
      y = conceptSentence(sentences, b.label);
    return (x < 0 ? 1e9 : x) - (y < 0 ? 1e9 : y);
  });
  const cIdx = conceptList.map((cpt) => conceptSentence(sentences, cpt.label));
  // PLAN DE CLASE del guionista (papel de cada frase): manda sobre la detección por palabras mientras el guion no se haya editado a mano
  const lessonSpecs: SceneBase[] | undefined = lessonMatchesScript(i.lesson, i.script)
    ? i
        .lesson!.parts.filter((p) => p.kind === "block")
        .flatMap((p) => {
          const c = lessonConcept(p);
          if (!c) return [];
          return [
            {
              layout: "concept",
              icons: [],
              concept: {
                ...c,
                beats: lessonBeats(p.sentences) ?? conceptBeats(p.sentences.map((x) => x.text)),
                real: i.realExample
              },
              anchor: sentenceAnchor(p.sentences[0]!.text),
              _blk: p.sentences
            } as SceneBase & { _blk?: { role: string; text: string }[] }
          ];
        })
    : undefined;
  // GUION VISUAL: el instante real en que la voz empieza cada frase del bloque (cursor en orden: el gancho que los nombra a todos no cuenta)
  let vCursor = 0;
  const withSteps = (sc: SceneBase, blk: { role?: string; text: string }[]): SceneBase => {
    if (!sc.concept || !blk.length || !(i.cues?.length ?? 0)) return sc;
    const times: number[] = [];
    for (const s of blk) {
      const hit = timeline.startOf(s.text, vCursor);
      if (!hit) return sc; // sin alinear (guion editado, cues de frase…): se queda con las fracciones de siempre
      times.push(hit.t);
      vCursor = hit.pos + 1;
    }
    return { ...sc, concept: { ...sc.concept, steps: conceptSteps(sc.concept.kind, blk, times) } };
  };
  const conceptSpecs: SceneBase[] = lessonSpecs?.length
    ? lessonSpecs.map((sc) => {
        const { _blk, ...rest } = sc as SceneBase & { _blk?: { role: string; text: string }[] };
        return withSteps(rest, _blk ?? []);
      })
    : conceptList.map((cpt, k) => {
        const from = cIdx[k]!;
        const next = cIdx.slice(k + 1).find((x) => x > from);
        const block = from >= 0 ? sentences.slice(from, next ?? sentences.length) : [];
        return withSteps(
          {
            layout: "concept",
            icons: [],
            concept: { ...cpt, beats: conceptBeats(block), real: i.realExample },
            anchor: from >= 0 ? sentenceAnchor(sentences[from]!) : cpt.label
          },
          block.map((text) => ({ text }))
        );
      });
  // en un tutorial el gráfico del concepto se queda en pantalla mientras se explica (hasta que entra el siguiente): sin iconos de relleno entre medias
  if (i.tutorial && conceptSpecs.length) specs = conceptSpecs;
  else if (conceptSpecs.length) specs = [...specs.slice(0, 1), ...conceptSpecs, ...specs.slice(1)].slice(0, 8);
  // el resumen de la jornada va aparte: se suma a la escena de resultados (el repaso detrás de la vista general)
  if (i.recap) specs = withScene(specs, { layout: "recap", icons: [], recap: i.recap });
  if (i.preview) specs = withScene(specs, { layout: "preview", icons: [], preview: i.preview });
  if (i.market) specs = withChart(specs, i.market);
  else if (i.score) specs = withScene(specs, { layout: "score", icons: [], score: i.score });
  else if (i.indicator) specs = withScene(specs, { layout: "indic", icons: [], indicator: i.indicator });
  else if (i.quake) specs = withScene(specs, { layout: "quake", icons: [], quake: i.quake });
  else if (i.map) specs = withScene(specs, { layout: "map", icons: [], map: i.map });
  else if (i.local) specs = withScene(specs, { layout: "local", icons: [], local: i.local });
  else if (i.person) specs = withScene(specs, { layout: "person", icons: [], person: i.person });
  else if (i.rank) specs = withScene(specs, { layout: "rank", icons: [], rank: i.rank });
  else if (i.table) specs = withScene(specs, { layout: "table", icons: [], table: i.table });
  else if (i.venue) specs = withScene(specs, { layout: "venue", icons: [], venue: i.venue });
  else if (i.crests) specs = withScene(specs, { layout: "crests", icons: [], crests: i.crests });
  else if (i.moves) specs = withScene(specs, { layout: "moves", icons: [], moves: i.moves });
  else if (i.round) specs = withScene(specs, { layout: "round", icons: [], round: i.round });
  else if (i.fact) specs = withScene(specs, { layout: "fact", icons: [], fact: i.fact });
  else if (!i.tutorial && !conceptSpecs.length) {
    // ventana de editor: 1) código de la documentación oficial (llms.txt, con atribución), 2) código que trae la propia noticia entre vallas,
    // 3) solo en tecnología, un ejemplo del catálogo cerrado rotulado como ilustrativo (ver code.ts). Nunca lo escribe un modelo.
    const lit = i.code ?? codeFromArticle(i.sourceText ?? ""); // código literal de una fuente: manda sobre cualquier ilustración
    const nrm = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const fl = !lit && i.flows !== false ? detectFlow(i.script, cat) : undefined;
    let eg = !lit && cat === "technology" ? detectCode(i.script) : undefined;
    // el ejemplo de servidor (TypeScript/Fastify) y el esquema de la petición hablan de lo mismo: si hay esquema, no se repite en código
    if (fl && eg?.file === "server.ts") eg = undefined;
    // entre el ejemplo de código y el esquema, el de la mención más temprana en el guion (nunca los dos: una sola escena de este tipo)
    const first = (tr: string) => {
      const k = nrm(i.script).indexOf(tr);
      return k < 0 ? Infinity : k;
    };
    const anchorOf = (tr: string) => {
      const at = sentences.find((s) => nrm(s).includes(tr));
      return at ? sentenceAnchor(at) : undefined;
    };
    const items: SceneBase[] = [];
    if (lit) items.push({ layout: "code", icons: [], code: lit, anchor: anchorOf(lit.trigger) });
    else {
      const mkFlow = fl && ({ layout: "flow", icons: [], flow: fl, anchor: anchorOf(fl.trigger) } as SceneBase);
      const mkCode = eg && ({ layout: "code", icons: [], code: eg, anchor: anchorOf(eg.trigger) } as SceneBase);
      // la mención más temprana va primero (en un empate, el esquema: «microfrontends» enseña más como esquema que como código de Angular)
      const flowFirst = !!fl && (!eg || first(fl.trigger) <= first(eg.trigger));
      items.push(...((flowFirst ? [mkFlow, mkCode] : [mkCode, mkFlow]).filter(Boolean) as SceneBase[]));
      // dos escenas de concepto solo en un vídeo largo y si hablan en frases distintas (si no, una sola)
      if (items.length === 2 && (i.audioDurationSec < 22 || items[0]!.anchor === items[1]!.anchor)) items.length = 1;
    }
    for (const it of items) specs = withScene(specs, it);
  }
  const planned = planScenes(specs, timeline, i.audioDurationSec, duration);
  // apertura épica: la miniatura va delante del titular (solo vertical y con portada de titular)
  const opLead = viral.hook && i.title.trim() && i.opener && width < height ? OPENER_LEAD : 0;
  const firstAt = r3(2.4 + opLead * 0.6);
  // la primera escena no se anima detrás de la portada del titular: entra justo cuando esta se despeja
  if (viral.hook && i.title.trim() && planned.length && planned[0]!.start < firstAt) {
    const shifted = planned.map((sc) => ({ ...sc }));
    shifted[0]!.start = firstAt;
    for (let k = 1; k < shifted.length; k++)
      shifted[k]!.start = r3(Math.max(shifted[k]!.start, shifted[k - 1]!.start + 1.8));
    if (shifted.every((sc) => sc.start <= duration - 1.4)) {
      shifted.forEach((sc, k) => {
        sc.end = r3(k < shifted.length - 1 ? shifted[k + 1]!.start + (sc.layout === "concept" ? 0.9 : 0.25) : duration);
      });
      planned.splice(0, planned.length, ...shifted);
    }
  }
  // portada inicial: los primeros segundos son el titular a gran tamaño, sin subtítulos ni datos encima.
  // Respeta el ajuste `viral.hook` (desactivado = sin portada, subtítulos y datos desde el segundo 0)
  const INTRO = viral.hook && i.title.trim() ? r3(3.0 + opLead * 0.6) : 0;
  // DIRECTOR DE ESCENAS (ver director.ts): una sola escena activa en la zona ESCENA, un porcentaje = una escena, varios = comparativa,
  // y el cierre siempre es resumen → comparación → llamada a la acción. Nada se superpone: todo lo que se ve de datos es una escena.
  const ctaTxt = CTA[lang] ?? CTA.es!;
  const directed = directScenes({
    planned,
    chunks,
    dataPoints: (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value)),
    duration,
    introEnd: INTRO,
    cta: !!viral.cta,
    lang,
    sourceText: i.sourceText,
    // la previa ya muestra TODOS los porcentajes del guion en su escena: no se duplican en escenas de cifras sueltas que la taparían
    figures: !i.tutorial && !planned.some((x) => x.layout === "preview"),
    text: {
      summary: (CLOSING[lang] ?? CLOSING.es!).summary,
      datum: (CLOSING[lang] ?? CLOSING.es!).datum,
      question: literalIn(i.script, viral.ask) ?? ctaTxt.q[cat as string] ?? ctaTxt.q.other!,
      save: literalIn(i.script, viral.next)
        ? `${NEXT_LABEL[lang] ?? NEXT_LABEL.es}: ${viral.next!.trim()}`
        : ctaTxt.save
    }
  });
  // esquemas y ejemplos de código que ya lleva el vídeo: un tramo nuevo no los repite y, en total, como mucho 3 escenas de este tipo
  const usedVis = new Set(
    directed.scenes.flatMap((s) => (s.flow ? [`f:${s.flow.id}`] : s.code ? [`c:${s.code.file}`] : []))
  );
  planned.splice(
    0,
    planned.length,
    ...densifyScenes(directed.scenes, sentences, timeline, (sentence, span) => {
      // una frase larga que nombra algo del catálogo de tecnología recibe su esquema o su ejemplo en lugar de otro icono (≥ 4,5 s para que se entienda)
      if (!i.tutorial && span >= 4.5 && usedVis.size < 3) {
        const f = i.flows !== false ? detectFlow(sentence, cat) : undefined;
        if (f && !usedVis.has(`f:${f.id}`)) {
          usedVis.add(`f:${f.id}`);
          return { layout: "flow", icons: [], flow: f };
        }
        const e = cat === "technology" ? detectCode(sentence) : undefined;
        const sameTopic = [...usedVis].some((u) => u.startsWith("f:")) && e?.file === "server.ts";
        if (e && !sameTopic && !usedVis.has(`c:${e.file}`)) {
          usedVis.add(`c:${e.file}`);
          return { layout: "code", icons: [], code: e };
        }
      }
      const g = inferScenes(sentence, { language: lang, category: cat, location: i.location })
        .map((x) => normalizeScene(x))
        .find((x): x is SceneBase => !!x);
      return g as Omit<PlannedScene, "start" | "end"> | undefined;
    })
  );
  // previa y resumen: la tarjeta se queda mientras la voz comenta cada partido (hasta el cierre), en lugar de durar una sola frase
  for (const hold of ["recap", "preview"] as const) {
    const k = planned.findIndex((x) => x.layout === hold);
    if (k < 0) continue;
    let j = planned.findIndex((x, n) => n > k && ["cta", "summary", "databars"].includes(x.layout));
    if (j < 0) j = planned.length;
    if (j - k - 1 < 1) continue;
    const end = planned[j] ? r3(planned[j]!.start + 0.25) : duration;
    planned.splice(k + 1, j - k - 1);
    planned[k]!.end = end;
  }
  // escenas de solo icono (≥ 4 s) cuya frase nombra algo del catálogo de tecnología: se sustituyen por su esquema (o ejemplo de código); tope de 4 por vídeo
  // (si el vídeo ya lleva código literal de la documentación o de la noticia, no se le añaden ilustraciones: manda lo literal)
  if (!i.tutorial && !i.code && !codeFromArticle(i.sourceText ?? "")) {
    const ICONS = new Set(["hero", "duo", "crowd", "orbit", "travel", "place", "rise", "fall"]);
    const visCount = () => planned.filter((s) => s.layout === "flow" || s.layout === "code").length;
    const used = new Set(planned.flatMap((s) => (s.flow ? [`f:${s.flow.id}`] : s.code ? [`c:${s.code.file}`] : [])));
    let from = 0;
    const sentStarts: { t: number; text: string }[] = [];
    for (const text of sentences.flatMap(clauses)) {
      const h = timeline.startOf(text, from);
      if (!h) continue;
      from = h.pos + 1;
      sentStarts.push({ t: h.t, text });
    }
    // el primer y el último tramo (portada y cierre) no se tocan
    for (let k = 1; k < planned.length - 1 && visCount() < 4; k++) {
      const s = planned[k]!;
      if (!ICONS.has(s.layout) || s.end - s.start < 4) continue;
      const here = sentStarts.filter((m) => m.t >= s.start - 0.3 && m.t < s.end - 1);
      for (const m of here) {
        const f = i.flows !== false ? detectFlow(m.text, cat) : undefined;
        if (f && !used.has(`f:${f.id}`)) {
          used.add(`f:${f.id}`);
          planned[k] = { ...s, layout: "flow", icons: [], flow: f };
          break;
        }
        const e = cat === "technology" ? detectCode(m.text) : undefined;
        const same = [...used].some((u) => u.startsWith("f:")) && e?.file === "server.ts";
        if (e && !same && !used.has(`c:${e.file}`)) {
          used.add(`c:${e.file}`);
          planned[k] = { ...s, layout: "code", icons: [], code: e };
          break;
        }
      }
    }
  }
  // varios bloques de código literales en la fuente: el primero ya tiene su escena; los demás sustituyen, en orden, a escenas de solo icono
  // (≥ 3 s, nunca la portada ni el cierre) posteriores a la anterior ventana de código. Sigue siendo texto LITERAL de la fuente.
  if (!i.tutorial && !i.code) {
    const extra = codesFromArticle(i.sourceText ?? "").slice(1);
    const ICONS = new Set(["hero", "duo", "crowd", "orbit", "travel", "place", "rise", "fall"]);
    let after = planned.findIndex((s) => s.layout === "code");
    for (const cs of extra) {
      if (after < 0) break;
      // deja al menos una escena entre dos ventanas: la anterior necesita tiempo para escribirse (la absorbe si le falta)
      let k = after + 2;
      // la ventana anterior necesita escribirse entera: la siguiente no empieza antes de que termine (≈ 34 caracteres/s)
      const prev = planned[after]!.code!;
      const prevChars = prev.lines.reduce((a, ln) => a + ln.reduce((b, t) => b + t.t.length, 0), 0);
      const readyAt = planned[after]!.start + Math.min(10, 1.6 + prevChars / 34 + prev.lines.length * 0.12);
      while (k < planned.length - 1 && planned[k]!.start < readyAt) k++;
      while (k < planned.length - 1 && !(ICONS.has(planned[k]!.layout) && planned[k]!.end - planned[k]!.start >= 3))
        k++;
      if (k >= planned.length - 1) {
        // sin hueco detrás: la más temprana escena de icono ANTES de la primera ventana, con una escena de separación
        const first = planned.findIndex((s) => s.layout === "code");
        const b = planned.findIndex((s, n) => n >= 1 && n <= first - 2 && ICONS.has(s.layout) && s.end - s.start >= 3);
        if (b < 0) break;
        planned[b] = { ...planned[b]!, layout: "code", icons: [], code: cs };
        continue;
      }
      planned[k] = { ...planned[k]!, layout: "code", icons: [], code: cs };
      after = k;
    }
  }
  // la ventana de código necesita tiempo para escribirse (≈ 34 caracteres/s + 1,4 s de entrada y lectura): si su escena es más corta,
  // absorbe las siguientes (nunca el cierre) en vez de escribir a toda prisa
  {
    const CLOSING_LAYOUTS = new Set(["cta", "summary", "databars", "compare", "code", "flow"]);
    for (let ci = 0; ci < planned.length; ci++) {
      const cs = planned[ci]!.layout === "code" ? planned[ci]!.code : undefined;
      const fs_ = planned[ci]!.layout === "flow" ? planned[ci]!.flow : undefined;
      if (!cs && !fs_) continue;
      const chars = (cs?.lines ?? []).reduce((a, ln) => a + ln.reduce((b, t) => b + t.t.length, 0), 0);
      const need = fs_
        ? fs_.shape === "chain" || fs_.shape === "cycle"
          ? fs_.nodes.length > 3
            ? 7.5
            : 6.5
          : 5.5
        : Math.min(10, 1.6 + chars / 34 + cs!.lines.length * 0.12 + (cs!.output?.length ? 1.2 : 0));
      while (
        planned[ci]!.end - planned[ci]!.start < need &&
        ci + 1 < planned.length &&
        !CLOSING_LAYOUTS.has(planned[ci + 1]!.layout)
      ) {
        // toma solo lo que le falta: si a la siguiente le quedan ≥ 2,5 s, se recorta (antes se la tragaba entera y un esquema de 4 s acababa
        // durando 14 s sobre frases que ya hablaban de otra cosa)
        const nx = planned[ci + 1]!,
          want = r3(planned[ci]!.start + need);
        if (nx.end - want >= 2.5) {
          planned[ci]!.end = want;
          planned[ci + 1] = { ...nx, start: want };
          break;
        }
        planned[ci]!.end = nx.end;
        planned.splice(ci + 1, 1);
      }
    }
  }
  const sfx: { t: number; k: "whoosh" | "pop" | "hit" }[] = [];
  if (viral.punch) {
    // «zoom punch»: un pequeño golpe de cámara en cada cambio de escena y, si pasan > 3,2 s, uno extra cada ~2,6 s
    const marks: number[] = planned.map((s) => s.start);
    for (let k = 0; k < marks.length; k++) {
      const next = marks[k + 1] ?? duration;
      for (let x = marks[k]! + 2.6; x < next - 1.0; x += 2.6) marks.push(r3(x));
    }
    marks.sort((a, b) => a - b);
    for (const m of marks) {
      anim(bgGroup, undefined, { scale: 1.035, duration: 0.3, ease: "power2.out" }, r3(m));
      anim(bgGroup, undefined, { scale: 1, duration: 0.55, ease: "power2.inOut" }, r3(m + 0.3));
    }
  }
  planned.forEach((s, n) => {
    if (n > 0) sfx.push({ t: r3(Math.max(0, s.start - 0.05)), k: "whoosh" });
  });
  // el camarógrafo decide plano, ángulo y movimiento de cada escena (ver camera.ts); `camera:false` lo desactiva
  // clips de vídeo: sustituyen a los iconos de las escenas de solo icono (ver assignClips); así se cubre más tiempo con menos iconos
  if (!i.tutorial && height > width) {
    // un clip con `terms` (concepto del catálogo cerrado) se ancla al instante en que la voz lo dice; sin coincidencia, no se fuerza en ninguna escena
    const norm = (t: string) =>
      ` ${t
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zñ0-9]+/g, " ")
        .replace(/\b([a-zñ0-9]{3,}?)(es|s)\b/g, "$1")} `;
    const resolved = (i.clips ?? (i.clip ? [i.clip] : [])).flatMap((c) => {
      const terms = (c as { terms?: string[] }).terms;
      if (!terms?.length) return [c];
      const ats = chunks.filter((k) => terms.some((t) => norm(k.text).includes(norm(t)))).map((k) => k.start + 0.05);
      return ats.length ? [{ ...c, ats }] : [];
    });
    assignClips(planned, resolved, duration);
  }
  const shots = i.camera === false ? undefined : planCamera(planned);
  const clipLayer = planned.some((x) => x.clip || x.overlays?.length)
    ? { rect: CLIP_RECT(width, height), nodes: [] as N[] }
    : undefined;
  // en una clase (tutorial) no hay transiciones especiales: solo fundidos lentos entre conceptos
  const fxs = shots && i.transitions !== false && !i.tutorial ? planTransitions(planned, shots) : undefined;
  const stage: N = {
    k: "group",
    x: P.stage.left,
    y: P.stage.top,
    w: P.stage.width,
    h: P.stage.height,
    ox: P.squeeze.origin.startsWith("100") ? 1 : P.squeeze.origin.startsWith("0") ? 0 : 0.5,
    oy: P.squeeze.origin.endsWith("0%") ? 0 : P.squeeze.origin.endsWith("100%") ? 1 : 0.5,
    st: { clip: true },
    kids: scenesToNodes(
      planned,
      { w: P.stage.width, h: P.stage.height },
      pal,
      mood,
      tr,
      lang,
      P.caption,
      shots,
      fxs,
      clipLayer
    )
  };

  // gráfico de barras de datos: solo ocupa SU hueco del cierre (la comparación con 3 o más cifras); ninguna otra escena convive con él
  const points = (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value));
  let chartMode: "bars" | "stat" | null = null;
  let chartN: N | undefined;
  const barsSlot = directed.closing.databars;
  if (points.length && barsSlot) {
    // la tarjeta se centra en la zona ESCENA (nunca invade la SUBESCENA de los subtítulos)
    const c = chartNode(
      points,
      L,
      lang,
      i.sourceLabel ?? "",
      P,
      pal,
      barsSlot[0],
      r3(barsSlot[1] - barsSlot[0]),
      height > width ? height : 0,
      {
        top: P.stage.top,
        height: P.stage.height
      }
    );
    chartN = c.node;
    chartMode = c.mode;
    sfx.push({ t: barsSlot[0], k: "pop" });
  }
  K.push(stage);
  if (clipLayer) K.push(...clipLayer.nodes);
  // grano fino sobre el fondo y las escenas (los subtítulos, la etiqueta y el narrador van después, nítidos)
  const grain = i.grain === false ? undefined : grainNode(width, height);
  if (grain) K.push(grain);

  // marca de categoría, lugar, título
  const badgeText = breaking ? L.breaking! : L[cat]!;
  // imagen propia superpuesta: en las esquinas ocupa el hueco de la insignia (arriba izq.) o de la ubicación (arriba der.), que se desplazan
  const ov =
    i.overlay && i.overlay.width > 0 && i.overlay.height > 0
      ? (() => {
          const o = i.overlay!,
            corner = o.position !== "center";
          const maxW = (corner ? { s: 150, m: 230, l: 330 } : { s: 360, m: 560, l: 760 })[o.size],
            maxH = corner ? 112 : 760;
          const sc = Math.min(maxW / o.width, maxH / o.height),
            w = R(o.width * sc),
            h = R(o.height * sc);
          const x = o.position === "tl" ? P.pad : o.position === "tr" ? width - P.pad - w : R((width - w) / 2);
          const y = corner ? P.pad : R(P.stage.top + (P.stage.height - h) / 2);
          return {
            node: { k: "img", x, y, w, h, st: { path: o.path } } as N,
            w,
            opacity: o.opacity ?? (corner ? 1 : 0.4),
            shiftBadge: o.position === "tl" ? w + 20 : 0,
            shiftLoc: o.position === "tr" ? w + 20 : 0
          };
        })()
      : undefined;
  const badgeColor = breaking ? pal.bad : pal.a;
  const bPy = 12,
    bPx = 26,
    lead = breaking ? 26 : 0;
  const badge: N = {
    k: "label",
    x: P.pad + (ov?.shiftBadge ?? 0),
    y: P.pad,
    w: 0,
    st: {
      text: badgeText,
      fs: P.badge,
      fw: 800,
      ls: 0.08,
      color: breaking ? "#ffffff" : "#04110d",
      py: bPy,
      px: bPx,
      rad: 6,
      fill: badgeColor,
      lead
    }
  };
  anim(badge, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, 0);
  K.push(badge);
  if (breaking) {
    const bh = P.badge * 1.21 + 2 * bPy;
    const dot: N = {
      k: "rect",
      x: P.pad + (ov?.shiftBadge ?? 0) + bPx,
      y: P.pad + bh / 2 - 7,
      w: 14,
      h: 14,
      st: { fill: "#ffffff", radp: 50 }
    };
    anim(dot, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0);
    anim(
      dot,
      { opacity: 1 },
      { opacity: 0.2, duration: 0.45, ease: "none", yoyo: true, repeat: Math.max(1, Math.floor(duration / 0.45) - 1) },
      0.4
    );
    K.push(dot);
  }
  // SUBTOP (derecha): el narrador del canal, un «?» en pixel-art con ojitos que parpadean y una boca que habla todo el vídeo.
  // Comparte fila con la etiqueta de categoría (izquierda); la ubicación ya no se muestra.
  {
    const cell = 6;
    const grid = [
      "..XXXXX..",
      ".XXXXXXX.",
      "XXXXXXXXX",
      "XXEEXEEXX",
      "XXEEXEEXX",
      "XXXXXXXXX",
      "XXXMMMXXX",
      "......XXX",
      ".....XXX.",
      "....XXX..",
      "....XXX..",
      ".........",
      "....XXX..",
      "....XXX.."
    ];
    const gw = grid[0]!.length * cell,
      gh = grid.length * cell;
    const body: string[] = [];
    const eyes: N[] = [];
    let mouthRow = -1,
      mouthFrom = 99,
      mouthTo = -1;
    grid.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === ".") return;
        if (ch === "M") {
          mouthRow = y;
          mouthFrom = Math.min(mouthFrom, x);
          mouthTo = Math.max(mouthTo, x);
        }
        body.push(`<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="#ffffff"/>`);
      })
    );
    const mascotSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${gw} ${gh}" shape-rendering="crispEdges">${body.join("")}</svg>`;
    // ojos: dos bloques 2×2 oscuros que parpadean (se aplastan un instante) cada ~3,2 s
    for (const ex of [2, 5]) {
      const eye: N = {
        k: "rect",
        x: ex * cell,
        y: 3 * cell,
        w: 2 * cell,
        h: 2 * cell,
        ox: 0.5,
        oy: 0.5,
        st: { fill: "#0b1220" }
      };
      for (let t = 2.4; t < duration - 0.5; t += 3.2) {
        anim(eye, undefined, { scaleY: 0.12, duration: 0.07, ease: "none" }, r3(t));
        anim(eye, undefined, { scaleY: 1, duration: 0.09, ease: "none" }, r3(t + 0.07));
      }
      eyes.push(eye);
    }
    // boca (oscura sobre la cara blanca): se abre y se cierra mientras habla
    const mouth: N = {
      k: "rect",
      x: mouthFrom * cell,
      y: mouthRow * cell,
      w: (mouthTo - mouthFrom + 1) * cell,
      h: cell,
      ox: 0.5,
      oy: 0,
      st: { fill: "#0b1220" }
    };
    anim(
      mouth,
      { scaleY: 0.35 },
      {
        scaleY: 1,
        duration: 0.16,
        ease: "none",
        yoyo: true,
        repeat: Math.max(1, Math.floor((duration - 0.4) / 0.16) - 1)
      },
      0.4
    );
    // misma fila que la etiqueta (alto ≈ fs·1,21 + 2·12 de relleno); el borde derecho va a la misma sangría que el resto de márgenes
    const rowH = R(P.badge * 1.21) + 24;
    const mascot: N = {
      k: "group",
      x: width - P.pad - (ov?.shiftLoc ?? 0) - gw,
      y: P.pad + Math.round((rowH - gh) / 2),
      w: gw,
      h: gh,
      kids: [{ k: "svg", x: 0, y: 0, w: gw, h: gh, st: { svg: mascotSvg } }, ...eyes, mouth]
    };
    anim(mascot, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out" }, 0);
    // el flotado es un OFFSET relativo (pr.y se suma a la base, no la sustituye)
    anim(
      mascot,
      { y: 0 },
      { y: 3, duration: 1.8, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor(duration / 1.8) - 1) },
      1.1
    );
    K.push(mascot);
  }
  // El titular vive en la PORTADA (los 3 primeros segundos). Después no hay zona de titular: tras la portada el lienzo solo tiene
  // barra de progreso, SUBTOP, ESCENA, SUBESCENA y pie. Sin portada (`viral.hook` desactivado) el titular se queda arriba como siempre.
  if (!INTRO) {
    const titleSize = i.title.length > 80 ? R(P.title * 0.8) : i.title.length > 55 ? R(P.title * 0.9) : P.title;
    const title: N = {
      k: "text",
      x: P.pad,
      y: P.titleTop,
      w: width - 2 * P.pad,
      st: {
        text: i.title,
        fs: titleSize,
        fw: 800,
        lh: 1.12,
        color: pal.ink,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.7)" }
      }
    };
    anim(title, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
    K.push(title);
  }
  if (chartN) K.push(chartN);
  if (ov) {
    anim(ov.node, { opacity: 0 }, { opacity: ov.opacity, duration: 0.5, ease: "power2.out" }, 0.2);
    K.push(ov.node);
  }
  if (i.sticker) {
    // sticker animado: entra con rebote, se mece y sale; ventana de ~3,4 s hacia la mitad del vídeo
    const sh = 280,
      sw = Math.round((i.sticker.width / Math.max(1, i.sticker.height)) * sh);
    const tA = r3(Math.max(2.5, Math.min(duration - 4, duration * 0.45)));
    const st: N = {
      k: "gif",
      x: width - P.pad - sw,
      y: 440,
      w: sw,
      h: sh,
      vis: [tA, r3(tA + 3.4)],
      st: { path: i.sticker.path }
    };
    anim(
      st,
      { scale: 0.2, rotation: -14, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: 0.45, ease: "back.out(2.2)" },
      tA
    );
    anim(st, undefined, { rotation: 4, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 4 }, r3(tA + 0.5));
    anim(st, undefined, { scale: 0.8, opacity: 0, duration: 0.3, ease: "power2.in" }, r3(tA + 3.1));
    K.push(st);
    sfx.push({ t: tA, k: "pop" });
  }

  // subtítulos por trozos (durante la portada del titular no se muestran: él ya es el texto inicial)
  chunks.forEach((ch) => {
    // durante la portada no hay subtítulos; si un trozo empieza en ella y sigue después, se muestra desde que se despeja
    const from = INTRO ? Math.max(ch.start, INTRO - 0.1) : ch.start;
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
        tsh: { dx: 0, dy: 3, b: 14, c: "rgba(0,0,0,.85)" },
        words: ch.words.map((w) => ({ t: w.text, s: r3(w.start), e: r3(w.end) }))
      }
    };
    anim(cap, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, from);
    K.push(cap);
  });
  // portada de apertura «disruptiva»: palabra/cifra principal enorme desde el primer fotograma y el titular por fases debajo
  // (ver coverGroup); al despejarse deja la primera escena centrada, sin solapamientos ni subtítulos encima
  if (INTRO) {
    K.push(
      coverGroup({
        title: i.title,
        width,
        height,
        pad: P.pad,
        pal,
        intro: INTRO,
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
  // (la llamada a la acción es la última ESCENA del cierre; ver director.ts)

  // marca de propiedad: el logotipo en pequeño, abajo a la derecha y por encima del pie
  if (i.watermark) {
    const wmW = R(width * 0.17);
    const wmH = R((wmW * i.watermark.height) / i.watermark.width);
    const wm: N = {
      k: "img",
      x: width - P.pad - wmW,
      y: height - P.footerBottom - wmH - R(P.footer * 2.2),
      w: wmW,
      h: wmH,
      st: { path: i.watermark.path, op: 0.85 }
    };
    anim(wm, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, 0.4);
    K.push(wm);
  }

  // pie
  const credits = [...new Set(imgs.map((x) => x.credit).filter(Boolean))].slice(0, 3).join(" / ");
  const footer = [
    i.sourceLabel ? `${L.source}: ${i.sourceLabel}` : "",
    imgs.length ? `${L.illustrative}${credits ? ` · ${credits}` : ""}` : "",
    i.sticker?.credit ?? "",
    [
      ...new Set(
        (i.clips ?? (i.clip ? [i.clip] : []))
          .filter((c) => planned.some((x) => x.clip?.path === c.path || x.overlays?.some((o) => o.path === c.path)))
          .map((c) => c.credit ?? "")
      )
    ].join(" · ")
  ]
    .filter(Boolean)
    .join("      ");
  if (footer)
    K.push({
      k: "text",
      x: P.pad,
      y: height - P.footerBottom,
      w: width - 2 * P.pad,
      st: {
        text: footer,
        fs: P.footer,
        fw: 400,
        lh: 1.21,
        color: pal.ink,
        va: "bottom",
        op: 0.8,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 2, b: 8, c: "rgba(0,0,0,.8)" }
      }
    });

  // barra de progreso arriba, con el color principal de la paleta: se llena a lo largo de todo el vídeo (encima de todo, también del gancho)
  if (i.progressBar !== false) {
    const bh = width > height ? 8 : 12;
    K.push({ k: "rect", x: 0, y: 0, w: width, h: bh, st: { fill: "rgba(255,255,255,.18)" } });
    const fill: N = { k: "rect", x: 0, y: 0, w: width, h: bh, ox: 0, oy: 0.5, st: { fill: pal.a } };
    anim(fill, { scaleX: 0 }, { scaleX: 1, duration, ease: "none" }, 0);
    K.push(fill);
  }

  const dataScene = DATA_SCENES.find((l) => planned.some((x) => x.layout === l));
  const plan: NativePlan = {
    version: 1,
    width,
    height,
    fps: 24,
    duration,
    audio: i.audioPath,
    sfx: viral.sfx ? sfx.sort((a, b) => a.t - b.t) : [],
    root
  };
  return {
    plan,
    result: {
      durationSec: duration,
      width,
      height,
      captions: chunks.length,
      images: imgs.length,
      chart: chartMode ?? (dataScene ? DATA_SCENE_RESULT[dataScene] : null),
      breaking,
      cuesUsed: timeline.usesCues,
      scenes: planned.length,
      sceneLayouts: planned.map((x) => x.layout),
      iconShare: iconShare(planned),
      // guion visual de cada concepto (para la simulación y el registro): ventana de la escena e instante de cada elemento según la voz
      visual: planned
        .filter((x) => x.layout === "concept" && x.concept)
        .map((x) => ({
          label: x.concept!.label,
          kind: x.concept!.kind,
          start: x.start,
          end: x.end,
          steps: x.concept!.steps
        })),
      shots: shots?.map(shotLabel),
      transitions: fxs,
      // línea de tiempo de TODAS las escenas y de los subtítulos (para la revisión genérica del vídeo: lintVideo)
      timeline: planned.map((x) => ({
        layout: x.layout,
        start: x.start,
        end: x.end,
        ...(x.clip || x.overlays?.length ? { clip: true } : {}),
        ...(x.overlays?.length ? { overlays: x.overlays.map((o) => o.win) } : {})
      })),
      captionTimes: chunks.map((c) => ({ start: c.start, duration: c.duration, chars: c.text.length, text: c.text })),
      introEnd: INTRO,
      wordLevel: timeline.wordLevel,
      scenesInferred,
      palette: pal.name,
      mood: mood.name,
      backdrop: backdropName,
      transition: tr,
      icons: 0
    }
  };
}

function chartNode(
  points: { label: string; value: number; unit?: string; period?: string }[],
  L: Record<string, string>,
  lang: string,
  source: string,
  P: (typeof LAYOUT)["news-vertical"],
  pal: Pal,
  tData: number,
  dData: number,
  /** Alto del lienzo si es vertical (0 = horizontal): la tarjeta se coloca para no pisar los subtítulos. */
  canvasH = 0,
  /** Zona ESCENA: si se da, la tarjeta se centra en ella (no hay escena encogida ni subtítulos que esquivar). */
  zone?: { top: number; height: number }
): { node: N; mode: "bars" | "stat" } {
  const num = (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
  const pts = points.slice(0, 4),
    W = P.chart.width,
    pad = 40;
  const kids: N[] = [];
  let y = 36;
  const headFs = R(P.badge * 0.7);
  kids.push({
    k: "text",
    x: pad + 8,
    y,
    w: 0,
    st: { text: L.data!, fs: headFs, fw: 800, ls: 0.14, color: pal.a, lh: 1.21 }
  });
  y += headFs * 1.21 + 22;
  let mode: "bars" | "stat" = "bars";
  if (pts.length === 1) {
    mode = "stat";
    const p = pts[0]!,
      lf = R(P.caption * 0.7),
      nf = R(P.title * 1.9);
    kids.push({
      k: "text",
      x: pad + 8,
      y,
      w: 0,
      st: { text: `${p.label}${p.period ? ` · ${p.period}` : ""}`, fs: lf, fw: 600, color: pal.ink, op: 0.9, lh: 1.21 }
    });
    y += lf * 1.21 + 8;
    kids.push({
      k: "hrow",
      x: pad + 8,
      y,
      w: 0,
      h: nf * 1.05,
      st: { gap: R(nf * 0.32 * 0.5), align: "baseline", left: true },
      kids: [
        { k: "text", x: 0, y: 0, w: 0, st: { text: num(p.value), fs: nf, fw: 900, lh: 1.05, color: pal.a } },
        ...(p.unit
          ? [
              {
                k: "text",
                x: 0,
                y: 0,
                w: 0,
                st: { text: p.unit, fs: R(nf * 0.32), fw: 600, lh: 1.21, color: "#ffffff" }
              } as N
            ]
          : [])
      ]
    });
    y += nf * 1.05;
  } else if (pts.length >= 3) {
    // histograma vertical estilo panel financiero: barras con degradado y brillo, rejilla de fondo y valores sobre cada barra
    const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
    const inner = W - 2 * pad - 8;
    const plotH = R(canvasH ? 250 : 290);
    const slot = inner / pts.length;
    const barW = R(slot * 0.5);
    const baseY = y + plotH;
    const vf = R(P.caption * 0.62);
    // etiquetas del eje: hasta 2 líneas; si el texto más largo no cabe, todas bajan de tamaño por igual
    const longest = Math.max(...pts.map((p) => p.label.length));
    const cplOf = (fs: number) => Math.max(1, Math.floor((slot * 0.92) / (fs * 0.64)));
    let lf = R(P.caption * 0.5);
    while (Math.ceil(longest / cplOf(lf)) > 2 && lf > P.caption * 0.3) lf = Math.floor(lf * 0.94);
    const labLines = Math.min(2, Math.max(1, Math.ceil(longest / cplOf(lf))));
    [0, 0.5, 1].forEach((g) =>
      kids.push({
        k: "rect",
        x: pad + 8,
        y: r3(y + plotH * g - 1),
        w: inner,
        h: 2,
        st: { fill: g === 1 ? "rgba(255,255,255,.25)" : "rgba(255,255,255,.08)" }
      })
    );
    pts.forEach((p, k) => {
      const bh = Math.max(12, (Math.abs(p.value) / max) * (plotH - 52));
      const bx = r3(pad + 8 + slot * k + (slot - barW) / 2);
      const bar: N = {
        k: "rect",
        x: bx,
        y: r3(baseY - bh),
        w: barW,
        h: r3(bh),
        ox: 0.5,
        oy: 1,
        st: { fill: grad(180, [0, pal.a], [1, pal.b]), rad: 10, sh: [{ dx: 0, dy: 10, b: 26, c: alpha(pal.a, "44") }] }
      };
      anim(bar, { scaleY: 0 }, { scaleY: 1, duration: 0.8, ease: "power3.out" }, r3(tData + 0.3 + k * 0.12));
      kids.push(bar);
      kids.push({
        k: "text",
        x: bx + barW / 2,
        y: r3(baseY - bh - vf * 1.4),
        w: 0,
        st: { text: `${num(p.value)}${p.unit ?? ""}`, fs: vf, fw: 800, lh: 1.21, color: pal.ink, ha: "center" }
      });
      kids.push({
        k: "text",
        x: bx + barW / 2,
        y: baseY + 14,
        w: 0,
        st: { text: p.label, fs: lf, fw: 600, lh: 1.12, color: pal.dim, ha: "center", tw: slot * 0.92 }
      });
    });
    // línea de tendencia estilo gráfico de bolsa uniendo las cotas de las barras, que se traza al final
    const tops = pts.map((p, k) => {
      const bh = Math.max(12, (Math.abs(p.value) / max) * (plotH - 52));
      return `${r3(slot * k + slot / 2)},${r3(plotH - bh - 6)}`;
    });
    const trendWrap: N = {
      k: "group",
      x: pad + 8,
      y: r3(y),
      w: inner,
      h: plotH,
      st: { clip: true },
      kids: [
        {
          k: "svg",
          x: 0,
          y: 0,
          w: inner,
          h: plotH,
          st: {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${inner} ${plotH}"><polyline points="${tops.join(" ")}" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
          }
        }
      ]
    };
    anim(trendWrap, { clipR: 100 }, { clipR: 0, duration: 1, ease: "power2.inOut" }, r3(tData + 0.9));
    kids.push(trendWrap);
    y = baseY + 14 + lf * 1.12 * labLines + 14;
  } else {
    const comparable = pts.length >= 2 && new Set(pts.map((p) => (p.unit ?? "").toLowerCase())).size === 1;
    const max = Math.max(...pts.map((p) => Math.abs(p.value)), 1e-9);
    const rf = R(P.caption * 0.62),
      inner = W - 2 * pad - 8,
      labelW = inner * 0.3;
    pts.forEach((p, k) => {
      const valText = `${num(p.value)} ${p.unit ?? ""}`.trim();
      const vW = Math.min(inner * 0.35, valText.length * rf * 0.62);
      const rowH = Math.max(34, rf * 1.21 * (canvasH ? 1.35 : 2));
      kids.push({
        k: "text",
        x: pad + 8,
        y: y + (rowH - rf * 1.1) / 2,
        w: labelW,
        st: { text: p.label, fs: rf, fw: 700, lh: 1.1, color: pal.ink, tw: labelW }
      });
      const trackX = pad + 8 + labelW + 22,
        trackW = inner - labelW - vW - 44;
      if (comparable) {
        kids.push({
          k: "rect",
          x: trackX,
          y: y + (rowH - 34) / 2,
          w: trackW,
          h: 34,
          st: { fill: "rgba(255,255,255,.1)", rad: 17 }
        });
        const bar: N = {
          k: "rect",
          x: trackX,
          y: y + (rowH - 34) / 2,
          w: trackW * (Math.max(3, (Math.abs(p.value) / max) * 100) / 100),
          h: 34,
          ox: 0,
          oy: 0.5,
          st: { fill: p.value < 0 ? pal.bad : pal.a, rad: 17 }
        };
        anim(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: "power3.out" }, r3(tData + 0.35 + k * 0.14));
        kids.push(bar);
      }
      kids.push({
        k: "text",
        x: W - pad,
        y: y + (rowH - rf * 1.21) / 2,
        w: 0,
        st: { text: valText, fs: rf, fw: 800, lh: 1.21, color: pal.ink, ha: "right" }
      });
      y += rowH + (canvasH ? 18 : 36);
    });
  }
  if (source) {
    y += 4;
    kids.push({
      k: "text",
      x: pad + 8,
      y,
      w: 0,
      st: { text: `${L.source}: ${source}`, fs: P.footer, fw: 400, lh: 1.21, color: pal.ink, op: 0.65 }
    });
    y += P.footer * 1.21;
  }
  const h = y + 36;
  const node: N = {
    k: "rect",
    x: P.chart.left,
    // vertical: la tarjeta acaba antes de los subtítulos (2 líneas) y empieza bajo la escena encogida; así nunca los tapa
    y: zone
      ? Math.round(zone.top + (zone.height - h) / 2)
      : canvasH
        ? Math.round(
            Math.max(
              P.stage.top + P.stage.height * P.squeeze.scale + 12,
              Math.min(P.chart.top, canvasH - P.capBottom - P.caption * 1.22 * 2 - 14 - h)
            )
          )
        : P.chart.top,
    w: W,
    h,
    vis: [tData, r3(tData + dData)],
    st: { fill: "rgba(6,12,24,.82)", rad: 18, sh: [{ dx: 0, dy: 20, b: 60, c: "rgba(0,0,0,.45)" }], accentBar: pal.a },
    kids
  };
  anim(node, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, tData);
  anim(node, undefined, { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, r3(tData + dData - 0.4));
  return { node, mode };
}

export async function writeNativePlan(file: string, plan: NativePlan): Promise<void> {
  await writeFile(file, JSON.stringify(plan));
}
export type { Layout };

/** Plan del formato de bolsa: fondo marino con halo dorado, escenas del dossier, subtítulos, pie y barra de progreso dorada. */
function buildDossierNativePlan(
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
  chunks.forEach((ch) => {
    // los primeros segundos son el gancho del titular: sin subtítulos encima (mismo criterio que el formato de noticias)
    // sin portada, el gancho ES la introducción: durante él no hay subtítulo (repetiría por tercera vez lo que ya dicen el titular y la cifra)
    const hookEnd = times[0]?.name === "hook" ? times[0].end : 0;
    const from = cover ? Math.max(ch.start, r3(2.9 + opLead * 0.6)) : Math.max(ch.start, r3(hookEnd - 0.1));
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
