import { describe, expect, it } from "vitest";
import {
  commentMention,
  currencyMention,
  percentMention,
  riskMention,
  sourceMention
} from "../src/native/domain/context-mention.js";
import { brandSpan, keyed } from "../src/native/domain/caption-key.js";
import { BRAND_COLORS as BRAND_CAPTION } from "../src/brand/colors.js";
import { mentionPass, mentionScenes } from "../src/native/domain/mentions.js";
import { SCENE_LAYOUTS } from "../src/native/composition/layouts/index.js";

describe("menciones con escena propia: fuente citada y moneda", () => {
  it("la fuente citada, con su nombre literal: periódico si es prensa; si no, informe; sin nombre propio, nada", () => {
    expect(sourceMention("¿Por qué baja? Según The Rio Times,")).toEqual({ name: "The Rio Times", kind: "press" });
    expect(sourceMention("Según Reuters, el BCE sube tipos")).toEqual({ name: "Reuters", kind: "press" });
    expect(sourceMention("Según el análisis de XTB, la Reserva Federal")).toEqual({ name: "XTB", kind: "report" });
    expect(sourceMention("de acuerdo con el Banco de España.")).toEqual({ name: "Banco de España", kind: "report" });
    expect(sourceMention("según fuentes del sector")).toBeUndefined();
    expect(sourceMention("La bolsa sube.")).toBeUndefined();
  });
  it("la primera moneda nombrada, con su símbolo", () => {
    expect(currencyMention("un dólar más fuerte y el euro")).toBe("$");
    expect(currencyMention("el euro frente al dólar")).toBe("€");
    expect(currencyMention("cómo fluctúa el bolívar")).toBe("Bs");
    expect(currencyMention("la libra esterlina")).toBe("£");
    expect(currencyMention("los mercados emergentes")).toBeUndefined();
  });
  it("las escenas «source» y «money» están registradas", () => {
    expect(SCENE_LAYOUTS.source).toBeTypeOf("function");
    expect(SCENE_LAYOUTS.money).toBeTypeOf("function");
  });
  it("porcentaje dicho (con sus decimales) y riesgo", () => {
    expect(percentMention("a diez años en el 5,092 por ciento restan")).toEqual({ value: 5.092, dec: 3, raw: "5,092" });
    expect(percentMention("sube un 3 %")).toEqual({ value: 3, dec: 0, raw: "3" });
    expect(percentMention("cerró en 1.628")).toBeUndefined();
    expect(riskMention("Y el riesgo país argentino seguía")).toBe(true);
    expect(riskMention("mucha incertidumbre y volatilidad")).toBe(true);
    expect(riskMention("la bolsa sube")).toBe(false);
    expect(SCENE_LAYOUTS.percent).toBeTypeOf("function");
    expect(SCENE_LAYOUTS.risk).toBeTypeOf("function");
  });
  it("subtítulo con el nombre del canal: en blanco y la última palabra en el rojo de marca, con golpe y sin apagarse", () => {
    const ws = ["Canal", "de", "Ejemplo."].map((text, k) => ({ text, start: k * 0.3, end: k * 0.3 + 0.25 }));
    expect(brandSpan(["En", "canal", "de", "ejemplo."], "Canal de Ejemplo")).toEqual([1, 3]);
    expect(keyed(ws, "Canal de Ejemplo", BRAND_CAPTION)).toEqual([
      { t: "Canal", s: 0, e: 0.25, c: BRAND_CAPTION.ink, h: 1 },
      { t: "de", s: 0.3, e: 0.55, c: BRAND_CAPTION.ink, h: 1 },
      { t: "Ejemplo.", s: 0.6, e: 0.85, k: 1, c: "#ef5350", h: 1 }
    ]);
    // sin marca (o si el subtítulo no la dice), la regla de siempre: sin cifra ni palabra de tesis no hay golpe
    expect(keyed(ws)).toEqual([
      { t: "Canal", s: 0, e: 0.25 },
      { t: "de", s: 0.3, e: 0.55 },
      { t: "Ejemplo.", s: 0.6, e: 0.85 }
    ]);
  });
  it("regla general: una escena de iconos cede a la escena de lo que la voz menciona; las de datos y la portada no se tocan", () => {
    const planned = [
      { layout: "hero", icons: ["bank"], start: 0, end: 4 },
      { layout: "duo", icons: ["bank", "coins"], start: 4, end: 8 },
      { layout: "stat", icons: [], start: 8, end: 12 },
      { layout: "hero", icons: ["bank"], start: 12, end: 16 },
      { layout: "hero", icons: ["bank"], start: 16, end: 18 }
    ] as never[];
    const spoken = [
      { t: 0.2, text: "El 3 de diciembre pasó algo." },
      { t: 4.1, text: "El 3 de diciembre subieron los tipos." },
      { t: 8.2, text: "Según The Rio Times, el bono está en el 5 por ciento." },
      { t: 12.1, text: "Déjame un comentario." },
      { t: 16.1, text: "Según XTB, sigue la calma." }
    ];
    const out = mentionPass(planned, spoken, "2026-12-14") as { layout: string; start: number; end: number }[];
    // portada intacta, calendario, la de datos intacta, comentarios y la última (2 s, demasiado corta) intacta
    expect(out.map((s) => s.layout)).toEqual(["hero", "date", "stat", "comment", "hero"]);
    expect(out[1]).toMatchObject({ start: 4, end: 8, date: "2026-12-03" });
  });
  it("un porcentaje que ya tiene su cifra en pantalla no se repite en un medidor de la escena de al lado", () => {
    const planned = [
      { layout: "hero", icons: ["bank"], start: 0, end: 4 },
      { layout: "hero", icons: ["factory"], start: 4, end: 8 },
      { layout: "stat", icons: [], value: 50, unit: "%", start: 8, end: 12 }
    ] as never[];
    const spoken = [
      { t: 0.2, text: "Empieza." },
      { t: 4.1, text: "Quiere subir su producción un 50 % en un año." }
    ];
    const out = mentionPass(planned, spoken, "2026-12-16") as { layout: string }[];
    expect(out.map((s) => s.layout)).toEqual(["hero", "hero", "stat"]);
  });
  it("pedir un comentario tiene su escena (conversación que se llena)", () => {
    expect(commentMention("Te leo en comentarios.")).toBe(true);
    expect(commentMention("Déjame un comentario")).toBe(true);
    expect(commentMention("Coméntame qué harías")).toBe(true);
    expect(commentMention("El mercado cae")).toBe(false);
    expect(SCENE_LAYOUTS.comment).toBeTypeOf("function");
  });
  it("mercados emergentes y dos menciones en una frase: cada una su escena, en el orden en que se dicen", () => {
    const ms = mentionScenes("en el 5,092 por ciento restan atractivo a los mercados emergentes.", "2026-12-11");
    expect(ms.map((m) => m.scene.layout)).toEqual(["percent", "emerging"]);
    expect(ms[1]!.at).toBeGreaterThan(0.6); // «emergentes» se dice al final: su escena entra entonces
    expect(mentionScenes("Los países emergentes sufren.", "2026-12-11")[0]!.scene.layout).toBe("emerging");
    // como mucho dos por texto, y por orden de aparición (no por tipo)
    const many = mentionScenes(
      "Según Reuters, el 3 de diciembre el dólar subió un 2 % y crece el riesgo.",
      "2026-12-11"
    );
    expect(many.map((m) => m.scene.layout)).toEqual(["source", "date"]);
    expect(mentionScenes("La bolsa sube.", "2026-12-11")).toEqual([]);
    expect(SCENE_LAYOUTS.emerging).toBeTypeOf("function");
  });
});
