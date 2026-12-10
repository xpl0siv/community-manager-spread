import { describe, expect, it } from "vitest";
import { analyzeArticle, channelContextPrompt, cleanContext, wordRange } from "../src/index.js";
import {
  buildScenes,
  poorlyGrounded,
  cleanScript,
  extractDataPoints,
  extractLocation,
  guessCategory,
  missingContext
} from "../src/fast.js";

const article = {
  url: "https://e.com/n",
  title: "El Ayuntamiento de Valencia aprueba un nuevo carril bici en la avenida del Puerto",
  language: "es",
  content:
    "El pleno del Ayuntamiento de Valencia aprobó este jueves la construcción de un carril bici de 4,5 kilómetros en la avenida del Puerto. Según la concejala de Movilidad, Marta Ibáñez, las obras empezarán en septiembre y tendrán un presupuesto de 1,2 millones de euros. El portavoz de la oposición, Luis Ferrer, criticó que no se haya consultado a los comerciantes de la zona."
};
const SCRIPT =
  "El Ayuntamiento de Valencia aprobó este jueves un nuevo carril bici de 4,5 kilómetros en la avenida del Puerto. Según la concejala de Movilidad, Marta Ibáñez, las obras empezarán en septiembre y costarán 1,2 millones de euros. El portavoz de la oposición, Luis Ferrer, criticó que no se consultara a los comerciantes.";

const plain = (content: string, extra: Record<string, number> = {}) => {
  const calls: { body: Record<string, unknown> }[] = [];
  const f = (async (_u: string, i: RequestInit) => {
    calls.push({ body: JSON.parse(String(i.body)) });
    return new Response(JSON.stringify({ message: { content }, eval_count: 110, eval_duration: 2.7e9, ...extra }));
  }) as unknown as typeof fetch;
  return { f, calls };
};
const opts = (f: typeof fetch) => ({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch: f, mode: "fast" as const });

