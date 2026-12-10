/**
 * ARTE DE ESCENA DEL LLM (solo motor HyperFrames). El modelo dibuja cada escena como un SVG sencillo; NADA de lo que escribe se ejecuta tal cual:
 * este saneador lo lee con un analizador propio, solo deja pasar una lista cerrada de etiquetas y atributos con valores de formato conocido,
 * y vuelve a escribir el SVG desde cero. Sin scripts, sin eventos, sin enlaces ni imágenes externas, sin estilos ni CSS, sin `foreignObject`.
 * El texto que se vea tiene que figurar LITERALMENTE en el guion (si no, ese elemento se descarta). Las animaciones no son código del modelo:
 * pide uno de los movimientos predefinidos con `data-anim` y los ejecuta nuestro GSAP.
 */
import { SHAPE_HELP, expandShapes } from "./shapes.js";

export const ART_VIEWBOX = 400;
export const ART_ENTRY = ["rise", "pop", "fade", "draw", "slide-l", "slide-r", "grow"] as const;
/** Movimientos continuos (se repiten mientras dura la escena): dan vida al dibujo después de entrar. */
export const ART_IDLE = [
  "float",
  "pulse",
  "spin",
  "shake",
  "sway",
  "drift",
  "blink",
  "orbit",
  "wave",
  "twinkle",
  "zoom"
] as const;
export const ART_ANIMS = [...ART_ENTRY, ...ART_IDLE] as const;
export type ArtAnim = (typeof ART_ANIMS)[number];
/** Guía oficial de HyperFrames: los bucles genéricos (latir, flotar) «en lugar de movimiento» parecen generados; solo lo que crece se mece por defecto. El resto, lo que pida el modelo. */
const AUTO_IDLE: Partial<Record<ArtAnim, ArtAnim>> = { grow: "sway" };
/** Colores de la paleta del vídeo (se sustituyen al construir la escena): el modelo no elige tonos sueltos para lo importante. */
export const ART_TOKENS = ["accent", "accent2", "good", "bad", "dim", "light", "dark"] as const;

