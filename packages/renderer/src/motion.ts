/**
 * MOTION: animación declarativa tipo GSAP para el motor nativo (timeline, stagger, presets y bucles).
 *
 * Todo se compila a los «tweens» del plan (IR): el motor Rust los EVALÚA de forma analítica por fotograma (un valor por propiedad y nodo),
 * sin remuestrear imágenes ni crear capas nuevas. Por eso añadir animación aquí NO cambia el coste de dibujo: solo crece el número de
 * tweens del plan (unos cientos de bytes), no el trabajo por píxel. Curvas disponibles (ver ease.rs): none, power1-4, sine, expo, circ, back,
 * elastic(amp,per), bounce, steps(n), cubic(x1,y1,x2,y2), wiggle(n).
 */
import type { N, Tw } from "./native.js";

type Rec = Record<string, unknown>;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

const PMAP: Record<string, string> = {
  x: "x",
  y: "y",
  scale: "s",
  scaleX: "sx",
  scaleY: "sy",
  rotation: "rot",
  opacity: "op",
  xPercent: "xp",
  yPercent: "yp",
  clipR: "clipR",
  scx: "scx",
  scy: "scy",
  val: "val",
  draw: "draw",
  wp: "wp"
};
const num = (x: unknown) => (typeof x === "string" ? parseFloat(x) : Number(x));

/** Aplica una animación `fromTo`/`to` de GSAP (subconjunto) al nodo. */
export function anim(n: N, from: Rec | undefined, to: Rec, at: number, extra: Partial<Tw> = {}): void {
  const d = Number(to.duration ?? 0),
    e = String(to.ease ?? "none");
  const rep = Number(to.repeat ?? 0),
    yoyo = !!to.yoyo;
  for (const [k, v] of Object.entries(to)) {
    if (["duration", "ease", "repeat", "yoyo", "transformOrigin"].includes(k)) continue;
    const p = PMAP[k];
    if (!p) continue;
    const f = from && k in from ? num(from[k]) : undefined;
    (n.tw ??= []).push({ p, f, t: num(v), at: r3(at), d, e, rep: rep || undefined, yoyo: yoyo || undefined, ...extra });
  }
}

/* ───────────────────────── presets ───────────────────────── */

export interface Preset {
  from: Rec;
  to: Rec;
  duration: number;
  ease: string;
}
/** Entradas (`in`) con su estado inicial → final. `d` = distancia en píxeles de los desplazamientos (por defecto 40). */
export const IN: Record<string, (d?: number) => Preset> = {
  fade: () => ({ from: { opacity: 0 }, to: { opacity: 1 }, duration: 0.35, ease: "none" }),
  fadeUp: (d = 40) => ({ from: { opacity: 0, y: d }, to: { opacity: 1, y: 0 }, duration: 0.5, ease: "power3.out" }),
  fadeDown: (d = 40) => ({ from: { opacity: 0, y: -d }, to: { opacity: 1, y: 0 }, duration: 0.5, ease: "power3.out" }),
  slideLeft: (d = 120) => ({ from: { opacity: 0, x: d }, to: { opacity: 1, x: 0 }, duration: 0.55, ease: "expo.out" }),
  slideRight: (d = 120) => ({
    from: { opacity: 0, x: -d },
    to: { opacity: 1, x: 0 },
    duration: 0.55,
    ease: "expo.out"
  }),
  pop: () => ({ from: { opacity: 0, scale: 0.6 }, to: { opacity: 1, scale: 1 }, duration: 0.45, ease: "back.out(2)" }),
  zoom: () => ({ from: { opacity: 0, scale: 1.4 }, to: { opacity: 1, scale: 1 }, duration: 0.5, ease: "power3.out" }),
  rubber: () => ({
    from: { opacity: 0, scale: 0.7, y: -30 },
    to: { opacity: 1, scale: 1, y: 0 },
    duration: 0.7,
    ease: "elastic.out(1,0.55)"
  }),
  drop: (d = 160) => ({ from: { opacity: 0, y: -d }, to: { opacity: 1, y: 0 }, duration: 0.7, ease: "bounce.out" }),
  spin: () => ({
    from: { opacity: 0, rotation: -120, scale: 0.4 },
    to: { opacity: 1, rotation: 0, scale: 1 },
    duration: 0.6,
    ease: "back.out(1.4)"
  }),
  wipe: () => ({ from: { opacity: 1, clipR: 100 }, to: { opacity: 1, clipR: 0 }, duration: 0.5, ease: "power3.inOut" }),
  stamp: () => ({
    from: { opacity: 0, scale: 2.2, rotation: -8 },
    to: { opacity: 1, scale: 1, rotation: 0 },
    duration: 0.35,
    ease: "power4.out"
  })
};
/** Salidas. */
export const OUT: Record<string, (d?: number) => Preset> = {
  fade: () => ({ from: {}, to: { opacity: 0 }, duration: 0.25, ease: "none" }),
  fadeUp: (d = 30) => ({ from: {}, to: { opacity: 0, y: -d }, duration: 0.3, ease: "power2.in" }),
  fadeDown: (d = 30) => ({ from: {}, to: { opacity: 0, y: d }, duration: 0.3, ease: "power2.in" }),
  shrink: () => ({ from: {}, to: { opacity: 0, scale: 0.7 }, duration: 0.3, ease: "back.in(1.7)" }),
  slideLeft: (d = 120) => ({ from: {}, to: { opacity: 0, x: -d }, duration: 0.35, ease: "power2.in" })
};

