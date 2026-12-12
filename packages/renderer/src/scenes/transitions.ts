/** Entrada y salida de cada escena según la transición elegida (una estrategia por transición). */
import type { Mood, TransitionName } from "../design.js";
import { round3 as r3 } from "@cms/domain/num";

/** Lo que necesita una transición para escribir sus líneas de GSAP. */
interface Edge {
  /** Selector CSS de la escena. */
  sel: string;
  t0: number;
  /** Duración de la entrada (ya escalada por el ánimo) e instante en que empieza la salida. */
  dIn: number;
  tOut: number;
  /** La última escena no sale (el vídeo acaba ahí). */
  last: boolean;
  W: number;
  mood: Mood;
}

type Transition = (e: Edge) => string[];

/** Líneas de entrada + (salvo en la última escena) la de salida. */
const withExit = (inLine: string, outLine: string, last: boolean) => (last ? [inLine] : [inLine, outLine]);

const push: Transition = ({ sel, t0, dIn, tOut, last, W, mood }) =>
  withExit(
    `tl.fromTo("${sel}", { opacity: 0, x: ${Math.round(W * 0.1)} }, { opacity: 1, x: 0, duration: ${dIn}, ease: "${mood.ease}" }, ${t0});`,
    `tl.to("${sel}", { opacity: 0, x: ${-Math.round(W * 0.08)}, duration: 0.3, ease: "power2.in" }, ${tOut});`,
    last
  );

const zoom: Transition = ({ sel, t0, dIn, tOut, last, mood }) =>
  withExit(
    `tl.fromTo("${sel}", { opacity: 0, scale: 1.14 }, { opacity: 1, scale: 1, duration: ${dIn}, ease: "${mood.ease}" }, ${t0});`,
    `tl.to("${sel}", { opacity: 0, scale: 0.92, duration: 0.3, ease: "power2.in" }, ${tOut});`,
    last
  );

const wipe: Transition = ({ sel, t0, tOut, last, mood }) =>
  withExit(
    `tl.fromTo("${sel}", { clipPath: "inset(0% 100% 0% 0%)", opacity: 1 }, { clipPath: "inset(0% 0% 0% 0%)", duration: ${r3(0.5 * mood.speed)}, ease: "power3.inOut" }, ${t0});`,
    `tl.to("${sel}", { opacity: 0, duration: 0.25, ease: "none" }, ${tOut});`,
    last
  );

const fade: Transition = ({ sel, t0, tOut, last }) =>
  withExit(
    `tl.fromTo("${sel}", { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, ${t0});`,
    `tl.to("${sel}", { opacity: 0, duration: 0.25, ease: "none" }, ${tOut});`,
    last
  );

const TRANSITIONS: Record<TransitionName, Transition> = { push, zoom, wipe, fade };

/** Líneas de GSAP de la entrada y la salida de la escena `id` con la transición `tr` (una transición desconocida se resuelve como fundido). */
export function transitionLines(
  id: string,
  t0: number,
  d: number,
  last: boolean,
  tr: TransitionName,
  W: number,
  mood: Mood
): string[] {
  const edge: Edge = { sel: `#${id}`, t0, dIn: r3(0.45 * mood.speed), tOut: r3(t0 + d - 0.3), last, W, mood };
  return (TRANSITIONS[tr] ?? fade)(edge);
}