const SHAPES = new Set(["path", "circle", "ellipse", "rect", "line", "polyline", "polygon"]);
const TAGS = new Set(["svg", "g", "defs", "lineargradient", "radialgradient", "stop", "text", "tspan", ...SHAPES]);
const CAMEL: Record<string, string> = { lineargradient: "linearGradient", radialgradient: "radialGradient" };
const NUM = /^-?\d{1,4}(?:\.\d{1,3})?%?$/;
const NUMS = /^[-\d.,\s]{1,1500}$/;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d.,\s+\-eE]{1,3000}$/;
const COLOR = /^(?:none|#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}(?:\s*,\s*\d{1,3}(?:\.\d+)?){2,3}\s*\)|[a-z]{3,20})$/;
const TRANSFORM =
  /^(?:\s*(?:translate|rotate|scale|skewX|skewY)\(\s*-?\d{1,4}(?:\.\d{1,3})?(?:[\s,]+-?\d{1,4}(?:\.\d{1,3})?){0,2}\s*\))+\s*$/;
const ID = /^[A-Za-z][\w-]{0,30}$/;
const MAX_CHARS = 9000;
const MAX_ELEMENTS = 260;
const MAX_DEPTH = 8;

/** Atributos permitidos y cómo se valida su valor. */
const ATTR: Record<string, (v: string) => boolean> = {
  fill: (v) => COLOR.test(v) || /^url\(#[A-Za-z][\w-]{0,30}\)$/.test(v),
  stroke: (v) => COLOR.test(v) || /^url\(#[A-Za-z][\w-]{0,30}\)$/.test(v),
  "stop-color": (v) => COLOR.test(v),
  "stroke-width": (v) => NUM.test(v),
  "stroke-linecap": (v) => /^(?:butt|round|square)$/.test(v),
  "stroke-linejoin": (v) => /^(?:miter|round|bevel)$/.test(v),
  "stroke-dasharray": (v) => NUMS.test(v),
  opacity: (v) => /^(?:0|1|0?\.\d{1,3})$/.test(v),
  "fill-opacity": (v) => /^(?:0|1|0?\.\d{1,3})$/.test(v),
  "stroke-opacity": (v) => /^(?:0|1|0?\.\d{1,3})$/.test(v),
  "stop-opacity": (v) => /^(?:0|1|0?\.\d{1,3})$/.test(v),
  d: (v) => PATH.test(v),
  points: (v) => NUMS.test(v),
  cx: (v) => NUM.test(v),
  cy: (v) => NUM.test(v),
  r: (v) => NUM.test(v),
  rx: (v) => NUM.test(v),
  ry: (v) => NUM.test(v),
  x: (v) => NUM.test(v),
  y: (v) => NUM.test(v),
  x1: (v) => NUM.test(v),
  y1: (v) => NUM.test(v),
  x2: (v) => NUM.test(v),
  y2: (v) => NUM.test(v),
  fx: (v) => NUM.test(v),
  fy: (v) => NUM.test(v),
  width: (v) => NUM.test(v),
  height: (v) => NUM.test(v),
  offset: (v) => NUM.test(v),
  transform: (v) => TRANSFORM.test(v),
  "font-size": (v) => /^\d{1,3}(?:\.\d)?$/.test(v),
  "font-weight": (v) => /^(?:normal|bold|[1-9]00)$/.test(v),
  "text-anchor": (v) => /^(?:start|middle|end)$/.test(v),
  id: (v) => ID.test(v),
  // una entrada y/o un movimiento continuo: «pop sway», «rise», «drift»
  "data-anim": (v) =>
    v.split(/\s+/).length <= 2 && v.split(/\s+/).every((x) => (ART_ANIMS as readonly string[]).includes(x)),
  "data-delay": (v) => /^\d(?:\.\d{1,2})?$/.test(v),
  // palabra del guion (de ese tramo) en cuyo momento entra el elemento: la animación sigue a la voz
  "data-at": (v) => /^[\p{L}]{3,24}$/u.test(v)
};
/** Atributos de cada etiqueta: lo que no encaje en su etiqueta se descarta (p. ej. `d` en un círculo). */
const OF: Record<string, string[]> = {
  svg: [],
  g: ["transform", "opacity", "fill", "stroke", "stroke-width", "id", "data-anim", "data-delay", "data-at"],
  defs: [],
  lineargradient: ["id", "x1", "y1", "x2", "y2"],
  radialgradient: ["id", "cx", "cy", "r", "fx", "fy"],
  stop: ["offset", "stop-color", "stop-opacity"],
  text: [
    "x",
    "y",
    "fill",
    "font-size",
    "font-weight",
    "text-anchor",
    "transform",
    "opacity",
    "id",
    "data-anim",
    "data-delay",
    "data-at"
  ],
  tspan: ["x", "y", "fill"]
};
const SHAPE_COMMON = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "transform",
  "id",
  "data-anim",
  "data-delay",
  "data-at"
];
OF.path = ["d", ...SHAPE_COMMON];
OF.circle = ["cx", "cy", "r", ...SHAPE_COMMON];
OF.ellipse = ["cx", "cy", "rx", "ry", ...SHAPE_COMMON];
OF.rect = ["x", "y", "width", "height", "rx", "ry", ...SHAPE_COMMON];
OF.line = ["x1", "y1", "x2", "y2", ...SHAPE_COMMON];
OF.polyline = ["points", ...SHAPE_COMMON];
OF.polygon = ["points", ...SHAPE_COMMON];

const flat = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface ArtResult {
  /** SVG reescrito (sin el `<svg>` exterior: solo el contenido, para el viewBox 0 0 400 400). */
  inner: string;
  /** Elementos animados con su movimiento (ids `a0`, `a1`…, sin prefijo: lo pone la escena). */
  anims: { id: string; type: ArtAnim; idle?: ArtAnim; delay: number; at?: string }[];
  /** Todos los ids del SVG (animados y degradados) para prefijarlos por escena. */
  ids: string[];
}

/**
 * Sanea y vuelve a escribir un SVG del modelo. Devuelve el resultado o los motivos por los que no vale (para que el modelo lo corrija).
 * `script`: el guion; todo `<text>` ha de estar en él.
 */
export function sanitizeArt(
  raw: string,
  script: string
): { ok: true; art: ArtResult } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  let src = String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  if (!src) return { ok: false, problems: ["el SVG está vacío"] };
  if (src.length > MAX_CHARS)
    return { ok: false, problems: [`el SVG es demasiado largo (${src.length} caracteres; máximo ${MAX_CHARS})`] };
  if (
    /<(?:script|style|foreignobject|image|use|a|iframe|animate|set|filter|mask|clippath|pattern|marker|symbol)\b/i.test(
      src
    )
  )
    problems.push("etiquetas no permitidas (script, style, image, use, filter, mask, animate…)");
  if (/\bon\w+\s*=|javascript:|data:|@import|expression\(|xlink:|href\s*=/i.test(src))
    problems.push("atributos no permitidos (eventos, href, xlink, data:)");
  if (problems.length) return { ok: false, problems };
  // formas del kit verificado: se sustituyen por su geometría correcta antes de sanear (pasan por las mismas reglas)
  const ex = expandShapes(src);
  if (ex.unknown.length)
    return {
      ok: false,
      problems: [`forma desconocida «${ex.unknown.slice(0, 3).join(", ")}»: usa una de ${SHAPE_HELP}`]
    };
  src = ex.svg;

  const textOk = flat(script);
  const out: string[] = [];
  const anims: ArtResult["anims"] = [];
  const ids: string[] = [];
  const idMap = new Map<string, string>();
  const stack: string[] = [];
  let count = 0;
  let shapes = 0;
  let seenRoot = false;
  const dropped = new Set<string>();
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[a-zA-Z][\w:-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  let skipDepth = 0; // dentro de un elemento descartado (p. ej. texto que no está en el guion)
  while ((m = re.exec(src))) {
    if (m[6]) return { ok: false, problems: ["SVG mal formado (etiqueta sin cerrar o carácter «<» suelto)"] };
    if (m[5] !== undefined) {
      const t = m[5];
      if (!t.trim()) continue;
      if (stack.length && /^(?:text|tspan)$/.test(stack[stack.length - 1]!) && !skipDepth) {
        if (flat(t) && !` ${textOk} `.includes(` ${flat(t)} `)) {
          dropped.add(t.trim().slice(0, 40));
          // el texto no figura en el guion: se vacía el texto (el elemento queda sin contenido y se elimina al cerrar)
          out.push("\u0000");
        } else out.push(esc(t));
      }
      continue;
    }
    const closing = m[1] === "/";
    const name = m[2]!.toLowerCase();
    if (!TAGS.has(name)) return { ok: false, problems: [`etiqueta no permitida: <${name}>`] };
    if (closing) {
      if (stack.pop() !== name) return { ok: false, problems: ["SVG mal formado (etiquetas mal anidadas)"] };
      if (skipDepth) {
        skipDepth--;
        continue;
      }
      if (name === "svg") continue;
      out.push(`</${CAMEL[name] ?? name}>`);
      continue;
    }
    if (!seenRoot) {
      if (name !== "svg") return { ok: false, problems: ["el SVG debe empezar con <svg>"] };
      seenRoot = true;
      stack.push(name);
      continue;
    }
    if (name === "svg") return { ok: false, problems: ["<svg> anidado"] };
    if (++count > MAX_ELEMENTS) return { ok: false, problems: [`demasiados elementos (máximo ${MAX_ELEMENTS})`] };
    if (stack.length >= MAX_DEPTH) return { ok: false, problems: ["demasiado anidado"] };
    const attrs: [string, string][] = [];
    const ar = /([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = ar.exec(m[3] ?? ""))) {
      const k = a[1]!.toLowerCase();
      const v = (a[2] ?? a[3] ?? "").trim();
      if (!OF[name]!.includes(k)) continue; // atributo que no es de esa etiqueta: se ignora
      if (/[<>&\\]/.test(v)) return { ok: false, problems: [`valor no permitido en ${k}`] };
      const tokenFill =
        (k === "fill" || k === "stroke" || k === "stop-color") && (ART_TOKENS as readonly string[]).includes(v);
      if (!tokenFill && !ATTR[k]!(v))
        return { ok: false, problems: [`valor no válido en ${name} ${k}="${v.slice(0, 40)}"`] };
      attrs.push([k, v]);
    }
    if (SHAPES.has(name)) shapes++;
    // ids: los del modelo se renombran (g0, g1…) y las referencias url(#…) se reescriben; no puede chocar con otras escenas
    const self = m[4] === "/";
    const ownId = attrs.find(([k]) => k === "id")?.[1];
    const wanted = (attrs.find(([k]) => k === "data-anim")?.[1] ?? "").split(/\s+/).filter(Boolean) as ArtAnim[];
    const entry = wanted.find((x) => (ART_ENTRY as readonly string[]).includes(x)) as ArtAnim | undefined;
    const idleWanted = wanted.find((x) => (ART_IDLE as readonly string[]).includes(x)) as ArtAnim | undefined;
    const anim = wanted.length ? (entry ?? "fade") : undefined;
    const dAttr = attrs.find(([k]) => k === "data-delay")?.[1];
    // sin data-delay, la entrada se escalona sola en el orden del dibujo (fondo primero, detalles al final)
    const delay = dAttr !== undefined ? Math.min(3, Number(dAttr) || 0) : Math.min(1.4, anims.length * 0.08); // 40-120 ms entre elementos (guía de HyperFrames)
    let newId: string | undefined;
    if (anim) {
      newId = `a${anims.length}`;
      const at = attrs.find(([k]) => k === "data-at")?.[1];
      anims.push({ id: newId, type: anim, idle: idleWanted ?? AUTO_IDLE[anim], delay, ...(at ? { at } : {}) });
    } else if (ownId) newId = `g${idMap.size}`;
    if (ownId && newId) idMap.set(ownId, newId);
    if (newId) ids.push(newId);
    const parts = attrs
      .filter(([k]) => k !== "id" && k !== "data-anim" && k !== "data-delay" && k !== "data-at")
      .map(([k, v]) => {
        const val = v.replace(/^url\(#([A-Za-z][\w-]{0,30})\)$/, (_s, i: string) => `url(#@${i})`);
        return ` ${k}="${esc(val)}"`;
      });
    if (newId) parts.push(` id="${newId}"`);
    if (anim === "draw" && SHAPES.has(name)) parts.push(' pathLength="1"');
    if (!self) stack.push(name);
    out.push(`<${CAMEL[name] ?? name}${parts.join("")}${self ? "/" : ""}>`);
  }
  if (stack.length) return { ok: false, problems: ["SVG mal formado (faltan etiquetas de cierre)"] };
  if (!seenRoot) return { ok: false, problems: ["el SVG debe empezar con <svg>"] };
  if (shapes < 3) return { ok: false, problems: ["dibujo demasiado pobre: usa al menos 3 formas"] };
  if (anims.length < 3)
    return {
      ok: false,
      problems: [
        `solo ${anims.length} elemento(s) con data-anim: anima al menos 3 (fondo con drift o fade, sujeto con pop/rise + sway/float, y detalles con twinkle, blink, wave u orbit)`
      ]
    };
  let inner = out.join("");
  // textos que no figuraban en el guion: se eliminan los <text> que se quedaron vacíos
  inner = inner.replace(/<text\b[^>]*>(?:<tspan\b[^>]*>)?\u0000(?:<\/tspan>)?<\/text>/g, "").replace(/\u0000/g, "");
  // referencias url(#@x) → id nuevo (si apunta a un id que no existe, se quita)
  inner = inner.replace(/url\(#@([A-Za-z][\w-]{0,30})\)/g, (_s, i: string) =>
    idMap.has(i) ? `url(#${idMap.get(i)})` : "none"
  );
  void dropped;
  const qa = geometryQA(inner);
  if (qa.length) return { ok: false, problems: qa };
  return { ok: true, art: { inner, anims, ids } };
}

// ───────────────────────── control geométrico: composición correcta en el lienzo ─────────────────────────
type Box = [number, number, number, number];
const nums = (s: string | undefined) => (s ?? "").match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
const att = (tag: string, k: string) => new RegExp(`\\s${k}="([^"]*)"`).exec(tag)?.[1];

/** Cajas aproximadas de los elementos dibujados (con el translate/scale de sus grupos; el giro se ignora). Basta para detectar un lienzo vacío o descentrado. */
export function elementBoxes(inner: string): Box[] {
  const boxes: Box[] = [];
  const stack: { k: number; tx: number; ty: number }[] = [{ k: 1, tx: 0, ty: 0 }];
  for (const m of inner.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, close, name, a, self] = m as unknown as [string, string, string, string, string];
    const cur = stack[stack.length - 1]!;
    if (close) {
      if (name === "g" && stack.length > 1) stack.pop();
      continue;
    }
    let local = { k: cur.k, tx: cur.tx, ty: cur.ty };
    const tr = att(a, "transform");
    if (tr) {
      const t = /translate\(([^)]*)\)/.exec(tr);
      const sc = /scale\(([^)]*)\)/.exec(tr);
      const [tx = 0, ty = 0] = nums(t?.[1]);
      const k = Math.abs(nums(sc?.[1])[0] ?? 1);
      local = { k: cur.k * k, tx: cur.tx + tx * cur.k, ty: cur.ty + ty * cur.k };
    }
    if (name === "g") {
      if (!self) stack.push(local);
      continue;
    }
    let b: Box | undefined;
    const n = (k: string) => Number(att(a, k) ?? 0);
    if (name === "circle") b = [n("cx") - n("r"), n("cy") - n("r"), n("cx") + n("r"), n("cy") + n("r")];
    else if (name === "ellipse") b = [n("cx") - n("rx"), n("cy") - n("ry"), n("cx") + n("rx"), n("cy") + n("ry")];
    else if (name === "rect") b = [n("x"), n("y"), n("x") + n("width"), n("y") + n("height")];
    else if (name === "line")
      b = [
        Math.min(n("x1"), n("x2")),
        Math.min(n("y1"), n("y2")),
        Math.max(n("x1"), n("x2")),
        Math.max(n("y1"), n("y2"))
      ];
    else if (name === "polygon" || name === "polyline" || name === "path") {
      const d = att(a, name === "path" ? "d" : "points");
      if (name === "path" && /[a-z]/.test((d ?? "").replace(/[eE]/g, ""))) continue; // coordenadas relativas: no se estiman
      const v = nums(d);
      const xs = v.filter((_, i) => i % 2 === 0);
      const ys = v.filter((_, i) => i % 2 === 1);
      if (xs.length && ys.length) b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    if (b && b.every(Number.isFinite))
      boxes.push([
        b[0] * local.k + local.tx,
        b[1] * local.k + local.ty,
        b[2] * local.k + local.tx,
        b[3] * local.k + local.ty
      ]);
  }
  return boxes;
}

/** Composición: ocupa el lienzo, tiene sujeto en el centro y no se sale. Devuelve los motivos (vacío = correcto). */
export function geometryQA(inner: string): string[] {
  const all = elementBoxes(inner);
  if (all.length < 3) return []; // sin geometría estimable (p. ej. todo con trazados relativos): se confía
  const bg = (b: Box) => b[2] - b[0] >= 360 && b[3] - b[1] >= 360; // fondo a sangre: no cuenta como contenido
  const boxes = all.filter((b) => !bg(b));
  const out: string[] = [];
  const outside = boxes.filter((b) => b[2] < 0 || b[0] > 400 || b[3] < 0 || b[1] > 400).length;
  if (boxes.length && outside / boxes.length > 0.3)
    out.push("muchos elementos caen fuera del lienzo 400×400: usa coordenadas entre 0 y 400");
  const G = 16;
  const cell = 400 / G;
  const hit = new Set<number>();
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b[0] / cell));
    const x1 = Math.min(G - 1, Math.floor((b[2] - 0.01) / cell));
    const y0 = Math.max(0, Math.floor(b[1] / cell));
    const y1 = Math.min(G - 1, Math.floor((b[3] - 0.01) / cell));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) hit.add(y * G + x);
  }
  const cover = hit.size / (G * G);
  let center = 0;
  for (let y = 5; y <= 10; y++) for (let x = 5; x <= 10; x++) if (hit.has(y * G + x)) center++;
  if (cover < 0.3)
    out.push(
      `el dibujo casi no ocupa el lienzo (${Math.round(cover * 100)} %): dibuja la escena completa: cielo, plano medio, suelo y un sujeto grande en el centro`
    );
  else if (center / 36 < 0.3)
    out.push("no hay sujeto en el centro del lienzo: coloca lo principal hacia (200, 200) y hazlo grande");
  return out;
}
