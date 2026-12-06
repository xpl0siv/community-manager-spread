import { beforeEach, describe, expect, it } from "vitest";
import { _resetNet, classifyNetError, netMark, netSince, netStatus, noteNet, tracked } from "../src/index.js";

const netErr = (code: string, msg = "fetch failed") => Object.assign(new TypeError(msg), { cause: { code } });

describe("clasificación: solo los fallos de RED cuentan como corte", () => {
  it("DNS, reset, rechazo, timeout, TLS y «fetch failed» sí; HTTP 429/500 y errores de formato no", () => {
    expect(classifyNetError(netErr("ENOTFOUND"))).toBe("dns");
    expect(classifyNetError(netErr("EAI_AGAIN"))).toBe("dns");
    expect(classifyNetError(netErr("ECONNRESET"))).toBe("reset");
    expect(classifyNetError(netErr("UND_ERR_SOCKET"))).toBe("reset");
    expect(classifyNetError(netErr("ECONNREFUSED"))).toBe("refused");
    expect(classifyNetError(netErr("UND_ERR_CONNECT_TIMEOUT"))).toBe("timeout");
    expect(classifyNetError(Object.assign(new Error("x"), { name: "TimeoutError" }))).toBe("timeout");
    expect(classifyNetError(Object.assign(new Error("x"), { name: "AbortError" }))).toBe("timeout");
    expect(classifyNetError(netErr("CERT_HAS_EXPIRED"))).toBe("tls");
    expect(classifyNetError(new TypeError("fetch failed"))).toBe("other");
    expect(classifyNetError(new Error("HTTP 429"))).toBeUndefined();
    expect(classifyNetError(new Error("Yahoo Finance respondió HTTP 500"))).toBeUndefined();
    expect(classifyNetError(new Error("datos no fiables"))).toBeUndefined();
  });
});

describe("estado y microcortes", () => {
  beforeEach(_resetNet);
  it("sin datos es unknown; todo bien, ok", () => {
    expect(netStatus().state).toBe("unknown");
    noteNet("a.example", true);
    noteNet("a.example", true);
    expect(netStatus().state).toBe("ok");
  });
  it("fallos mezclados con éxitos son microcortes (flaky); los últimos fallando todos, offline", () => {
    noteNet("a", true);
    noteNet("a", false, netErr("ECONNRESET"));
    noteNet("a", true);
    expect(netStatus()).toMatchObject({ state: "flaky", ok: 2, failed: 1, kinds: { reset: 1 } });
    noteNet("a", false, netErr("ENOTFOUND"));
    noteNet("b", false, netErr("ETIMEDOUT"));
    expect(netStatus().state).toBe("offline");
    noteNet("a", true);
    expect(netStatus().state).toBe("flaky"); // volvió: queda constancia del corte reciente
  });
  it("los eventos viejos salen de la ventana", () => {
    noteNet("a", false, netErr("ECONNRESET"));
    expect(netStatus(60_000, Date.now() + 120_000).state).toBe("unknown");
  });
  it("netSince mide lo ocurrido durante una operación", () => {
    noteNet("x", false, netErr("ECONNRESET")); // anterior: no cuenta
    const m = netMark();
    noteNet("a", true);
    noteNet("b", false, netErr("ETIMEDOUT"));
    noteNet("a", true);
    expect(netSince(m)).toMatchObject({ ok: 2, failed: 1, flaky: true, hosts: ["b"], kinds: { timeout: 1 } });
    expect(netSince(netMark())).toMatchObject({ ok: 0, failed: 0, flaky: false });
  });
  it("tracked anota sin cambiar el resultado ni el error; un HTTP de error cuenta como «llegó»", async () => {
    expect(await tracked("https://a.example/x", async () => 7)).toBe(7);
    await expect(tracked("https://b.example/x", async () => Promise.reject(new Error("HTTP 429")))).rejects.toThrow(
      "HTTP 429"
    );
    await expect(tracked("https://c.example/x", async () => Promise.reject(netErr("ECONNRESET")))).rejects.toThrow(
      "fetch failed"
    );
    const s = netStatus();
    expect(s).toMatchObject({ ok: 2, failed: 1 });
    expect(s.lastError).toBe("fetch failed");
  });
});
