/** Caso de uso: de escenas planificadas a nodos (cada escena la dibuja su estrategia de layouts/). */
import { R, r3 } from "../domain/plan.js";
import type { N } from "../domain/plan.js";
import { goldenTap } from "../../golden.js";
import type { PlannedScene } from "../../scenes.js";
import type { Mood, Pal, TransitionName } from "../../design.js";
import { settlePoses } from "../../camera.js";
import type { Shot, TransitionFx } from "../../camera.js";
import { C } from "../composition/canvas.js";
import { anim, enter, enterStagger, pulse } from "../../motion.js";
import { CLIPABLE } from "../domain/clips.js";
import { particles, revealWords, transition, transitionFx } from "../composition/effects.js";
import { iconFacing } from "@cms/icons";
import { alpha, grad, mixHex, radial } from "../composition/paint.js";
import { SEP, decOf, fmtQuakeTime, initials, numOf } from "../domain/format.js";
import { landLayers } from "../composition/assets.js";
import { conceptScene } from "../../concepts.js";
import { courtSvg } from "../../court.js";
import { SCENE_LAYOUTS } from "./../composition/layouts/index.js";

export function scenesToNodes(...a: Parameters<typeof scenesToNodesImpl>): N[] {
  return goldenTap("scenesToNodes", scenesToNodesImpl(...a));
}

