/** Contexto de construcción de UNA escena del motor HyperFrames (HTML + líneas de animación GSAP) y ayudantes de formato. */
import { iconAsset } from "@cms/icons";
import { seeded } from "../design.js";
import type { Mood, Pal } from "../design.js";
import { esc } from "../util.js";
import { round3 as r3 } from "@cms/domain/num";

const js = (o: object) => JSON.stringify(o);

/** Primer número de un texto («12,5 %» → 12.5), con coma o punto decimal. */
export const num = (s?: string) => {
  const m = s?.match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};

/** Estado de construcción de UNA escena (HTML + líneas de animación GSAP). */
export class Ctx {
  readonly body: string[] = [];
  readonly a: string[] = [];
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
    readonly lang: string,
    readonly used: Set<string>,
    readonly n: number
  ) {}
  e(name: string) {
    return `${this.id}_${name}`;
  }
  /** instante absoluto = inicio de la escena + desplazamiento (escalado por el ánimo) */
  at(x: number) {
    return r3(this.t0 + x * this.mood.speed);
  }
  du(x: number) {
    return r3(x * this.mood.speed);
  }
  fs(f: number) {
    return Math.round(this.S * f);
  }
  px(v: number) {
    return `${Math.round(v)}px`;
  }
  from(name: string, from: object, to: object, at: number) {
    this.a.push(`tl.fromTo("#${this.e(name)}", ${js(from)}, ${js(to)}, ${this.at(at)});`);
  }
  to(name: string, to: object, at: number) {
    this.a.push(`tl.to("#${this.e(name)}", ${js(to)}, ${this.at(at)});`);
  }
  raw(line: string) {
    this.a.push(line);
  }
  icon(key: string, cls = ""): string {
    this.used.add(key);
    const a = iconAsset(key);
    return a.style === "pro"
      ? `<svg class="ic ${cls}" viewBox="${a.viewBox}" aria-hidden="true"><use href="#i-${a.key}"/></svg>`
      : `<img class="ic ${cls}" src="assets/icons/emoji-${a.key}.svg" alt="">`;
  }
  /** movimiento de reposo: sube y baja mientras dure la escena */
  idle(name: string, from: number, amp: number, per: number) {
    const rep = Math.floor((this.d - from * this.mood.speed) / (per * this.mood.speed)) - 1;
    if (rep >= 1)
      this.to(
        name,
        { y: -amp * this.mood.amp, duration: this.du(per), ease: "sine.inOut", yoyo: true, repeat: rep },
        from
      );
  }
  /** placa de cristal con un icono dentro (o con texto) */
  plate(name: string, cx: number, cy: number, size: number, inner: string, cls = "", entrance = 0.1) {
    this.body.push(
      `<div id="${this.e(name)}" class="plate ${cls}" style="left:${this.px(cx - size / 2)};top:${this.px(cy - size / 2)};width:${this.px(size)};height:${this.px(size)}"><div class="plate-in">${inner}</div><div id="${this.e(name)}s" class="shine"></div></div>`
    );
    this.from(
      name,
      { scale: 0.35, rotation: -10, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: this.du(0.6), ease: this.mood.pop },
      entrance
    );
    this.from(
      `${name}s`,
      { xPercent: -200 },
      { xPercent: 420, duration: this.du(0.9), ease: "power2.inOut" },
      entrance + 0.45
    );
  }
  /** icono sin placa (grande, con resplandor) */
  bare(name: string, cx: number, cy: number, size: number, key: string, cls = "", bottomAnchor = false, flip = false) {
    this.body.push(
      `<div id="${this.e(name)}" class="bare" style="left:${this.px(cx - size / 2)};top:${this.px(bottomAnchor ? cy - size : cy - size / 2)};width:${this.px(size)};height:${this.px(size)}"><div class="bare-in"${flip ? ' style="transform:scaleX(-1)"' : ""}>${this.icon(key, cls)}</div></div>`
    );
  }
  chip(text: string, big = false) {
    this.body.push(
      `<div class="kwwrap${big ? " big" : ""}"><div id="${this.e("k")}" class="kw">${esc(text)}</div></div>`
    );
    this.from("k", { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: this.du(0.42), ease: this.mood.ease }, 0.55);
  }
  /** texto revelado palabra a palabra (máscara con subida) */
  words(name: string, text: string, cls: string, at: number, stagger = 0.07) {
    const ws = text.split(/\s+/).filter(Boolean);
    this.body.push(
      `<div id="${this.e(name)}" class="${cls}">${ws.map((w, k) => `<span class="wm"><span id="${this.e(`${name}${k}`)}" class="wd">${esc(w)}</span></span>`).join(" ")}</div>`
    );
    ws.forEach((_, k) =>
      this.from(
        `${name}${k}`,
        { y: "115%", opacity: 0 },
        { y: "0%", opacity: 1, duration: this.du(0.5), ease: this.mood.ease },
        at + k * stagger
      )
    );
    return ws.length;
  }
  particles(count: number, seed: number) {
    const rnd = seeded(seed);
    for (let k = 0; k < count; k++) {
      const x = rnd() * this.W,
        y = this.H * (0.15 + rnd() * 0.7),
        s = this.S * (0.012 + rnd() * 0.014);
      this.body.push(
        `<div id="${this.e(`p${k}`)}" class="dot2" style="left:${this.px(x)};top:${this.px(y)};width:${this.px(s)};height:${this.px(s)}"></div>`
      );
      const at = 0.3 + rnd() * 0.8,
        drift = this.S * (0.05 + rnd() * 0.08),
        total = Math.max(1.2, this.d / this.mood.speed - at);
      this.from(`p${k}`, { y: 0 }, { y: -drift, duration: this.du(total), ease: "sine.out" }, at);
      this.from(`p${k}`, { opacity: 0 }, { opacity: 0.7, duration: this.du(0.4), ease: "none" }, at);
      this.to(`p${k}`, { opacity: 0, duration: this.du(0.5) }, Math.max(at + 0.6, this.d / this.mood.speed - 0.8));
    }
  }
}

/** Formatea `v` con los decimales de `like` (por defecto los suyos): el contador parte de «0,0» y acaba en el valor exacto. */
export function fmtNumber(v: number, lang: string, like = v): string {
  const dec = Math.min(2, (String(like).split(".")[1] ?? "").length);
  return new Intl.NumberFormat(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
}
