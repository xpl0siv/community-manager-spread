import { afterEach, describe, expect, it } from "vitest";
import { observeTokensPerSec, resetMeasuredTokensPerSec } from "@cms/ai";
import {
  autoFix,
  cleanScript,
  directBrief,
  hardProblems,
  inventedFigures,
  parseJson,
  reviseScript,
  topicDrift,
  trimToFit,
  type Ask
} from "../src/revise.js";

const body = (n: number, end = "¿Tú qué opinas?") =>
  `${Array.from({ length: n - 3 }, (_, k) => `palabra${k}`).join(" ")} ${end}`;
const GOOD = body(100);
/** Dirección válida para GOOD (palabra0 palabra1 …): anclas literales y en orden, iconos del catálogo. */
function GOOD_BRIEF(): string {
  return JSON.stringify({
    imageQueries: ["empty salt shore", "dry cracked lakebed", "worried man counting coins"],
    direction: { mood: "somber", palette: "slate" },
    scenes: [
      { layout: "hero", anchor: "palabra0 palabra1 palabra2", icons: ["bicycle"] },
      { layout: "place", anchor: "palabra30 palabra31", icons: ["pin"], keyword: "palabra30" },
      { layout: "crowd", anchor: "palabra60 palabra61", icons: ["user"] },
      { layout: "orbit", anchor: "palabra90 palabra91", icons: ["bicycle", "pin", "user"] }
    ]
  });
}
const base = {
  script: GOOD,
  topic: "Alquiler en Madrid frente a Barcelona",
  title: "Cuánto cuesta alquilar en Madrid?"
};

/** Modelo simulado: una respuesta por llamada, en orden; guarda lo que recibió. */
const fake = (replies: string[], director: string[] = [GOOD_BRIEF()]) => {
  const seen: { system: string; user: string }[] = [];
  const dir: { user: string }[] = [];
  let i = 0;
  let d = 0;
  const ask: Ask = async (m) => {
    if (m[0]!.content.startsWith("Eres el DIRECTOR")) {
      dir.push({ user: m[1]!.content });
      return director[Math.min(d++, director.length - 1)]!;
    }
    seen.push({ system: m[0]!.content, user: m[1]!.content });
    return replies[Math.min(i++, replies.length - 1)]!;
  };
  return { ask, seen, dir };
};
const apply = (guion: string, titulo: string | null = null, resumen = "ok") =>
  JSON.stringify({ guion, titulo, resumen });
const check = (cumple: boolean, falta = "") => JSON.stringify({ cumple, falta });

