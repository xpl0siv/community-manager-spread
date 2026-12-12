/** Medidas del gancho: tamaño del titular, frase final y posición vertical de cada bloque. */
import type { DossierIn } from "../types.js";
import { hookLines, splitHookValue } from "./lines.js";

/** Un trozo de la frase final partida en líneas (`k` = 1 si es la pregunta). */
export interface SubLine {
  t: string;
  k: number;
}

/** Todo lo que se mide antes de dibujar: de ello cuelgan los cuatro bloques (kicker, titular, cifra y frase final). */
export interface HookLayout {
  fsKick: number;
  lhHead: number;
  fsSub: number;
  fsHead: number;
  headLines: string[];
  /** Cifra del gancho partida para el contador (`undefined` si no hay cifra). */
  v: ReturnType<typeof splitHookValue> | undefined;
  valFs: number;
  /** Frase final: la pregunta (desde «¿») en su propio trozo. */
  subParts: string[];
  /** La frase no cabe en una fila: se apila en `subLines`. */
  subStack: boolean;
  subLines: SubLine[];
  hVal: number;
  hSub: number;
  yKick: number;
  yHead: number;
  yVal: number;
  ySub: number;
}

/** El titular baja de tamaño hasta caber en ≤ 3 líneas sin cortar unidades: primero DOS líneas y solo si no caben, tres. */
function fitHeadline(headline: string, twHead: number) {
  const fit = (fs: number) => {
    const cpl = Math.max(8, Math.floor(twHead / (fs * 0.58)));
    const ls = hookLines(headline, cpl);
    return { fs, ls, ok: ls.length <= 3 && ls.every((l) => l.length <= cpl) };
  };
  // «MUSK 2025–2026: / TESLA, XAI Y SPACEX», no «… / TESLA, / …»
  const sizes = [92, 84, 76, 68, 60].map(fit);
  return sizes.find((x) => x.ok && x.ls.length <= 2) ?? sizes.find((x) => x.ok) ?? fit(60);
}

/** La frase final en UNA fila si cabe; si no, partida en líneas centradas (la pregunta, en su propia línea). */
function fitSub(text: string, fsSub: number, W: number) {
  const qAt = text.lastIndexOf("¿");
  const subParts = qAt > 0 ? [text.slice(0, qAt).trim(), text.slice(qAt)] : [text];
  const subW = (t: string, k: number) => [...t].length * (k ? fsSub * 1.12 : fsSub) * 0.55;
  const subStack = subParts.reduce((x, t, k) => x + subW(t, k), 0) + 14 > W - 140;
  const subLines: SubLine[] = subStack
    ? subParts.flatMap((t, k) =>
        hookLines(t, Math.max(10, Math.floor((W - 140) / ((k ? fsSub * 1.12 : fsSub) * 0.55)))).map((l) => ({
          t: l,
          k
        }))
      )
    : [];
  return { subParts, subStack, subLines };
}

/** Bloque medido de arriba abajo (la `y` de un texto es su borde SUPERIOR) con huecos fijos y centrado en la zona segura. */
export function hookLayout(d: DossierIn, W: number, H: number): HookLayout {
  const fsKick = 34,
    lhHead = 1.06,
    fsSub = 52;
  const pick = fitHeadline(d.headline, W - 180);
  const fsHead = pick.fs,
    headLines = pick.ls;
  const lines = headLines.length;
  const v = d.hook.value ? splitHookValue(d.hook.value) : undefined;
  const valFs = v ? (d.hook.value.length <= 4 ? 330 : d.hook.value.length <= 6 ? 290 : 230) : 0;
  const { subParts, subStack, subLines } = fitSub(d.hook.text, fsSub, W);
  const GAP_K = 26,
    GAP_V = 64,
    GAP_S = 30;
  const hKick = fsKick * 1.12,
    hHead = lines * fsHead * lhHead,
    hVal = valFs,
    hSub = !d.hook.text ? 0 : subStack ? fsSub * 1.15 * (subLines.length + 0.12) + 10 : fsSub * 1.15;
  const block = hKick + GAP_K + hHead + (v ? GAP_V + hVal + (hSub ? GAP_S + hSub : 0) : 0);
  // zona segura: debajo de la barra de progreso y por encima de la interfaz de las redes (≈ 74 %; durante el gancho no hay subtítulo)
  // con serie, el bloque sube para dejar debajo el gráfico de la subida; sin ella, centrado
  const top = Math.max(H * 0.15, (d.tickers[0] ? H * 0.4 : H * 0.46) - block / 2);
  const yKick = top,
    yHead = yKick + hKick + GAP_K,
    yVal = yHead + hHead + GAP_V,
    ySub = yVal + hVal + GAP_S;
  return {
    fsKick,
    lhHead,
    fsSub,
    fsHead,
    headLines,
    v,
    valFs,
    subParts,
    subStack,
    subLines,
    hVal,
    hSub,
    yKick,
    yHead,
    yVal,
    ySub
  };
}