export function scenesToNodesImpl(
  scenes: PlannedScene[],
  stage: { w: number; h: number },
  pal: Pal,
  mood: Mood,
  tr: TransitionName,
  lang: string,
  captionFs: number,
  /** Plan del camarógrafo (un plano por escena); sin él, las escenas no llevan cámara. */
  shots?: Shot[],
  fxs?: (TransitionFx | undefined)[],
  /** Capa superior (fuera del escenario, que recorta) donde van los clips de vídeo: `rect` es la zona del vídeo que ocupan, en píxeles del vídeo. */
  clipLayer?: { rect: { x: number; y: number; w: number; h: number }; nodes: N[] }
): N[] {
  const { w: W, h: H } = stage;
  const wide = W > H * 1.4;
  const S = wide ? H * 1.1 : Math.min(W, H);
  const out: N[] = [];
  scenes.forEach((sc, n) => {
    const t0 = sc.start,
      d = Math.max(1.2, sc.end - sc.start),
      last = n === scenes.length - 1;
    const c = new C(`sc${n}`, t0, d, W, H, S, wide, pal, mood, lang);
    const K = sc.icons[0],
      K2 = sc.icons[1];
    const cx = W / 2;
    for (const o of clipLayer ? (sc.overlays ?? []) : []) {
      // clip anclado a un concepto: se superpone solo mientras suena la frase que lo dice
      const [w0, w1] = o.win;
      const { x, y, w, h } = clipLayer!.rect;
      const frame: N = {
        k: "group",
        x,
        y,
        w,
        h,
        vis: [r3(w0), r3(w1 + 0.1)],
        st: { clip: true, bw: 3, bc: pal.a, rad: 30 },
        kids: [{ k: "gif", x: 0, y: 0, w, h, vis: [r3(w0), r3(w1 + 0.1)], st: { path: o.path } }]
      };
      clipLayer!.nodes.push(frame);
      anim(frame, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.35, ease: mood.ease }, r3(w0));
      anim(frame, undefined, { opacity: 0, duration: 0.18, ease: "none" }, r3(w1 - 0.18));
    }
    {
      // cada tipo de escena la dibuja su estrategia (composition/layouts/*): el registro sustituye al antiguo switch
      const layout = SCENE_LAYOUTS[sc.clip && CLIPABLE.has(sc.layout) ? "hero" : sc.layout];
      layout?.({
        scenes,
        stage,
        pal,
        mood,
        tr,
        lang,
        captionFs,
        shots,
        fxs,
        clipLayer,
        W,
        H,
        wide,
        S,
        out,
        sc,
        n,
        t0,
        d,
        last,
        c,
        K,
        K2,
        cx
      });
    }
    c.ambient();
    // cambios de la voz en una escena larga: una frase corta que entra con un rebote cuando la voz llega a ella y sale antes de la siguiente
    (sc.beats ?? []).forEach((b, k) => {
      if (!b.text) return;
      const at = r3(b.t);
      const end = r3((sc.beats?.[k + 1]?.t ?? t0 + d) - 0.35);
      // la frase cabe SIEMPRE en una línea (sin «…»): se recorta por palabras enteras según el ancho disponible
      const chipFs = R(captionFs * 0.72),
        maxChars = Math.max(8, Math.floor((W - 48 - 52 - 12) / (chipFs * 0.58)));
      const bw = b.text.split(/\s+/);
      while (bw.length > 2 && bw.join(" ").length > maxChars) bw.pop();
      const beatText = bw.join(" ").replace(/[,;:]+$/, "");
      const chip: N = {
        k: "label",
        x: cx,
        y: H * 0.05,
        w: W - 48,
        st: {
          text: beatText,
          fs: chipFs,
          fw: 800,
          color: "#ffffff",
          py: 9,
          px: 26,
          radp: 50,
          bw: 3,
          bc: pal.a,
          fill: "rgba(6,12,24,.8)",
          ha: "center",
          va: "top",
          maxw: W - 48
        }
      };
      enter(chip, "rubber", at);
      if (end > at + 0.8) anim(chip, undefined, { opacity: 0, y: -14, duration: 0.25, ease: "power2.in" }, end);
      c.add(chip);
    });
    if (sc.keyword && !["quote", "headline", "stat", "compare", "steps"].includes(sc.layout)) {
      const big = sc.layout === "place";
      const chipN: N = {
        k: "label",
        x: cx,
        y: H - (big ? 6 : 14),
        w: W - 48,
        st: {
          text: sc.keyword,
          fs: R(captionFs * (big ? 0.95 : 0.78)),
          fw: 800,
          color: "#ffffff",
          py: 10,
          px: 30,
          radp: 50,
          bw: 3,
          bc: pal.a,
          fill: "rgba(6,12,24,.78)",
          ha: "center",
          va: "bottom",
          maxw: W - 48,
          big
        }
      };
      c.from(chipN, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.42), ease: mood.ease }, 0.55);
      c.add(chipN);
    }
    const scene: N = {
      k: "group",
      x: 0,
      y: 0,
      w: W,
      h: H,
      st: { layer: true },
      vis: [r3(t0), r3(t0 + d)],
      kids: c.kids
    };
    transition(scene, r3(t0), d, last, tr, W, mood, sc.layout === "concept");
    const shot = shots?.[n];
    if (shot) {
      // la cámara es SOLO una transformación animada de un grupo envolvente (escala, desplazamiento, rotación): sin coste por píxel
      const { from, to } = settlePoses(shot, W, H);
      // st.cam (solo escenas de concepto, que llevan varios sprites grandes: panel, velas y líneas): el motor dibuja a escala 1 lo que hay dentro y transforma
      // la capa una sola vez (ver draw.rs). Medido: −20 % por fotograma en esas escenas; en las de iconos y en el dossier sería más lento y no se usa.
      const cam: N = {
        k: "group",
        x: 0,
        y: 0,
        w: W,
        h: H,
        vis: [r3(t0), r3(t0 + d)],
        ...(sc.layout === "concept" ? { st: { cam: true } } : {}),
        kids: [scene]
      };
      const rec = (p: typeof from) => ({
        scale: p.scale,
        scaleY: p.scaleY,
        x: r3(p.x),
        y: r3(p.y),
        rotation: r3(p.rotation)
      });
      const f = rec(from),
        t = rec(to);
      for (const k of ["scale", "scaleY", "x", "y", "rotation"] as const) {
        const ident = k === "scale" || k === "scaleY" ? 1 : 0;
        if (f[k] === ident && t[k] === ident) continue;
        // llegada: ≈ 1 s hasta asentarse en el encuadre completo (ver settlePoses); después queda quieto y sin remuestreo
        anim(cam, { [k]: f[k] }, { [k]: t[k], duration: r3(Math.min(1.1, d * 0.45)), ease: "power2.out" }, r3(t0));
      }
      out.push(cam);
    } else out.push(scene);
  });
  // transiciones especiales en cada cambio de escena (las elige el camarógrafo): nodos efecto/superposición con ventana propia
  fxs?.forEach((fx, n) => {
    if (fx && scenes[n]) out.push(...transitionFx(fx, scenes[n]!.start, W, H, mood));
  });
  return out;
}
