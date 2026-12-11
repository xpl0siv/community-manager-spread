import { describe, expect, it } from "vitest";
import { fetchSiteLogo, sanitizeLogoSvg } from "../src/logo.js";

const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="logo" viewBox="0 0 108 30"><g><path d="M0 0h10v10H0z"/><path fill-rule="evenodd" d="M20 0l5 10h-10z"/></g></symbol></svg>`;

describe("logotipo de la web oficial", () => {
  it("se queda solo con los trazos y reconstruye un SVG limpio", () => {
    const s = sanitizeLogoSvg(SPRITE)!;
    expect(s.aspect).toBeCloseTo(3.6);
    expect(s.svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 30"><path d="M0 0h10v10H0z" fill="#ffffff"/><path d="M20 0l5 10h-10z" fill="#ffffff" fill-rule="evenodd"/></svg>'
    );
  });
  it("tira scripts, imágenes, estilos y trazos con caracteres raros", () => {
    const evil = `<svg viewBox="0 0 10 10"><script>alert(1)</script><image href="file:///etc/passwd"/><style>*{}</style><path d="M0 0L1 1" onload="x()"/><path d="M0 0&quot;/><foreignObject/>"/></svg>`;
    const s = sanitizeLogoSvg(evil)!;
    expect(s.svg).not.toMatch(/script|image|style|onload|foreignObject|passwd/);
    expect(s.svg.match(/<path/g)).toHaveLength(1);
    expect(sanitizeLogoSvg('<svg viewBox="0 0 10 10"><rect/></svg>')).toBeUndefined(); // sin trazos no hay logo
    expect(sanitizeLogoSvg('<svg viewBox="a b c d"><path d="M0 0"/></svg>')).toBeUndefined();
    expect(sanitizeLogoSvg(SPRITE, "red")).toBeUndefined(); // solo colores hex
  });
  it("lo busca en la portada (svg en línea o fichero *logo*.svg del mismo sitio) y nunca en otro dominio", async () => {
    const pages: Record<string, string> = {
      "https://www.empresa.com/": `<a href="https://cdn.otro.com/logo.svg">x</a><img src="/img/brand-logo.svg#logo">`,
      "https://www.empresa.com/img/brand-logo.svg": SPRITE
    };
    const asked: string[] = [];
    const f = (async (u: URL | string) => {
      asked.push(String(u));
      const body = pages[String(u)];
      return new Response(body ?? "", { status: body ? 200 : 404 });
    }) as typeof fetch;
    const lookup = async () => ["93.184.216.34"];
    const l = await fetchSiteLogo("https://www.empresa.com/", { fetch: f, lookup });
    expect(l).toMatchObject({ source: "empresa.com" });
    expect(asked.some((u) => u.includes("otro.com"))).toBe(false);
    await expect(fetchSiteLogo("http://www.empresa.com/", { fetch: f, lookup })).rejects.toThrow(/https/);
    await expect(fetchSiteLogo("https://intranet/", { fetch: f, lookup: async () => ["10.0.0.5"] })).rejects.toThrow(
      /no pública/
    );
  });
  it("no sigue una redirección hacia la red interna ni a los metadatos de la nube (SSRF)", async () => {
    const asked: string[] = [];
    const f = (async (u: URL | string) => {
      asked.push(String(u));
      if (String(u).startsWith("https://malo.example/"))
        return new Response("", { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
      return new Response(SPRITE, { status: 200 });
    }) as typeof fetch;
    const lookup = async (h: string) => (h === "malo.example" ? ["93.184.216.34"] : ["169.254.169.254"]);
    await expect(fetchSiteLogo("https://malo.example/", { fetch: f, lookup })).rejects.toThrow(/https/);
    expect(asked).toEqual(["https://malo.example/"]); // nunca se pidió la IP de metadatos
    // tampoco a otro host https que resuelva a una IP privada
    const f2 = (async (u: URL | string) => {
      asked.push(String(u));
      return new Response("", { status: 301, headers: { location: "https://interno.example/admin" } });
    }) as typeof fetch;
    const lookup2 = async (h: string) => (h === "malo.example" ? ["93.184.216.34"] : ["10.0.0.5"]);
    await expect(fetchSiteLogo("https://malo.example/", { fetch: f2, lookup: lookup2 })).rejects.toThrow(/no pública/);
    expect(asked.some((u) => u.includes("interno.example"))).toBe(false);
  });
});