export type InName = keyof typeof IN;
export type OutName = keyof typeof OUT;

/** Entrada con un preset (o uno propio). Devuelve el instante en que termina. */
export function enter(
  n: N,
  preset: InName | Preset,
  at: number,
  o: { delay?: number; d?: number; speed?: number } = {}
): number {
  const p = typeof preset === "string" ? IN[preset]!(o.d) : preset;
  const sp = o.speed ?? 1;
  const t = r3(at + (o.delay ?? 0));
  const dur = r3(p.duration * sp);
  anim(n, p.from, { ...p.to, duration: dur, ease: p.ease }, t);
  return r3(t + dur);
}
export function leave(n: N, preset: OutName | Preset, at: number, o: { d?: number; speed?: number } = {}): number {
  const p = typeof preset === "string" ? OUT[preset]!(o.d) : preset;
  const dur = r3(p.duration * (o.speed ?? 1));
  anim(n, undefined, { ...p.to, duration: dur, ease: p.ease }, at);
  return r3(at + dur);
}

/* ───────────────────────── stagger ───────────────────────── */

export type StaggerFrom = "start" | "end" | "center" | "edges" | "random";
/** Retardo de cada elemento (en segundos) según el orden de reparto, como `stagger` de GSAP. */
export function staggerDelays(count: number, each: number, from: StaggerFrom = "start", seed = 7): number[] {
  if (count <= 0) return [];
  const mid = (count - 1) / 2;
  const rank = (k: number): number => {
    switch (from) {
      case "end":
        return count - 1 - k;
      case "center":
        return Math.abs(k - mid);
      case "edges":
        return mid - Math.abs(k - mid);
      case "random":
        return 0; // se resuelve abajo con una permutación determinista
      default:
        return k;
    }
  };
  if (from === "random") {
    // permutación determinista (mismo plan = mismo vídeo)
    const idx = Array.from({ length: count }, (_, k) => k);
    let s = seed >>> 0 || 1;
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let k = count - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [idx[k], idx[j]] = [idx[j]!, idx[k]!];
    }
    const pos = new Array<number>(count);
    idx.forEach((v, k) => (pos[v] = k));
    return pos.map((k) => r3(k * each));
  }
  return Array.from({ length: count }, (_, k) => r3(rank(k) * each));
}

/** Entra varios nodos escalonados con un preset. Devuelve el instante en que termina el último. */
export function enterStagger(
  nodes: N[],
  preset: InName | Preset,
  at: number,
  o: { each?: number; from?: StaggerFrom; seed?: number; d?: number; speed?: number } = {}
): number {
  const delays = staggerDelays(nodes.length, o.each ?? 0.08, o.from ?? "start", o.seed);
  let end = at;
  nodes.forEach((n, k) => (end = Math.max(end, enter(n, preset, at, { delay: delays[k]!, d: o.d, speed: o.speed }))));
  return end;
}

