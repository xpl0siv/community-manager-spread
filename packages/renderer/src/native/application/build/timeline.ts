/** Tiempos: apertura, director de escenas, ventanas de código y escenas que se sostienen. */
import { r3 } from "../../domain/plan.js";
import { normalizeScene, planScenes } from "../../../project.js";
import type { SceneBase } from "../../../project.js";
import { inferScenes } from "@cms/icons";
import { clauses, densifyScenes, literalIn } from "../../domain/editorial.js";
import { codeFromArticle, codesFromArticle, detectCode } from "../../../code.js";
import { detectFlow } from "../../../techflow.js";
import { OPENER_LEAD } from "../../composition/opener.js";
import { CLOSING, CTA, NEXT_LABEL } from "../../domain/copy.js";
import { directScenes } from "../../../director.js";
import type { PlannedScene } from "../../../scenes.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import type { alignVoice } from "./captions.js";
import type { chooseScenes } from "./scene-specs.js";
import { alternateDataContext, spokenClauses } from "../../domain/data-context.js";
import { chartSync } from "../../domain/chart-sync.js";
import { mentionPass, mentionScenes } from "../../domain/mentions.js";

export function planTimeline(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof chooseScenes>
) {
  const { specs, timeline, duration, viral, width, height, lang, chunks, cat, sentences } = c;
  const planned = planScenes(specs, timeline, i.audioDurationSec, duration);
  // el plan tal cual llega (antes del director y del reparto): sus iconos sirven de contexto junto al gráfico (ver data-context.ts)
  const plan0 = planned.map((x) => ({ ...x }));
  // escena de iconos que sugiere UNA frase; si no nombra nada del catálogo (icono genérico de la categoría: la hucha en economía), no propone
  // nada y el tramo se queda con los iconos de su escena madre (los del plan) o con el gráfico
  const inferOne = (text: string) =>
    inferScenes(text, { language: lang, category: cat, location: i.location })
      .filter((x) => !x.generic)
      .map((x) => normalizeScene(x))
      .find((x): x is SceneBase => !!x) as Omit<PlannedScene, "start" | "end"> | undefined;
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
      // una fecha dicha («el 3 de diciembre») se enseña en el calendario, con el día marcado
      const dt =
        span >= 2.5
          ? mentionScenes(sentence, i.market?.asOf ?? new Date().toISOString().slice(0, 10))[0]?.scene
          : undefined;
      if (dt) return dt;
      return inferOne(sentence);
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
  // regla general: lo que la voz menciona (fecha, fuente, moneda, porcentaje, riesgo…) tiene su escena del catálogo también cuando
  // el plan de escenas viene del modelo. Los vídeos con gráfico de bolsa lo hacen en su reparto de datos y contexto, más abajo
  if (!i.tutorial && !i.market) {
    const ref = new Date().toISOString().slice(0, 10);
    planned.splice(0, planned.length, ...mentionPass(planned, spokenClauses(sentences, timeline), ref));
  }
  // vídeos con gráfico de bolsa: gráfico mientras la voz habla de datos, iconos cuando da contexto (ver data-context.ts)
  if (i.market && !planned.some((x) => x.layout === "concept")) {
    const m = i.market;
    // un subtítulo de plazo («A 12 meses», el del euríbor) no es el nombre del activo: «un depósito a 12 meses» no habla del gráfico
    const names = [
      m.name,
      m.ticker,
      m.name.replace(/\s*\d+$/, ""),
      ...(i.companies ?? []).flatMap((co) => [co.name, ...(co.aliases ?? [])])
    ].filter((n) => !/^a\s+\d+\s+(?:mes|meses|año|años)$/i.test(n.trim()));
    const next = alternateDataContext(planned, {
      sentences,
      timeline,
      names,
      mentions: (text) => mentionScenes(text, m.asOf),
      chart: { lo: Math.min(...m.points), hi: Math.max(...m.points), changePct: m.changePct },
      infer: inferOne,
      plan: plan0
    });
    planned.splice(0, planned.length, ...next);
    // y cada gráfico se completa al ritmo de la voz, señalando las cifras que se dicen (ver chart-sync.ts)
    const spoken = spokenClauses(sentences, timeline);
    planned.forEach((x, k) => {
      if (x.layout === "chart" && x.chart)
        planned[k] = { ...x, sync: chartSync(x, x.chart, spoken, (raw, pos) => timeline.startOf(raw, pos)?.t) };
    });
  }
  return { planned, opLead, INTRO, directed };
}
