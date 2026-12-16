import { describe, expect, it } from "vitest";
import { alternateDataContext } from "../src/native/domain/data-context.js";
import { ideas, isDataSentence } from "../src/native/domain/data-sentence.js";
import type { PlannedScene } from "../src/scenes.js";

const names = ["IBEX 35", "Ibex", "Repsol", "Banco Sabadell", "Sabadell"];
// línea de tiempo SINTÉTICA: cada fragmento empieza en el segundo que diga la tabla
const timeline = (at: Record<string, number>) => ({
  startOf(fragment: string) {
    const key = Object.keys(at).find((k) => fragment.startsWith(k));
    return key === undefined ? undefined : { t: at[key]!, pos: at[key]! * 100 };
  }
});
const chart = { layout: "chart", icons: [], start: 2.4, end: 40 } as unknown as PlannedScene;
const cta = { layout: "cta", icons: [], start: 40, end: 43 } as unknown as PlannedScene;
const infer = (text: string) => ({ layout: "hero", icons: [text.slice(0, 12)] }) as never;

describe("datos ↔ contexto en vídeos con gráfico de bolsa", () => {
  it("el día de una fecha no cuenta como cifra del gráfico aunque caiga en su rango", () => {
    const chart = { lo: 2.07, hi: 39.72, changePct: -63 };
    expect(isDataSentence("El 29 de junio de 2007 salió a la venta el iPhone.", [], chart)).toBe(false);
    expect(isDataSentence("El 29 de junio la acción cerró en 28,11 dólares.", [], chart)).toBe(true);
  });
  it("una frase es de DATOS si da cifras (también con letras) o nombra lo graficado; si no, es contexto", () => {
    expect(isDataSentence("El Ibex pierde un 2,18 por ciento.", names)).toBe(true);
    expect(isDataSentence("Repsol se dejó bastante.", names)).toBe(true);
    expect(isDataSentence("El Bitcoin sube un cuarenta por ciento.", names)).toBe(true);
    expect(isDataSentence("La Reserva Federal ha vuelto a subir los tipos.", names)).toBe(false);
    expect(isDataSentence("Una noticia que preocupa.", names)).toBe(false); // «una» es artículo, no cifra
  });

  it("parte las frases largas de contexto en ideas (conectores y verbos), nunca entre artículo y nombre", () => {
    expect(
      ideas(
        "la Reserva Federal ha vuelto a subir los tipos justo cuando las empresas que financian la expansión de la inteligencia artificial empiezan a acusar el encarecimiento del crédito."
      )
    ).toEqual([
      "la Reserva Federal ha vuelto a subir los tipos",
      "justo cuando las empresas que financian la expansión de la inteligencia artificial",
      "empiezan a acusar el encarecimiento del crédito."
    ]);
    expect(ideas("¿Susto pasajero o cambio de tendencia?")).toEqual(["¿Susto pasajero o cambio de tendencia?"]);
  });

  it("gráfico mientras se habla de datos, iconos en el contexto (una idea, una escena) y vuelta al gráfico; el cierre intacto", () => {
    const sentences = [
      "El Ibex pierde un 2,18 por ciento.",
      "La Reserva Federal ha vuelto a subir los tipos justo cuando las empresas empiezan a acusar el encarecimiento del crédito.",
      "Repsol se dejó un 4,21 por ciento."
    ];
    const tl = timeline({ "El Ibex": 2.5, "La Reserva": 10, "justo cuando": 13, empiezan: 16, Repsol: 20 });
    const out = alternateDataContext([chart, cta], { sentences, timeline: tl, names, infer });
    expect(out.map((s) => s.layout)).toEqual(["chart", "hero", "hero", "chart", "cta"]); // la Fed | «justo cuando…»
    expect(out[0]).toMatchObject({ start: 2.4, end: 10.25 }); // con el pequeño solape de entrada
    expect(out[3]).toMatchObject({ start: 20, end: 40 }); // hasta el cierre
    expect(out.at(-1)).toBe(cta);
  });

  it("en el contexto mandan los iconos que el PLAN puso en ese tramo (no los deducidos por palabras, «millones» → hucha)", () => {
    const sentences = [
      "El Ibex pierde un 2,18 por ciento.",
      "La Reserva Federal ha vuelto a subir los tipos justo cuando las empresas empiezan a acusar el encarecimiento del crédito.",
      "Repsol se dejó un 4,21 por ciento."
    ];
    const tl = timeline({ "El Ibex": 2.5, "La Reserva": 10, "justo cuando": 13, empiezan: 16, Repsol: 20 });
    const bank = { layout: "hero", icons: ["bank"], start: 9.5, end: 14 } as unknown as PlannedScene;
    const out = alternateDataContext([chart, bank, cta], { sentences, timeline: tl, names, infer });
    expect(out[1]).toMatchObject({ layout: "hero", icons: ["bank"] });
    // el tramo siguiente no repite el mismo icono: vuelve a lo deducido del texto
    expect(out[2]!.icons).not.toEqual(["bank"]);
  });

  it("una comparativa en mitad del cuerpo no corta el reparto: el cierre es el bloque final", () => {
    const sentences = [
      "El Ibex pierde un 2,18 por ciento.",
      "La Reserva Federal ha vuelto a subir los tipos justo cuando las empresas empiezan a acusar el encarecimiento del crédito.",
      "Repsol se dejó un 4,21 por ciento."
    ];
    const tl = timeline({ "El Ibex": 2.5, "La Reserva": 10, "justo cuando": 13, empiezan: 16, Repsol: 20 });
    const mid = { layout: "compare", icons: [], start: 4, end: 9, items: [] } as unknown as PlannedScene;
    const after = { layout: "hero", icons: ["bank"], start: 9, end: 40 } as unknown as PlannedScene;
    const out = alternateDataContext([chart, mid, after, cta], { sentences, timeline: tl, names, infer });
    expect(out.map((s) => s.layout)).toEqual(["chart", "hero", "hero", "chart", "cta"]);
  });

  it("un contexto corto (< 3 s) no merece escena: se queda el gráfico; y nunca se queda sin gráfico", () => {
    const tl = timeline({ "El Ibex": 2.5, "¿Por qué": 8, Repsol: 9.5 });
    const short = alternateDataContext([chart, cta], {
      sentences: ["El Ibex pierde un 2,18 por ciento.", "¿Por qué baja?", "Repsol se dejó un 4,21 por ciento."],
      timeline: tl,
      names,
      infer
    });
    expect(short.map((s) => s.layout)).toEqual(["chart", "cta"]);
    // la voz no nombra lo graficado ni da cifras: el reparto se dejaría sin gráfico, así que no se toca
    const none = alternateDataContext([chart, cta], {
      sentences: ["Los inversores celebran el repunte.", "Los analistas piden prudencia."],
      timeline: timeline({ "Los inversores": 2.5, "Los analistas": 15 }),
      names,
      infer
    });
    expect(none).toEqual([chart, cta]);
  });
});
