import { describe, expect, it } from "vitest";
import { decrypt, encrypt, generateKey, parseKey, redact } from "../src/index.js";

describe("secrets", () => {
  const key = parseKey(generateKey());
  it("cifra y descifra", () => {
    const enc = encrypt(key, '{"token":"abc"}');
    expect(enc.toString("utf8")).not.toContain("abc");
    expect(decrypt(key, enc)).toBe('{"token":"abc"}');
  });
  it("detecta manipulación y clave incorrecta", () => {
    const enc = encrypt(key, "x");
    enc[enc.length - 1] = (enc[enc.length - 1] ?? 0) ^ 1;
    expect(() => decrypt(key, enc)).toThrow();
    expect(() => decrypt(parseKey(generateKey()), encrypt(key, "x"))).toThrow();
  });
  it("rechaza claves de longitud incorrecta", () => {
    expect(() => parseKey(Buffer.alloc(16).toString("base64"))).toThrow();
  });
  it("redact oculta secretos", () => {
    expect(redact("url/bot12345:SECRET/send", ["12345:SECRET"])).toBe("url/bot***/send");
  });
});
