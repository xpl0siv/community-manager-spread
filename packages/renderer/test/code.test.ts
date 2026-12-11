import { describe, expect, it } from "vitest";
import { detectCode, snippetById, tokenizeLine } from "../src/code.js";

const IDS = ["ts-api", "angular", "rust", "python", "sql", "docker"];

describe("escena de código: catálogo cerrado y resaltado", () => {
  it("el resaltado no cambia el texto: la concatenación de fragmentos es la línea literal", () => {
    for (const id of IDS) {
      const s = snippetById(id)!;
      for (const line of s.code.split("\n"))
        expect(
          tokenizeLine(line)
            .map((t) => t.t)
            .join("")
        ).toBe(line);
    }
  });
  it("todas las líneas caben en la ventana (≤ 34 columnas) para que la letra sea legible", () => {
    for (const id of IDS) for (const l of snippetById(id)!.code.split("\n")) expect(l.length).toBeLessThanOrEqual(34);
  });
  it("colorea palabras clave, cadenas, números, funciones y comentarios", () => {
    const kinds = (l: string) => Object.fromEntries(tokenizeLine(l).map((t) => [t.t.trim(), t.k]));
    expect(kinds('const x = "hola";')).toMatchObject({ const: "kw", '"hola"': "str" });
    expect(kinds("signal(0)")).toMatchObject({ signal: "fn", "0": "num" });
    expect(kinds("// nota")).toMatchObject({ "// nota": "com" });
  });
  it("elige el ejemplo por una palabra fuerte del guion y lo marca como ejemplo", () => {
    const c = detectCode("Angular ha cambiado los componentes con signals.");
    expect(c).toMatchObject({ lang: "Angular", example: true, trigger: "angular" });
    expect(c!.lines.length).toBeGreaterThan(3);
    expect(detectCode("Docker simplifica el despliegue con contenedores")!.lang).toBe("Dockerfile");
  });
  it("palabras genéricas (datos, modelo, script…) solas NO activan código", () => {
    expect(detectCode("El modelo usa muchos datos y un script")).toBeUndefined();
    expect(detectCode("La inflación sube en España")).toBeUndefined();
  });
});

import { buildNativePlan, type N } from "../src/native.js";
const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const tech = {
  template: "news-vertical" as const,
  projectDir: "/tmp/x",
  title: "Angular cambia",
  script:
    "Angular ha cambiado la forma de escribir componentes. Con signals el estado es más simple y reactivo. Y si trabajas con microfrontends, la federación permite compartir librerías. Esto mejora el rendimiento. Merece la pena probarlo.",
  audioPath: "/tmp/a.mp3",
  audioDurationSec: 24
};
describe("escena de código en el plan nativo", () => {
  it("una noticia de tecnología sobre Angular dibuja la ventana con el código que se escribe y la etiqueta de ejemplo", () => {
    const { plan, result } = buildNativePlan({ ...tech, category: "technology" });
    expect(result.sceneLayouts).toContain("code");
    const nodes = flat(plan.root);
    const texts = nodes.filter((n) => n.k === "text" || n.k === "label").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["@Component", "signal", "export"]));
    expect(texts.some((t) => /EJEMPLO ILUSTRATIVO · Angular/i.test(t))).toBe(true);
    // el texto del código se revela con un recorte animado (máquina de escribir) y usa la fuente monoespaciada
    expect(nodes.some((n) => n.st?.mono === true)).toBe(true);
    expect(nodes.some((n) => n.tw?.some((t) => t.p === "clipR" && t.f === 100 && t.t === 0))).toBe(true);
  });
  it("fuera de tecnología (o sin palabra técnica) no hay escena de código", () => {
    expect(buildNativePlan({ ...tech, category: "economy" }).result.sceneLayouts).not.toContain("code");
    expect(
      buildNativePlan({
        ...tech,
        category: "technology",
        script: "El móvil nuevo tiene una pantalla enorme. Gusta mucho."
      }).result.sceneLayouts
    ).not.toContain("code");
  });
});

