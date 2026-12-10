import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SOURCES, introLinks, parseIndex, rankLinks, resolveDocsCode, sourcesMentioned } from "../src/index.js";

const vite = SOURCES.find((s) => s.id === "vite")!;
const INDEX = `# Vite
- [Getting Started](/guide.md)
- [Configuring Vite](/config.md)
- [Server Options](/config/server-options.md)
- [Evil](https://evil.example/x.md)
- [Not markdown](/guide/page.html)
`;
const PAGE = [
  "# Configuring",
  "```js",
  "import { defineConfig } from 'vite'",
  "",
  "export default defineConfig({",
  "  server: { port: 3000 }",
  "})",
  "```",
  "```ts",
  "x",
  "```"
].join("\n");
const mk = (pages: Record<string, string>, calls: string[] = [], over: Partial<Response> = {}) =>
  (async (url: string) => {
    calls.push(String(url));
    const body = pages[String(url)];
    if (body === undefined) return new Response("no", { status: 404 });
    const r = new Response(body, { status: 200 });
    return Object.defineProperty(r, "url", { value: over.url ?? String(url) });
  }) as unknown as typeof fetch;

describe("código de la documentación oficial (llms.txt)", () => {
  it("reconoce la herramienta que nombra el guion (sin confundir palabras corrientes)", () => {
    expect(sourcesMentioned("Vite arranca rápido y React también").map((s) => s.id)).toEqual(["vite", "react"]);
    expect(sourcesMentioned("Node.js trae un test runner").map((s) => s.id)).toEqual(["node"]);
    expect(sourcesMentioned("El nodo de la red y un bun de pan")).toEqual([]);
    expect(sourcesMentioned("Bun ejecuta TypeScript").map((s) => s.id)).toEqual(["bun"]);
  });
  it("del índice solo salen páginas Markdown https del dominio permitido", () => {
    const l = parseIndex(INDEX, vite);
    expect(l.map((x) => x.url)).toEqual([
      "https://vite.dev/guide.md",
      "https://vite.dev/config.md",
      "https://vite.dev/config/server-options.md"
    ]);
  });
  it("ordena las páginas por palabras del guion (con glosario español→inglés) y tiene páginas de arranque de respaldo", () => {
    const l = parseIndex(INDEX, vite);
    expect(rankLinks("la configuración del servidor", l)[0]!.title).toBe("Server Options");
    expect(rankLinks("nada que ver", l)).toEqual([]);
    expect(introLinks(l).map((x) => x.title)).toEqual(["Getting Started"]);
  });
  it("devuelve el bloque literal con su fuente y respeta el límite de la ventana", async () => {
    const calls: string[] = [];
    const f = mk({ "https://vite.dev/llms.txt": INDEX, "https://vite.dev/config.md": PAGE }, calls);
    const sc = await resolveDocsCode("Vite y su configuración del servidor", { fetch: f });
    expect(sc).toMatchObject({ kind: "docs", example: false, lang: "JavaScript" });
    expect(sc!.lines.map((l) => l.map((t) => t.t).join(""))).toEqual([
      "import { defineConfig } from 'vite'",
      "",
      "export default defineConfig({",
      "  server: { port: 3000 }",
      "})"
    ]);
    expect(sc!.source!.url).toBe("https://vite.dev/config.md");
    expect(calls.every((u) => u.startsWith("https://vite.dev/"))).toBe(true);
  });
  it("sin herramienta nombrada no pide nada; sin red devuelve undefined", async () => {
    const calls: string[] = [];
    expect(await resolveDocsCode("La inflación sube", { fetch: mk({}, calls) })).toBeUndefined();
    expect(calls).toEqual([]);
    expect(await resolveDocsCode("Vite es rápido", { fetch: mk({}) })).toBeUndefined();
  });
  it("una redirección a otro dominio o un bloque con caracteres invisibles se descartan", async () => {
    const f = mk({ "https://vite.dev/llms.txt": INDEX }, [], { url: "https://evil.example/llms.txt" });
    expect(await resolveDocsCode("Vite", { fetch: f })).toBeUndefined();
    const bad = PAGE.replace("3000", "30‮00");
    const g = mk({ "https://vite.dev/llms.txt": INDEX, "https://vite.dev/guide.md": bad, "https://vite.dev/config.md": bad });
    expect(await resolveDocsCode("Vite configuración", { fetch: g })).toBeUndefined();
  });
  it("usa la caché del disco la segunda vez", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "docs-"));
    const calls: string[] = [];
    const f = mk({ "https://vite.dev/llms.txt": INDEX, "https://vite.dev/config.md": PAGE }, calls);
    await resolveDocsCode("Vite configuración", { fetch: f, cacheDir: dir });
    const n = calls.length;
    await resolveDocsCode("Vite configuración", { fetch: f, cacheDir: dir });
    expect(calls.length).toBe(n);
  });
});
