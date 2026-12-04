import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { PublicationStatus } from "@cms/contracts";
import {
  buildCaption,
  type AccountInfo,
  type PublishInput,
  type PublishResult,
  type Publisher
} from "@cms/publisher-core";
import { redact } from "@cms/secrets";

const MAX_BYTES = 50 * 1024 * 1024; // límite de la Bot API pública
const CAPTION_MAX = 1024;

export interface TelegramOptions {
  botToken: string;
  chatId: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class TelegramPublisher implements Publisher {
  readonly platform = "telegram" as const;
  private readonly f: typeof fetch;
  constructor(private readonly o: TelegramOptions) {
    this.f = o.fetch ?? fetch;
  }

  private url(method: string): string {
    return `https://api.telegram.org/bot${this.o.botToken}/${method}`;
  }
  private clean(s: string): string {
    return redact(s, [this.o.botToken]);
  }

  async validate() {
    const problems: string[] = [];
    if (!/^\d+:[\w-]{20,}$/.test(this.o.botToken)) problems.push("Formato de token no válido");
    if (!/^(-?\d+|@[A-Za-z0-9_]{5,})$/.test(this.o.chatId)) problems.push("chat_id debe ser numérico o @canal");
    return { ok: problems.length === 0, problems };
  }

  private async call<T>(method: string, body?: Record<string, string>): Promise<T> {
    const res = await this.f(this.url(method), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(this.o.timeoutMs ?? 30_000)
    });
    const j = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!j.ok) throw new Error(this.clean(j.description ?? `HTTP ${res.status}`));
    return j.result;
  }

  async connect(): Promise<void> {
    await this.call("getMe");
  }

  async getAccountInfo(): Promise<AccountInfo> {
    const c = await this.call<{ id: number; title?: string; username?: string }>("getChat", { chat_id: this.o.chatId });
    return { id: String(c.id), name: c.title ?? c.username ?? String(c.id) };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    if (size > MAX_BYTES)
      return {
        status: "FAILED",
        error: `Vídeo de ${(size / 1e6).toFixed(1)} MB: supera el límite de 50 MB de la Bot API`
      };
    const form = new FormData();
    form.set("chat_id", this.o.chatId);
    form.set("caption", buildCaption(input, CAPTION_MAX));
    form.set("supports_streaming", "true");
    form.set(
      "video",
      new Blob([await readFile(input.videoPath)], { type: "video/mp4" }),
      path.basename(input.videoPath)
    );
    let res: Response;
    try {
      res = await this.f(this.url("sendVideo"), {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(this.o.timeoutMs ?? 180_000)
      });
    } catch (e) {
      // La petición pudo llegar a Telegram: estado ambiguo, hay que reconciliar antes de reintentar.
      return { status: "UNKNOWN", error: this.clean(`Fallo de red tras enviar: ${(e as Error).message}`) };
    }
    if (res.status >= 500) return { status: "UNKNOWN", error: `Telegram respondió ${res.status}` };
    let j: {
      ok: boolean;
      result?: { message_id: number; chat: { id: number; username?: string } };
      description?: string;
    };
    try {
      j = (await res.json()) as typeof j;
    } catch {
      return { status: "UNKNOWN", error: `Respuesta ilegible (HTTP ${res.status})` };
    }
    if (j.ok && j.result) {
      const { message_id: id, chat } = j.result;
      return {
        status: "PUBLISHED",
        remoteId: `${chat.id}:${id}`,
        remoteUrl: chat.username ? `https://t.me/${chat.username}/${id}` : undefined
      };
    }
    return {
      status: "FAILED",
      error: this.clean(`Telegram rechazó la publicación (${res.status}): ${j.description ?? "sin detalle"}`)
    };
  }

  /** La Bot API no permite consultar un mensaje por id: no se puede reconciliar automáticamente. */
  async getPublicationStatus(_remoteId: string): Promise<PublicationStatus> {
    return "UNKNOWN";
  }

  async deletePublication(remoteId: string): Promise<boolean> {
    const [chat, id] = remoteId.split(":");
    if (!chat || !id) return false;
    return this.call<boolean>("deleteMessage", { chat_id: chat, message_id: id });
  }
}
