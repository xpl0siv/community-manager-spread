/** Qué escenas lleva el vídeo: inferidas, conceptos, plan de clase y escenas de datos. */
import { normalizeScene } from "../../../project.js";
import type { SceneBase } from "../../../project.js";
import { inferScenes } from "@cms/icons";
import {
  conceptBeats,
  conceptSentence,
  conceptSteps,
  detectMacroMoves,
  lessonBeats,
  lessonConcept,
  lessonMatchesScript,
  selectConcepts,
  sentenceAnchor,
  splitSentences
} from "../../../concepts.js";
import { withChart, withScene } from "../../domain/editorial.js";
import { codeFromArticle, detectCode } from "../../../code.js";
import { detectFlow } from "../../../techflow.js";
import { depositMention } from "../../domain/deposit.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { alignVoice } from "./captions.js";

export function chooseScenes(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> & ReturnType<typeof alignVoice>
) {
  const { lang, cat, timeline } = c;
  // escenas
  const given = (i.scenes ?? []).map(normalizeScene).filter((x): x is SceneBase => !!x);
  const scenesInferred = given.length < 2;
  let specs: SceneBase[] = (
    scenesInferred
      ? inferScenes(i.script, { language: lang, category: cat, location: i.location })
          .map((x) => normalizeScene(x))
          .filter((x): x is SceneBase => !!x)
      : given
  ).slice(0, 8);
  // conceptos de bolsa explicados (elegidos a mano o nombrados en el guion; solo en economía o en un tutorial, para no confundir «soporte» o «resistencia» de otras noticias)
  let conceptList =
    i.concepts?.length || i.tutorial || cat === "economy" ? selectConcepts(`${i.script} ${i.title}`, i.concepts) : [];
  // noticia de economía sin conceptos técnicos: «el euríbor sube», «el Ibex cae» → ilustración de tendencia (la dirección la marca el verbo)
  if (!conceptList.length && cat === "economy" && !i.tutorial && !i.market) conceptList = detectMacroMoves(i.script, 2);
  // la escena entra cuando la voz EMPIEZA a explicar el concepto: ancla = primeras palabras de esa frase («El MACD resta…»), no la primera mención (el gancho
  // los nombra a todos de pasada); además se calculan los tiempos de aparición de cada elemento según la narración de su bloque
  const sentences = splitSentences(i.script);
  // el orden de las escenas es el de las EXPLICACIONES (no el de las menciones del gancho)
  conceptList.sort((a, b) => {
    const x = conceptSentence(sentences, a.label),
      y = conceptSentence(sentences, b.label);
    return (x < 0 ? 1e9 : x) - (y < 0 ? 1e9 : y);
  });
  const cIdx = conceptList.map((cpt) => conceptSentence(sentences, cpt.label));
  // PLAN DE CLASE del guionista (papel de cada frase): manda sobre la detección por palabras mientras el guion no se haya editado a mano
  const lessonSpecs: SceneBase[] | undefined = lessonMatchesScript(i.lesson, i.script)
    ? i
        .lesson!.parts.filter((p) => p.kind === "block")
        .flatMap((p) => {
          const c = lessonConcept(p);
          if (!c) return [];
          return [
            {
              layout: "concept",
              icons: [],
              concept: {
                ...c,
                beats: lessonBeats(p.sentences) ?? conceptBeats(p.sentences.map((x) => x.text)),
                real: i.realExample
              },
              anchor: sentenceAnchor(p.sentences[0]!.text),
              _blk: p.sentences
            } as SceneBase & { _blk?: { role: string; text: string }[] }
          ];
        })
    : undefined;
  // GUION VISUAL: el instante real en que la voz empieza cada frase del bloque (cursor en orden: el gancho que los nombra a todos no cuenta)
  let vCursor = 0;
  const withSteps = (sc: SceneBase, blk: { role?: string; text: string }[]): SceneBase => {
    if (!sc.concept || !blk.length || !(i.cues?.length ?? 0)) return sc;
    const times: number[] = [];
    for (const s of blk) {
      const hit = timeline.startOf(s.text, vCursor);
      if (!hit) return sc; // sin alinear (guion editado, cues de frase…): se queda con las fracciones de siempre
      times.push(hit.t);
      vCursor = hit.pos + 1;
    }
    return { ...sc, concept: { ...sc.concept, steps: conceptSteps(sc.concept.kind, blk, times) } };
  };
  const conceptSpecs: SceneBase[] = lessonSpecs?.length
    ? lessonSpecs.map((sc) => {
        const { _blk, ...rest } = sc as SceneBase & { _blk?: { role: string; text: string }[] };
        return withSteps(rest, _blk ?? []);
      })
    : conceptList.map((cpt, k) => {
        const from = cIdx[k]!;
        const next = cIdx.slice(k + 1).find((x) => x > from);
        const block = from >= 0 ? sentences.slice(from, next ?? sentences.length) : [];
        return withSteps(
          {
            layout: "concept",
            icons: [],
            concept: { ...cpt, beats: conceptBeats(block), real: i.realExample },
            anchor: from >= 0 ? sentenceAnchor(sentences[from]!) : cpt.label
          },
          block.map((text) => ({ text }))
        );
      });
  // en un tutorial el gráfico del concepto se queda en pantalla mientras se explica (hasta que entra el siguiente): sin iconos de relleno entre medias
  if (i.tutorial && conceptSpecs.length) specs = conceptSpecs;
  else if (conceptSpecs.length) specs = [...specs.slice(0, 1), ...conceptSpecs, ...specs.slice(1)].slice(0, 8);
  // el resumen de la jornada va aparte: se suma a la escena de resultados (el repaso detrás de la vista general)
  if (i.recap) specs = withScene(specs, { layout: "recap", icons: [], recap: i.recap });
  if (i.preview) specs = withScene(specs, { layout: "preview", icons: [], preview: i.preview });
  if (i.market) specs = withChart(specs, i.market);
  else if (i.score) specs = withScene(specs, { layout: "score", icons: [], score: i.score });
  else if (i.indicator) specs = withScene(specs, { layout: "indic", icons: [], indicator: i.indicator });
  else if (i.quake) specs = withScene(specs, { layout: "quake", icons: [], quake: i.quake });
  else if (i.map) specs = withScene(specs, { layout: "map", icons: [], map: i.map });
  else if (i.local) specs = withScene(specs, { layout: "local", icons: [], local: i.local });
  else if (i.person) specs = withScene(specs, { layout: "person", icons: [], person: i.person });
  else if (i.rank) specs = withScene(specs, { layout: "rank", icons: [], rank: i.rank });
  else if (i.table) specs = withScene(specs, { layout: "table", icons: [], table: i.table });
  else if (i.venue) specs = withScene(specs, { layout: "venue", icons: [], venue: i.venue });
  else if (i.crests) specs = withScene(specs, { layout: "crests", icons: [], crests: i.crests });
  else if (i.moves) specs = withScene(specs, { layout: "moves", icons: [], moves: i.moves });
  else if (i.round) specs = withScene(specs, { layout: "round", icons: [], round: i.round });
  else if (i.fact) specs = withScene(specs, { layout: "fact", icons: [], fact: i.fact });
  else if (!i.tutorial && !conceptSpecs.length) {
    // ventana de editor: 1) código de la documentación oficial (llms.txt, con atribución), 2) código que trae la propia noticia entre vallas,
    // 3) solo en tecnología, un ejemplo del catálogo cerrado rotulado como ilustrativo (ver code.ts). Nunca lo escribe un modelo.
    const lit = i.code ?? codeFromArticle(i.sourceText ?? ""); // código literal de una fuente: manda sobre cualquier ilustración
    const nrm = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const fl = !lit && i.flows !== false ? detectFlow(i.script, cat) : undefined;
    let eg = !lit && cat === "technology" ? detectCode(i.script) : undefined;
    // el ejemplo de servidor (TypeScript/Fastify) y el esquema de la petición hablan de lo mismo: si hay esquema, no se repite en código
    if (fl && eg?.file === "server.ts") eg = undefined;
    // entre el ejemplo de código y el esquema, el de la mención más temprana en el guion (nunca los dos: una sola escena de este tipo)
    const first = (tr: string) => {
      const k = nrm(i.script).indexOf(tr);
      return k < 0 ? Infinity : k;
    };
    const anchorOf = (tr: string) => {
      const at = sentences.find((s) => nrm(s).includes(tr));
      return at ? sentenceAnchor(at) : undefined;
    };
    const items: SceneBase[] = [];
    if (lit) items.push({ layout: "code", icons: [], code: lit, anchor: anchorOf(lit.trigger) });
    else {
      const mkFlow = fl && ({ layout: "flow", icons: [], flow: fl, anchor: anchorOf(fl.trigger) } as SceneBase);
      const mkCode = eg && ({ layout: "code", icons: [], code: eg, anchor: anchorOf(eg.trigger) } as SceneBase);
      // la mención más temprana va primero (en un empate, el esquema: «microfrontends» enseña más como esquema que como código de Angular)
      const flowFirst = !!fl && (!eg || first(fl.trigger) <= first(eg.trigger));
      items.push(...((flowFirst ? [mkFlow, mkCode] : [mkCode, mkFlow]).filter(Boolean) as SceneBase[]));
      // dos escenas de concepto solo en un vídeo largo y si hablan en frases distintas (si no, una sola)
      if (items.length === 2 && (i.audioDurationSec < 22 || items[0]!.anchor === items[1]!.anchor)) items.length = 1;
    }
    for (const it of items) specs = withScene(specs, it);
  }
  // un depósito a plazo descrito en el guion (capital, tipo, plazo e interés que cuadran) se recrea mes a mes (ver domain/deposit.ts)
  if (!i.tutorial) {
    const at = sentences.findIndex((sn, k) => depositMention(sn) ?? depositMention(`${sn} ${sentences[k + 1] ?? ""}`));
    const dep =
      at >= 0
        ? (depositMention(sentences[at]!) ?? depositMention(`${sentences[at]} ${sentences[at + 1] ?? ""}`))
        : undefined;
    if (dep)
      specs = atAnchor(
        specs,
        { layout: "deposit", icons: [], deposit: dep, anchor: sentenceAnchor(sentences[at]!) },
        i.script
      );
  }
  // clase o corto sobre datos reales (serie o barras): esa escena se queda en pantalla todo el vídeo, sin iconos de relleno
  const only = (i.market && "chart") || (i.indicator && "indic");
  if (only && i.tutorial && !conceptSpecs.length) specs = specs.filter((x) => x.layout === only);
  return { scenesInferred, specs, sentences };
}

/**
 * Mete una escena CON ANCLA en el orden en que se dice (después de la última escena anclada antes en el guion): el plan respeta el orden,
 * y meterla en la posición 1 aplastaba todo lo que va entre medias. Con 8 escenas, deja su sitio la ilustración que va justo antes.
 */
function atAnchor(specs: SceneBase[], base: SceneBase, script: string): SceneBase[] {
  const low = script.toLowerCase();
  const pos = (x: SceneBase) => (x.anchor ? low.indexOf(x.anchor.toLowerCase()) : -1);
  const at = pos(base);
  if (at < 0) return withScene(specs, base);
  let k = 0;
  specs.forEach((x, n) => {
    const p = pos(x);
    if (p >= 0 && p <= at) k = n + 1;
  });
  const out = [...specs.slice(0, k), base, ...specs.slice(k)];
  if (out.length <= 8) return out;
  const drop = out.findLastIndex((x, n) => n < k && ["hero", "duo"].includes(x.layout));
  out.splice(drop >= 0 ? drop : out.findIndex((x) => ["hero", "duo"].includes(x.layout)), 1);
  return out.slice(0, 8);
}
