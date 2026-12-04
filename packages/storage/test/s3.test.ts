import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { presign, uploadForPublicUrl } from "../src/index.js";

const aws = {
  endpoint: "https://s3.amazonaws.com",
  region: "us-east-1",
  bucket: "examplebucket",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  virtualHost: true,
  now: () => new Date("2013-05-24T00:00:00Z")
};

describe("s3 presign", () => {
  it("coincide con el vector oficial de AWS (GET /test.txt, 86400 s)", () => {
    expect(presign(aws, "GET", "test.txt", 86400)).toContain(
      "X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"
    );
  });
  it("rechaza HTTP remoto y caducidades absurdas", () => {
    expect(() => presign({ ...aws, endpoint: "http://s3.example.com" }, "GET", "a", 60)).toThrow(/HTTPS/);
    expect(() => presign(aws, "GET", "a", 0)).toThrow();
    expect(() => presign(aws, "GET", "a", 999999)).toThrow();
  });
  it("sube con PUT prefirmado y devuelve una URL GET", async () => {
    const f = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
    await writeFile(f, "abc");
    const calls: { url: string; method?: string }[] = [];
    const r = await uploadForPublicUrl(
      {
        ...aws,
        virtualHost: false,
        endpoint: "https://acc.r2.example.com",
        fetch: (async (u: string, i: RequestInit) => {
          calls.push({ url: String(u), method: i.method });
          return new Response("", { status: 200 });
        }) as never
      },
      f,
      "videos/a b.mp4"
    );
    expect(calls[0]).toMatchObject({ method: "PUT" });
    expect(calls[0]!.url).toContain("/examplebucket/videos/a%20b.mp4?");
    expect(r.url).toContain("X-Amz-Signature=");
    await r.remove();
    expect(calls[1]!.method).toBe("DELETE");
  });
});
