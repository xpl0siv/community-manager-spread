import { stat } from "node:fs/promises";
import type { PublicationStatus } from "@cms/contracts";
import {
  apiMessage,
  buildCaption,
  isAmbiguous,
  readChunk,
  realSleep,
  refreshOAuth,
  send,
  type AccountInfo,
  type PublishInput,
  type PublishResult,
  type Publisher,
  type Rotating
} from "@cms/publisher-core";

// ESTADO: sin probar contra la API real de X (sin credenciales) y de las MENOS seguras: X ha cambiado varias veces los
// endpoints de subida de medios y sus condiciones de acceso/coste. Ver docs/VERIFIED.md (V-055).
const CHUNK = 4 * 1024 * 1024;

export interface XOptions extends Rotating {
  clientId: string;
  clientSecret?: string;
  refreshToken: string;
  /** Base de la API (api.x.com; antes api.twitter.com). */
  apiBase?: string;
  pollMs?: number;
  maxPolls?: number;
}

export class XPublisher implements Publisher {
  readonly platform = "x" as const;
  private access?: string;
  constructor(private readonly o: XOptions) {}
  private get api() {
    return this.o.apiBase ?? "https://api.x.com";
  }
  private newRefresh?: string;
  private get secrets() {
    return [this.o.clientSecret ?? "", this.o.refreshToken, this.access ?? "", this.newRefresh ?? ""];
  }

  async validate() {
    const problems: string[] = [];
    if (!this.o.clientId || !this.o.refreshToken) problems.push("Faltan clientId o refreshToken");
    return { ok: problems.length === 0, problems };
  }
  /** El refresh token de X es de un solo uso: el nuevo se guarda con onRotate. */
  private async token(): Promise<string> {
    if (this.access) return this.access;
    const t = await refreshOAuth(
      this.o,
      {
        tokenUrl: `${this.api}/2/oauth2/token`,
        params: { grant_type: "refresh_token", refresh_token: this.o.refreshToken, client_id: this.o.clientId },
        basic: this.o.clientSecret ? { id: this.o.clientId, secret: this.o.clientSecret } : undefined
      },
      this.secrets
    );
    this.access = t.accessToken;
    if (t.refreshToken && t.refreshToken !== this.o.refreshToken) this.newRefresh = t.refreshToken;
    if (t.refreshToken && t.refreshToken !== this.o.refreshToken)
      await this.o.onRotate?.({ refreshToken: t.refreshToken });
    return this.access;
  }
  private async auth() {
    return { authorization: `Bearer ${await this.token()}` };
  }

  async connect(): Promise<void> {
    await this.token();
  }
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(this.o, `${this.api}/2/users/me`, { headers: await this.auth() }, this.secrets);
    const u = (r.json as { data?: { id?: string; username?: string } } | undefined)?.data;
    if (!r.ok || !u?.id) throw new Error(`X: ${apiMessage(r, this.secrets)}`);
    return { id: u.id, name: u.username ?? u.id };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    let auth: Record<string, string>;
    try {
      auth = await this.auth();
    } catch (e) {
      return { status: "FAILED", error: (e as Error).message };
    }
    // 1) subir el medio por trozos (nada publicado)
    let mediaId: string;
    try {
      const init = await send(
        this.o,
        `${this.api}/2/media/upload/initialize`,
        {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ media_type: "video/mp4", media_category: "tweet_video", total_bytes: size })
        },
        this.secrets
      );
      const id = (init.json as { data?: { id?: string } } | undefined)?.data?.id;
      if (!init.ok || !id)
        return { status: "FAILED", error: `X rechazó iniciar la subida (${apiMessage(init, this.secrets)})` };
      mediaId = id;
      for (let k = 0, start = 0; start < size; k++, start += CHUNK) {
        const form = new FormData();
        form.set("segment_index", String(k));
        form.set(
          "media",
          new Blob([await readChunk(input.videoPath, start, Math.min(CHUNK, size - start))], {
            type: "application/octet-stream"
          })
        );
        const ap = await send(
          this.o,
          `${this.api}/2/media/upload/${encodeURIComponent(mediaId)}/append`,
          { method: "POST", headers: auth, body: form },
          this.secrets
        );
        if (!ap.ok) return { status: "FAILED", error: `X rechazó un trozo (${apiMessage(ap, this.secrets)})` };
      }
      const fin = await send(
        this.o,
        `${this.api}/2/media/upload/${encodeURIComponent(mediaId)}/finalize`,
        { method: "POST", headers: auth },
        this.secrets
      );
      if (!fin.ok)
        return { status: "FAILED", error: `X rechazó finalizar la subida (${apiMessage(fin, this.secrets)})` };
      let info = (
        fin.json as { data?: { processing_info?: { state?: string; check_after_secs?: number } } } | undefined
      )?.data?.processing_info;
      const sleep = this.o.sleep ?? realSleep;
      for (let i = 0; info && info.state !== "succeeded"; i++) {
        if (info.state === "failed" || i >= (this.o.maxPolls ?? 30))
          return { status: "FAILED", error: `X no pudo procesar el vídeo (${info.state})` };
        await sleep(this.o.pollMs ?? (info.check_after_secs ?? 2) * 1000);
        const st = await send(
          this.o,
          `${this.api}/2/media/upload?command=STATUS&media_id=${encodeURIComponent(mediaId)}`,
          { headers: auth },
          this.secrets
        );
        info = (st.json as { data?: { processing_info?: { state?: string; check_after_secs?: number } } } | undefined)
          ?.data?.processing_info;
      }
    } catch (e) {
      return { status: "FAILED", error: `Fallo al subir el medio: ${(e as Error).message}` };
    }
    // 2) crear el tuit: aquí un fallo ambiguo es UNKNOWN (la API no ofrece idempotencia)
    let tw;
    try {
      tw = await send(
        this.o,
        `${this.api}/2/tweets`,
        {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({
            text: buildCaption(
              { title: input.title, description: "", hashtags: input.hashtags.slice(0, 2), sourceUrl: input.sourceUrl },
              280
            ),
            media: { media_ids: [mediaId] }
          })
        },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: `Fallo de red al publicar: ${(e as Error).message}` };
    }
    const id = (tw.json as { data?: { id?: string } } | undefined)?.data?.id;
    if (tw.status === 201 && id)
      return { status: "PUBLISHED", remoteId: id, remoteUrl: `https://x.com/i/status/${id}` };
    if (isAmbiguous(tw.status)) return { status: "UNKNOWN", error: `X respondió ${tw.status} al publicar` };
    return { status: "FAILED", error: `X rechazó la publicación (${apiMessage(tw, this.secrets)})` };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    try {
      return (
        await send(
          this.o,
          `${this.api}/2/tweets/${encodeURIComponent(remoteId)}`,
          { headers: await this.auth() },
          this.secrets
        )
      ).ok
        ? "PUBLISHED"
        : "UNKNOWN";
    } catch {
      return "UNKNOWN";
    }
  }
  async deletePublication(remoteId: string): Promise<boolean> {
    const r = await send(
      this.o,
      `${this.api}/2/tweets/${encodeURIComponent(remoteId)}`,
      { method: "DELETE", headers: await this.auth() },
      this.secrets
    );
    return r.ok && (r.json as { data?: { deleted?: boolean } } | undefined)?.data?.deleted === true;
  }
}
