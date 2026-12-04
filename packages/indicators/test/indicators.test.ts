import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  contrastIndicator,
  detectIndicator,
  fetchIndicator,
  INDICATORS,
  COUNTRIES,
  readJsonStat,
  resolveIndicator
} from "../src/index.js";

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
// JSON-stat tal como lo devuelve Eurostat (geo × time); EU27 no tiene el último mes
const stat = {
  id: ["freq", "geo", "time"],
  size: [1, 3, 2],
  dimension: {
    geo: { category: { index: { EU27_2020: 0, DE: 1, ES: 2 } } },
    time: { category: { index: { "2026-09": 0, "2026-10": 1 } } }
  },
  value: { 0: 6.2, 2: 4.0, 3: 4.1, 4: 10.2, 5: 10.3 } as Record<string, number>
};

describe("detección", () => {
  it("necesita un indicador y un país; el título pesa más", () => {
    const h = detectIndicator("El paro en España baja", "También hablan de Alemania")!;
    expect([h.ind.id, h.country.iso]).toEqual(["unemployment", "ES"]);
    expect(detectIndicator("La inflación se modera", "")).toBeUndefined(); // sin país
    expect(detectIndicator("Italia celebra su victoria", "")).toBeUndefined(); // sin indicador
    expect(detectIndicator("El PIB de México crece", "")?.country.iso).toBe("MX");
  });
  it("alias únicos entre países e indicadores", () => {
    const a = COUNTRIES.flatMap((c) => c.aliases);
    expect(new Set(a).size).toBe(a.length);
    const k = INDICATORS.flatMap((i) => i.keywords);
    expect(new Set(k).size).toBe(k.length);
  });
});

describe("datos reales (APIs simuladas)", () => {
  it("lee JSON-stat y usa el último periodo con dato para TODOS los territorios", () => {
    const m = readJsonStat(stat as never);
    expect(m.get("ES")!.get("2026-10")).toBe(10.3);
    expect(m.get("EU27_2020")!.has("2026-10")).toBe(false);
  });
  it("Eurostat: compara país, media UE y dos referencias; el periodo es el último común", async () => {
    const ind = INDICATORS.find((i) => i.id === "unemployment")!,
      es = COUNTRIES.find((c) => c.iso === "ES")!;
    const f = (async (u: string) => {
      expect(u).toMatch(/une_rt_m\?.*geo=ES.*geo=EU27_2020.*geo=DE/);
      return json(stat);
    }) as unknown as typeof fetch;
    const d = (await fetchIndicator(ind, es, { fetch: f }))!;
    expect(d).toMatchObject({ source: "Eurostat", period: "sep 2026", unit: "%" }); // oct no está para la media UE → sep
    expect(d.rows.find((r) => r.main)).toMatchObject({ label: "España", value: 10.2 });
  });
  it("Banco Mundial para países fuera de la UE", async () => {
    const wb = [
      {},
      [
        { country: { id: "MX" }, countryiso3code: "MEX", date: "2025", value: 3.84 },
        { country: { id: "1W" }, countryiso3code: "WLD", date: "2025", value: 3.0 },
        { country: { id: "CN" }, countryiso3code: "CHN", date: "2025", value: 0.1 }
      ]
    ];
    const r = await resolveIndicator("La inflación en México", "", {
      fetch: (async (u: string) => {
        expect(u).toContain("api.worldbank.org");
        return json(wb);
      }) as unknown as typeof fetch
    });
    expect(r!.data).toMatchObject({ source: "Banco Mundial", country: "México", period: "2025" });
    expect(r!.data.rows.map((x) => x.label)).toEqual(["México", "Mundo", "China"]);
  });
  it("contraste: coincide, difiere o no hay cifra; y cachea; un fallo no rompe", async () => {
    const kw = detectIndicator("El paro en España", "")!.keyword;
    expect(contrastIndicator("El paro baja al 10,3 %", kw, 10.3)).toEqual({ ok: true, said: 10.3 });
    expect(contrastIndicator("El paro baja al 9 %", kw, 10.3)).toEqual({ ok: false, said: 9 });
    expect(contrastIndicator("El paro baja", kw, 10.3)).toBeUndefined();
    const dir = await mkdtemp(path.join(os.tmpdir(), "ind-"));
    let calls = 0;
    const f = (async () => {
      calls++;
      return json(stat);
    }) as unknown as typeof fetch;
    await resolveIndicator("El paro en España", "", { fetch: f, cacheDir: dir });
    await resolveIndicator("El paro en España", "", { fetch: f, cacheDir: dir });
    expect(calls).toBe(1);
    const msgs: string[] = [];
    expect(
      await resolveIndicator("El paro en España", "", {
        fetch: (async () => new Response("x", { status: 500 })) as unknown as typeof fetch,
        log: (m) => msgs.push(m)
      })
    ).toBeUndefined();
    expect(msgs[0]).toMatch(/unemployment.*HTTP 500/);
  });
});