describe("revisión de cambios con el modelo (entender → aplicar → comprobar)", () => {
  it("entiende una petición coloquial de título y la aplica sin reglas de frases", async () => {
    const m = fake([apply(GOOD, "Alquileres en Madrid vs Barcelona", "Título cambiado"), check(true)]);
    const r = await reviseScript({ ...base, change: "Títular, Alquileres en Madrid vs Barcelona." }, m.ask);
    expect(r).toMatchObject({ ok: true, title: "Alquileres en Madrid vs Barcelona", rounds: 1, problems: [] });
    // al modelo le llega la petición tal cual, con el tema original y el título actual
    expect(m.seen[0]!.user).toContain("Títular, Alquileres en Madrid vs Barcelona.");
    expect(m.seen[0]!.user).toContain("IDEA ORIGINAL (el tema no cambia):\nAlquiler en Madrid frente a Barcelona");
    expect(m.seen[0]!.user).toContain("TÍTULO ACTUAL:\nCuánto cuesta alquilar en Madrid?");
    // y la segunda mirada (revisor) ve lo pedido y lo resultante
    expect(m.seen[1]!.user).toContain("Títular, Alquileres en Madrid vs Barcelona.");
    expect(m.seen[1]!.user).toContain("TÍTULO RESULTANTE:\nAlquileres en Madrid vs Barcelona");
  });
  it("sin petición de título conserva el actual", async () => {
    const m = fake([apply(GOOD, null), check(true)]);
    expect((await reviseScript({ ...base, change: "más corto" }, m.ask)).title).toBe(base.title);
  });
  it("si el resultado se pasa de palabras, lo rehace con ese motivo (sin gastar la revisión)", async () => {
    const m = fake([apply(body(330)), apply(GOOD), check(true)]);
    const r = await reviseScript({ ...base, change: "añade lo del precio por metro" }, m.ask);
    expect(r).toMatchObject({ ok: true, rounds: 2 });
    expect(m.seen).toHaveLength(3);
    expect(m.seen[1]!.user).toMatch(/NO CUMPLÍA[\s\S]*tiene 330 palabras y el máximo son 252/);
  });
  it("hasta 277 palabras se tolera sin avisos; 290 es un fallo y, si el modelo no lo arregla, se condensa aparte y, si no, se recorta", async () => {
    expect(hardProblems(body(270))).toEqual([]);
    expect(hardProblems(body(290)).join(" ")).toMatch(/tiene 290 palabras y el máximo son 252/);
    // el modelo se pasa en las 3 rondas; la pasada de condensado (recuento exacto) lo deja en 140
    const m = fake([apply(body(290)), apply(body(290)), apply(body(290)), body(230), check(true)]);
    const r = await reviseScript({ ...base, change: "añade lo del precio por metro" }, m.ask);
    expect(r.script.trim().split(/\s+/).length).toBe(230);
    expect(r.problems.join(" ")).not.toMatch(/palabras y el máximo/);
    expect(m.seen[3]!.user).toMatch(/tiene 290 palabras y debe tener 252/);
  });
  it("recorte sin modelo: conserva el gancho y la pregunta final", () => {
    const sents = [
      "Gancho inicial aquí.",
      ...Array.from({ length: 22 }, (_, k) => `${Array.from({ length: 15 + k }, (_, j) => `w${k}x${j}`).join(" ")}.`),
      "¿Tú qué opinas?"
    ];
    const out = trimToFit(sents.join(" "));
    expect(out.startsWith("Gancho inicial aquí.")).toBe(true);
    expect(out.endsWith("¿Tú qué opinas?")).toBe(true);
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(277);
  });
  it("si el revisor dice que no cumple, rehace con lo que faltó y avanza cuando cumple", async () => {
    const m = fake([
      apply(GOOD),
      check(false, "No menciona Barcelona, que era parte de la idea"),
      apply(GOOD, null, "Añadida Barcelona"),
      check(true)
    ]);
    const r = await reviseScript({ ...base, change: "explica también lo de Barcelona" }, m.ask);
    expect(r).toMatchObject({ ok: true, rounds: 2, summary: "Añadida Barcelona" });
    expect(m.seen[2]!.user).toContain("No menciona Barcelona");
  });
  it("si no consigue cumplir devuelve su mejor intento marcado como no cumplido (3 rondas como máximo)", async () => {
    const m = fake([apply(GOOD), check(false, "falta X")]);
    const r = await reviseScript({ ...base, change: "pide X" }, m.ask);
    expect(r.ok).toBe(false);
    expect(r.soft).toBe(true); // solo objeción del revisor: ninguna regla dura
    expect(r.rounds).toBe(3);
    expect(r.problems).toEqual(["falta X"]);
    expect(r.script).toBe(GOOD);
  });
  it("si el modelo no devuelve JSON, usa su texto como guion (limpio) y lo comprueba igual", async () => {
    const m = fake([`${GOOD.replace("palabra0", "palabra0 a终")}`, check(true)]);
    const r = await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(r.script).not.toMatch(/终/);
    expect(r.ok).toBe(true);
  });
  it("el director añade imágenes, escenas y arte ya validados contra el guion", async () => {
    const m = fake([apply(GOOD), check(true)]);
    const r = await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(r.ok).toBe(true);
    expect(r.briefProblems).toEqual([]);
    expect(r.brief?.imageQueries).toHaveLength(3);
    expect(r.brief?.direction).toEqual({ mood: "somber", palette: "slate" });
    expect(r.brief?.scenes?.map((s) => s.layout)).toEqual(["hero", "place", "crowd", "orbit"]);
    // ve el guion final y el tema, no el cambio
    expect(m.dir[0]!.user).toContain("TEMA:\nAlquiler en Madrid frente a Barcelona");
    expect(m.dir[0]!.user).toContain("GUION:\npalabra0");
  });
  it("si el director se inventa anclas, repite escena o pide cifras, se le devuelve el problema y rehace", async () => {
    const bad = JSON.stringify({
      imageQueries: ["economy"],
      scenes: [
        { layout: "hero", anchor: "esto no está en el guion", icons: ["bicycle"] },
        { layout: "stat", anchor: "palabra10", icons: [], value: 5 },
        { layout: "hero", anchor: "palabra20 palabra21", icons: ["zzzqqq"] }
      ]
    });
    const m = fake([apply(GOOD), check(true)], [bad, GOOD_BRIEF()]);
    const r = await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(m.dir).toHaveLength(2);
    expect(m.dir[1]!.user).toMatch(/PROBLEMAS[\s\S]*no es una frase literal del guion/);
    expect(m.dir[1]!.user).toMatch(/stat y compare los crea el sistema/);
    expect(m.dir[1]!.user).toMatch(/ningún icono existe en el catálogo/);
    expect(r.brief?.scenes).toHaveLength(4);
    expect(r.briefProblems).toEqual([]);
  });
  it("si el director nunca da algo válido, el guion sigue adelante sin dirección (y se dice por qué)", async () => {
    const m = fake([apply(GOOD), check(true)], ["no es json"]);
    const r = await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(r.ok).toBe(true);
    expect(r.brief).toBeUndefined();
    expect(r.briefProblems!.length).toBeGreaterThan(0);
    expect(m.dir).toHaveLength(3);
  });
  it("directBrief: la primera escena debe ir sobre el gancho y el orden de anclas es el del guion", async () => {
    const out = JSON.stringify({
      imageQueries: ["a b", "c d"],
      scenes: [
        { layout: "hero", anchor: "palabra50 palabra51", icons: ["bicycle"] },
        { layout: "place", anchor: "palabra10 palabra11", icons: ["pin"] },
        { layout: "crowd", anchor: "palabra70", icons: ["user"] },
        { layout: "orbit", anchor: "palabra90", icons: ["bicycle", "pin"] }
      ]
    });
    const d = await directBrief({ script: `Primera frase del gancho. ${GOOD}` }, fake([""], [out]).ask, 1);
    expect(d.problems.join("|")).toMatch(/va antes o en el mismo sitio/);
    expect(d.problems.join("|")).toMatch(/la primera escena no está sobre la primera frase/);
  });
  it("cifras: las que nadie dio se detectan (con cifra o con letras); las dadas y los números pequeños no", () => {
    const dado = "Alquilar en Madrid frente a Barcelona de 2025 a 2026. Sin cifras inventadas";
    expect(
      inventedFigures("En 2025 la media ronda 1.400 euros y es un 7 % más; tres hábitos y dos ciudades", dado)
    ).toEqual(["1400", "7"]);
    expect(inventedFigures("Se paga más de mil euros; setenta metros y ochenta mil personas", dado).sort()).toEqual([
      "mil",
      "ochenta",
      "setenta"
    ]);
    expect(inventedFigures("En 2025 y 2026 sube", dado)).toEqual([]);
    expect(inventedFigures("de 1.400 euros", `${dado} el guion dice 1.400 euros`)).toEqual([]);
  });
  it("tema: si el guion pierde la mayoría de las palabras de la idea, se avisa", () => {
    const idea = "El clásico Real Madrid contra Barcelona: por qué paraliza al país";
    expect(topicDrift("Dos equipos con estilos distintos: presión alta contra posesión.", idea)[0]).toMatch(
      /se aleja del tema/
    );
    expect(topicDrift("El clásico entre Real Madrid y Barcelona paraliza el país.", idea)).toEqual([]);
    expect(topicDrift("lo que sea", "")).toEqual([]);
  });
  it("si un guion escrito por el modelo trae cifras que la idea no daba, se rehace sin ellas; si lo dio la persona, se respetan", async () => {
    const con = body(100).replace("palabra5", "1.400 euros");
    const sin = body(100);
    const m = fake([apply(con), apply(sin), check(true)]);
    const r = await reviseScript(
      { script: con, change: "revisa", topic: "palabra1 palabra2 palabra3", generated: true },
      m.ask
    );
    expect(m.seen).toHaveLength(3);
    expect(m.seen[1]!.user).toMatch(/cifras que nadie ha dado \(1400\)/);
    expect(r.script).toBe(sin);
    // un guion de la persona (no generated) conserva sus cifras
    const m2 = fake([apply(con), check(true)]);
    const r2 = await reviseScript({ script: con, change: "más corto", topic: "palabra1 palabra2 palabra3" }, m2.ask);
    expect(r2.rounds).toBe(1);
    expect(r2.script).toBe(con);
  });
  it("utilidades: JSON con cercos, restos del modelo y comprobaciones duras", () => {
    expect(parseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJson("sin json")).toBeUndefined();
    expect(cleanScript("<think>x</think>Uno a终 dos.\n\n---\n\nVersión final.")).toBe("Versión final.");
    expect(hardProblems(body(80))).toEqual([]);
    expect(hardProblems(body(20))[0]).toMatch(/demasiado corto/);
    expect(hardProblems(body(80, "Fin."))).toContain("no termina con una pregunta a la audiencia");
    expect(hardProblems(`${body(80)} compra ya`).join()).toMatch(/comprar o vender/);
  });
});

