import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectPackage, fetchDownloads, movingAverage, PACKAGES, resolveTech } from "../src/index.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const NOW = new Date("2026-12-04T10:00:00Z");
const range = (n: number, base = 40_000_000) =>
  Array.from({ length: n }, (_, k) => ({
    downloads: base + (k % 7 >= 5 ? -20_000_000 : 0) + k * 10_000,
    day: new Date(Date.UTC(2026, 10, 4 + k)).toISOString().slice(0, 10)
  }));
const fake = (calls: string[] = [], downloads = range(30)) =>
  (async (url: string) => {
    calls.push(url);
    if (url.includes("api.npmjs.org")) return json({ downloads });
    if (url.includes("registry.npmjs.org")) return json({ version: "19.3.1" });
    throw new Error(`url inesperada ${url}`);
  }) as unknown as typeof fetch;

describe("detección del paquete", () => {
  it("reconoce el más mencionado y no confunde palabras comunes", () => {
    expect(detectPackage("React lanza una nueva versión", "")?.pkg).toBe("react");
    expect(detectPackage("Novedades de Next.js y React", "next.js en el cuerpo, next.js otra vez")?.pkg).toBe("next");
    expect(detectPackage("Actualizamos Angular", "")?.pkg).toBe("@angular/core");
    expect(detectPackage("La reacción del mercado", "")).toBeUndefined();
    expect(detectPackage("Una mención suelta", "vite una vez")).toBeUndefined(); // una sola mención en el cuerpo no basta
  });
  it("los alias no se repiten entre paquetes", () => {
    const all = PACKAGES.flatMap((p) => p.aliases);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("descargas reales (npm simulado)", () => {
  it("media móvil de 7 días, cifras en millones, variación real y la última versión", async () => {
    expect(movingAverage([7, 7, 7, 7, 7, 7, 7, 14])).toEqual([7, 8]);
    const calls: string[] = [];
    const c = await fetchDownloads(
      PACKAGES.find((p) => p.pkg === "react")!,
      { fetch: fake(calls), now: () => NOW }
    );
    expect(c).toMatchObject({
      ticker: "REACT",
      source: "npm",
      unitLabel: "M",
      decimals: 1,
      version: "19.3.1",
      mark: { icon: "package" }
    });
    expect(c.points).toHaveLength(24);
    expect(c.last).toBeGreaterThan(20);
    expect(c.last).toBeLessThan(50); // en millones
    expect(c.caption).toMatch(/Datos: npm · descargas diarias \(media de 7 días\) · última versión 19\.3\.1/);
    expect(calls[0]).toContain("/downloads/range/last-month/react");
  });
  it("los paquetes con ámbito se piden bien y los datos no fiables se rechazan", async () => {
    const calls: string[] = [];
    await fetchDownloads(
      PACKAGES.find((p) => p.pkg === "@angular/core")!,
      { fetch: fake(calls), now: () => NOW }
    );
    expect(calls[0]).toContain("%40angular%2Fcore");
    const few = fake([], range(10));
    await expect(fetchDownloads(PACKAGES[0]!, { fetch: few })).rejects.toThrow(/no fiables/);
    const negative = fake(
      [],
      range(30).map((r, k) => (k === 5 ? { ...r, downloads: -1 } : r))
    );
    await expect(fetchDownloads(PACKAGES[0]!, { fetch: negative })).rejects.toThrow(/no fiables/);
  });
  it("caché en disco y un fallo de npm no rompe el vídeo", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tech-"));
    const calls: string[] = [];
    await resolveTech("React sube", "", { fetch: fake(calls), cacheDir: dir, now: () => NOW });
    const n = calls.length;
    await resolveTech("React sube", "", { fetch: fake(calls), cacheDir: dir, now: () => NOW });
    expect(calls.length).toBe(n);
    const msgs: string[] = [];
    const down = (async () => new Response("x", { status: 503 })) as unknown as typeof fetch;
    expect(await resolveTech("Vue sube", "", { fetch: down, log: (m) => msgs.push(m) })).toBeUndefined();
    expect(msgs[0]).toMatch(/vue.*HTTP 503/);
    expect(await resolveTech("Sin paquete conocido", "")).toBeUndefined();
  });
});