/* ───────────────────────── bucles (coste cero) ───────────────────────── */

/** Latido: escala arriba y abajo `rep` veces (yoyo). */
export function pulse(n: N, at: number, o: { amp?: number; per?: number; rep?: number; ease?: string } = {}): void {
  anim(
    n,
    undefined,
    {
      scale: 1 + (o.amp ?? 0.06),
      duration: o.per ?? 0.45,
      ease: o.ease ?? "sine.inOut",
      yoyo: true,
      repeat: (o.rep ?? 3) * 2 - 1
    },
    at
  );
}
/** Flotar: sube y baja suavemente. */
export function float(n: N, at: number, o: { amp?: number; per?: number; rep?: number } = {}): void {
  anim(
    n,
    undefined,
    { y: -(o.amp ?? 10), duration: o.per ?? 1.4, ease: "sine.inOut", yoyo: true, repeat: (o.rep ?? 3) * 2 - 1 },
    at
  );
}
/** Sacudida que se amortigua (rotación con `wiggle`). */
export function shake(n: N, at: number, o: { deg?: number; dur?: number; n?: number } = {}): void {
  anim(n, { rotation: 0 }, { rotation: o.deg ?? 6, duration: o.dur ?? 0.6, ease: `wiggle(${o.n ?? 6})` }, at);
}

/* ───────────────────────── timeline ───────────────────────── */

/**
 * Línea de tiempo con posiciones relativas como la de GSAP: número = segundos absolutos; "<" = a la vez que el anterior; ">" = justo después del
 * anterior; "+=0.2" / "-=0.2" = tras el anterior con desfase; "etiqueta" / "etiqueta+=0.1" = respecto a una etiqueta.
 */
export class Timeline {
  private cursor: number; // fin del último elemento
  private lastStart: number; // inicio del último elemento
  private readonly labels = new Map<string, number>();
  constructor(readonly t0 = 0) {
    this.cursor = t0;
    this.lastStart = t0;
  }
  get end(): number {
    return r3(this.cursor);
  }
  label(name: string, at?: number | string): this {
    this.labels.set(name, at === undefined ? this.cursor : this.pos(at));
    return this;
  }
  /** Instante absoluto de una posición. */
  pos(p: number | string | undefined): number {
    if (p === undefined || p === ">") return this.cursor;
    if (typeof p === "number") return this.t0 + p;
    if (p === "<") return this.lastStart;
    const m = /^([A-Za-z_][\w-]*)?\s*([+-]=)?\s*(-?\d*\.?\d+)?$/.exec(p.trim());
    if (!m) return this.cursor;
    const base = m[1] ? (this.labels.get(m[1]) ?? this.cursor) : this.cursor;
    return m[2] && m[3] ? base + (m[2] === "+=" ? 1 : -1) * Number(m[3]) : base;
  }
  /** Reproduce `n` con `from`→`to` en la posición dada. */
  fromTo(n: N, from: Rec | undefined, to: Rec, position?: number | string): this {
    const at = this.pos(position);
    anim(n, from, to, at);
    const end = at + Number(to.duration ?? 0);
    this.lastStart = at;
    this.cursor = Math.max(this.cursor, end);
    return this;
  }
  enter(
    n: N,
    preset: InName | Preset,
    position?: number | string,
    o: { delay?: number; d?: number; speed?: number } = {}
  ): this {
    const at = this.pos(position);
    const end = enter(n, preset, at, o);
    this.lastStart = at + (o.delay ?? 0);
    this.cursor = Math.max(this.cursor, end);
    return this;
  }
  leave(n: N, preset: OutName | Preset, position?: number | string): this {
    const at = this.pos(position);
    const end = leave(n, preset, at);
    this.lastStart = at;
    this.cursor = Math.max(this.cursor, end);
    return this;
  }
  stagger(
    nodes: N[],
    preset: InName | Preset,
    position?: number | string,
    o: { each?: number; from?: StaggerFrom; seed?: number; d?: number } = {}
  ): this {
    const at = this.pos(position);
    const end = enterStagger(nodes, preset, at, o);
    this.lastStart = at;
    this.cursor = Math.max(this.cursor, end);
    return this;
  }
}
