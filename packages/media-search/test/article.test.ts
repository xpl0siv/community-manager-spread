import { describe, expect, it } from "vitest";
import {
  articleFromHit,
  decodeEntities,
  extractArticle,
  fetchArticle,
  fetchFeed,
  parseFeed,
  searchNews
} from "../src/index.js";

const lookup = async () => ["151.101.1.1"];
const P =
  "El pleno del Ayuntamiento de Valencia aprobó este jueves la construcción de un carril bici de 4,5 kilómetros en la avenida del Puerto, según informó el consistorio.";
const html = (
  extra = ""
) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fallback título</title><meta property="og:title" content="Valencia aprueba un carril bici &amp; m&aacute;s"><meta property="og:site_name" content="Diario Ejemplo">${extra}</head>
<body><nav><p>Menú con un texto largo que no es noticia pero tiene más de cuarenta caracteres seguro</p></nav><article><h1>Titular</h1><p>${P}</p><p>Las obras empezarán en septiembre y tendrán un presupuesto de 1,2 millones de euros, según la concejala de Movilidad.</p><p>El portavoz de la oposición criticó que no se haya consultado a los comerciantes de la zona afectada.</p><p>Cookies: aceptar todo lo que quieras aquí mismo ahora.</p></article><footer><p>© Diario Ejemplo todos los derechos reservados siempre y para siempre</p></footer></body></html>`;
const page = (h: string, type = "text/html; charset=utf-8") =>
  (async () => new Response(h, { status: 200, headers: { "content-type": type } })) as unknown as typeof fetch;

describe("noticia desde una URL", () => {
  it("extrae título (og:title), idioma, sitio y los párrafos de <article> sin menús ni pies", () => {
    const a = extractArticle(html(), "https://e.com/n");
    expect(a.title).toBe("Valencia aprueba un carril bici & más");
    expect(a.language).toBe("es");
    expect(a.siteName).toBe("Diario Ejemplo");
    expect(a.content).toContain("4,5 kilómetros");
    expect(a.content).toContain("1,2 millones");
    expect(a.content).not.toMatch(/Menú|©|Cookies/);
    expect(a.content.split("\n\n")).toHaveLength(3);
  });
  it("prefiere el articleBody de JSON-LD; falla con un mensaje útil si no hay texto", () => {
    const body = (P + " ").repeat(5);
    const ld = `<script type="application/ld+json">{"@type":"NewsArticle","articleBody":${JSON.stringify(body)}}</script>`;
    expect(extractArticle(html(ld), "https://e.com/n").content.startsWith("El pleno")).toBe(true);
    expect(() => extractArticle("<html><body><p>poco</p></body></html>", "https://e.com/n")).toThrow(
      /No se pudo extraer/
    );
  });
  it("descarga con las protecciones SSRF: solo https público, HTML, sin credenciales; revalida redirecciones", async () => {
    expect((await fetchArticle("https://e.com/n", { fetch: page(html()), lookup })).title).toContain("Valencia");
    await expect(fetchArticle("http://e.com/n", { fetch: page(html()), lookup })).rejects.toThrow(/https/);
    await expect(
      fetchArticle("https://e.com/n", { fetch: page(html()), lookup: async () => ["10.0.0.5"] })
    ).rejects.toThrow(/no pública/);
    await expect(fetchArticle("https://e.com/n", { fetch: page("x", "application/pdf"), lookup })).rejects.toThrow(
      /Tipo no permitido/
    );
    let n = 0;
    const redir = (async (_u: URL) =>
      n++ === 0
        ? new Response("", { status: 302, headers: { location: "http://127.0.0.1/admin" } })
        : new Response(html(), { status: 200, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    await expect(fetchArticle("https://e.com/n", { fetch: redir, lookup })).rejects.toThrow(/https/);
  });
  it("decodifica entidades HTML", () => {
    expect(decodeEntities("a&nbsp;&amp;&#233;&#x41;&iquest;?")).toBe("a &éA¿?");
  });
});

describe("búsqueda de noticias por tema", () => {
  const rss = `<?xml version="1.0"?><rss><channel>
