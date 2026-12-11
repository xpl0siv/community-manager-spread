/** Casos de uso: construir el plan nativo completo (noticia y dossier) y escribirlo a disco. */
import { R, r3 } from "../domain/plan.js";
import type { N, NativePlan } from "../domain/plan.js";
import { LABELS, LAYOUT, TEMPLATE_VARIANTS, normalizeScene, planScenes } from "../../project.js";
import type { BuildProjectInput, BuildResult, SceneBase } from "../../project.js";
import { goldenTap } from "../../golden.js";
import { PALETTES, pickBackdrop, pickMood, pickPalette, pickTransition } from "../../design.js";
import { backdrop, grainNode } from "../composition/effects.js";
import { anim } from "../../motion.js";
import { alignCaptions } from "../../speech.js";
import { inferScenes } from "@cms/icons";
import { conceptBeats, conceptSentence, conceptSteps, detectMacroMoves, lessonBeats, lessonConcept, lessonMatchesScript, selectConcepts, sentenceAnchor, splitSentences } from "../../concepts.js";
import { DATA_SCENES, DATA_SCENE_RESULT, clauses, densifyScenes, iconShare, literalIn, withChart, withScene } from "../domain/editorial.js";
import { codeFromArticle, codesFromArticle, detectCode } from "../../code.js";
import { detectFlow } from "../../techflow.js";
import { OPENER_LEAD, coverGroup, openerGroup } from "../composition/opener.js";
import { CLOSING, CTA, NEXT_LABEL } from "../domain/copy.js";
import { directScenes } from "../../director.js";
import type { PlannedScene } from "../../scenes.js";
import { CLIP_RECT, assignClips } from "../domain/clips.js";
import { planCamera, planTransitions, shotLabel } from "../../camera.js";
import { scenesToNodes } from "./scenes.js";
import { chartNode } from "../composition/chart.js";
import { writeFile } from "node:fs/promises";
import { circ, grad } from "../composition/paint.js";
import { dossierScenes } from "../../dossier-plan.js";

export interface NativeBuildOut {
  plan: NativePlan;
  result: BuildResult;
}

export function buildNativePlan(i: BuildProjectInput): NativeBuildOut {
  return goldenTap("buildNativePlan", buildNativePlanImpl(i));
}

