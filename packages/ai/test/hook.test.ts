import { describe, expect, it } from "vitest";
import { hookProblems } from "../src/hook.js";

describe("gancho: la primera frase cumple la promesa del titular", () => {
  const title = "El paro juvenil baja un 11,9 % pero la calidad del empleo no";
  it("sin avisos cuando la primera frase dice la cifra del titular (aunque cambie el formato decimal)", () => {
    expect(
      hookProblems(title, "El paro juvenil cayó un 11,9 % en un año. Según el INE, el dato es el mejor desde 2008.")
    ).toEqual([]);
    expect(hookProblems(title, "El paro juvenil cayó un 11.9 % en un año. Luego más datos.")).toEqual([]);
  });
  it("avisa si el titular promete una cifra y la primera frase no la dice (aunque la diga la segunda)", () => {
    const p = hookProblems(title, "El empleo joven mejora en España. El paro cayó un 11,9 % según el INE.");
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/^Gancho: el titular promete la cifra 11\.9/);
    expect(p[0]).toContain("El empleo joven mejora en España");
  });
  it("sin cifra en el titular, la primera frase debe mencionar alguna de sus palabras principales", () => {
    const t = "El Gobierno aprueba el mayor plan de vivienda de la historia";
    expect(
      hookProblems(t, "El Ejecutivo aprobó este martes el plan de vivienda más grande de la historia. Habrá ayudas.")
    ).toEqual([]);
    expect(hookProblems(t, "Ayer pasó algo importante en Madrid. El Gobierno aprobó el plan de vivienda.")[0]).toMatch(
      /no menciona lo que promete/
    );
  });
  it("avisa de primeras frases demasiado largas y de saludos o preámbulos", () => {
    const long =
      "El paro juvenil ha bajado un 11,9 % durante el último año según los datos publicados esta mañana por el INE para toda España.";
    expect(hookProblems(title, long).some((x) => /palabras \(máx\. 16\)/.test(x))).toBe(true);
    expect(
      hookProblems(title, "Hola a todos, hoy hablamos del paro juvenil con un 11,9 %.").some((x) =>
        /saludo o preámbulo/.test(x)
      )
    ).toBe(true);
    expect(
      hookProblems(title, "¿Sabías que el paro juvenil bajó un 11,9 %? Pues sí.").some((x) =>
        /saludo o preámbulo/.test(x)
      )
    ).toBe(true);
  });
  it("es inocuo sin titular o sin guion", () => {
    expect(hookProblems("", "Algo.")).toEqual([]);
    expect(hookProblems(title, "")).toEqual([]);
  });
});
