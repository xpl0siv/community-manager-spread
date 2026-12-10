import { describe, expect, it } from "vitest";
import { analyzeArticle, checkBrief, literalBrief, literalContent, literalScript, parseBrief } from "../src/index.js";

const SCRIPT =
  "¿Y si un día te acercas al mar Muerto y ya no hay agua? Solo salmuera, roca y un paisaje muerto extendiéndose. El nivel ha bajado más de treinta metros y sigue cayendo. Una parte es natural, pero la otra tiene nombre de hombre. Israel, Jordania y Palestina bombean agua del mar y del Jordán. Los sumideros tragan lo que hay debajo y el mar se retrae en silencio. ¿Crees que se puede frenar a tiempo o ya es irreversible?";
const BRIEF = {
  imageQueries: ["dry cracked lakebed", "empty salt shore", "sinkhole in desert"],
  direction: { mood: "somber", palette: "slate", background: "spotlight", transition: "fade" },
  scenes: [
    { layout: "hero", anchor: "te acercas al mar Muerto", icons: ["water"] },
    { layout: "place", anchor: "Israel, Jordania y Palestina", icons: ["pin"], keyword: "Jordania" },
    { layout: "crowd", anchor: "el mar se retrae en silencio", icons: ["user"] }
  ]
};
const opts = { baseUrl: "http://x", model: "m", fetch: (async () => new Response("{}")) as unknown as typeof fetch };
const art = (content: string) => ({
  url: "https://auto.local/x",
  title: "El mar Muerto se seca",
  language: "es",
  content
});

describe("dirección propuesta por el LLM para un guion literal", () => {
  it("viaja dentro del texto del guion sin cambiar el guion y se recupera", () => {
    const c = literalContent(SCRIPT, undefined, BRIEF);
    expect(literalScript(c)).toBe(SCRIPT);
    expect(literalBrief(c)).toEqual(BRIEF);
    expect(literalBrief(literalContent(SCRIPT))).toBeUndefined();
    expect(literalBrief("texto cualquiera")).toBeUndefined();
  });
  it("manda sobre las heurísticas: imágenes, arte y escenas (verificadas contra el guion)", async () => {
    const r = await analyzeArticle(art(literalContent(SCRIPT, undefined, BRIEF)), opts);
    const a = r.analysis;
    expect(a.imageQueries.slice(0, 3)).toEqual(BRIEF.imageQueries);
    expect(a.direction).toMatchObject({
      mood: "somber",
      palette: "slate",
      background: "spotlight",
      transition: "fade"
    });
    expect(a.scenes.map((s) => s.layout).slice(0, 3)).toEqual(["hero", "place", "crowd"]);
    expect(a.scenes[0]!.anchor).toBe("te acercas al mar Muerto");
    expect(a.script).toBe(SCRIPT);
  });
  it("sin dirección todo sigue igual (heurísticas); una dirección rota se ignora sin romper nada", async () => {
    const plain = (await analyzeArticle(art(literalContent(SCRIPT)), opts)).analysis;
    expect(plain.direction).toEqual({ palette: "auto", mood: "auto", background: "auto", transition: "auto" });
    const broken = (
      await analyzeArticle(
        art(
          literalContent(SCRIPT, undefined, {
            scenes: [{ layout: "nope" }],
            direction: { mood: "feo" },
            imageQueries: [3]
          })
        ),
        opts
      )
    ).analysis;
    expect(broken.direction).toEqual(plain.direction);
    expect(broken.imageQueries).toEqual(plain.imageQueries);
  });
  it("checkBrief: ancla literal y en orden, iconos reales, variedad, gancho primero, sin cifras pedidas", () => {
    const ok = checkBrief(BRIEF, SCRIPT);
    expect(ok.problems, JSON.stringify(ok.problems)).toEqual([]);
    expect(ok.brief.scenes).toHaveLength(3);
    const bad = checkBrief(
      {
        imageQueries: ["x y"],
        scenes: [
          { layout: "hero", anchor: "el nivel ha bajado", icons: ["water"] },
          { layout: "hero", anchor: "bombean agua", icons: ["water"] },
          { layout: "stat", anchor: "treinta metros", value: 30 },
          { layout: "orbit", anchor: "inventada total", icons: ["water"] },
          { layout: "crowd", anchor: "sumideros tragan", icons: ["qqqzzz"] }
        ]
      },
      SCRIPT
    ).problems.join(" | ");
    expect(bad).toMatch(/primera escena no está sobre la primera frase/);
    expect(bad).toMatch(/mismo layout/);
    expect(bad).toMatch(/stat y compare los crea el sistema/);
    expect(bad).toMatch(/no es una frase literal/);
    expect(bad).toMatch(/ningún icono existe/);
    expect(bad).toMatch(/hacen falta 3 imageQueries|faltan imageQueries/);
    // place solo con un lugar literal del guion; la paleta de bolsa se descarta
    const pl = checkBrief(
      {
        imageQueries: ["a b", "c d"],
        direction: { palette: "gold", mood: "calm" },
        scenes: [{ layout: "place", anchor: "te acercas al mar Muerto", icons: ["pin"], keyword: "la luz" }]
      },
      SCRIPT
    );
    expect(pl.problems.join("|")).toMatch(/place solo para un lugar nombrado/);
    expect(pl.brief.direction).toEqual({ mood: "calm" });
    // steps/orbit/duo/headline: las mismas exigencias que verifyScenes (si no, se descartarían sin decir nada)
    const strict = checkBrief(
      {
        imageQueries: ["a b", "c d", "e f"],
        scenes: [
          { layout: "hero", anchor: "te acercas al mar Muerto", icons: ["water"] },
          { layout: "steps", anchor: "Una parte es natural", icons: [] },
          { layout: "orbit", anchor: "Israel, Jordania y Palestina", icons: ["water", "pin"] },
          { layout: "duo", anchor: "los sumideros tragan", icons: ["water"] },
          { layout: "headline", anchor: "el mar se retrae", text: "frase que no está" }
        ]
      },
      SCRIPT
    ).problems.join(" | ");
    expect(strict).toMatch(/steps necesita 2-4 items/);
    expect(strict).toMatch(/orbit necesita de 3 a 5 iconos/);
    expect(strict).toMatch(/duo necesita 2 iconos/);
    expect(strict).toMatch(/headline necesita/);
    const good = checkBrief(
      {
        imageQueries: ["a b", "c d", "e f"],
        scenes: [
          { layout: "hero", anchor: "te acercas al mar Muerto", icons: ["water"] },
          {
            layout: "steps",
            anchor: "Una parte es natural",
            items: [
              { label: "Una parte es natural" },
              { label: "la otra tiene nombre de hombre" },
              { label: "inventado" }
            ]
          },
          { layout: "crowd", anchor: "el mar se retrae", icons: ["user"] }
        ]
      },
      SCRIPT
    );
    expect(good.problems).toEqual([]);
    expect(good.brief.scenes![1]!.items!.map((i) => i.label)).toEqual([
      "Una parte es natural",
      "la otra tiene nombre de hombre"
    ]);
    expect(parseBrief("x")).toEqual({});
  });
});

