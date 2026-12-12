/** Gancho del dossier: ensambla los bloques de ./hook/ (el código de cada bloque vive allí). */
import type { N } from "../native.js";
import type { DossierIn, DossierSceneOpts, Scene, Span } from "./types.js";
import { sceneGroup } from "./layout.js";
import { enter, text } from "./kit.js";
import { hookLayout } from "./hook/layout.js";
import type { HookLayout } from "./hook/layout.js";
import { headlineRows } from "./hook/headline.js";
import { hookSeries } from "./hook/series.js";
import { subPhrase } from "./hook/sub.js";
import { tapeBand } from "./hook/tape.js";
import { haloNode, lightSweep, slam, valueBox, valueNode } from "./hook/value.js";

export { splitHookValue, hookLines } from "./hook/lines.js";

/**
 * Gancho (primer fotograma del vídeo = miniatura): UN foco, la cifra. Bloque medido de arriba abajo (la `y` de un texto es su borde
 * SUPERIOR) con huecos fijos y centrado en la zona segura, por encima de los subtítulos: kicker → titular (líneas equilibradas, sin
 * palabras colgando) → cifra que cuenta (×1 → ×136) y remata con un golpe → frase final con la pregunta en el color de acento.
 */
export function hook(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const col = d.hook.tone === "up" ? pal.good : pal.bad;
  const lay = hookLayout(d, W, H);
  const t0 = d.tickers[0];
  if (t0) g.kids!.push(tapeBand(t0, pal, W, H, { a, b }));
  const kicker = text(W / 2, lay.yKick, d.kicker, lay.fsKick, 800, pal.a, {
    ls: 0.16,
    tsh: { dx: 0, dy: 0, b: 20, c: `${pal.a}44` }
  });
  enter(kicker, a, 0.3, -18); // baja desde arriba; todo entra en < 0,4 s: el primer fotograma ya cuenta la historia
  g.kids!.push(kicker, ...headlineRows(lay, W, pal, a));
  if (lay.v) g.kids!.push(...valueBlock({ d, o, lay, col, a, b }, g));
  return { group: g, start: a, end: b };
}

/** Lo que comparten los bloques del gancho: datos, opciones, medidas, color de la cifra y tramo. */
interface HookCtx extends Span {
  d: DossierIn;
  o: DossierSceneOpts;
  lay: HookLayout;
  col: string;
}

/** Cifra y todo lo que la acompaña: halo, serie, contador con golpe, barrido, destello y frase final. */
function valueBlock(h: HookCtx, g: N): N[] {
  const { d, o, lay, col, a, b } = h;
  const { W, H, pal } = o;
  const { node, countEnd } = valueNode(d, lay, col, a);
  // la serie va en el hueco de debajo de la frase final
  const series = hookSeries(d.tickers[0], pal, W, { top: lay.ySub + lay.hSub + 70, bot: H * 0.8 }, { a, b });
  const kids = [
    haloNode(W, lay, col, a),
    ...series,
    valueBox(W, lay, node, countEnd, { a, b }),
    lightSweep(W, lay, countEnd),
    slam(g, W, H, a, countEnd)
  ];
  // la pregunta final («¿Cómo?») en el color de acento, el resto en blanco
  if (d.hook.text) kids.push(...subPhrase(lay, W, pal, countEnd));
  return kids;
}
