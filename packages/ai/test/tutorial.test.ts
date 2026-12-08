import { parseBlockJson, rolesByOrder } from "../src/tutorial-write.js";
import { describe, expect, it } from "vitest";
import { analyzeArticle } from "../src/index.js";
import {
  checkTutorialScript,
  isTutorialText,
  tutorialDefs,
  tutorialNames,
  tutorialSystem,
  tutorialWords
} from "../src/tutorial.js";

const content = [
  "TUTORIAL DE BOLSA (tema libre, sin contraste de fuentes: es una explicación didáctica, no una noticia).",
  "CONCEPTOS_IDS: support,macd",
  "OBJETIVO: explica con palabras sencillas…",
  "CONCEPTOS:",
  "- Soporte [support]: Nivel de precio donde las compras han frenado varias veces las caídas.",
  "  · Analogía: Como el suelo de una habitación.",
  "  · Cómo se ve: Una línea horizontal que los mínimos tocan varias veces.",
  "  · En pantalla (habla solo de esto, en este orden): velas de ejemplo; una línea horizontal de nivel",
  "- MACD [macd]: Resta de dos medias exponenciales con su línea de señal y un histograma.",
  "REGLAS: no inventes precios, cifras de mercado ni fechas."
].join("\n");

const GOOD =
  "¿Alguna vez has visto que el precio cae y se detiene siempre en el mismo sitio? Eso tiene nombre. " +
  "El soporte es como el suelo de una habitación: un nivel donde las compras frenan las caídas. " +
  "En el gráfico lo ves como una línea horizontal tocada varias veces por los mínimos. " +
  "Si el precio rebota ahí, el nivel gana peso; si lo pierde, cuidado, el suelo se ha roto. " +
  "El error típico es dibujarlo con un solo toque: necesitas varios. Regla práctica: cuantas más veces aguanta, más importa. " +
  "Ahora el MACD, que mide el impulso. Resta dos medias exponenciales, una rápida y otra lenta, y las compara con su línea de señal. " +
  "Imagina dos corredores: cuando el rápido adelanta al lento, el impulso cambia. En el gráfico verás dos líneas y un histograma. " +
  "Si la línea cruza por encima de la señal, suele indicar impulso al alza; por debajo, a la baja. " +
  "Falla en mercados laterales, donde da muchas señales falsas, así que confírmalo con otras herramientas. " +
  "Juntos, el soporte te da el lugar y el MACD el impulso. Recuerda: esto es educativo, no un consejo de inversión. ¿Qué concepto te gustaría ver después?";

describe("guionista de tutoriales", () => {
  it("lee los conceptos del texto base y distingue un tutorial de una noticia", () => {
    expect(isTutorialText(content)).toBe(true);
    expect(isTutorialText("El pleno aprobó un carril bici")).toBe(false);
    expect(tutorialNames(content)).toEqual(["Soporte", "MACD"]);
  });
  it("lee la ficha didáctica de cada concepto y se la da al guionista del bloque", async () => {
    const d = tutorialDefs(content);
    expect(d[0]).toMatchObject({ name: "Soporte" });
    expect(d[0]!.spec).toBe(
      "Analogía: Como el suelo de una habitación. Cómo se ve: Una línea horizontal que los mínimos tocan varias veces. En pantalla (habla solo de esto, en este orden): velas de ejemplo; una línea horizontal de nivel"
    );
    expect(d[1]!.spec).toBe("");
  });
  it("más conceptos, más palabras (65 por concepto + 75 de gancho y cierre)", () => {
    expect(tutorialWords(1)).toEqual([140, 200]);
    expect(tutorialWords(2)[0]).toBe(205);
    expect(tutorialWords(3)[0]).toBeGreaterThan(tutorialWords(2)[0]);
    expect(tutorialWords(9)).toEqual(tutorialWords(4)); // tope de 4
  });
  it("el prompt exige gancho, un bloque por concepto con analogía, cómo se ve, cómo se lee, cuándo falla y regla práctica, y cierre con pregunta", () => {
    const p = tutorialSystem(2);
    for (const w of [
      "Gancho",
      "analogía",
      "cómo se ve en el gráfico",
      "cuándo falla",
      "regla práctica",
      "pregunta a la audiencia",
      "205-265",
      "nunca digas «compra» ni «vende»"
    ])
      expect(p).toContain(w);
  });
  it("el arnés acepta un buen guion y detecta: concepto sin nombrar, demasiado corto, sin pregunta final, recomendaciones y frases largas", () => {
    expect(checkTutorialScript(GOOD, ["Soporte", "MACD"])).toEqual([]);
    expect(checkTutorialScript(GOOD.replace(/MACD/g, "indicador"), ["Soporte", "MACD"]).join(" ")).toMatch(
      /no nombra el concepto «MACD»/
    );
    expect(checkTutorialScript("El soporte y el MACD son útiles. ¿Y tú?", ["Soporte", "MACD"]).join(" ")).toMatch(
      /demasiado corto/
    );
    expect(
      checkTutorialScript(GOOD.replace(/¿Qué concepto[^?]*\?/, "Hasta pronto."), ["Soporte", "MACD"]).join(" ")
    ).toMatch(/pregunta/);
    expect(checkTutorialScript(GOOD + " Te recomiendo comprar ya.", ["Soporte", "MACD"]).join(" ")).toMatch(
      /recomienda comprar/
    );
    const long = "palabra ".repeat(30).trim() + ". ";
    expect(checkTutorialScript(long + GOOD, ["Soporte", "MACD"]).join(" ")).toMatch(/frase\(s\) de más de 28 palabras/);
  });
});

