import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertUuid, ensureDataDirs, resolveInside, sha256File } from "../src/index.js";

describe("storage", () => {
  it("bloquea traversal y rutas absolutas", () => {
    const root = path.resolve("/tmp/data");
    expect(resolveInside(root, "audio", "a.mp3")).toBe(path.join(root, "audio", "a.mp3"));
    expect(() => resolveInside(root, "..", "etc")).toThrow();
    expect(() => resolveInside(root, "audio/../../x")).toThrow();
    expect(() => resolveInside(root, "/etc/passwd")).toThrow();
    expect(() => resolveInside(root, "a\0b")).toThrow();
  });
  it("valida UUID", () => {
    expect(() => assertUuid("../x")).toThrow();
    expect(assertUuid("6F9619FF-8B86-D011-B42D-00C04FC964FF")).toMatch(/^6f96/);
  });
  it("crea estructura e hash", async () => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-"));
    await ensureDataDirs(d);
    expect((await readdir(d)).sort()).toContain("renders");
    await writeFile(path.join(d, "f"), "abc");
    expect(await sha256File(path.join(d, "f"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });
});