export function buildNativePlanImpl(i: BuildProjectInput): NativeBuildOut {
  // tutorial de conceptos (tema libre): los números del texto son parámetros, no datos, y no hay lugar que localizar
  if (i.tutorial) i = { ...i, dataPoints: [], location: undefined, sourceText: undefined };
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const P = LAYOUT[i.template];
  const lang = (i.language ?? "es").slice(0, 2).toLowerCase();
  const L = LABELS[lang] ?? LABELS.es!;
  const cats = [
    "economy",
    "politics",
    "society",
    "local",
    "sports",
    "technology",
    "world",
    "culture",
    "science",
    "other"
  ];
  const cat = (i.category && cats.includes(i.category) ? i.category : "other") as keyof typeof L;
  if (i.dossier && width < height) return buildDossierNativePlan(i, { width, height, lang });
  const breaking = (i.urgency ?? 0) >= 0.8;
  const pal = pickPalette(i.direction?.palette, cat, breaking);
  const mood = pickMood(i.direction?.mood, cat, i.urgency ?? 0);
  const tr = pickTransition(i.direction?.transition, mood);
  const backdropName = pickBackdrop(i.direction?.background, mood);
  const duration = r3(i.audioDurationSec + 1);
  const root: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  const K = root.kids!;
  const viral = { hook: true, punch: true, sfx: true, cta: true, ...(i.viral ?? {}) };
  const bgGroup: N = {
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    kids: backdrop(backdropName, pal, width, height, duration)
  };
  K.push(bgGroup);

  // fotos con movimiento
  const imgs = (i.images ?? []).slice(0, 3);
  const slot = imgs.length ? duration / imgs.length : duration;
  // Rendimiento: con fotos a pantalla completa (opacas, y cada una se solapa con la siguiente) el fondo animado nunca se ve; solo se dibuja en el
  // primer instante, mientras entra la primera foto. Ahorra ≈ 15 % por fotograma (el fondo era el segundo nodo más caro tras la foto).
  if (imgs.length) bgGroup.vis = [0, 0.1];
  imgs.forEach((im, n) => {
    const start = r3(n * slot),
      dur = r3(n === imgs.length - 1 ? duration - start : slot + 0.6),
      dir = n % 2 === 0 ? 1 : -1;
    const ph: N = {
      k: "group",
      x: 0,
      y: 0,
      w: width,
      h: height,
      vis: [start, r3(start + dur)],
      st: { clip: true },
      kids: []
    };
    // «cristal esmerilado» a pantalla completa: foto con un desenfoque sutil (una sola vez al cargar) bajo un sombreado algo más oscuro
    // Con mapa de profundidad (parallax): la foto se mueve por capas y se ilumina con una luz que se desplaza (nodo «par», en CPU); el
    // zoom es más suave porque el movimiento lo pone el propio parallax. Sin mapa: el movimiento de siempre.
    const pic: N = im.depthPath
      ? {
          k: "par",
          x: 0,
          y: 0,
          w: width,
          h: height,
          st: {
            path: im.path,
            depth: im.depthPath,
            amp: Math.round(width * 0.026),
            cam: dir > 0 ? [-1, -0.4, 1, 0.4] : [1, -0.4, -1, 0.4],
            light: dir > 0 ? [-0.7, -0.6, 0.7, -0.2] : [0.7, -0.6, -0.7, -0.2],
            lit: 0.5,
            fog: 0.25
          }
        }
      : { k: "img", x: 0, y: 0, w: width, h: height, st: { path: im.path, blur: 6 } };
    anim(ph, { opacity: 0 }, { opacity: 1, duration: n === 0 ? 0.01 : 0.6, ease: "none" }, start);
    if (im.depthPath) {
      anim(pic, { val: 0 }, { val: 1, duration: dur, ease: "none" }, start);
      anim(pic, { scale: 1.06 }, { scale: 1.14, duration: dur, ease: "none" }, start);
    } else
      anim(
        pic,
        { scale: 1.02, x: -20 * dir, y: 0 },
        { scale: 1.16, x: 28 * dir, y: -18, duration: dur, ease: "none" },
        start
      );
    ph.kids!.push(pic);
    K.push(ph);
  });
  // Contraste (accesibilidad): sobre una foto, la banda central —donde van iconos, cifras y lugares— necesita ≥ 3:1 frente a cualquier fondo,
  // y los subtítulos ≥ 4,5:1. Velo vertical más denso en el centro + «escenario» elíptico oscuro bajo los iconos (coste: 1 nodo estático).
  K.push({
    k: "darken",
    x: 0,
    y: 0,
    w: width,
    h: height,
    st: {
      stops: imgs.length
        ? [
            [0, 0.5],
            [0.3, 0.3],
            [0.56, 0.3],
            [1, 0.72]
          ]
        : [
            [0, 0.4],
            [0.34, 0.05],
            [0.52, 0.05],
            [1, 0.6]
          ]
    }
  });
  if (imgs.length)
    K.push({
      k: "radial",
      x: -width * 0.15,
      y: height * 0.2,
      w: width * 1.3,
      h: height * 0.42,
      st: {
        fill: {
          rad: {
            s: [
              [0, "rgba(4,8,18,0.36)"],
              [0.75, "rgba(4,8,18,0.2)"],
              [1, "rgba(4,8,18,0)"]
            ]
          }
        }
      }
    });

  // subtítulos
  const { chunks, timeline } = alignCaptions(
    i.script,
    i.cues ?? [],
    i.audioDurationSec,
    i.template === "news-vertical" ? 70 : 110
  );
  const spoken = (pts: { value: number }[]) =>
    timeline.find(
      pts.flatMap((p) => [
        new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(p.value),
        String(p.value).replace(".", ","),
        String(p.value)
      ])
    );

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
  const planned = planScenes(specs, timeline, i.audioDurationSec, duration);
  // apertura épica: la miniatura va delante del titular (solo vertical y con portada de titular)
  const opLead = viral.hook && i.title.trim() && i.opener && width < height ? OPENER_LEAD : 0;
  const firstAt = r3(2.4 + opLead * 0.6);
  // la primera escena no se anima detrás de la portada del titular: entra justo cuando esta se despeja
  if (viral.hook && i.title.trim() && planned.length && planned[0]!.start < firstAt) {
    const shifted = planned.map((sc) => ({ ...sc }));
    shifted[0]!.start = firstAt;
    for (let k = 1; k < shifted.length; k++)
      shifted[k]!.start = r3(Math.max(shifted[k]!.start, shifted[k - 1]!.start + 1.8));
    if (shifted.every((sc) => sc.start <= duration - 1.4)) {
      shifted.forEach((sc, k) => {
        sc.end = r3(k < shifted.length - 1 ? shifted[k + 1]!.start + (sc.layout === "concept" ? 0.9 : 0.25) : duration);
      });
      planned.splice(0, planned.length, ...shifted);
    }
  }
  // portada inicial: los primeros segundos son el titular a gran tamaño, sin subtítulos ni datos encima.
  // Respeta el ajuste `viral.hook` (desactivado = sin portada, subtítulos y datos desde el segundo 0)
  const INTRO = viral.hook && i.title.trim() ? r3(3.0 + opLead * 0.6) : 0;
  // DIRECTOR DE ESCENAS (ver director.ts): una sola escena activa en la zona ESCENA, un porcentaje = una escena, varios = comparativa,
  // y el cierre siempre es resumen → comparación → llamada a la acción. Nada se superpone: todo lo que se ve de datos es una escena.
  const ctaTxt = CTA[lang] ?? CTA.es!;
  const directed = directScenes({
    planned,
    chunks,
    dataPoints: (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value)),
    duration,
    introEnd: INTRO,
    cta: !!viral.cta,
    lang,
    sourceText: i.sourceText,
    // la previa ya muestra TODOS los porcentajes del guion en su escena: no se duplican en escenas de cifras sueltas que la taparían
    figures: !i.tutorial && !planned.some((x) => x.layout === "preview"),
    text: {
      summary: (CLOSING[lang] ?? CLOSING.es!).summary,
      datum: (CLOSING[lang] ?? CLOSING.es!).datum,
      question: literalIn(i.script, viral.ask) ?? ctaTxt.q[cat as string] ?? ctaTxt.q.other!,
      save: literalIn(i.script, viral.next)
        ? `${NEXT_LABEL[lang] ?? NEXT_LABEL.es}: ${viral.next!.trim()}`
        : ctaTxt.save
    }
  });
  // esquemas y ejemplos de código que ya lleva el vídeo: un tramo nuevo no los repite y, en total, como mucho 3 escenas de este tipo
  const usedVis = new Set(
    directed.scenes.flatMap((s) => (s.flow ? [`f:${s.flow.id}`] : s.code ? [`c:${s.code.file}`] : []))
  );
  planned.splice(
    0,
    planned.length,
    ...densifyScenes(directed.scenes, sentences, timeline, (sentence, span) => {
      // una frase larga que nombra algo del catálogo de tecnología recibe su esquema o su ejemplo en lugar de otro icono (≥ 4,5 s para que se entienda)
      if (!i.tutorial && span >= 4.5 && usedVis.size < 3) {
        const f = i.flows !== false ? detectFlow(sentence, cat) : undefined;
        if (f && !usedVis.has(`f:${f.id}`)) {
          usedVis.add(`f:${f.id}`);
          return { layout: "flow", icons: [], flow: f };
        }
        const e = cat === "technology" ? detectCode(sentence) : undefined;
        const sameTopic = [...usedVis].some((u) => u.startsWith("f:")) && e?.file === "server.ts";
        if (e && !sameTopic && !usedVis.has(`c:${e.file}`)) {
          usedVis.add(`c:${e.file}`);
          return { layout: "code", icons: [], code: e };
        }
      }
      const g = inferScenes(sentence, { language: lang, category: cat, location: i.location })
        .map((x) => normalizeScene(x))
        .find((x): x is SceneBase => !!x);
      return g as Omit<PlannedScene, "start" | "end"> | undefined;
    })
  );
  // previa y resumen: la tarjeta se queda mientras la voz comenta cada partido (hasta el cierre), en lugar de durar una sola frase
  for (const hold of ["recap", "preview"] as const) {
    const k = planned.findIndex((x) => x.layout === hold);
    if (k < 0) continue;
    let j = planned.findIndex((x, n) => n > k && ["cta", "summary", "databars"].includes(x.layout));
    if (j < 0) j = planned.length;
    if (j - k - 1 < 1) continue;
    const end = planned[j] ? r3(planned[j]!.start + 0.25) : duration;
    planned.splice(k + 1, j - k - 1);
    planned[k]!.end = end;
  }
  // escenas de solo icono (≥ 4 s) cuya frase nombra algo del catálogo de tecnología: se sustituyen por su esquema (o ejemplo de código); tope de 4 por vídeo
  // (si el vídeo ya lleva código literal de la documentación o de la noticia, no se le añaden ilustraciones: manda lo literal)
  if (!i.tutorial && !i.code && !codeFromArticle(i.sourceText ?? "")) {
    const ICONS = new Set(["hero", "duo", "crowd", "orbit", "travel", "place", "rise", "fall"]);
    const visCount = () => planned.filter((s) => s.layout === "flow" || s.layout === "code").length;
    const used = new Set(planned.flatMap((s) => (s.flow ? [`f:${s.flow.id}`] : s.code ? [`c:${s.code.file}`] : [])));
    let from = 0;
    const sentStarts: { t: number; text: string }[] = [];
    for (const text of sentences.flatMap(clauses)) {
      const h = timeline.startOf(text, from);
      if (!h) continue;
      from = h.pos + 1;
      sentStarts.push({ t: h.t, text });
    }
    // el primer y el último tramo (portada y cierre) no se tocan
    for (let k = 1; k < planned.length - 1 && visCount() < 4; k++) {
      const s = planned[k]!;
      if (!ICONS.has(s.layout) || s.end - s.start < 4) continue;
      const here = sentStarts.filter((m) => m.t >= s.start - 0.3 && m.t < s.end - 1);
      for (const m of here) {
        const f = i.flows !== false ? detectFlow(m.text, cat) : undefined;
        if (f && !used.has(`f:${f.id}`)) {
          used.add(`f:${f.id}`);
          planned[k] = { ...s, layout: "flow", icons: [], flow: f };
          break;
        }
        const e = cat === "technology" ? detectCode(m.text) : undefined;
        const same = [...used].some((u) => u.startsWith("f:")) && e?.file === "server.ts";
        if (e && !same && !used.has(`c:${e.file}`)) {
          used.add(`c:${e.file}`);
          planned[k] = { ...s, layout: "code", icons: [], code: e };
          break;
        }
      }
    }
  }
  // varios bloques de código literales en la fuente: el primero ya tiene su escena; los demás sustituyen, en orden, a escenas de solo icono
  // (≥ 3 s, nunca la portada ni el cierre) posteriores a la anterior ventana de código. Sigue siendo texto LITERAL de la fuente.
  if (!i.tutorial && !i.code) {
    const extra = codesFromArticle(i.sourceText ?? "").slice(1);
    const ICONS = new Set(["hero", "duo", "crowd", "orbit", "travel", "place", "rise", "fall"]);
    let after = planned.findIndex((s) => s.layout === "code");
    for (const cs of extra) {
      if (after < 0) break;
      // deja al menos una escena entre dos ventanas: la anterior necesita tiempo para escribirse (la absorbe si le falta)
      let k = after + 2;
      // la ventana anterior necesita escribirse entera: la siguiente no empieza antes de que termine (≈ 34 caracteres/s)
      const prev = planned[after]!.code!;
      const prevChars = prev.lines.reduce((a, ln) => a + ln.reduce((b, t) => b + t.t.length, 0), 0);
      const readyAt = planned[after]!.start + Math.min(10, 1.6 + prevChars / 34 + prev.lines.length * 0.12);
      while (k < planned.length - 1 && planned[k]!.start < readyAt) k++;
      while (k < planned.length - 1 && !(ICONS.has(planned[k]!.layout) && planned[k]!.end - planned[k]!.start >= 3))
        k++;
      if (k >= planned.length - 1) {
        // sin hueco detrás: la más temprana escena de icono ANTES de la primera ventana, con una escena de separación
        const first = planned.findIndex((s) => s.layout === "code");
        const b = planned.findIndex((s, n) => n >= 1 && n <= first - 2 && ICONS.has(s.layout) && s.end - s.start >= 3);
        if (b < 0) break;
        planned[b] = { ...planned[b]!, layout: "code", icons: [], code: cs };
        continue;
      }
      planned[k] = { ...planned[k]!, layout: "code", icons: [], code: cs };
      after = k;
    }
  }
  // la ventana de código necesita tiempo para escribirse (≈ 34 caracteres/s + 1,4 s de entrada y lectura): si su escena es más corta,
  // absorbe las siguientes (nunca el cierre) en vez de escribir a toda prisa
  {
    const CLOSING_LAYOUTS = new Set(["cta", "summary", "databars", "compare", "code", "flow"]);
    for (let ci = 0; ci < planned.length; ci++) {
      const cs = planned[ci]!.layout === "code" ? planned[ci]!.code : undefined;
      const fs_ = planned[ci]!.layout === "flow" ? planned[ci]!.flow : undefined;
      if (!cs && !fs_) continue;
      const chars = (cs?.lines ?? []).reduce((a, ln) => a + ln.reduce((b, t) => b + t.t.length, 0), 0);
      const need = fs_
        ? fs_.shape === "chain" || fs_.shape === "cycle"
          ? fs_.nodes.length > 3
            ? 7.5
            : 6.5
          : 5.5
        : Math.min(10, 1.6 + chars / 34 + cs!.lines.length * 0.12 + (cs!.output?.length ? 1.2 : 0));
      while (
        planned[ci]!.end - planned[ci]!.start < need &&
        ci + 1 < planned.length &&
        !CLOSING_LAYOUTS.has(planned[ci + 1]!.layout)
      ) {
        // toma solo lo que le falta: si a la siguiente le quedan ≥ 2,5 s, se recorta (antes se la tragaba entera y un esquema de 4 s acababa
        // durando 14 s sobre frases que ya hablaban de otra cosa)
        const nx = planned[ci + 1]!,
          want = r3(planned[ci]!.start + need);
        if (nx.end - want >= 2.5) {
          planned[ci]!.end = want;
          planned[ci + 1] = { ...nx, start: want };
          break;
        }
        planned[ci]!.end = nx.end;
        planned.splice(ci + 1, 1);
      }
    }
  }
  const sfx: { t: number; k: "whoosh" | "pop" | "hit" }[] = [];
  if (viral.punch) {
    // «zoom punch»: un pequeño golpe de cámara en cada cambio de escena y, si pasan > 3,2 s, uno extra cada ~2,6 s
    const marks: number[] = planned.map((s) => s.start);
    for (let k = 0; k < marks.length; k++) {
      const next = marks[k + 1] ?? duration;
      for (let x = marks[k]! + 2.6; x < next - 1.0; x += 2.6) marks.push(r3(x));
    }
    marks.sort((a, b) => a - b);
    for (const m of marks) {
      anim(bgGroup, undefined, { scale: 1.035, duration: 0.3, ease: "power2.out" }, r3(m));
      anim(bgGroup, undefined, { scale: 1, duration: 0.55, ease: "power2.inOut" }, r3(m + 0.3));
    }
  }
  planned.forEach((s, n) => {
    if (n > 0) sfx.push({ t: r3(Math.max(0, s.start - 0.05)), k: "whoosh" });
  });
  // el camarógrafo decide plano, ángulo y movimiento de cada escena (ver camera.ts); `camera:false` lo desactiva
  // clips de vídeo: sustituyen a los iconos de las escenas de solo icono (ver assignClips); así se cubre más tiempo con menos iconos
  if (!i.tutorial && height > width) {
    // un clip con `terms` (concepto del catálogo cerrado) se ancla al instante en que la voz lo dice; sin coincidencia, no se fuerza en ninguna escena
    const norm = (t: string) =>
      ` ${t
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zñ0-9]+/g, " ")
        .replace(/\b([a-zñ0-9]{3,}?)(es|s)\b/g, "$1")} `;
    const resolved = (i.clips ?? (i.clip ? [i.clip] : [])).flatMap((c) => {
      const terms = (c as { terms?: string[] }).terms;
      if (!terms?.length) return [c];
      const ats = chunks.filter((k) => terms.some((t) => norm(k.text).includes(norm(t)))).map((k) => k.start + 0.05);
      return ats.length ? [{ ...c, ats }] : [];
    });
    assignClips(planned, resolved, duration);
  }
  const shots = i.camera === false ? undefined : planCamera(planned);
  const clipLayer = planned.some((x) => x.clip || x.overlays?.length)
    ? { rect: CLIP_RECT(width, height), nodes: [] as N[] }
    : undefined;
  // en una clase (tutorial) no hay transiciones especiales: solo fundidos lentos entre conceptos
  const fxs = shots && i.transitions !== false && !i.tutorial ? planTransitions(planned, shots) : undefined;
  const stage: N = {
    k: "group",
    x: P.stage.left,
    y: P.stage.top,
    w: P.stage.width,
    h: P.stage.height,
    ox: P.squeeze.origin.startsWith("100") ? 1 : P.squeeze.origin.startsWith("0") ? 0 : 0.5,
    oy: P.squeeze.origin.endsWith("0%") ? 0 : P.squeeze.origin.endsWith("100%") ? 1 : 0.5,
    st: { clip: true },
    kids: scenesToNodes(
      planned,
      { w: P.stage.width, h: P.stage.height },
      pal,
      mood,
      tr,
      lang,
      P.caption,
      shots,
      fxs,
      clipLayer
    )
  };

  // gráfico de barras de datos: solo ocupa SU hueco del cierre (la comparación con 3 o más cifras); ninguna otra escena convive con él
  const points = (i.dataPoints ?? []).filter((p) => Number.isFinite(p.value));
  let chartMode: "bars" | "stat" | null = null;
  let chartN: N | undefined;
  const barsSlot = directed.closing.databars;
  if (points.length && barsSlot) {
    // la tarjeta se centra en la zona ESCENA (nunca invade la SUBESCENA de los subtítulos)
    const c = chartNode(
      points,
      L,
      lang,
      i.sourceLabel ?? "",
      P,
      pal,
      barsSlot[0],
      r3(barsSlot[1] - barsSlot[0]),
      height > width ? height : 0,
      {
        top: P.stage.top,
        height: P.stage.height
      }
    );
    chartN = c.node;
    chartMode = c.mode;
    sfx.push({ t: barsSlot[0], k: "pop" });
  }
  K.push(stage);
  if (clipLayer) K.push(...clipLayer.nodes);
  // grano fino sobre el fondo y las escenas (los subtítulos, la etiqueta y el narrador van después, nítidos)
  const grain = i.grain === false ? undefined : grainNode(width, height);
  if (grain) K.push(grain);

  // marca de categoría, lugar, título
  const badgeText = breaking ? L.breaking! : L[cat]!;
  // imagen propia superpuesta: en las esquinas ocupa el hueco de la insignia (arriba izq.) o de la ubicación (arriba der.), que se desplazan
  const ov =
    i.overlay && i.overlay.width > 0 && i.overlay.height > 0
      ? (() => {
          const o = i.overlay!,
            corner = o.position !== "center";
          const maxW = (corner ? { s: 150, m: 230, l: 330 } : { s: 360, m: 560, l: 760 })[o.size],
            maxH = corner ? 112 : 760;
          const sc = Math.min(maxW / o.width, maxH / o.height),
            w = R(o.width * sc),
            h = R(o.height * sc);
          const x = o.position === "tl" ? P.pad : o.position === "tr" ? width - P.pad - w : R((width - w) / 2);
          const y = corner ? P.pad : R(P.stage.top + (P.stage.height - h) / 2);
          return {
            node: { k: "img", x, y, w, h, st: { path: o.path } } as N,
            w,
            opacity: o.opacity ?? (corner ? 1 : 0.4),
            shiftBadge: o.position === "tl" ? w + 20 : 0,
            shiftLoc: o.position === "tr" ? w + 20 : 0
          };
        })()
      : undefined;
  const badgeColor = breaking ? pal.bad : pal.a;
  const bPy = 12,
    bPx = 26,
    lead = breaking ? 26 : 0;
  const badge: N = {
    k: "label",
    x: P.pad + (ov?.shiftBadge ?? 0),
    y: P.pad,
    w: 0,
    st: {
      text: badgeText,
      fs: P.badge,
      fw: 800,
      ls: 0.08,
      color: breaking ? "#ffffff" : "#04110d",
      py: bPy,
      px: bPx,
      rad: 6,
      fill: badgeColor,
      lead
    }
  };
  anim(badge, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, 0);
  K.push(badge);
  if (breaking) {
    const bh = P.badge * 1.21 + 2 * bPy;
    const dot: N = {
      k: "rect",
      x: P.pad + (ov?.shiftBadge ?? 0) + bPx,
      y: P.pad + bh / 2 - 7,
      w: 14,
      h: 14,
      st: { fill: "#ffffff", radp: 50 }
    };
    anim(dot, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" }, 0);
    anim(
      dot,
      { opacity: 1 },
      { opacity: 0.2, duration: 0.45, ease: "none", yoyo: true, repeat: Math.max(1, Math.floor(duration / 0.45) - 1) },
      0.4
    );
    K.push(dot);
  }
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
    K.push(mascot);
  }
  // El titular vive en la PORTADA (los 3 primeros segundos). Después no hay zona de titular: tras la portada el lienzo solo tiene
  // barra de progreso, SUBTOP, ESCENA, SUBESCENA y pie. Sin portada (`viral.hook` desactivado) el titular se queda arriba como siempre.
  if (!INTRO) {
    const titleSize = i.title.length > 80 ? R(P.title * 0.8) : i.title.length > 55 ? R(P.title * 0.9) : P.title;
    const title: N = {
      k: "text",
      x: P.pad,
      y: P.titleTop,
      w: width - 2 * P.pad,
      st: {
        text: i.title,
        fs: titleSize,
        fw: 800,
        lh: 1.12,
        color: pal.ink,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.7)" }
      }
    };
    anim(title, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
    K.push(title);
  }
  if (chartN) K.push(chartN);
  if (ov) {
    anim(ov.node, { opacity: 0 }, { opacity: ov.opacity, duration: 0.5, ease: "power2.out" }, 0.2);
    K.push(ov.node);
  }
  if (i.sticker) {
    // sticker animado: entra con rebote, se mece y sale; ventana de ~3,4 s hacia la mitad del vídeo
    const sh = 280,
      sw = Math.round((i.sticker.width / Math.max(1, i.sticker.height)) * sh);
    const tA = r3(Math.max(2.5, Math.min(duration - 4, duration * 0.45)));
    const st: N = {
      k: "gif",
      x: width - P.pad - sw,
      y: 440,
      w: sw,
      h: sh,
      vis: [tA, r3(tA + 3.4)],
      st: { path: i.sticker.path }
    };
    anim(
      st,
      { scale: 0.2, rotation: -14, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: 0.45, ease: "back.out(2.2)" },
      tA
    );
    anim(st, undefined, { rotation: 4, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 4 }, r3(tA + 0.5));
    anim(st, undefined, { scale: 0.8, opacity: 0, duration: 0.3, ease: "power2.in" }, r3(tA + 3.1));
    K.push(st);
    sfx.push({ t: tA, k: "pop" });
  }

  // subtítulos por trozos (durante la portada del titular no se muestran: él ya es el texto inicial)
  chunks.forEach((ch) => {
    // durante la portada no hay subtítulos; si un trozo empieza en ella y sigue después, se muestra desde que se despeja
    const from = INTRO ? Math.max(ch.start, INTRO - 0.1) : ch.start;
    if (r3(ch.start + ch.duration) <= from + 0.3) return;
    const cap: N = {
      k: "words",
      x: P.pad,
      y: height - P.capBottom,
      w: P.capWidth,
      vis: [from, r3(ch.start + ch.duration)],
      st: {
        va: "bottom",
        fs: P.caption,
        fw: 700,
        lh: 1.22,
        tw: P.capWidth,
        balance: true,
        align: "center",
        accent: pal.a,
        tsh: { dx: 0, dy: 3, b: 14, c: "rgba(0,0,0,.85)" },
        words: ch.words.map((w) => ({ t: w.text, s: r3(w.start), e: r3(w.end) }))
      }
    };
    anim(cap, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, from);
    K.push(cap);
  });
  // portada de apertura «disruptiva»: palabra/cifra principal enorme desde el primer fotograma y el titular por fases debajo
  // (ver coverGroup); al despejarse deja la primera escena centrada, sin solapamientos ni subtítulos encima
  if (INTRO) {
    K.push(
      coverGroup({
        title: i.title,
        width,
        height,
        pad: P.pad,
        pal,
        intro: INTRO,
        center: 0.3,
        grain: i.grain,
        t0: opLead
      })
    );
    const op = opLead ? openerGroup(i.opener!, width, height, pal) : undefined;
    if (op) {
      K.push(op);
      sfx.push({ t: 0.45, k: "hit" }, { t: 0.62, k: "whoosh" }, { t: r3(opLead + 0.05), k: "hit" });
    } else sfx.push({ t: 0.05, k: "hit" });
  }
  // (la llamada a la acción es la última ESCENA del cierre; ver director.ts)

  // marca de propiedad: el logotipo en pequeño, abajo a la derecha y por encima del pie
  if (i.watermark) {
    const wmW = R(width * 0.17);
    const wmH = R((wmW * i.watermark.height) / i.watermark.width);
    const wm: N = {
      k: "img",
      x: width - P.pad - wmW,
      y: height - P.footerBottom - wmH - R(P.footer * 2.2),
      w: wmW,
      h: wmH,
      st: { path: i.watermark.path, op: 0.85 }
    };
    anim(wm, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, 0.4);
    K.push(wm);
  }

  // pie
  const credits = [...new Set(imgs.map((x) => x.credit).filter(Boolean))].slice(0, 3).join(" / ");
  const footer = [
    i.sourceLabel ? `${L.source}: ${i.sourceLabel}` : "",
    imgs.length ? `${L.illustrative}${credits ? ` · ${credits}` : ""}` : "",
    i.sticker?.credit ?? "",
    [
      ...new Set(
        (i.clips ?? (i.clip ? [i.clip] : []))
          .filter((c) => planned.some((x) => x.clip?.path === c.path || x.overlays?.some((o) => o.path === c.path)))
          .map((c) => c.credit ?? "")
      )
    ].join(" · ")
  ]
    .filter(Boolean)
    .join("      ");
  if (footer)
    K.push({
      k: "text",
      x: P.pad,
      y: height - P.footerBottom,
      w: width - 2 * P.pad,
      st: {
        text: footer,
        fs: P.footer,
        fw: 400,
        lh: 1.21,
        color: pal.ink,
        va: "bottom",
        op: 0.8,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 2, b: 8, c: "rgba(0,0,0,.8)" }
      }
    });

  // barra de progreso arriba, con el color principal de la paleta: se llena a lo largo de todo el vídeo (encima de todo, también del gancho)
  if (i.progressBar !== false) {
    const bh = width > height ? 8 : 12;
    K.push({ k: "rect", x: 0, y: 0, w: width, h: bh, st: { fill: "rgba(255,255,255,.18)" } });
    const fill: N = { k: "rect", x: 0, y: 0, w: width, h: bh, ox: 0, oy: 0.5, st: { fill: pal.a } };
    anim(fill, { scaleX: 0 }, { scaleX: 1, duration, ease: "none" }, 0);
    K.push(fill);
  }

  const dataScene = DATA_SCENES.find((l) => planned.some((x) => x.layout === l));
  const plan: NativePlan = {
    version: 1,
    width,
    height,
    fps: 24,
    duration,
    audio: i.audioPath,
    sfx: viral.sfx ? sfx.sort((a, b) => a.t - b.t) : [],
    root
  };
  return {
    plan,
    result: {
      durationSec: duration,
      width,
      height,
      captions: chunks.length,
      images: imgs.length,
      chart: chartMode ?? (dataScene ? DATA_SCENE_RESULT[dataScene] : null),
      breaking,
      cuesUsed: timeline.usesCues,
      scenes: planned.length,
      sceneLayouts: planned.map((x) => x.layout),
      iconShare: iconShare(planned),
      // guion visual de cada concepto (para la simulación y el registro): ventana de la escena e instante de cada elemento según la voz
      visual: planned
        .filter((x) => x.layout === "concept" && x.concept)
        .map((x) => ({
          label: x.concept!.label,
          kind: x.concept!.kind,
          start: x.start,
          end: x.end,
          steps: x.concept!.steps
        })),
      shots: shots?.map(shotLabel),
      transitions: fxs,
      // línea de tiempo de TODAS las escenas y de los subtítulos (para la revisión genérica del vídeo: lintVideo)
      timeline: planned.map((x) => ({
        layout: x.layout,
        start: x.start,
        end: x.end,
        ...(x.clip || x.overlays?.length ? { clip: true } : {}),
        ...(x.overlays?.length ? { overlays: x.overlays.map((o) => o.win) } : {})
      })),
      captionTimes: chunks.map((c) => ({ start: c.start, duration: c.duration, chars: c.text.length, text: c.text })),
      introEnd: INTRO,
      wordLevel: timeline.wordLevel,
      scenesInferred,
      palette: pal.name,
      mood: mood.name,
      backdrop: backdropName,
      transition: tr,
      icons: 0
    }
  };
}