<item><title>Valencia aprueba un carril bici</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fdiario.example%2fvalencia-carril&amp;c=123</link><pubDate>Thu, 04 Dec 2026 08:00:00 GMT</pubDate><News:Source>Diario Ejemplo</News:Source></item>
<item><title>Enlace peligroso</title><link>http://www.bing.com/news/apiclick.aspx?url=http%3a%2f%2f127.0.0.1%2fadmin</link></item>
<item><title><![CDATA[Otra noticia & más]]></title><link>https://otro.example/n</link></item></channel></rss>`;
  it("devuelve titulares con la URL real del editor (solo https) y descarta los enlaces no seguros", async () => {
    const urls: string[] = [];
    const f = (async (u: URL) => {
      urls.push(String(u));
      return new Response(rss, { status: 200, headers: { "content-type": "application/rss+xml" } });
    }) as unknown as typeof fetch;
    const hits = await searchNews("carril bici Valencia", { fetch: f, lookup });
    expect(urls[0]).toContain("bing.com/news/search");
    expect(urls[0]).toContain("format=rss");
    expect(hits.map((h) => h.url)).toEqual(["https://diario.example/valencia-carril", "https://otro.example/n"]);
    expect(hits[0]).toMatchObject({ source: "Diario Ejemplo", title: "Valencia aprueba un carril bici" });
    expect(hits[1]!.title).toBe("Otra noticia & más");
    await expect(searchNews("   ", { fetch: f, lookup })).rejects.toThrow(/vacío/);
  });
});

describe("feeds y noticias con fuente limitada", () => {
  const rss = `<rss><channel><item><title>Titular A</title><link>https://diario.example/a</link><description><![CDATA[<p>Resumen de la noticia A con datos: 4,5 kilómetros de carril bici.</p>]]></description><content:encoded><![CDATA[${"<p>Texto largo de la noticia. </p>".repeat(40)}]]></content:encoded><pubDate>Thu, 04 Dec 2026</pubDate></item>
<item><title>Titular B</title><link>https://diario.example/b</link><description>Resumen B</description></item></channel></rss>`;
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Entrada</title><link href="https://blog.example/e"/><summary>Resumen atom de la entrada con bastante texto para ser útil.</summary><updated>2026-12-04T08:00:00Z</updated></entry></feed>`;
  const resp = (body: string, status = 200) =>
    (async () =>
      new Response(body, { status, headers: { "content-type": "application/xml" } })) as unknown as typeof fetch;

  it("parsea RSS (resumen y content:encoded) y Atom", () => {
    const r = parseFeed(rss);
    expect(r.map((x) => x.title)).toEqual(["Titular A", "Titular B"]);
    expect(r[0]!.summary).toContain("4,5 kilómetros");
    expect(r[0]!.content!.length).toBeGreaterThan(600);
    const a = parseFeed(atom);
    expect(a[0]).toMatchObject({ title: "Entrada", url: "https://blog.example/e" });
    expect(a[0]!.summary).toContain("Resumen atom");
  });
  it("fetchFeed exige que sea un feed", async () => {
    expect((await fetchFeed("https://diario.example/feed", { fetch: resp(rss), lookup })).length).toBe(2);
    await expect(
      fetchFeed("https://diario.example/feed", { fetch: resp("<html><body>hola</body></html>"), lookup })
    ).rejects.toThrow(/no un feed|no es un feed/);
  });
  it("articleFromHit: texto completo del feed > página > resumen limitado; un 403 no se esquiva", async () => {
    const [full, short] = parseFeed(rss);
    expect(await articleFromHit(full!, { fetch: resp("x", 500), lookup })).toMatchObject({ limited: false });
    const blocked = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
    const a = await articleFromHit(
      { ...short!, summary: "Resumen B con bastante texto como para considerarlo utilizable por el sistema." },
      { fetch: blocked, lookup }
    );
    expect(a.limited).toBe(true);
    expect(a.reason).toMatch(/403/);
    expect(a.content).toContain("Resumen B");
    await expect(
      articleFromHit({ title: "t", url: "https://x.example/t" }, { fetch: blocked, lookup })
    ).rejects.toThrow(/Pega el texto/);
    const ok = await articleFromHit({ title: "t", url: "https://e.com/n" }, { fetch: page(html()), lookup });
    expect(ok.limited).toBe(false);
    expect(ok.content).toContain("4,5 kilómetros");
  });
  it("la búsqueda por tema conserva el resumen del titular", async () => {
    const bing = `<rss><channel><item><title>T</title><link>http://www.bing.com/news/apiclick.aspx?url=https%3a%2f%2fd.example%2fx</link><description>Snippet del titular con datos.</description></item></channel></rss>`;
    const h = await searchNews("tema", { fetch: resp(bing), lookup });
    expect(h[0]).toMatchObject({ url: "https://d.example/x", summary: "Snippet del titular con datos." });
  });
});
