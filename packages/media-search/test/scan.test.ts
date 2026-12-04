import { describe, expect, it } from "vitest";
import { extractArticle, htmlToText, parseFeed } from "../src/index.js";
import { parseAtlasXml } from "../src/atlas.js";
import { blocks, stripTags } from "../src/scan.js";

const MB = 1024 * 1024;
/** Entradas hostiles: con regex perezosos tardaban minutos (O(n²)); con el escáner lineal deben ser cuestión de milisegundos. */
const LIMIT_MS = 1500;
const timed = (f: () => unknown) => {
  const t = Date.now();
  try {
    f();
  } catch {
    /* un error controlado es válido */
  }
  return Date.now() - t;
};

describe("análisis lineal de entradas hostiles", () => {
  it("HTML con <p> sin cerrar", () =>
    expect(
      timed(() =>
        extractArticle("<html><body><article>" + "<p>x".repeat(MB / 2) + "</article></body></html>", "https://e.com")
      )
    ).toBeLessThan(LIMIT_MS));
  it("HTML con <script sin cerrar", () =>
    expect(timed(() => extractArticle("<body>" + "<script>".repeat(MB / 4) + "</body>", "https://e.com"))).toBeLessThan(
      LIMIT_MS
    ));
  it("HTML con <meta y <title sin '>'", () =>
    expect(
      timed(() => extractArticle("<meta ".repeat(MB / 6) + "<title ".repeat(MB / 7), "https://e.com"))
    ).toBeLessThan(LIMIT_MS));
  it("texto con '<' sin '>'", () => expect(timed(() => htmlToText("<a".repeat(MB)))).toBeLessThan(LIMIT_MS));
  it("feed con <item sin cerrar", () =>
    expect(
      timed(() =>
        parseFeed("<rss>" + "<item><title>t</title><link>https://a.example/x</link>".repeat(MB / 20) + "</rss>")
      )
    ).toBeLessThan(LIMIT_MS));
  it("Atlas con <flux> sin cerrar", () =>
    expect(timed(() => parseAtlasXml("<base>" + "<flux><nom>x</nom>".repeat(MB / 4)))).toBeLessThan(LIMIT_MS));
});

describe("escáner", () => {
  it("conserva la semántica del primer cierre y quita etiquetas", () => {
    expect([...blocks("<P class=a>uno</p><p>dos</P>", "p")].map((b) => b.inner)).toEqual(["uno", "dos"]);
    expect(stripTags("a <b>negrita</b> y 1 < 2")).toBe("a  negrita  y 1 < 2");
  });
  it("extrae el artículo y el feed de siempre", () => {
    const p = "Texto de párrafo suficientemente largo para superar el mínimo. ";
    const a = extractArticle(
      `<html lang="es"><head><title>T</title><meta property="og:title" content="Hola"></head><body><nav><p>menu</p></nav><article><p>${p.repeat(5)}</p></article></body></html>`,
      "https://e.com"
    );
    expect(a.title).toBe("Hola");
    expect(a.language).toBe("es");
    expect(a.content).toContain("Texto de párrafo");
    const f = parseFeed(
      `<rss><channel><item><title><![CDATA[Uno]]></title><link>https://a.example/1</link><description>d</description></item></channel></rss><feed><entry><title>Dos</title><link href="https://a.example/2"/></entry></feed>`
    );
    expect(f.map((h) => [h.title, h.url])).toEqual([
      ["Uno", "https://a.example/1"],
      ["Dos", "https://a.example/2"]
    ]);
  });
});
