import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderNative } from "../src/native-run.js";
import type { NativePlan } from "../src/native.js";

/** El flag --gpu solo viaja si RENDER_NATIVE_GPU está activo (binario falso que anota sus argumentos). */
describe.skipIf(process.platform === "win32")("renderNative: argumentos de GPU", () => {
  const plan = {
    version: 1,
    width: 8,
    height: 8,
    fps: 24,
    duration: 1,
    sfx: [],
    root: { id: "r", k: "group" }
  } as unknown as NativePlan;
  const run = async (gpu: boolean | undefined) => {
    const d = await mkdtemp(path.join(os.tmpdir(), "cms-nr-"));
    const bin = path.join(d, "fake-cms-render");
    await writeFile(bin, `#!/bin/sh\necho "$@" > "${d}/args.txt"\n`);
    await chmod(bin, 0o755);
    await renderNative({
      plan,
      bin,
      planPath: path.join(d, "plan.json"),
      output: path.join(d, "o.mp4"),
      encoder: "nvenc",
      gpu
    });
    return (await readFile(path.join(d, "args.txt"), "utf8")).trim();
  };
  it("con gpu activo añade --gpu on (y el codificador elegido)", async () => {
    const a = await run(true);
    expect(a).toContain("--gpu on");
    expect(a).toContain("--encoder nvenc");
  });
  it("sin gpu (apagado o sin indicar) no pasa el flag", async () => {
    expect(await run(false)).not.toContain("--gpu");
    expect(await run(undefined)).not.toContain("--gpu");
  });
});
