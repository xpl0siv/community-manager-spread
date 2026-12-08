import { describe, expect, it } from "vitest";
import { analyzeArticle } from "../src/index.js";
import { checkTutorialScript, isTutorialText, tutorialNames, tutorialSystem, tutorialWords } from "../src/tutorial.js";

const content = [
  "TUTORIAL DE BOLSA (tema libre, sin contraste de fuentes: es una explicación didáctica, no una noticia).",
  "CONCEPTOS_IDS: support,macd",
  "OBJETIVO: explica con palabras sencillas…",
  "CONCEPTOS:",
  "- Soporte: Nivel de precio donde las compras han frenado varias veces las caídas.",
  "- MACD: Resta de dos medias exponenciales con su línea de señal y un histograma.",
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

describe("analizador rápido con un tutorial", () => {
  const article = { url: "https://topic.local/t", title: "Soporte y MACD", language: "es", content };
  const mock = (replies: string[]) => {
    const calls: { messages: { role: string; content: string }[]; predict: number }[] = [];
    let k = 0;
    const f = (async (_u: string, i: RequestInit) => {
      const b = JSON.parse(String(i.body));
      calls.push({ messages: b.messages, predict: b.options.num_predict });
      return new Response(
        JSON.stringify({
          message: { content: replies[Math.min(k++, replies.length - 1)] },
          eval_count: 300,
          eval_duration: 6e9
        })
      );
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

  it("usa el prompt de profesor, deja sitio para un guion largo y no lo trata como una noticia (sin contexto del canal ni comprobación de respaldo)", async () => {
    const m = mock([GOOD]);
    const r = await analyzeArticle(article, { ...o(m.f), channelContext: { text: "Sé breve", seconds: 30 } });
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0]!.messages[0]!.content).toMatch(/profesor de bolsa/);
    expect(m.calls[0]!.messages[0]!.content).not.toMatch(/Sé breve/);
    expect(m.calls[0]!.predict).toBeGreaterThan(600);
    expect(r.analysis.script.split(/\s+/).length).toBeGreaterThan(150);
    expect(r.analysis.reviewReasons.join(" ")).not.toMatch(/poco respaldada/);
  });
  it("si el primer guion falla el arnés, pide una versión corregida con los avisos y se queda con la buena", async () => {
    const m = mock([GOOD.replace(/MACD/g, "indicador"), GOOD]);
    const r = await analyzeArticle(article, o(m.f));
    expect(m.calls).toHaveLength(2);
    const fb = m.calls[1]!.messages.at(-1)!;
    expect(fb.role).toBe("user");
    expect(fb.content).toMatch(/no nombra el concepto «MACD»/);
    expect(m.calls[1]!.messages.some((x) => x.role === "assistant")).toBe(true);
    expect(r.analysis.script).toContain("MACD");
    expect(r.attempts).toBe(2);
  });
  it("si tras las correcciones sigue fallando se acepta el último y se deja un aviso para la revisión", async () => {
    const bad = GOOD.replace(/MACD/g, "indicador");
    const m = mock([bad, bad, bad]);
    const r = await analyzeArticle(article, o(m.f));
    expect(m.calls).toHaveLength(3);
    expect(r.analysis.notes.join(" ")).toMatch(/Tutorial: el guion no nombra el concepto «MACD»/);
  });
});
