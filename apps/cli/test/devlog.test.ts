import { describe, expect, it } from "vitest";
import { formatLog } from "../src/devlog.js";

describe("formato de logs de desarrollo", () => {
  const f = (o: object, verbose = false) => formatLog("workers", JSON.stringify(o), { color: false, verbose });
  it("muestra hora, origen, mensaje y los campos útiles abreviados", () => {
    const l = f({
      level: 30,
      time: Date.UTC(2026, 0, 1, 12, 34, 56),
      msg: "render: completado y validado",
      id: "00f8ca1e-9182-4bbe-a16d-06940b33741f",
      engine: "native",
      renderMs: 4100,
      pid: 1,
      hostname: "-",
      correlationId: "x"
    })!;
    expect(l).toMatch(/\d\d:\d\d:\d\d workers • render: completado y validado/);
    expect(l).toContain("id=00f8ca1e");
    expect(l).toContain("engine=native");
    expect(l).toContain("renderMs=4100");
    expect(l).not.toContain("pid=");
  });
  it("oculta el ruido de peticiones correctas y marca avisos y errores", () => {
    expect(f({ level: 30, msg: "incoming request", req: { method: "GET", url: "/health" } })).toBeUndefined();
    expect(f({ level: 30, msg: "request completed", res: { statusCode: 200 } })).toBeUndefined();
    expect(f({ level: 30, msg: "request completed", res: { statusCode: 500 } })).toContain("request completed");
    expect(f({ level: 30, msg: "incoming request", req: { method: "GET", url: "/x" } }, true)).toBeTruthy();
    expect(f({ level: 40, msg: "cuidado" })).toContain("⚠");
    expect(f({ level: 50, msg: "roto", error: "boom" })).toContain("✗");
  });
  it("las líneas que no son JSON pasan tal cual y las vacías se descartan", () => {
    expect(formatLog("api", "Error: algo falló", { color: false })).toContain("Error: algo falló");
    expect(formatLog("api", "   ", { color: false })).toBeUndefined();
  });
});