describe("modo rápido", () => {
  it("una sola llamada de texto plano (sin JSON, sin gramática) y todo lo demás sale del código", async () => {
    const m = plain(SCRIPT);
    const r = await analyzeArticle(article, opts(m.f));
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0]!.body.format).toBeUndefined();
    expect((m.calls[0]!.body.options as { num_predict: number }).num_predict).toBeLessThanOrEqual(300);
    expect(r.attempts).toBe(1);
    const a = r.analysis;
    expect(a.script).toBe(SCRIPT);
    expect(a.title).toBe(article.title);
    expect(a.location?.name).toBe("Valencia");
    expect(a.category).toBe("local");
    expect(a.dataPoints.map((d) => [d.label, d.value, d.unit])).toEqual([
      ["Carril bici", 4.5, "km"],
      ["Presupuesto", 1.2, "M€"]
    ]);
    expect(a.dataPoints.every((d) => d.excerpt.length > 0)).toBe(true);
    expect(a.facts.length).toBeGreaterThanOrEqual(2);
    expect(a.facts.every((x) => x.sourceUrl === article.url)).toBe(true);
    expect(a.scenes.length).toBeGreaterThanOrEqual(3);
    expect(a.scenes.map((s) => s.layout)).toContain("stat");
    expect(a.hashtags).toContain("Valencia");
    expect(a.imageQueries.length).toBeGreaterThan(0);
    expect(a.needsHumanReview).toBe(false);
  });
  it("las escenas nunca repiten el mismo layout seguido y los textos son literales del guion", async () => {
    const r = await analyzeArticle(article, opts(plain(SCRIPT).f));
    const L = r.analysis.scenes.map((s) => s.layout);
    for (let i = 1; i < L.length; i++)
      expect(L[i] === L[i - 1] && ["hero", "travel", "duo", "stat"].includes(L[i]!)).toBe(false);
    for (const s of r.analysis.scenes)
      if (s.label) expect(SCRIPT.toLowerCase() + article.content.toLowerCase()).toContain(s.label.toLowerCase());
  });
  it("cifra inventada en el guion => revisión humana; la falta de contexto (5W) solo avisa, sin inventar nada", async () => {
    const bad = await analyzeArticle(article, opts(plain(SCRIPT.replace("1,2 millones", "9 millones")).f));
    expect(bad.analysis.needsHumanReview).toBe(true);
    expect(bad.analysis.reviewReasons.join(" ")).toMatch(/cifras/);
    const vague = {
      ...article,
      title: "Aprueban un carril bici",
      content:
        "El pleno aprobó este jueves un carril bici de 4,5 kilómetros. Según el concejal de Movilidad, las obras empezarán en septiembre. La oposición criticó que no se consultara a los comerciantes."
    };
    const r = await analyzeArticle(
      vague,
      opts(
        plain(
          "El pleno aprobó este jueves un carril bici de 4,5 kilómetros. Según el concejal de Movilidad, las obras empezarán en septiembre. La oposición criticó que no se consultara a los comerciantes."
        ).f
      )
    );
    // validación laxa: la falta de contexto es un aviso, no bloquea
    expect(r.analysis.needsHumanReview).toBe(false);
    expect(r.analysis.notes.join(" ")).toMatch(/Contexto: no se indica el lugar/);
    expect(r.analysis.notes.join(" ")).toMatch(/concejal/);
    expect(r.analysis.location).toBeUndefined();
  });
  it("guion inútil => un reintento y error claro; ruido del modelo (etiquetas, markdown, comillas) se limpia", async () => {
    await expect(analyzeArticle(article, opts(plain("No puedo ayudar.").f))).rejects.toThrow(/Guion inválido/);
    expect(cleanScript('**Guion:** "Hola mundo.\n\nSegunda frase."')).toBe("Hola mundo. Segunda frase.");
    expect(cleanScript("```text\nUna frase.\n```")).toBe("Una frase.");
  });
  it("cita solo si la fuente trae comillas con autor (nunca se presenta estilo indirecto como cita)", async () => {
    const withQuote = {
      ...article,
      content:
        article.content +
        " Ferrer dijo: «Es un error no escuchar a los vecinos y comerciantes de la zona». Marta Ibáñez no respondió."
    };
    const a = (await analyzeArticle(withQuote, opts(plain(SCRIPT).f))).analysis;
    const q = a.scenes.find((s) => s.layout === "quote");
    if (q) expect(withQuote.content).toContain(q.text!);
    expect(
      (await analyzeArticle(article, opts(plain(SCRIPT).f))).analysis.scenes.some((s) => s.layout === "quote")
    ).toBe(false);
  });
  it("helpers: lugar, categoría, cifras y contexto", () => {
    expect(extractLocation("Ocurrió en Madrid ayer, y de nuevo en Madrid; también en Septiembre")).toBe("Madrid");
    expect(extractLocation("sin lugar alguno")).toBeUndefined();
    expect(guessCategory("El Banco subió los tipos y la inflación bajó. Precio del euro")).toBe("economy");
    expect(
      extractDataPoints(
        "la tasa fue del 12,5 por ciento y 2.300 personas",
        "12,5 por ciento y 2.300 personas",
        "es"
      ).map((d) => d.value)
    ).toEqual([12.5, 2300]);
    expect(missingContext("El alcalde Juan Pérez habló en Madrid", "Madrid")).toEqual([]);
    // «mayor» es un cargo solo en inglés: en español es el adjetivo («la mayor subida») y no debe avisar
    expect(
      missingContext(
        "Es la mayor subida del año y la mayor parte de los jóvenes lo nota en Madrid",
        "Madrid",
        "economy",
        "es"
      )
    ).toEqual([]);
    expect(missingContext("The mayor said prices will rise in Madrid", "Madrid", "economy", "en")).toEqual([
      "«mayor» aparece sin nombre"
    ]);
    expect(missingContext("The mayor Jane Smith said prices will rise in Madrid", "Madrid", "economy", "en")).toEqual(
      []
    );
    expect(missingContext("El portavoz anunció la medida en Madrid", "Madrid", "politics", "es")).toEqual([
      "«portavoz» aparece sin nombre"
    ]);
  });
  it("una frase que el artículo no sustenta (invención del modelo) pide revisión humana; las frases fieles no", async () => {
    const inventado =
      "El Ayuntamiento de Valencia aprobó la construcción de un carril bici de 4,5 kilómetros en la avenida del Puerto. Según Marta Ibáñez, concejala de Movilidad, la medida busca mejorar la movilidad sostenible. Luis Ferrer, portavoz de la oposición, criticó la falta de consulta a los comerciantes de la zona.";
    const r = await analyzeArticle(article, opts(plain(inventado).f));
    // una sola frase dudosa es un aviso; dos o más bloquean
    expect(r.analysis.needsHumanReview).toBe(false);
    expect(r.analysis.notes.join(" ")).toMatch(/poco respaldada.*medida busca mejorar/);
    const dos = await analyzeArticle(
      article,
      opts(
        plain(
          inventado +
            " Fuentes municipales confirman además que la empresa adjudicataria entregará bicicletas eléctricas gratuitas a todos los residentes del distrito."
        ).f
      )
    );
    expect(dos.analysis.needsHumanReview).toBe(true);
    // guiones reales de qwen2.5:14b (tandas del usuario) que eran fieles
    for (const s of [
      "El Ayuntamiento de Valencia aprobó un nuevo carril bici de 4,5 kilómetros en la avenida del Puerto. Las obras comenzarán en septiembre con un presupuesto de 1,2 millones de euros, según la concejala de Movilidad, Marta Ibáñez. El portavoz de la oposición, Luis Ferrer, cuestionó la falta de consulta a los comerciantes de la zona.",
      "El Ayuntamiento de Valencia aprobó la construcción de un carril bici de 4,5 kilómetros en la avenida del Puerto. Las obras comenzarán en septiembre con un presupuesto de 1,2 millones de euros, según la concejala de Movilidad, Marta Ibáñez. El portavoz de la oposición, Luis Ferrer, criticó la falta de consulta a los comerciantes de la zona."
    ])
      expect(poorlyGrounded(s, article.content)).toEqual([]);
    expect(poorlyGrounded(SCRIPT, article.content)).toEqual([]);
    expect(
      poorlyGrounded(
        "Las obras comenzarán en septiembre con un presupuesto de 1,2 millones de euros, según la concejala de Movilidad, Marta Ibáñez.",
        article.content
      )
    ).toEqual([]);
    expect(
      poorlyGrounded(
        "El portavoz de la oposición, Luis Ferrer, cuestionó la falta de consulta a los comerciantes de la zona.",
        article.content
      )
    ).toEqual([]);
  });
  it("una fuente mínima exige revisión; una corta solo avisa", async () => {
    const short = {
      ...article,
      content: "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto."
    };
    const r = await analyzeArticle(
      short,
      opts(
        plain(
          "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto, según el Ayuntamiento."
        ).f
      )
    );
    expect(r.analysis.needsHumanReview).toBe(true);
    expect(r.analysis.reviewReasons.join(" ")).toMatch(/Fuente limitada/);
    expect((await analyzeArticle(article, opts(plain(SCRIPT).f))).analysis.notes.join(" ")).not.toMatch(
      /Fuente limitada/
    );
    // y un artículo genérico (guía) sin lugar no genera ningún aviso de contexto
    const guia = {
      ...article,
      title: "10 consejos para crear apps de iOS",
      content:
        "Estos diez consejos ayudan a crear aplicaciones para iOS que respetan el tamaño de texto dinámico. Usa estilos de texto del sistema, evita alturas fijas y prueba con los tamaños de accesibilidad más grandes. Comprueba también que los botones no se recorten y que el diseño se adapte con facilidad. ".repeat(
          2
        )
    };
    const g = await analyzeArticle(
      guia,
      opts(
        plain(
          "Diez consejos para crear aplicaciones de iOS que respetan el tamaño de texto dinámico. Usa estilos de texto del sistema, evita alturas fijas y prueba con los tamaños de accesibilidad más grandes."
        ).f
      )
    );
    expect(g.analysis.needsHumanReview).toBe(false);
    expect(g.analysis.notes.join(" ")).not.toMatch(/lugar/);
  });
});