const HOOK =
  "¿Alguna vez has visto que el precio cae y se detiene siempre en el mismo sitio? Hoy vas a entender por qué ocurre y cómo leer los cambios de impulso.";
const BLOCK: Record<string, string> = {
  Soporte:
    "El soporte es como el suelo de una habitación: un nivel de precio donde las compras han frenado varias veces las caídas. En el gráfico lo ves como una línea horizontal que los mínimos tocan una y otra vez. Si el precio rebota ahí, el nivel gana peso. Si lo pierde, el suelo se ha roto y suele ser una señal de debilidad. El error típico es dibujarlo con un solo toque, y necesitas varios. Regla práctica: cuantas más veces aguanta, más importa.",
  MACD: "Ahora el MACD, que mide el impulso. Resta dos medias exponenciales, una rápida y otra lenta, y compara el resultado con su línea de señal. Imagina dos corredores: cuando el rápido adelanta al lento, el impulso cambia. En el gráfico verás dos líneas y un histograma. Si la línea cruza por encima de la señal, suele indicar impulso al alza. Falla en mercados laterales, donde da muchas señales falsas. Regla práctica: confírmalo siempre con otra herramienta."
};
const OUTRO =
  "El soporte te da el lugar y el MACD te da el impulso. Recuerda que esto es contenido educativo y no un consejo de inversión. ¿Qué concepto te gustaría ver después?";

const ROLES6 = ["definicion", "analogia", "se_ve", "se_lee", "falla", "regla"];
const toJson = (text: string) =>
  JSON.stringify({
    frases: (text.match(/[^.!?…]+[.!?…]*/g) ?? [text]).map((t, i) => ({ rol: ROLES6[Math.min(i, 5)], texto: t.trim() }))
  });

