/** Lienzo de una escena (C): añade nodos, los anima y aplica el ritmo del estado de ánimo. */
import { R, r3 } from "../domain/plan.js";
import type { N, Rec } from "../domain/plan.js";
import type { Mood, Pal } from "../../design.js";
import { anim } from "../../motion.js";
import { alpha, grad, iconSvg } from "./paint.js";

export class C {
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
