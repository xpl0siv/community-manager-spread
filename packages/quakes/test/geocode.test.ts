import { mkdtemp, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  geocodeMapPlace,
  geocodePlace,
  placeCandidates,
  placeFromRow,
  placesMentioned,
  resetGeocodeClock
} from "../src/index.js";

/** Respuestas simuladas de Nominatim (la red real no está disponible en las pruebas). */
const rows: Record<string, unknown[]> = {
  getafe: [
    {
      lat: "40.3083",
      lon: "-3.7329",
      name: "Getafe",
      category: "boundary",
      addresstype: "city",
      importance: 0.52,
      boundingbox: ["40.24", "40.34", "-3.77", "-3.62"]
    }
  ],
  sanchez: [{ lat: "8.1", lon: "-80.2", name: "Sánchez", category: "place", addresstype: "village", importance: 0.12 }],
  ucrania: [
    {
      lat: "49.48",
      lon: "31.27",
      name: "Ucrania",
      category: "boundary",
      addresstype: "country",
      importance: 0.85,
      boundingbox: ["44.18", "52.38", "22.13", "40.23"]
    }
  ]
};
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

describe("mapas fuera del catálogo con OpenStreetMap (Nominatim)", () => {
  let dir: string;
  let calls: { url: URL; ua: string; at: number }[];
  let clock: number;
  const fakeFetch = (async (u: URL | string, init?: RequestInit) => {
    const url = new URL(String(u));
    calls.push({ url, ua: String((init!.headers as Record<string, string>)["user-agent"]), at: clock });
    return new Response(JSON.stringify(rows[strip(url.searchParams.get("q") ?? "")] ?? []), { status: 200 });
  }) as typeof fetch;
  const opts = () => ({
    cacheDir: dir,
    fetch: fakeFetch,
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms;
    }
  });
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geo-"));
    calls = [];
    clock = 1_000_000;
    resetGeocodeClock();
  });

  it("candidatos: nombres propios tras «en/desde/hacia/de», sin instituciones, meses ni lugares ya del catálogo; el titular pesa más", () => {
    expect(
      placeCandidates("Un incendio arrasa una nave en Getafe", "Los bomberos de la Comunidad llegaron desde Leganés.")
    ).toEqual(["Getafe", "Leganés"]);
    const t = "El Gobierno de España aprueba el plan en enero",
      b = "Lo dijo el presidente del Banco de España.";
    expect(placeCandidates(t, b)).toEqual(["España"]); // «Gobierno», «Banco», «enero» no
    expect(placeCandidates(t, b, placesMentioned(t, b))).toEqual([]); // España ya está en el catálogo: no se pregunta
    expect(placeCandidates("Atasco en San Martín de la Vega", "")).toEqual(["San Martín de la Vega"]);
  });

  it("localiza con coordenadas, tipo y ventana; respeta la política: User-Agent genérico, ≥ 1,1 s entre peticiones y caché", async () => {
    const g = await geocodePlace("Getafe", opts());
    expect(g).toMatchObject({ lat: 40.3083, lon: -3.7329, kind: "city" });
    const u = await geocodePlace("Ucrania", opts());
    expect(u?.kind).toBe("country");
    expect(u!.span).toBeGreaterThan(10);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(1100);
    expect(calls[0]!.ua).toMatch(/^community-manager-spread\//);
    expect(calls[0]!.ua).not.toMatch(/@/); // nunca datos personales
    expect(calls[0]!.url.searchParams.get("format")).toBe("jsonv2");
    // la segunda vez sale de la caché (también los que no se encuentran)
    await geocodePlace("Getafe", opts());
    await geocodePlace("Pueblo Inventado", opts());
    await geocodePlace("Pueblo Inventado", opts());
    expect(calls).toHaveLength(3);
    expect((await readdir(dir)).length).toBe(3);
  });

  it("solo coincidencias claras: un apellido que cae en una aldea homónima poco importante se descarta", async () => {
    expect(await geocodePlace("Sánchez", opts())).toBeUndefined();
    expect(placeFromRow({ lat: "x", lon: "1", category: "place" }, "x")).toBeUndefined();
    expect(placeFromRow({ lat: "1", lon: "1", category: "highway" }, "x")).toBeUndefined();
  });

  it("el mapa usa el literal del texto; si OpenStreetMap falla, no hay mapa y el vídeo sigue", async () => {
    const hit = await geocodeMapPlace("Un incendio arrasa una nave en Getafe", "", opts());
    expect(hit).toMatchObject({ label: "Getafe", place: { kind: "city" } });
    const down = await geocodeMapPlace("Corte de luz en Getafe", "", {
      cacheDir: path.join(dir, "otro"),
      fetch: (async () => new Response("", { status: 503 })) as typeof fetch,
      now: () => clock,
      sleep: async () => undefined
    });
    expect(down).toBeUndefined();
  });
});
