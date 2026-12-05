import { describe, expect, it } from "vitest";
import { assertTestDatabase } from "../src/migrate.js";

describe("protección de los tests destructivos (DROP SCHEMA)", () => {
  it("acepta una BD «_test» local", () => {
    expect(assertTestDatabase("postgresql://u:p@127.0.0.1:5432/media_test")).toContain("media_test");
    expect(() => assertTestDatabase("postgresql://u:p@localhost/x_test")).not.toThrow();
    expect(() => assertTestDatabase("postgresql://u:p@[::1]:5432/x_test")).not.toThrow();
  });
  it("rechaza una BD que no acaba en _test (la de desarrollo o producción)", () => {
    expect(() => assertTestDatabase("postgresql://u:p@127.0.0.1:5432/media")).toThrow(/_test/);
    expect(() => assertTestDatabase("postgresql://u:p@127.0.0.1:5432/media_test_old")).toThrow(/_test/);
    expect(() => assertTestDatabase("postgresql://u:p@127.0.0.1:5432/")).toThrow(/_test/);
  });
  it("rechaza una BD «_test» que no está en esta máquina", () => {
    expect(() => assertTestDatabase("postgresql://u:p@db.interna.example:5432/media_test")).toThrow(/local/);
    expect(() => assertTestDatabase("postgresql://u:p@10.0.0.5/media_test")).toThrow(/local/);
  });
});
