import { describe, expect, it } from "vitest";
import { detectEuribor, fetchEuribor, parseEcbCsv, resolveEuribor } from "../src/index.js";

const csv = (rows: [string, string][]) =>
  ["KEY,TIME_PERIOD,OBS_VALUE", ...rows.map(([t, v]) => `FM.X,${t},${v}`)].join("\n");
const months = (n: number, end: [number, number]) => {
  const out: [string, string][] = [];
  let [y, m] = end;
  for (let k = 0; k < n; k++) {
    out.unshift([`${y}-${String(m).padStart(2, "0")}`, (2 + k * 0.1).toFixed(3)]);
    m--;
    if (m === 0) {
      m = 12;
      y--;
    }
  }
  return out;
};
const ok = (body: string) => (async () => new Response(body, { status: 200 })) as unknown as typeof fetch;
const now = () => new Date(Date.UTC(2026, 11, 10));

describe("euríbor oficial (BCE)", () => {
  it("detecta el euríbor en el título o repetido, y el plazo (12 meses por defecto)", () => {
    expect(detectEuribor("El euríbor sube", "")?.key).toBe("1YD_");
    expect(detectEuribor("Hipotecas", "El euríbor a 3 meses y el euríbor mensual")?.key).toBe("3MD_");
    expect(detectEuribor("Hipotecas", "una mención de euríbor")).toBeUndefined();
    expect(detectEuribor("Casas", "sin tipos")).toBeUndefined();
  });
  it("lee el CSV del BCE y descarta filas raras o desordenadas", () => {
    const rows = parseEcbCsv(
      csv([
        ["2026-09", "2.5"],
        ["2026-10", "x"],
        ["2026-11", "2.7"],
        ["2026-08", "2.4"],
        ["2026-12", "99"]
      ])
    );
    expect(rows.map((r) => r.ym)).toEqual(["2026-09", "2026-11"]);
  });
  it("construye la serie con fuente, pie y último dato; sin inventar", async () => {
    const t = detectEuribor("El euríbor sube", "")!;
    const c = await fetchEuribor(t, { fetch: ok(csv(months(24, [2026, 11]))), now });
    expect(c.points).toHaveLength(24);
    expect(c.source).toBe("Banco Central Europeo");
    expect(c.last).toBeCloseTo(2, 5);
    expect(c.dates.at(-1)).toBe("2026-11-30");
    expect(c.caption).toContain("media mensual");
  });
  it("rechaza datos desfasados, insuficientes o errores HTTP (sin gráfico)", async () => {
    const t = detectEuribor("El euríbor sube", "")!;
    await expect(fetchEuribor(t, { fetch: ok(csv(months(24, [2026, 3]))), now })).rejects.toThrow(/desfasado/);
    await expect(fetchEuribor(t, { fetch: ok(csv(months(3, [2026, 11]))), now })).rejects.toThrow(/insuficientes/);
    const bad = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    expect(await resolveEuribor("El euríbor sube", "", { fetch: bad, now })).toBeUndefined();
  });
});
