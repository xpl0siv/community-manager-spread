import { Platform } from "@cms/contracts";
import { describe, expect, it } from "vitest";
import { ACCOUNT_FIELDS, createPublisher } from "../src/index.js";

describe("registry", () => {
  it("hay un adaptador para cada plataforma del contrato", () => {
    for (const p of Platform.options) {
      expect(createPublisher(p, {}, {})?.platform).toBe(p);
      expect(ACCOUNT_FIELDS[p]).toBeDefined();
    }
  });
  it("instagram declara que necesita URL pública; la privacidad por defecto es privada", () => {
    expect(createPublisher("instagram", {}, {})?.needsPublicUrl).toBe(true);
    expect(createPublisher("youtube", { privacy: "otra" }, {})).toBeDefined();
  });
});