export async function writeNativePlan(file: string, plan: NativePlan): Promise<void> {
  await writeFile(file, JSON.stringify(plan));
}

/** Plan del formato de bolsa: fondo marino con halo dorado, escenas del dossier, subtítulos, pie y barra de progreso dorada. */
export function buildDossierNativePlan(
  i: BuildProjectInput,
  g: { width: number; height: number; lang: string }
): NativeBuildOut {
  const { width, height } = g;
  const P = LAYOUT[i.template];
  const pal =
    i.direction?.palette && i.direction.palette !== "auto"
      ? pickPalette(i.direction.palette, "economy", false)
      : PALETTES.pantone; // formato de bolsa: colores del año de Pantone (ver design.ts)
  const mood = pickMood(i.direction?.mood, "economy", 0);
  const duration = r3(i.audioDurationSec + 1);
  const root: N = { k: "group", x: 0, y: 0, w: width, h: height, kids: [] };
  const K = root.kids!;
  K.push({
    k: "group",
    x: 0,
    y: 0,
    w: width,
    h: height,
    kids: [
      { k: "rect", x: 0, y: 0, w: width, h: height, st: { fill: grad(180, [0, pal.bg0], [1, pal.bg1]), opaque: true } },
      circ(width / 2, height * 0.1, width * 0.7, pal.a, 0.12)
    ]
  });
  // los trozos de la narración (con su momento) alimentan al director de bolsa: ninguna escena se queda quieta más de ≈ 8,5 s
  const { chunks } = alignCaptions(i.script, i.cues ?? [], i.audioDurationSec, 70);
  const { scenes, times } = dossierScenes(i.dossier!, {
    W: width,
    H: height,
    duration,
    pal,
    brand: i.brand,
    script: i.script,
    concepts: i.concepts,
    phrases: chunks.map((c) => ({ start: c.start, end: r3(c.start + c.duration), text: c.text }))
  });
  // el gancho arranca bajo la portada (que se ve hasta ~3 s): el primer fotograma es el titular solo,
  // sin cifras ni subtítulos encima; al despejarse la portada el gancho ya está formado
  const firstScene = scenes[0];
  // con gancho (cifra gigante + titular) NO hay portada: eran dos introducciones que decían lo mismo y se solapaban al cambiar
  const cover = !!i.title.trim() && !i.dossier!.hook.value;
  const opLead = cover && i.opener ? OPENER_LEAD : 0;
  if (cover && firstScene?.vis) firstScene.vis = [r3(2.4 + opLead * 0.6), firstScene.vis[1]];
  K.push(...scenes);
  const sfx: { t: number; k: "whoosh" | "pop" | "hit" }[] = times
    .slice(1)
    .map((s) => ({ t: r3(Math.max(0, s.start - 0.05)), k: "whoosh" }));
  // portada de apertura «disruptiva» (kicker + palabra principal enorme + titular por fases); el gancho arranca a 2,4 s, justo debajo
  if (cover) {
    K.push(
      coverGroup({
        title: i.title,
        kicker: i.dossier!.kicker,
        width,
        height,
        pad: P.pad,
        pal,
        intro: r3(3.0 + opLead * 0.6),
        center: 0.3,
        grain: i.grain,
        t0: opLead
      })
    );
    const op = opLead ? openerGroup(i.opener!, width, height, pal) : undefined;
    if (op) {
      K.push(op);
      sfx.push({ t: 0.45, k: "hit" }, { t: 0.62, k: "whoosh" }, { t: r3(opLead + 0.05), k: "hit" });
    } else sfx.push({ t: 0.05, k: "hit" });
  }
  if (!cover) sfx.push({ t: 0.05, k: "hit" }); // el gancho abre el vídeo: golpe de entrada
  // subtítulos por trozos (mismo sistema que el formato de noticias)
  chunks.forEach((ch) => {
    // los primeros segundos son el gancho del titular: sin subtítulos encima (mismo criterio que el formato de noticias)
    // sin portada, el gancho ES la introducción: durante él no hay subtítulo (repetiría por tercera vez lo que ya dicen el titular y la cifra)
    const hookEnd = times[0]?.name === "hook" ? times[0].end : 0;
    const from = cover ? Math.max(ch.start, r3(2.9 + opLead * 0.6)) : Math.max(ch.start, r3(hookEnd - 0.1));
    if (r3(ch.start + ch.duration) <= from + 0.3) return;
    const cap: N = {
      k: "words",
      x: P.pad,
      y: height - P.capBottom,
      w: P.capWidth,
      vis: [from, r3(ch.start + ch.duration)],
      st: {
        va: "bottom",
        fs: P.caption,
        fw: 700,
        lh: 1.22,
        tw: P.capWidth,
        balance: true,
        align: "center",
        accent: pal.a,
        ha: "center",
        tsh: { dx: 0, dy: 3, b: 14, c: "rgba(0,0,0,.85)" },
        words: ch.words.map((w) => ({ t: w.text, s: r3(w.start), e: r3(w.end) }))
      }
    };
    anim(cap, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, from);
    K.push(cap);
  });
  // pie: datos y aviso; aviso de voz sintética (contenido generado con IA)
  const lines = [i.dataLine ?? "Datos de mercado · No es asesoramiento financiero", "Voz sintética generada por IA"];
  lines.forEach((t, k) =>
    K.push({
      k: "text",
      x: width / 2,
      y: height - P.footerBottom - (lines.length - 1 - k) * R(P.footer * 1.5),
      w: 0,
      st: { text: t, fs: P.footer, fw: 500, lh: 1.2, color: pal.dim, ha: "center", va: "bottom", op: 0.85 }
    })
  );
  if (i.progressBar !== false) {
    K.push({ k: "rect", x: 0, y: 0, w: width, h: 12, st: { fill: "rgba(255,255,255,.16)" } });
    const fill: N = { k: "rect", x: 0, y: 0, w: width, h: 12, ox: 0, oy: 0.5, st: { fill: pal.a } };
    anim(fill, { scaleX: 0 }, { scaleX: 1, duration, ease: "none" }, 0);
    K.push(fill);
  }
  const plan: NativePlan = { version: 1, width, height, fps: 24, duration, audio: i.audioPath, sfx, root };
  return {
    plan,
    result: {
      durationSec: duration,
      width,
      height,
      captions: chunks.length,
      images: 0,
      chart: i.dossier!.tickers.length ? "line" : null,
      breaking: false,
      cuesUsed: (i.cues?.length ?? 0) > 0,
      scenes: times.length,
      sceneLayouts: times.map((t) => t.name),
      wordLevel: false,
      scenesInferred: false,
      palette: pal.name,
      mood: mood.name,
      backdrop: "dossier",
      transition: "fade",
      icons: 0
    }
  };
}
