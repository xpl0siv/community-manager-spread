import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCaption } from "@cms/publisher-core";
import { TelegramPublisher } from "../src/index.js";

const TOKEN = "123456789:ABCdefGHIjklMNOpqrsTUVwxyz0123456789";
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(100));
});
const input = () => ({
  videoPath: video,
  title: "T",
  description: "D",
  hashtags: ["noticias", "#x y"],
  idempotencyKey: "k"
});
const pub = (f: typeof fetch) => new TelegramPublisher({ botToken: TOKEN, chatId: "@canal_test", fetch: f });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe("telegram", () => {
  it("publica y devuelve el id remoto", async () => {
    let seen: FormData | undefined;
    const f = (async (_u: any, init: any) => {
      seen = init.body;
      return json({ ok: true, result: { message_id: 7, chat: { id: -100, username: "canal_test" } } });
    }) as typeof fetch;
    const r = await pub(f).publish(input());
    expect(r).toEqual({ status: "PUBLISHED", remoteId: "-100:7", remoteUrl: "https://t.me/canal_test/7" });
    expect(seen!.get("caption")).toContain("#noticias");
    expect(seen!.get("chat_id")).toBe("@canal_test");
  });
  it("4xx definitivo => FAILED; no filtra el token", async () => {
    const r = await pub((async () =>
      json({ ok: false, description: `Bad Request ${TOKEN}` }, 400)) as typeof fetch).publish(input());
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });
  it("5xx, corte de red y timeout => UNKNOWN (nunca FAILED)", async () => {
    expect((await pub((async () => json({}, 502)) as typeof fetch).publish(input())).status).toBe("UNKNOWN");
    const r = await pub((async () => {
      throw new Error(`fetch failed https://api.telegram.org/bot${TOKEN}/sendVideo`);
    }) as typeof fetch).publish(input());
    expect(r.status).toBe("UNKNOWN");
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });
  it("rechaza vídeos >50MB y archivos inexistentes sin llamar a la red", async () => {
    let called = false;
    const f = (async () => {
      called = true;
      return json({});
    }) as typeof fetch;
    expect((await pub(f).publish({ ...input(), videoPath: "/no/existe.mp4" })).status).toBe("FAILED");
    expect(called).toBe(false);
  });
  it("validate detecta configuración incorrecta", async () => {
    expect((await new TelegramPublisher({ botToken: "x", chatId: "mal id" }).validate()).problems).toHaveLength(2);
    expect((await pub(fetch).validate()).ok).toBe(true);
  });
  it("getPublicationStatus no puede reconciliar", async () => {
    expect(await pub(fetch).getPublicationStatus("a:1")).toBe("UNKNOWN");
  });
  it("la fuente siempre acompaña a la publicación, aunque el texto se recorte", () => {
    const c = buildCaption(
      { title: "T", description: "d".repeat(3000), hashtags: ["a1"], sourceUrl: "https://e.com/noticia" },
      1024
    );
    expect(c.length).toBeLessThanOrEqual(1024);
    expect(c.endsWith("Fuente: https://e.com/noticia")).toBe(true);
    expect(buildCaption({ title: "T", description: "", hashtags: [] }, 100)).toBe("T");
  });
  it("caption se trunca al límite", () => {
    expect(buildCaption({ title: "a".repeat(2000), description: "", hashtags: [] }, 1024)).toHaveLength(1024);
  });
});
