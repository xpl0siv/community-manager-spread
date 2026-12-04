import { describe, expect, it } from "vitest";
import { decodeEntities, extractArticle, fetchArticle, searchNews } from "../src/index.js";

const lookup = async () => ["151.101.1.1"];
const P = "El pleno del Ayuntamiento de Valencia aprobó este jueves la construcción de un carril bici de 4,5 kilómetros en la avenida del Puerto, según informó el consistorio.";
const html = (extra = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fallback título</title><meta property="og:title" content="Valencia aprueba un carril bici &amp; m&aacute;s"><meta property="og:site_name" content="Diario Ejemplo">${extra}</head>
<body><nav><p>Menú con un texto largo que no es noticia pero tiene más de cuarenta caracteres seguro</p></nav><article><h1>Titular</h1><p>${P}</p><p>Las obras empezarán en septiembre y tendrán un presupuesto de 1,2 millones de euros, según la concejala de Movilidad.</p><p>El portavoz de la oposición criticó que no se haya consultado a los comerciantes de la zona afectada.</p><p>Cookies: aceptar todo lo que quieras aquí mismo ahora.</p></article><footer><p>© Diario Ejemplo todos los derechos reservados siempre y para siempre</p></footer></body></html>`;
const page = (h: string, type = "text/html; charset=utf-8") => (async () => new Response(h, { status: 200, headers: { "content-type": type } })) as unknown as typeof fetch;

describe("noticia desde una URL", () => {
  it("extrae título (og:title), idioma, sitio y los párrafos de <article> sin menús ni pies", () => {
    const a = extractArticle(html(), "https://e.com/n");
    expect(a.title).toBe("Valencia aprueba un carril bici & más");
    expect(a.language).toBe("es"); expect(a.siteName).toBe("Diario Ejemplo");
    expect(a.content).toContain("4,5 kilómetros"); expect(a.content).toContain("1,2 millones");
    expect(a.content).not.toMatch(/Menú|©|Cookies/);
    expect(a.content.split("\n\n")).toHaveLength(3);
  });
  it("prefiere el articleBody de JSON-LD; falla con un mensaje útil si no hay texto", () => {
    const body = (P + " ").repeat(5);
    const ld = `<script type="application/ld+json">{"@type":"NewsArticle","articleBody":${JSON.stringify(body)}}</script>`;
    expect(extractArticle(html(ld), "https://e.com/n").content.startsWith("El pleno")).toBe(true);
    expect(() => extractArticle("<html><body><p>poco</p></body></html>", "https://e.com/n")).toThrow(/No se pudo extraer/);
  });
  it("descarga con las protecciones SSRF: solo https público, HTML, sin credenciales; revalida redirecciones", async () => {
    expect((await fetchArticle("https://e.com/n", { fetch: page(html()), lookup })).title).toContain("Valencia");
    await expect(fetchArticle("http://e.com/n", { fetch: page(html()), lookup })).rejects.toThrow(/https/);
    await expect(fetchArticle("https://e.com/n", { fetch: page(html()), lookup: async () => ["10.0.0.5"] })).rejects.toThrow(/no pública/);
    await expect(fetchArticle("https://e.com/n", { fetch: page("x", "application/pdf"), lookup })).rejects.toThrow(/Tipo no permitido/);
    let n = 0;
    const redir = (async (u: URL) => (n++ === 0 ? new Response("", { status: 302, headers: { location: "http://127.0.0.1/admin" } }) : new Response(html(), { status: 200, headers: { "content-type": "text/html" } }))) as unknown as typeof fetch;
    await expect(fetchArticle("https://e.com/n", { fetch: redir, lookup })).rejects.toThrow(/https/);
  });
  it("decodifica entidades HTML", () => { expect(decodeEntities("a&nbsp;&amp;&#233;&#x41;&iquest;?")).toBe("a &éA¿?"); });
});

describe("búsqueda de noticias por tema", () => {
  const rss = `<?xml version="1.0"?><rss><channel>
<item><title>Valencia aprueba un carril bici</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fdiario.example%2fvalencia-carril&amp;c=123</link><pubDate>Thu, 04 Dec 2026 08:00:00 GMT</pubDate><News:Source>Diario Ejemplo</News:Source></item>
<item><title>Enlace peligroso</title><link>http://www.bing.com/news/apiclick.aspx?url=http%3a%2f%2f127.0.0.1%2fadmin</link></item>
<item><title><![CDATA[Otra noticia & más]]></title><link>https://otro.example/n</link></item></channel></rss>`;
  it("devuelve titulares con la URL real del editor (solo https) y descarta los enlaces no seguros", async () => {
    const urls: string[] = [];
    const f = (async (u: URL) => { urls.push(String(u)); return new Response(rss, { status: 200, headers: { "content-type": "application/rss+xml" } }); }) as unknown as typeof fetch;
    const hits = await searchNews("carril bici Valencia", { fetch: f, lookup });
    expect(urls[0]).toContain("bing.com/news/search"); expect(urls[0]).toContain("format=rss");
    expect(hits.map((h) => h.url)).toEqual(["https://diario.example/valencia-carril", "https://otro.example/n"]);
    expect(hits[0]).toMatchObject({ source: "Diario Ejemplo", title: "Valencia aprueba un carril bici" });
    expect(hits[1]!.title).toBe("Otra noticia & más");
    await expect(searchNews("   ", { fetch: f, lookup })).rejects.toThrow(/vacío/);
  });
});
