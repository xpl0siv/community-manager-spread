import { describe, expect, it } from "vitest";
import { buildNativePlan, withChart, type N } from "../src/native.js";
import type { ChartSeries } from "../src/scenes.js";

const market: ChartSeries = {
  ticker: "BTC", name: "Bitcoin", currency: "USDT", source: "Binance", points: [100, 104, 98, 110, 120, 115, 130, 128, 140], dates: Array.from({ length: 9 }, (_, k) => `2026-11-${String(20 + k).padStart(2, "0")}`),
  first: 100, last: 140, changePct: 40, high: 140, low: 98, asOf: "2026-11-28"
};
const input = { template: "news-vertical" as const, projectDir: "/tmp/x", title: "Bitcoin sube", script: "El Bitcoin sube un cuarenta por ciento en nueve días. Los inversores celebran el repunte. Los analistas piden prudencia.", audioPath: "/tmp/a.mp3", audioDurationSec: 20, category: "economy" as const };
const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];

describe("escena de gráfico con datos reales", () => {
  it("sustituye una ilustración de subida/bajada y, si no la hay, se inserta tras la primera escena (máx. 8)", () => {
    const sc = (layout: string) => ({ layout, icons: ["star"] }) as never;
    expect(withChart([sc("hero"), sc("rise"), sc("duo")], market).map((x) => x.layout)).toEqual(["hero", "chart", "duo"]);
    expect(withChart([sc("hero"), sc("duo")], market).map((x) => x.layout)).toEqual(["hero", "chart", "duo"]);
    const full = Array.from({ length: 8 }, (_, k) => sc(k === 3 ? "hero" : "alert"));
    const out = withChart(full, market); expect(out).toHaveLength(8); expect(out.filter((x) => x.layout === "chart")).toHaveLength(1);
  });
  it("el plan nativo dibuja precio contado, variación, línea con la forma real de la serie y la fuente", () => {
    const { plan, result } = buildNativePlan({ ...input, market });
    expect(result.chart).toBe("line"); expect(result.sceneLayouts).toContain("chart");
    const nodes = flat(plan.root);
    const counter = nodes.find((n) => n.k === "counter" && n.tw?.some((t) => t.p === "val" && t.f === 100 && t.t === 140));
    expect(counter, "contador de precio de 100 a 140").toBeTruthy();
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["BTC", "Bitcoin"])); expect(texts.some((t) => /^▲ \+40,00 %$/.test(t))).toBe(true);
    expect(texts.some((t) => /Datos: Binance · USDT · cierre/.test(t))).toBe(true);
    const svgs = nodes.filter((n) => n.k === "svg").map((n) => String(n.st?.svg)); const poly = svgs.find((s) => s.includes("<polyline"))!;
    expect(poly.match(/\d+,\d+/g)).toHaveLength(market.points.length);
  });
  it("sin datos de mercado no hay escena de gráfico", () => {
    expect(buildNativePlan(input).result.sceneLayouts).not.toContain("chart");
  });
});
