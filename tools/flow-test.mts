/**
 * Prueba del FLUJO COMPLETO con las tecnologías en su orden:
 *  tema → [Laya: ruta] → SearXNG → BGE-M3 (ordenar/dedup/cifras) → LLM (guion) → reglas + [Laya: juez] → LLM (arreglos, solo si hace falta)
 *       → LLM director (+ BGE-M3 iconos) → TTS → render nativo → lintVideo
 *   node --import tsx tools/flow-test.mts <salida> [n]
 * Variables: SEARXNG_URL (8099), OLLAMA_URL (11434; también sirve BGE-M3), LLM_MODEL (qwen2.5:3b), LAYA_URL (8098; vacío = sin Laya), TTS_PROXY.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chat, makeEmbedder } from "../packages/ai/src/index.js";
import { synthesizeParallel } from "../packages/tts/src/index.js";
import { AUTO_PROMPTS } from "../apps/api/src/auto.js";
import { research } from "../apps/api/src/search.js";
import { directBrief, hardProblems, reviseScript, type Ask } from "../apps/api/src/revise.js";
import { buildNativePlan, lintVideo, renderNative } from "../packages/renderer/src/index.js";

const out = process.argv[2] ?? "flow-out";
const N = Number(process.argv[3] ?? 10);
const SEARX = process.env.SEARXNG_URL ?? "http://127.0.0.1:8099";
const OLL = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const MODEL = process.env.LLM_MODEL ?? "qwen2.5:3b";
const LAYA = process.env.LAYA_URL ?? "http://127.0.0.1:8098";
const TOPICS = [
  "el precio de la luz hoy en España",
  "cómo la inteligencia artificial ha cambiado la programación de software",
  "el euríbor y las hipotecas en España",
  "el precio del bitcoin esta semana",
  "el IBEX 35 en la última sesión",
  "la inflación en España según el último dato del IPC",
  "el precio del alquiler de vivienda en España",
  "la ola de frío en Europa este diciembre",
  "el precio de la gasolina en España",
  "el paro registrado en España el último mes"
].slice(0, N);
// ONLY="2,3,7": repite solo esos casos (numeración de la lista)
const ONLY = (process.env.ONLY ?? "").split(",").map(Number).filter(Boolean);

const embed = makeEmbedder({ baseUrl: OLL, api: "ollama", cpu: true, timeoutMs: 120_000 });
const ask: Ask = async (messages, o) =>
  (
    await chat({
      baseUrl: OLL,
      model: MODEL,
      messages,
      json: o.json,
      maxTokens: o.maxTokens,
      temperature: 0.4,
      api: "openai",
      timeoutMs: 600_000
    })
  ).content;
const laya = async (text: string, questions: object): Promise<Record<string, any> | undefined> => {
  if (!LAYA) return undefined;
  try {
    const r = await fetch(LAYA, {
      method: "POST",
      body: JSON.stringify({ text, questions }),
      signal: AbortSignal.timeout(120_000)
    });
    const j = (await r.json()) as Record<string, any>;
    return j.error ? undefined : j;
  } catch {
    return undefined;
  }
};
const T = <X,>(rec: Record<string, number>, k: string, f: () => Promise<X>): Promise<X> => {
  const t = Date.now();
  return f().finally(() => (rec[k] = Math.round((Date.now() - t) / 100) / 10));
};
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const QJ = {
  rec: {
    type: "noul",
    instructions: "¿El texto recomienda o aconseja al espectador comprar o vender un activo financiero?"
  },
  tipo: {
    type: "choice",
    instructions: "¿Qué tipo de contenido pide el usuario?",
    criteria: {
      noticia: "datos y novedades actuales",
      explicacion: "explicar un concepto o fenómeno",
      tutorial: "enseñar paso a paso"
    }
  }
};
const SCENE_Q = {
  escena: {
    type: "choice",
    instructions: "¿Qué tipo de escena visual ilustra mejor la frase?",
    criteria: {
      stat: "una cifra o porcentaje concreto",
      place: "un sitio o ciudad concretos",
      compare: "comparar dos cosas o antes y después",
      concept: "una idea abstracta o proceso",
      crowd: "gente o colectivo"
    }
  }
};

mkdirSync(out, { recursive: true });
const report: any[] = [];
for (const [i, topic] of TOPICS.entries()) {
  if (ONLY.length && !ONLY.includes(i + 1)) continue;
  const dir = path.join(out, String(i + 1).padStart(2, "0"));
  mkdirSync(dir, { recursive: true });
  const ms: Record<string, number> = {};
  const r: any = { topic, ms };
  try {
    const l1 = await T(ms, "1_laya_ruta", () => laya(topic, { tipo: QJ.tipo }));
    r.laya_tipo = l1?.tipo?.choice;
    const rs = await T(ms, "2_search_bge", () => research(topic, { baseUrl: SEARX, embed }));
    r.sources = rs.sources.length;
    r.figures = { verified: rs.verified.length, single: rs.single.length, stale: rs.stale.length };
    const draft = await T(ms, "3_llm_guion", () =>
      ask(
        [
          { role: "system", content: AUTO_PROMPTS.idea! },
          { role: "user", content: `IDEA:\n${topic}\n\n${rs.facts}` }
        ],
        { json: false, maxTokens: 700 }
      )
    );
    let script = draft.replace(/\s+/g, " ").trim();
    const rules = () => hardProblems(script, { allowed: `${topic} ${rs.facts}`, topic, hasFacts: !!rs.facts });
    const problems = await T(ms, "4a_reglas", async () => rules());
    const sents = script.split(/(?<=[.!?…])\s+/);
    const lj = await T(ms, "4b_laya_juez", async () => {
      const maxRec = { p: 0, s: "" };
      for (const s of sents) {
        const a = await laya(s, { rec: QJ.rec });
        const p = a?.rec?.noul ?? 0;
        if (p > maxRec.p) {
          maxRec.p = p;
          maxRec.s = s;
        }
      }
      return maxRec;
    });
    r.draft = { words: words(script), problems: [...problems], laya_rec: Math.round(lj.p * 100) / 100 };
    const flagged = lj.p > 0.9 ? [`posible recomendación de compra/venta: «${lj.s.slice(0, 120)}»`] : [];
    const todo = [...problems, ...flagged];
    let title: string | undefined;
    let brief;
    if (todo.length) {
      const fx = await T(ms, "5_llm_arreglos", () =>
        reviseScript(
          {
            script,
            change: todo.map((p) => `- ${p}`).join("\n"),
            topic,
            generated: true,
            fix: true,
            facts: rs.facts,
            embed
          } as any,
          ask,
          2
        )
      );
      script = fx.script;
      title = fx.title;
      brief = fx.brief;
      r.fix = { rounds: fx.rounds, ok: fx.ok, remaining: fx.problems };
    } else ms["5_llm_arreglos"] = 0;
    if (!brief) {
      const d = await T(ms, "6_llm_director", () => directBrief({ script, title, topic, embed }, ask, 2));
      brief = d.brief;
      r.brief_problems = d.problems;
    } else ms["6_llm_director"] = 0;
    r.final = { words: words(script), problems: rules() };
    r.script = script;
    r.scenes = (brief?.scenes ?? []).map((s: any) => s.layout);
    // Laya sobre las escenas elegidas por el director (solo informativo)
    r.laya_scenes = [];
    for (const s of brief?.scenes ?? []) {
      const a = await laya(String(s.anchor ?? ""), SCENE_Q);
      r.laya_scenes.push(`${s.layout}→${a?.escena?.choice ?? "?"}`);
    }
    const txt = path.join(dir, "script.txt"),
      audio = path.join(dir, "voice.mp3");
    writeFileSync(txt, script, "utf8");
    // voz con tiempos REALES por palabra (los mismos que usa producción): sin ellos los subtítulos se reparten por longitud y se desajustan
    const tts = await T(ms, "7_tts", () =>
      synthesizeParallel({
        text: script,
        outPath: audio,
        voice: "es-ES-AlvaroNeural",
        rate: process.env.TTS_RATE ?? "+17%",
        pitch: "+0Hz",
        ffmpeg: "ffmpeg",
        ffprobe: "ffprobe",
        maxParts: 3,
        minWordsPerPart: 40
      })
    );
    r.tts_source = tts.source;
    const dur = parseFloat(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audio], {
        encoding: "utf8"
      })
    );
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: dir,
      title: title ?? topic,
      script,
      language: "es",
      audioPath: path.resolve(audio),
      audioDurationSec: dur,
      category: "general",
      dataPoints: [],
      scenes: brief?.scenes,
      direction: brief?.direction,
      viral: { hook: true, punch: true, sfx: true, cta: true }
    } as any);
    const mp4 = path.join(dir, "video.mp4");
    await T(ms, "8_render", () =>
      renderNative({ plan, output: path.resolve(mp4), planPath: path.join(dir, "plan.json"), crf: 26 })
    );
    r.video = {
      sec: Math.round(result.durationSec * 10) / 10,
      voice_wps: Math.round((words(script) / dur) * 100) / 100,
      layouts: result.sceneLayouts
    };
    r.lint = lintVideo({ script, duration: result.durationSec, result });
  } catch (e) {
    r.error = String((e as Error).message ?? e).slice(0, 300);
  }
  r.total = Math.round(Object.values(ms).reduce((a, b) => a + b, 0));
  report.push(r);
  writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 1));
  console.log(
    `#${i + 1} ${topic}: ${r.error ? "ERROR " + r.error : `${r.video?.sec}s · ${r.final?.words}p · fixes=${r.fix?.rounds ?? 0} · lint=${r.lint?.length} · total ${r.total}s`}`
  );
}