import { codeFromArticle, codesFromArticle, fitBlock, parseFences, sceneFromFence } from "../src/code.js";
describe("código literal de una fuente (documentación o noticia)", () => {
  it("extrae las vallas y el nombre de fichero declarado, sin tocar el código", () => {
    const md =
      "texto\n```js\n// file: app.js\nconst a = 1;\nconst b = 2;\n```\notro\n~~~sh\nnpm i\n~~~\n```\nsin cierre";
    const f = parseFences(md);
    expect(f).toHaveLength(2);
    expect(f[0]).toMatchObject({ lang: "js", file: "app.js", code: "const a = 1;\nconst b = 2;" });
    expect(f[1]).toMatchObject({ lang: "sh", code: "npm i" });
  });
  it("solo acepta bloques que caben enteros y limpios", () => {
    expect(fitBlock("a\nb")).toEqual(["a", "b"]);
    expect(fitBlock("    x\n      y")).toEqual(["x", "  y"]);
    expect(fitBlock("solo una línea")).toBeUndefined();
    expect(fitBlock(Array.from({ length: 13 }, (_, k) => `l${k}`).join("\n"))).toBeUndefined();
    expect(fitBlock("a\n" + "x".repeat(41))).toBeUndefined();
    expect(fitBlock("a\nb‮c")).toBeUndefined();
  });
  it("un bloque diff marca las líneas añadidas y quitadas", () => {
    const sc = sceneFromFence({ lang: "diff", code: " a\n-b\n+c" }, "docs", "x")!;
    expect(sc.lines.map((l) => l[0]!.k)).toEqual(["pl", "del", "add"]);
  });
  it("el código que trae la noticia se muestra tal cual y se rotula como de la noticia", () => {
    const sc = codeFromArticle("Mira:\n```python\nx = 1\nprint(x)\n```")!;
    expect(sc).toMatchObject({ kind: "article", example: false, lang: "Python" });
    expect(sc.lines.map((l) => l.map((t) => t.t).join(""))).toEqual(["x = 1", "print(x)"]);
    expect(codeFromArticle("sin código")).toBeUndefined();
  });
  it("el ejemplo de Python lleva la salida que de verdad produce", () => {
    expect(detectCode("Python y sus datos")!.output).toEqual(["media: 12.0"]);
  });
  it("el plan nativo usa el código de la documentación con su atribución y la salida de terminal", () => {
    const docs = sceneFromFence(
      { lang: "js", code: "const a = 1;\nconst b = 2;\nconsole.log(a + b);" },
      "docs",
      "vite",
      {
        name: "Vite · Config",
        url: "https://vite.dev/config.md"
      }
    )!;
    const { plan, result } = buildNativePlan({ ...tech, category: "other", code: docs });
    expect(result.sceneLayouts).toContain("code");
    const texts = flat(plan.root)
      .filter((n) => n.k === "text" || n.k === "label")
      .map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["Código de Vite · Config", "vite.dev/config.md"]));
    const py = buildNativePlan({
      ...tech,
      category: "technology",
      script:
        "Python se usa mucho para analizar datos. Un script corto calcula la media de los precios. Merece la pena probarlo."
    });
    expect(flat(py.plan.root).some((n) => String(n.st?.text) === "› media: 12.0")).toBe(true);
  });
});

describe("codesFromArticle", () => {
  it("devuelve todos los bloques literales en orden", () => {
    const all = codesFromArticle("a\n```ts\nconst a = 1;\nconst b = 2;\n```\nb\n```css\n:root {\n  --c: red;\n}\n```");
    expect(all.map((c) => c.lines.map((l) => l.map((t) => t.t).join("")).join("\n"))).toEqual([
      "const a = 1;\nconst b = 2;",
      ":root {\n  --c: red;\n}"
    ]);
    expect(all.every((c) => c.kind === "article" && !c.example)).toBe(true);
  });
});

describe("plan nativo con varios bloques de código en la fuente", () => {
  it("cada bloque literal tiene su ventana de código", async () => {
    const { buildNativePlan } = await import("../src/native.js");
    const script =
      "Partir un frontend no resuelve problemas técnicos. Resuelve problemas de organización entre equipos. " +
      "Tienen sentido cuando varios equipos tocan la misma aplicación. Probablemente no los necesitas si hay un solo equipo. " +
      "Define el contrato entre aplicaciones antes de escribir código. Un shell pequeño y aburrido es una virtud.";
    const { plan } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp",
      title: "Microfrontends",
      script,
      language: "es",
      audioPath: "/tmp/x.mp3",
      audioDurationSec: 30,
      category: "technology",
      sourceText: script + "\n\n```ts\nconst a = 1;\nconst b = 2;\n```\n\n```css\n:root {\n  --c: red;\n}\n```"
    } as Parameters<typeof buildNativePlan>[0]);
    const codes = JSON.stringify(plan).match(/ejemplo\.(ts|css)/g) ?? [];
    expect(new Set(codes).size).toBe(2);
  });
});

describe("flows: false", () => {
  it("no añade esquemas genéricos de tecnología", async () => {
    const { buildNativePlan } = await import("../src/native.js");
    const script =
      "Con backend, acordar el contrato de la API antes de programar. El cliente pide al servidor y el servidor a la base de datos. " +
      "Con diseño, revisar pronto. Con producto, traducir lo técnico a impacto. Y con todos, escribir las decisiones.";
    const base = {
      template: "news-vertical",
      projectDir: "/tmp",
      title: "Frontend",
      script,
      language: "es",
      audioPath: "/tmp/x.mp3",
      audioDurationSec: 30,
      category: "technology"
    } as Parameters<typeof buildNativePlan>[0];
    expect(buildNativePlan({ ...base, flows: false }).result.sceneLayouts).not.toContain("flow");
  });
});
