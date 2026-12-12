/** Cifra del gancho: halo, contador, golpe al llegar, barrido de luz y sacudida. */
import type { N } from "../../native.js";
import type { DossierIn, Span } from "../types.js";
import { pulse, tw } from "../kit.js";
import type { HookLayout } from "./layout.js";

/** Halo detrás de la cifra: se enciende con el golpe y queda como luz de fondo. */
export function haloNode(W: number, lay: HookLayout, col: string, a: number): N {
  const R0 = lay.valFs * 1.7;
  const halo: N = {
    k: "radial",
    x: W / 2 - R0,
    y: lay.yVal + lay.hVal / 2 - R0,
    w: R0 * 2,
    h: R0 * 2,
    st: {
      fill: {
        rad: {
          s: [
            [0, `${col}5c`],
            [0.45, `${col}1f`],
            [1, "rgba(0,0,0,0)"]
          ]
        }
      }
    }
  };
  tw(halo, "s", 0.9, 1, a + 0.2, 0.6, "power3.out");
  return halo;
}

/**
 * La cifra: un solo contador con su prefijo y sufijo («×1 → ×136»), que crece desde el centro (grow) sin saltar de lado mientras cuenta;
 * sin número, un texto fijo. `countEnd` es el instante en que llega a la cifra final.
 */
export function valueNode(d: DossierIn, lay: HookLayout, col: string, a: number): { node: N; countEnd: number } {
  const { v, valFs } = lay;
  const st = { fs: valFs, fw: 900, lh: 1, ls: -0.03, color: col, tsh: { dx: 0, dy: 0, b: 54, c: `${col}cc` } };
  if (v?.num === undefined)
    return {
      node: { k: "text", x: 560, y: 0, w: 0, st: { ...st, text: d.hook.value, ha: "center" } },
      countEnd: a + 0.3
    };
  const node: N = {
    k: "counter",
    x: 560,
    y: 0,
    w: 0,
    h: valFs,
    st: { ...st, ha: "center", grow: "center", dec: v.dec, dsep: ",", gsep: ".", pre: v.pre.trim(), suf: v.suf }
  };
  tw(node, "val", v.num, v.num, a, 0.01); // la cifra FINAL desde el primer fotograma; el golpe llega en countEnd
  return { node, countEnd: a + 0.3 };
}

/** Caja de la cifra: entra con rebote, da un golpe al llegar a la cifra final y respira mientras se lee. */
export function valueBox(W: number, lay: HookLayout, valNode: N, countEnd: number, { b }: Span): N {
  const box: N = { k: "group", x: W / 2 - 560, y: lay.yVal, w: 1120, h: lay.valFs, ox: 0.5, oy: 0.5, kids: [valNode] };
  // golpe al llegar a la cifra final
  tw(box, "s", 1, 1.12, countEnd, 0.12, "power2.out");
  tw(box, "s", 1.12, 1, countEnd + 0.12, 0.35, "back.out(3)");
  pulse(box, countEnd + 0.6, b - 0.3, 1.035, 1.2); // respira mientras se lee
  return box;
}

/** Barrido de luz sobre la cifra justo después del golpe. */
export function lightSweep(W: number, lay: HookLayout, countEnd: number): N {
  const { valFs, yVal } = lay;
  return {
    k: "group",
    x: W / 2 - 560,
    y: yVal - 20,
    w: 1120,
    h: valFs + 40,
    st: { clip: true },
    kids: [
      {
        k: "rect",
        x: -260,
        y: -valFs * 0.3,
        w: 150,
        h: valFs * 1.6,
        st: {
          fill: {
            lin: {
              a: 90,
              s: [
                [0, "rgba(255,255,255,0)"],
                [0.5, "rgba(255,255,255,.38)"],
                [1, "rgba(255,255,255,0)"]
              ]
            }
          }
        },
        tw: [
          { p: "rot", f: 18, t: 18, at: 0, d: 0.01, e: "none" },
          { p: "x", f: 0, t: 1500, at: +(countEnd + 0.12).toFixed(3), d: 0.55, e: "power2.inOut" }
        ]
      }
    ]
  };
}

/** Destello blanco y sacudida de cámara (sobre el grupo `g`) al llegar a la cifra final («slam»). Devuelve el destello. */
export function slam(g: N, W: number, H: number, a: number, countEnd: number): N {
  const flash: N = { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: "#ffffff" } };
  tw(flash, "op", 0, 0, a, 0.01);
  tw(flash, "op", 0, 0.16, countEnd, 0.04, "power2.out");
  tw(flash, "op", 0.16, 0, countEnd + 0.04, 0.16, "power2.out");
  for (const [f, t, at, du] of [
    [0, 14, 0, 0.04],
    [14, -10, 0.04, 0.05],
    [-10, 6, 0.09, 0.05],
    [6, 0, 0.14, 0.08]
  ] as const)
    tw(g, "x", f, t, countEnd + at, du, "power1.out");
  return flash;
}
