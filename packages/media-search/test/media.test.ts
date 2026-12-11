import { describe, expect, it } from "vitest";
import {
  assertPublicUrl,
  creditLine,
  downloadImage,
  fetchIllustrations,
  isPrivateAddress,
  searchImages
} from "../src/index.js";

const pub = async () => ["93.184.216.34"];
const img = (type = "image/jpeg", size = 100, init: ResponseInit = {}) =>
  new Response(new Uint8Array(size).fill(7), { status: 200, headers: { "content-type": type }, ...init });

describe("SSRF", () => {
  it("clasifica direcciones privadas", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.1.1",
      "172.16.0.1",
      "172.31.255.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "224.0.0.1"
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "93.184.216.34", "172.32.0.1", "2606:4700::1111"])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("rechaza http, credenciales, IPs privadas y DNS que resuelve a privada", async () => {
    await expect(assertPublicUrl("http://example.com/a.jpg", pub)).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://u:p@example.com/a.jpg", pub)).rejects.toThrow(/credenciales/);
    await expect(assertPublicUrl("https://169.254.169.254/latest", pub)).rejects.toThrow(/no pública/);
    await expect(assertPublicUrl("https://evil.example/a.jpg", async () => ["10.0.0.5"])).rejects.toThrow(/no pública/);
    await expect(
      assertPublicUrl("https://evil.example/a.jpg", async () => ["93.184.216.34", "127.0.0.1"])
    ).rejects.toThrow(/no pública/);
    expect((await assertPublicUrl("https://example.com/a.jpg", pub)).hostname).toBe("example.com");
  });
});

describe("downloadImage", () => {
  it("descarga una imagen válida", async () => {
    const r = await downloadImage("https://example.com/a.jpg", {
      fetch: (async () => img()) as typeof fetch,
      lookup: pub
    });
    expect(r.data.length).toBe(100);
    expect(r.contentType).toBe("image/jpeg");
  });
  it("rechaza tipos no permitidos, vacías y demasiado grandes (también sin content-length)", async () => {
    const run = (res: () => Response, maxBytes?: number) =>
      downloadImage("https://example.com/a", { fetch: (async () => res()) as typeof fetch, lookup: pub, maxBytes });
    await expect(run(() => img("text/html"))).rejects.toThrow(/Tipo no permitido/);
    await expect(run(() => img("image/svg+xml"))).rejects.toThrow(/Tipo no permitido/);
    await expect(run(() => img("image/png", 0))).rejects.toThrow(/vacía/);
    await expect(run(() => img("image/png", 5000), 1000)).rejects.toThrow(/grande/);
  });
  it("revalida cada redirección y corta bucles", async () => {
    const toPrivate = (async () =>
      new Response(null, { status: 302, headers: { location: "https://169.254.169.254/x" } })) as typeof fetch;
    await expect(downloadImage("https://example.com/a", { fetch: toPrivate, lookup: pub })).rejects.toThrow(
      /no pública/
    );
    const loop = (async () =>
      new Response(null, { status: 302, headers: { location: "https://example.com/b" } })) as typeof fetch;
    await expect(downloadImage("https://example.com/a", { fetch: loop, lookup: pub })).rejects.toThrow(/redirecciones/);
    let n = 0;
    const ok = (async () =>
      n++ === 0 ? new Response(null, { status: 301, headers: { location: "/b.jpg" } }) : img()) as typeof fetch;
    expect((await downloadImage("https://example.com/a", { fetch: ok, lookup: pub })).data.length).toBe(100);
  });
});

const _results = (rs: object[]) => (async () => new Response(JSON.stringify({ results: rs }))) as typeof fetch;
const r = (over: object = {}) => ({
  url: "https://img.example/a.jpg",
  license: "cc0",
  width: 2000,
  height: 1500,
  creator: "Ana",
  foreign_landing_url: "https://x/y",
  ...over
});

describe("searchImages / fetchIllustrations", () => {
  it("envía solo la palabra clave y las licencias permitidas; descarta http y contenido maduro", async () => {
    let seen = "";
    const f = (async (u: URL) => {
      seen = String(u);
      return new Response(
        JSON.stringify({ results: [r(), r({ url: "http://x/a.jpg" }), r({ url: "https://m/a.jpg", mature: true })] })
      );
    }) as unknown as typeof fetch;
    const c = await searchImages("city street", { fetch: f, licenses: ["cc0", "pdm"] });
    expect(c).toHaveLength(1);
    const u = new URL(seen);
    expect(u.hostname).toBe("api.openverse.org");
    expect(u.searchParams.get("q")).toBe("city street");
    expect(u.searchParams.get("license")).toBe("cc0,pdm");
    expect(u.searchParams.get("mature")).toBe("false");
  });
  it("devuelve una imagen por consulta, sin repetir, y sobrevive a errores de red", async () => {
    const warns: string[] = [];
    let call = 0;
    const f = (async (u: URL | string) => {
      const s = String(u);
      if (s.includes("openverse")) {
        call++;
        if (call === 2) throw new Error("red caída");
        return new Response(JSON.stringify({ results: [r({ url: `https://img.example/${call}.jpg` })] }));
      }
      return img();
    }) as unknown as typeof fetch;
    const out = await fetchIllustrations(["a", "b", "c"], {
      fetch: f,
      lookup: pub,
      licenses: ["cc0"],
      onWarn: (m) => warns.push(m)
    });
    expect(out.map((x) => x.query)).toEqual(["a", "c"]);
    expect(warns.join()).toMatch(/búsqueda "b"/);
  });
  it("descarta licencias no permitidas e imágenes pequeñas, y prueba el siguiente candidato si falla la descarga", async () => {
    const f = (async (u: URL | string) => {
      const s = String(u);
      if (s.includes("openverse"))
        return new Response(
          JSON.stringify({
            results: [
              r({ license: "by-nc" }),
              r({ url: "https://img.example/small.jpg", width: 300, height: 300 }),
              r({ url: "https://img.example/bad.jpg" }),
              r({ url: "https://img.example/good.jpg" })
            ]
          })
        );
      return s.includes("bad") ? new Response("x", { status: 500 }) : img();
    }) as unknown as typeof fetch;
    const out = await fetchIllustrations(["q"], { fetch: f, lookup: pub, licenses: ["cc0"] });
    expect(out).toHaveLength(1);
    expect(out[0]!.candidate.url).toBe("https://img.example/good.jpg");
  });
  it("sin licencias o sin consulta no hace peticiones", async () => {
    const f = (async () => {
      throw new Error("no debe llamarse");
    }) as unknown as typeof fetch;
    expect(await searchImages("x", { fetch: f, licenses: [] })).toEqual([]);
    expect(await searchImages("  ", { fetch: f, licenses: ["cc0"] })).toEqual([]);
  });
  it("formatea el crédito", () => {
    expect(creditLine({ url: "u", license: "cc0", creator: "Ana" })).toBe("Ana · CC0");
    expect(creditLine({ url: "u", license: "by", licenseVersion: "4.0", creator: "Luis" })).toBe("Luis · CC BY 4.0");
    expect(creditLine({ url: "u", license: "pdm" })).toBe("Dominio público");
  });
});