describe("analizador rápido con un tutorial", () => {
  const article = { url: "https://topic.local/t", title: "Soporte y MACD", language: "es", content };
  type Call = { system: string; messages: { role: string; content: string }[]; predict: number; json?: boolean };
  /** Modelo simulado: responde según la parte pedida (gancho, bloque de un concepto o cierre); `override` permite fallar a propósito. */
  const mock = (override: (kind: string, attempt: number) => string | undefined = () => undefined) => {
    const calls: Call[] = [];
    const seen: Record<string, number> = {};
    const f = (async (_u: string, i: RequestInit) => {
      const b = JSON.parse(String(i.body));
      const system: string = b.messages[0].content;
      const kind = /SOLO el gancho/.test(system)
        ? "hook"
        : /SOLO el cierre/.test(system)
          ? "outro"
          : (/explica «([^»]+)»/.exec(system)?.[1] ?? "?");
      seen[kind] = (seen[kind] ?? 0) + 1;
      calls.push({
        system,
        messages: b.messages,
        predict: b.options.num_predict,
        json: b.format === "json" ? true : undefined
      });
      const text =
        override(kind, seen[kind]!) ?? (kind === "hook" ? HOOK : kind === "outro" ? OUTRO : toJson(BLOCK[kind]!));
      return new Response(JSON.stringify({ message: { content: text }, eval_count: 100, eval_duration: 2e9 }));
    }) as unknown as typeof fetch;
    return { f, calls };
  };
  const o = (f: typeof fetch) => ({
    baseUrl: "http://127.0.0.1:11434",
    model: "m",
    fetch: f,
    mode: "fast" as const,
    targetLanguage: "es"
  });

  it("escribe por partes (gancho, un bloque por concepto, cierre), ensambla un guion largo y no lo trata como una noticia", async () => {
    const m = mock();
    const r = await analyzeArticle(article, { ...o(m.f), channelContext: { text: "Sé breve", seconds: 30 } });
    expect(m.calls).toHaveLength(4); // gancho + 2 bloques + cierre
    expect(m.calls.every((c) => /profesor de bolsa/.test(c.system) && !/Sé breve/.test(c.system))).toBe(true);
    expect(m.calls[1]!.system).toMatch(/definición de apoyo: Nivel de precio donde las compras/);
    expect(m.calls[1]!.system).toMatch(/Ficha de apoyo — Analogía: Como el suelo de una habitación/);
    expect(m.calls[2]!.system).toMatch(/une con lo anterior/); // el segundo bloque enlaza con el primero
    const words = r.analysis.script.split(/\s+/).length;
    expect(words).toBeGreaterThan(190);
    expect(r.analysis.script.indexOf("soporte")).toBeLessThan(r.analysis.script.indexOf("MACD"));
    expect(r.analysis.script.trim().endsWith("?")).toBe(true);
    expect(r.attempts).toBe(4);
    expect(r.analysis.reviewReasons.join(" ")).not.toMatch(/poco respaldada/);
    expect(checkTutorialScript(r.analysis.script, ["Soporte", "MACD"])).toEqual([]);
  });
  it("un bloque que no nombra su concepto o es muy corto se reescribe solo ese bloque, con los avisos", async () => {
    const m = mock((kind, n) => (kind === "MACD" && n === 1 ? "Mide el impulso y ya." : undefined));
    const r = await analyzeArticle(article, o(m.f));
    expect(m.calls).toHaveLength(5); // un reintento, solo del bloque de MACD
    const retry = m.calls.filter((c) => /explica «MACD»/.test(c.system))[1]!;
    expect(retry.messages.at(-1)!.content).toMatch(/no nombra el concepto «MACD»/);
    expect(r.analysis.script).toContain("dos corredores");
    expect(r.analysis.notes.join(" ")).not.toMatch(/Tutorial:/);
  });
  it("si un bloque sigue mal tras las correcciones se acepta el mejor y se deja un aviso para la revisión", async () => {
    const m = mock((kind) => (kind === "MACD" ? "Algo breve sobre el indicador." : undefined));
    const r = await analyzeArticle(article, o(m.f));
    expect(m.calls.filter((c) => /explica «MACD»/.test(c.system))).toHaveLength(3);
    expect(r.analysis.notes.join(" ")).toMatch(/Tutorial: el bloque de «MACD»/);
  });
  it("guion visual: la ficha dice qué se ve en pantalla; un bloque que no EMPIEZA ninguna frase por el nombre se reescribe", async () => {
    const m = mock((kind, n) =>
      kind === "Soporte" && n === 1
        ? toJson(
            BLOCK.Soporte!.replace(
              "El soporte es como el suelo",
              "Piensa en el suelo; así es el soporte, como el suelo"
            )
          )
        : undefined
    );
    await analyzeArticle(article, o(m.f));
    const sop = m.calls.filter((c) => /explica «Soporte»/.test(c.system));
    expect(sop[0]!.system).toMatch(/En pantalla \(habla solo de esto, en este orden\)/);
    expect(sop[0]!.system).toMatch(/EMPIEZA la frase por su nombre exacto «Soporte»/);
    expect(sop).toHaveLength(2);
    expect(sop[1]!.messages.at(-1)!.content).toMatch(/ninguna frase empieza por «Soporte»/);
  });
  it("si el cierre no termina con una pregunta, se añade una de plantilla y se avisa (el vídeo no se corta en seco)", async () => {
    const m = mock((kind) =>
      kind === "outro" ? "El soporte te da el lugar y el MACD el impulso. Es contenido educativo." : undefined
    );
    const r = await analyzeArticle(article, o(m.f));
    expect(r.analysis.script.trim()).toMatch(/¿Cuál de estos 2 conceptos te cuesta más\? Te leo en comentarios\.$/);
    expect(r.analysis.notes.join(" ")).toMatch(/se añadió una de plantilla/);
    expect(r.analysis.lesson!.parts.at(-1)!.sentences.at(-1)!.role).toBe("cierre");
  });
  it("devuelve el PLAN DE CLASE: gancho, un bloque por concepto con el papel de cada frase y cierre; las frases son el guion", async () => {
    const m = mock();
    const r = await analyzeArticle(article, o(m.f));
    const lesson = r.analysis.lesson!;
    expect(lesson.parts.map((p) => p.kind)).toEqual(["hook", "block", "block", "outro"]);
    expect(lesson.parts.filter((p) => p.kind === "block").map((p) => [p.concept, p.label])).toEqual([
      ["support", "Soporte"],
      ["macd", "MACD"]
    ]);
    const sop = lesson.parts[1]!;
    expect(sop.sentences.map((x) => x.role).slice(0, 6)).toEqual([
      "definicion",
      "analogia",
      "se_ve",
      "se_lee",
      "falla",
      "regla"
    ]);
    expect(lesson.parts[0]!.sentences.every((x) => x.role === "gancho")).toBe(true);
    expect(lesson.parts[3]!.sentences[0]!.role).toBe("puente");
    expect(lesson.parts[3]!.sentences.at(-1)!.role).toBe("cierre");
    const joined = lesson.parts.flatMap((p) => p.sentences.map((x) => x.text)).join(" ");
    expect(joined.replace(/\s+/g, " ")).toBe(r.analysis.script.replace(/\s+/g, " "));
    // se pidió JSON a la API (formato json) solo para los bloques
    expect(m.calls.map((c) => c.json)).toEqual([undefined, true, true, undefined]);
  });
  it("si el modelo no devuelve JSON se usa el texto plano con los papeles por orden y se avisa", async () => {
    const m = mock((kind) => (kind === "MACD" ? BLOCK.MACD : undefined));
    const r = await analyzeArticle(article, o(m.f));
    const macd = r.analysis.lesson!.parts[2]!;
    expect(macd.sentences.map((x) => x.role).slice(0, 3)).toEqual(["definicion", "analogia", "se_ve"]);
    expect(r.analysis.notes.join(" ")).toMatch(/bloque de «MACD» no llegó en JSON/);
  });
});

