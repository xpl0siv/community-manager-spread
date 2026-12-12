/** Escenas del motor HyperFrames (HTML/GSAP): recorre las escenas planificadas y delega el dibujo en el registro de layouts. */
import { round3 as r3 } from "@cms/domain/num";
import { Ctx } from "./ctx.js";
import { HTML_LAYOUTS, SELF_LABELLED } from "./layouts/index.js";
import { transitionLines } from "./transitions.js";
import type { SceneBuild, SceneBuildInput } from "./types.js";

/** Genera el HTML y las animaciones GSAP de las escenas (coordenadas dentro del escenario). */
export function buildScenes(i: SceneBuildInput): SceneBuild {
  const { w: W, h: H } = i.stage;
  const wide = W > H * 1.4;
  const S = wide ? H * 1.1 : Math.min(W, H);
  const used = new Set<string>();
  const html: string[] = [];
  const anim: string[] = [];

  i.scenes.forEach((sc, n) => {
    const id = `sc${n}`;
    const t0 = sc.start,
      d = Math.max(1.2, sc.end - sc.start),
      last = n === i.scenes.length - 1;
    const c = new Ctx(id, t0, d, W, H, S, wide, i.pal, i.mood, i.lang, used, n);
    HTML_LAYOUTS[sc.layout]?.({ c, sc, i, n, K: sc.icons[0], K2: sc.icons[1], cx: W / 2 });
    if (sc.keyword && !SELF_LABELLED.has(sc.layout)) c.chip(sc.keyword, sc.layout === "place");
    html.push(
      `<div id="${id}" class="scene clip" data-start="${r3(t0)}" data-duration="${r3(d)}" data-track-index="${12 + n}">${c.body.join("")}</div>`
    );
    anim.push(
      ...transitionLines(id, r3(t0), d, last, i.transition, W, i.mood).map((x) => `      ${x}`),
      ...c.a.map((x) => `      ${x}`)
    );
  });
  return { html: html.join("\n    "), anim: anim.join("\n"), icons: [...used] };
}
