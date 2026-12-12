/** Titular del gancho en estilo viral: palabra a palabra, con la cifra de llegada en un marcador. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import { R, tw } from "../kit.js";
import type { HookLayout } from "./layout.js";

const isNum = (w: string) => /^[+−-]?\d[\d.,]*$/.test(w);
const isUnit = (w: string) => /^(?:€|\$|%|pb)$/i.test(w);

/** Trozos de cada línea: número + unidad van juntos y se marcan como cifra. */
function tokenize(headLines: string[]): { t: string; fig: boolean }[][] {
  return headLines.map((ln) => {
    const ws = ln.split(" ");
    const out: { t: string; fig: boolean }[] = [];
    for (let i = 0; i < ws.length; i++) {
      if (isNum(ws[i]!) && i + 1 < ws.length && isUnit(ws[i + 1]!)) {
        out.push({ t: `${ws[i]} ${ws[i + 1]}`, fig: true });
        i++;
      } else out.push({ t: ws[i]!, fig: isNum(ws[i]!) });
    }
    return out;
  });
}

/** La cifra de llegada: en un marcador del color de acento con el texto oscuro, ligeramente inclinado como una pegatina. */
function figureSticker(t: string, fsHead: number, pal: Pal, a: number, at: number): N {
  const lab: N = {
    k: "label",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ox: 0.5,
    oy: 0.5,
    st: {
      text: t,
      fs: fsHead,
      fw: 900,
      color: pal.bg0,
      fill: pal.a,
      rad: 14,
      px: 18,
      py: 2,
      sh: [{ dx: 0, dy: 8, b: 0, c: "rgba(0,0,0,.45)" }]
    }
  };
  tw(lab, "rot", -2.5, -2.5, a, 0.01);
  tw(lab, "op", 0, 1, at + 0.1, 0.15);
  tw(lab, "s", 0.5, 1.1, at + 0.1, 0.22, "power3.out");
  tw(lab, "s", 1.1, 1, at + 0.32, 0.25, "back.out(3)");
  return lab;
}

/** Una palabra blanca con sombra DURA (sin desenfoque) que entra con rebote. */
function wordNode(t: string, fsHead: number, lhHead: number, at: number): N {
  const HARD = { dx: 0, dy: 6, b: 0, c: "rgba(0,0,0,.6)" };
  const w: N = {
    k: "text",
    x: 0,
    y: 0,
    w: 0,
    st: { text: t, fs: fsHead, fw: 900, lh: lhHead, ls: -0.015, color: "#ffffff", ha: "left", tsh: HARD }
  };
  tw(w, "op", 0, 1, at, 0.16, "power2.out");
  tw(w, "y", 26, 0, at, 0.32, "back.out(2.2)");
  return w;
}

/** Filas del titular (una `hrow` por línea), con las palabras entrando una a una (rebote escalonado). */
export function headlineRows(lay: HookLayout, W: number, pal: Pal, a: number): N[] {
  const { fsHead, lhHead, yHead } = lay;
  const lineToks = tokenize(lay.headLines);
  // solo se marca la ÚLTIMA cifra (la de llegada: «A 1.185 €»); con una sola cifra, esa
  const figs = lineToks.flatMap((l, li) => l.map((t, ti) => ({ li, ti, fig: t.fig }))).filter((x) => x.fig);
  const mark = figs.at(-1);
  let wk = 0;
  return lineToks.map((toks, li) => {
    const kids: N[] = toks.map((tk, ti) => {
      const at = a + 0.05 + wk++ * 0.06;
      return mark && mark.li === li && mark.ti === ti
        ? figureSticker(tk.t, fsHead, pal, a, at)
        : wordNode(tk.t, fsHead, lhHead, at);
    });
    return {
      k: "hrow",
      x: W / 2,
      y: yHead + li * fsHead * lhHead,
      w: 0,
      h: fsHead,
      st: { gap: R(fsHead * 0.27) },
      kids
    } satisfies N;
  });
}
