import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { applyKeys, askHidden } from "../src/secret-input.js";

describe("entrada de secretos sin eco", () => {
  it("acumula, borra, cancela y termina con Enter", () => {
    expect(applyKeys("", "abc")).toEqual({ buf: "abc" });
    expect(applyKeys("abc", "\u007f")).toEqual({ buf: "ab" });
    expect(applyKeys("añ", "\b")).toEqual({ buf: "a" });
    expect(applyKeys("abc", "\u0015x")).toEqual({ buf: "x" });
    expect(applyKeys("abc", "d\r")).toEqual({ buf: "abcd", done: true });
    expect(applyKeys("abc", "\u0003")).toEqual({ buf: "", cancel: true });
    expect(applyKeys("", "\u001b")).toEqual({ buf: "" }); // controles ignorados
  });
  it("en una terminal falsa no escribe el secreto en la salida", async () => {
    const input = Object.assign(new PassThrough(), {
      isTTY: true,
      isRaw: false,
      setRawMode(v: boolean) {
        this.isRaw = v;
        return this;
      }
    });
    const output = new PassThrough();
    let shown = "";
    output.on("data", (d) => (shown += d.toString()));
    const p = askHidden("clave: ", { input: input as never, output: output as never });
    input.write("s3cr3t-valor\r");
    await expect(p).resolves.toBe("s3cr3t-valor");
    expect(shown).not.toContain("s3cr3t");
    expect(shown).toContain("clave: ");
    expect(shown).toContain("•".repeat(12));
    expect(input.isRaw).toBe(false); // deja la terminal como estaba
  });
  it("sin terminal (pipe) lee la línea", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const p = askHidden("x: ", { input: input as never, output: output as never });
    input.end("desde-pipe\n");
    await expect(p).resolves.toBe("desde-pipe");
  });
});