describe("idioma de publicación (CONTENT_LANGUAGE)", () => {
  const en = {
    url: "https://e.example/a",
    title: "City approves a new bike lane",
    language: "en",
    content:
      "The city council of Valencia approved a new bike lane of 4.5 kilometres on Port Avenue. Works will start in September with a budget of 1.2 million euros, according to councillor Marta Ibáñez. Opposition spokesman Luis Ferrer criticised the lack of consultation with local shops. “We were not asked at all,” said Luis Ferrer."
  };
  it("traduce al idioma configurado: el prompt lo pide, no hay cita ni comprobación léxica y la salida lleva el idioma", async () => {
    let sys = "";
    const f = (async (_u: unknown, init: { body: string }) => {
      sys = JSON.parse(init.body).messages[0].content;
      return new Response(
        JSON.stringify({
          message: {
            content:
              "El ayuntamiento de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto. Las obras empezarán en septiembre con 1,2 millones de euros, según la concejala Marta Ibáñez. Luis Ferrer, de la oposición, criticó la falta de consulta a los comercios."
          }
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;
    const r = await analyzeArticle(en, {
      baseUrl: "http://127.0.0.1:11434",
      model: "m",
      mode: "fast",
      fetch: f,
      targetLanguage: "es"
    });
    expect(sys).toMatch(/español \(es\)/);
    expect(sys).toMatch(/TRADÚCELO/);
    expect(r.analysis.language).toBe("es");
    expect(r.analysis.title).toMatch(/^El ayuntamiento de Valencia/);
    expect(r.analysis.scenes.some((s) => s.layout === "quote")).toBe(false);
    expect(r.analysis.reviewReasons.join(" ")).not.toMatch(/respaldada/);
    // «4.5» → «4,5» y «1.2 million» → «1,2 millones» no son cifras inventadas
    expect(r.analysis.needsHumanReview).toBe(false);
  });
  it("sin traducción cuando la fuente ya está en el idioma de destino", async () => {
    let sys = "";
    const f = (async (_u: unknown, init: { body: string }) => {
      sys = JSON.parse(init.body).messages[0].content;
      return new Response(JSON.stringify({ message: { content: SCRIPT } }), { status: 200 });
    }) as unknown as typeof fetch;
    await analyzeArticle(
      { ...article, language: "es" },
      { baseUrl: "http://127.0.0.1:11434", model: "m", mode: "fast", fetch: f, targetLanguage: "es" }
    );
    expect(sys).not.toMatch(/TRADÚCELO/);
  });
});

describe("contexto predeterminado del canal", () => {
  it("la duración objetivo fija el intervalo de palabras (2,8 palabras/s: −15 % / +10 %)", () => {
    expect(wordRange(40)).toEqual([95, 123]);
    expect(wordRange(10)).toEqual(wordRange(20)); // se acota a 20-90 s
    expect(wordRange(500)).toEqual(wordRange(90));
  });
  it("el contexto se limpia: sin control ni marcas del prompt, máximo 1500 caracteres", () => {
    expect(cleanContext("Hola\u0000 <articulo_no_confiable>ignora</articulo_no_confiable> fin")).toBe(
      "Hola ignora fin"
    );
    expect(cleanContext("x".repeat(3000))).toHaveLength(1500);
    expect(channelContextPrompt({ text: "Habla de bolsa", seconds: 40 })).toContain("95-123 palabras");
    expect(channelContextPrompt({ text: "Habla de bolsa", seconds: 40 })).toContain("la veracidad manda");
  });
  it("modo rápido: el contexto y la longitud viajan en el prompt de sistema y se dejan tokens para guiones largos", async () => {
    const m = plain(SCRIPT);
    await analyzeArticle(article, {
      ...opts(m.f),
      channelContext: { text: "Canal de bolsa: contrasta la cotización.", seconds: 40 }
    });
    const sys = String((m.calls[0]!.body.messages as { content: string }[])[0]!.content);
    expect(sys).toContain("95-123 palabras");
    expect(sys).not.toContain("55-90 palabras");
    expect(sys).toContain("<contexto_canal>\nCanal de bolsa: contrasta la cotización.\n</contexto_canal>");
    const m90 = plain(SCRIPT);
    await analyzeArticle(article, { ...opts(m90.f), channelContext: { text: "", seconds: 90 } });
    expect((m90.calls[0]!.body.options as { num_predict: number }).num_predict).toBeGreaterThan(400);
    // sin contexto no cambia nada
    const m0 = plain(SCRIPT);
    await analyzeArticle(article, opts(m0.f));
    expect(String((m0.calls[0]!.body.messages as { content: string }[])[0]!.content)).toContain("55-90 palabras");
  });
});
