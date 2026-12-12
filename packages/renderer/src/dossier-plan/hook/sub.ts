/** Frase final del gancho: la pregunta («¿Cómo?») en el color de acento, el resto en blanco. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import { R, text, tw } from "../kit.js";
import type { HookLayout } from "./layout.js";

const SHADOW = { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" };

/** Tamaño de un trozo: la pregunta (k = 1) un poco mayor. */
const subFs = (fsSub: number, k: number) => (k ? R(fsSub * 1.12) : fsSub);

/** Frase apilada: una línea de texto por trozo, entrando escalonadas. */
function stackedSub(lay: HookLayout, W: number, pal: Pal, countEnd: number): N[] {
  let yy = lay.ySub;
  return lay.subLines.map(({ t, k }, j) => {
    const fs = subFs(lay.fsSub, k);
    const node = text(W / 2, yy, t, fs, k ? 900 : 800, k ? pal.a : "#ffffff", { tw: W - 140, lh: 1.15, tsh: SHADOW });
    tw(node, "s", 1.06, 1, countEnd - 0.2 + j * 0.12, 0.3, "back.out(2)");
    yy += fs * 1.15 + (lay.subLines[j + 1] && lay.subLines[j + 1]!.k !== k ? 10 : 0);
    return node;
  });
}

/** Frase en una sola fila (`hrow`) con los trozos uno junto a otro. */
function rowSub(lay: HookLayout, W: number, pal: Pal, countEnd: number): N {
  const kids: N[] = lay.subParts.map((t, k) => ({
    k: "text",
    x: 0,
    y: 0,
    w: 0,
    st: {
      text: t,
      fs: subFs(lay.fsSub, k),
      fw: k ? 900 : 800,
      lh: 1.15,
      color: k ? pal.a : "#ffffff",
      ha: "left",
      tsh: SHADOW
    }
  }));
  const sub: N = { k: "hrow", x: W / 2, y: lay.ySub, w: 0, h: lay.fsSub, st: { gap: 14 }, kids };
  tw(sub, "s", 1.06, 1, countEnd - 0.2, 0.3, "back.out(2)");
  return sub;
}

/** Frase final: apilada en líneas centradas si no cabe en una fila. */
export function subPhrase(lay: HookLayout, W: number, pal: Pal, countEnd: number): N[] {
  return lay.subStack ? stackedSub(lay, W, pal, countEnd) : [rowSub(lay, W, pal, countEnd)];
}