import { guessCategory } from "../src/fast.js";
describe("categoría del vídeo", () => {
  it("un huracán o un volcán son ciencia aunque el guion compare con un estadio de fútbol", () => {
    expect(
      guessCategory(
        "Cómo se forma un huracán en el Atlántico: tiene más energía que un estadio de fútbol lleno. La tormenta crece."
      )
    ).toBe("science");
    expect(guessCategory("Por qué los volcanes de Islandia entran en erupción tan seguido")).toBe("science");
    expect(guessCategory("El Real Madrid ganó la liga con un gol en el estadio")).toBe("sports");
  });
});

describe("reparto de escenas", () => {
  it("una escena que cubre más de ≈ 45 palabras sin cambiar se devuelve al director", () => {
    const script = Array.from({ length: 100 }, (_, k) => `palabra${k}`).join(" ") + " ¿Tú qué opinas?";
    const mk = (anchors: [string, string][]) => ({
      imageQueries: ["a b", "c d", "e f"],
      scenes: anchors.map(([layout, anchor]) => ({ layout, anchor, icons: ["bicycle"] }))
    });
    const pobre = checkBrief(
      mk([
        ["hero", "palabra0 palabra1"],
        ["rise", "palabra10 palabra11"],
        ["crowd", "palabra20 palabra21"]
      ]),
      script
    );
    expect(pobre.problems.join(" ")).toMatch(/la escena 3 \(crowd\) dura unas \d+ palabras/);
    const bien = checkBrief(
      mk([
        ["hero", "palabra0 palabra1"],
        ["rise", "palabra30 palabra31"],
        ["crowd", "palabra60 palabra61"],
        ["fall", "palabra85 palabra86"]
      ]),
      script
    );
    expect(bien.problems.join(" ")).not.toMatch(/dura unas/);
  });
});
