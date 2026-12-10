import { describe, expect, it } from "vitest";
import { detectCode, tokenizeTerm } from "../src/code.js";
import { buildNativePlan, type N } from "../src/native.js";
import { detectFlow } from "../src/techflow.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const base = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Cómo viaja una petición",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 26,
  category: "technology" as const
};
const FLOW =
  "Cuando abres una app, tu cliente envía una petición a la API. El servidor la procesa y consulta la base de datos. Después devuelve la respuesta. Entender ese viaje cambia cómo diseñas un backend. Merece la pena dominarlo.";

describe("animaciones de concepto de tecnología (esquemas y terminal)", () => {
  it("elige el esquema por palabras literales y el de la mención más temprana", () => {
    expect(detectFlow("Una API recibe peticiones")?.id).toBe("request");
    expect(detectFlow("El pipeline de CI/CD despliega")?.id).toBe("cicd");
    expect(detectFlow("Primero el pipeline y luego la API")?.id).toBe("cicd");
    expect(detectFlow("El móvil nuevo tiene buena pantalla")).toBeUndefined();
  });
  it("el terminal del catálogo lleva el «$» aparte y la salida solo cuando es conocida", () => {
    const t = detectCode("Con npm creas el proyecto")!;
    expect(t).toMatchObject({ term: true, kind: "example" });
    expect(t.lines[0]!.map((x) => x.k).slice(0, 3)).toEqual(["prm", "pl", "fn"]);
    expect(
      tokenizeTerm('$ git commit -m "x"')
        .map((x) => x.t)
        .join("")
    ).toBe('$ git commit -m "x"');
    expect(detectCode("Con git guardas cambios")!.output).toBeUndefined();
  });
  it("el plan nativo dibuja el esquema con sus nodos, paquetes que viajan y el rótulo de ilustración", () => {
    const { plan, result } = buildNativePlan({ ...base, script: FLOW });
    expect(result.sceneLayouts).toContain("flow");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text" || n.k === "label").map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "Cliente",
        "Servidor",
        "Base de datos",
        "petición",
        "respuesta",
        "ILUSTRACIÓN · Cómo viaja una petición"
      ])
    );
    // los paquetes se mueven por el tramo (tween de x o y con duración y sin repetición infinita)
    expect(nodes.some((n) => n.tw?.some((t) => (t.p === "y" || t.p === "x") && t.d > 0.5 && t.d < 1.2))).toBe(true);
  });
  it("fuera de tecnología no hay esquema; el código literal de la fuente manda sobre la ilustración", () => {
    expect(buildNativePlan({ ...base, category: "economy", script: FLOW }).result.sceneLayouts).not.toContain("flow");
    const withCode = buildNativePlan({ ...base, script: FLOW, sourceText: "```js\nconst a = 1;\nconst b = 2;\n```" });
    expect(withCode.result.sceneLayouts).toContain("code");
    expect(withCode.result.sceneLayouts).not.toContain("flow");
  });
});
