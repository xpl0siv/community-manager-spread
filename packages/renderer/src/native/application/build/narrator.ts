/** El narrador del canal (el «?» en pixel-art que habla). */
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { paintBadge } from "./badge.js";

export function paintNarrator(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> & ReturnType<typeof artDirection> & ReturnType<typeof paintBadge>
) {
  const { duration, P, width, ov, K } = c;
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
    // «Ojo»: en un tutorial, cuando la voz dice «ojo» el narrador hace una mueca (se agranda, se ladea, entorna los ojos y frunce el ceño)
    const ojos = i.tutorial ? (i.cues ?? []).filter((q) => /^ojo\W*$/i.test(q.text.trim())).map((q) => q.start) : [];
    if (ojos.length) {
      mascot.ox = 0.5;
      mascot.oy = 0.5;
      const brows = [-1, 1].map((side): N => ({
        k: "rect",
        x: (side < 0 ? 1.6 : 5.4) * cell,
        y: 2.3 * cell,
        w: 2 * cell,
        h: 0.7 * cell,
        ox: 0.5,
        oy: 0.5,
        st: { fill: "#0b1220", opacity: 0 }
      }));
      mascot.kids!.push(...brows);
      brows.forEach((b, k) => anim(b, undefined, { rotation: k ? -22 : 22, duration: 0.001, ease: "none" }, 0));
      for (const t of ojos) {
        anim(mascot, undefined, { scale: 1.3, rotation: -9, duration: 0.14, ease: "back.out(2)" }, r3(t));
        anim(mascot, undefined, { rotation: 7, duration: 0.14, ease: "sine.inOut" }, r3(t + 0.14));
        anim(mascot, undefined, { scale: 1, rotation: 0, duration: 0.25, ease: "power2.out" }, r3(t + 1.1));
        for (const e of eyes) {
          anim(e, undefined, { scaleY: 0.4, duration: 0.08, ease: "none" }, r3(t));
          anim(e, undefined, { scaleY: 1, duration: 0.1, ease: "none" }, r3(t + 1.1));
        }
        for (const b of brows) {
          anim(b, undefined, { opacity: 1, duration: 0.08, ease: "none" }, r3(t));
          anim(b, undefined, { opacity: 0, duration: 0.1, ease: "none" }, r3(t + 1.1));
        }
      }
    }
    K.push(mascot);
  }
  return {};
}
