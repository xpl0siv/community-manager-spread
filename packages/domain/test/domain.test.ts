import { describe, expect, it } from "vitest";
import { assertTransition, canRetry, idempotencyKey } from "../src/index.js";

describe("publication state machine", () => {
  it("UNKNOWN no puede reintentarse sin reconciliar", () => {
    expect(canRetry("UNKNOWN")).toBe(false);
    expect(() => assertTransition("UNKNOWN", "PROCESSING")).toThrow();
    expect(() => assertTransition("UNKNOWN", "PUBLISHED")).not.toThrow();
  });
  it("PUBLISHED es terminal", () => {
    expect(() => assertTransition("PUBLISHED", "PENDING")).toThrow();
  });
  it("la clave de idempotencia es estable y distinta por plataforma", () => {
    const a = idempotencyKey("m1", "telegram", "acc");
    expect(a).toBe(idempotencyKey("m1", "telegram", "acc"));
    expect(a).not.toBe(idempotencyKey("m1", "youtube", "acc"));
  });
});