describe("lectura tolerante del JSON de un bloque", () => {
  const ok = JSON.stringify({
    frases: [
      { rol: "definicion", texto: "Una." },
      { rol: "se_ve", texto: " Dos   cosas. " }
    ]
  });
  it("acepta vallas de código, texto alrededor y comillas tipográficas", () => {
    expect(parseBlockJson("```json\n" + ok + "\n```")!.map((x) => x.text)).toEqual(["Una.", "Dos cosas."]);
    expect(parseBlockJson("Aquí tienes: " + ok + " ¡Suerte!")).toHaveLength(2);
    expect(parseBlockJson("{“frases”:[{“rol”:“regla”,“texto”:“Ok.”}]}")![0]).toEqual({ role: "regla", text: "Ok." });
  });
  it("un rol desconocido o ausente se asigna por orden; lo vacío se descarta; lo inválido da undefined", () => {
    const r = parseBlockJson('{"frases":[{"rol":"xx","texto":"A."},{"texto":"B."},{"rol":"falla","texto":""}]}')!;
    expect(r.map((x) => x.role)).toEqual(["definicion", "analogia"]);
    expect(parseBlockJson("no es json")).toBeUndefined();
    expect(parseBlockJson('{"otra":1}')).toBeUndefined();
    expect(rolesByOrder("Uno. Dos. Tres.").map((x) => x.role)).toEqual(["definicion", "analogia", "se_ve"]);
  });
});

describe("categoría por raíces de palabra (no por trozos)", () => {
  it("«votan» no es OTAN, «obligados» no es liga y «Europa» no es dinero", async () => {
    const { guessCategory } = await import("../src/fast.js");
    expect(guessCategory("Los vecinos votan en asamblea; los inquilinos obligados a pagar más alquiler")).not.toBe(
      "sports"
    );
    expect(guessCategory("El Real Madrid gana la liga")).toBe("sports");
    expect(guessCategory("La inflación sube y los euros valen menos")).toBe("economy");
  });
});