describe("validador: comprar/vender solo si es una recomendación", () => {
  it("«tu dinero compra menos» pasa; «compra bitcoin ya» o «deberías vender» no", () => {
    const ok = (t: string) => hardProblems(`${body(90)} ${t}`).join(" ");
    expect(ok("Cada año tu dinero compra menos. ¿Tú qué opinas?")).not.toMatch(/comprar o vender/);
    expect(ok("El poder de compra cae. ¿Tú qué opinas?")).not.toMatch(/comprar o vender/);
    expect(ok("Compra bitcoin ya. ¿Tú qué opinas?")).toMatch(/comprar o vender/);
    expect(ok("Deberías vender tus acciones. ¿Tú qué opinas?")).toMatch(/comprar o vender/);
  });

  describe("repaso final (fix): lo que lista el sistema no cuenta como «dado por la persona»", () => {
    it("una cifra citada en los puntos pendientes no autoriza a inventarla; sin fix, lo que escribe la persona sí", async () => {
      const withNum = apply(`${body(95)} Subió un 777 por ciento. ¿Tú qué opinas?`);
      const inv = (fix: boolean) =>
        reviseScript(
          { ...base, change: "corrige: cifras que nadie ha dado (777)", fix },
          fake([withNum, withNum, withNum, body(100)]).ask,
          1
        );
      expect((await inv(true)).problems.join(" ")).toMatch(/cifras que nadie ha dado \(777/);
      expect((await inv(false)).problems.join(" ")).not.toMatch(/nadie ha dado \(777/);
    });
  });
});

describe("última barrera sin modelo (autoFix): al chat llega limpio", () => {
  it("quita frases con cifras que nadie ha dado, cierra con pregunta y respeta gancho y final", () => {
    const frase = (k: number) => `${Array.from({ length: 12 }, (_, j) => `w${k}x${j}`).join(" ")}.`;
    const sin = [frase(1), frase(2), "Subió un 777 por ciento en un día.", frase(3), frase(4), frase(5), frase(6)].join(
      " "
    );
    const out = autoFix(
      { ok: false, script: sin, title: "T", summary: "", problems: ["x"], rounds: 3 },
      { script: sin, change: "c", topic: "alquiler", generated: true }
    );
    expect(out.script).not.toMatch(/777/);
    expect(out.script).toMatch(/\?\s*$/);
    expect(out.problems.join(" ")).not.toMatch(/cifras que nadie/);
    expect(out.problems.join(" ")).not.toMatch(/pregunta/);
  });
  it("recomendación de compra: se quita la frase; solo opinión del revisor: no se toca y queda marcado soft", () => {
    const f2 = (k: number) => `${Array.from({ length: 12 }, (_, j) => `v${k}x${j}`).join(" ")}.`;
    const rec = [f2(1), f2(2), "Compra bitcoin ya mismo.", f2(3), f2(4), f2(5), f2(6), "¿Tú qué opinas?"].join(" ");
    expect(
      autoFix(
        { ok: false, script: rec, summary: "", problems: ["x"], rounds: 3 },
        { script: rec, change: "c", generated: true }
      ).script
    ).not.toMatch(/Compra bitcoin/i);
    const soft = autoFix(
      { ok: false, script: GOOD, summary: "", problems: ["el tono no es natural"], rounds: 3 },
      { script: GOOD, change: "c" }
    );
    expect(soft).toMatchObject({ soft: true, script: GOOD });
  });
});

import { snapIcons } from "../src/revise.js";
import { iconGlossary } from "@cms/icons";
describe("iconos por significado (BGE-M3)", () => {
  it("sustituye el icono que no existe por el más cercano del catálogo y no toca los válidos", async () => {
    const calls: string[][] = [];
    const target = iconGlossary().find((g) => g.key !== "bicycle" && g.key !== "doctor")!;
    // el texto «hurricane-ish» se parece al glosario de «tornado»/«storm»: vector en el eje del primer texto que contenga «storm»
    const embed = async (t: string[]) => {
      calls.push(t);
      return t.map((x, i) => (i === 0 || x === target.text ? [1, 0] : [0, 1]));
    };
    const raw = {
      scenes: [
        { layout: "hero", icons: ["bicycle", "zzqqxx-wvbnm"] },
        { layout: "duo", icons: ["doctor"] }
      ]
    };
    const out = (await snapIcons(raw, embed as any)) as typeof raw;
    expect(out.scenes[0]!.icons[0]).toBe("bicycle");
    expect(out.scenes[0]!.icons[1]).toBe(target.key);
    expect(out.scenes[1]!.icons).toEqual(["doctor"]);
    expect(raw.scenes[0]!.icons[1]).toBe("zzqqxx-wvbnm"); // no muta la entrada
    expect(await snapIcons(raw, undefined)).toBe(raw);
  });
});

describe("perfil del modelo local lento (ligero)", () => {
  afterEach(() => resetMeasuredTokensPerSec());
  it("con un modelo de ~8 tokens/s no hace segunda mirada ni usa el director del LLM", async () => {
    observeTokensPerSec(8, 300);
    const m = fake([apply(GOOD, null), check(true)]);
    const r = await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(r.ok).toBe(true);
    expect(m.seen).toHaveLength(1);
    expect(m.dir).toHaveLength(0);
  });
  it("con un modelo rápido conserva la segunda mirada", async () => {
    observeTokensPerSec(60, 300);
    const m = fake([apply(GOOD, null), check(true)]);
    await reviseScript({ ...base, change: "más corto" }, m.ask);
    expect(m.seen).toHaveLength(2);
  });
});
