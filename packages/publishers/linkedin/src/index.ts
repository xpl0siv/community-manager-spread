import { stat } from "node:fs/promises";
import type { PublicationStatus } from "@cms/contracts";
import {
  apiMessage,
  buildCaption,
  isAmbiguous,
  readChunk,
  send,
  type AccountInfo,
  type Fetcher,
  type PublishInput,
  type PublishResult,
  type Publisher
} from "@cms/publisher-core";

// ESTADO: sin probar contra la API real de LinkedIn (sin credenciales). Ver docs/VERIFIED.md (V-054).
export interface LinkedInOptions extends Fetcher {
  accessToken: string;
  /** `urn:li:person:…` (perfil) o `urn:li:organization:…` (página; exige rol y permisos de organización). */
  authorUrn: string;
  /** Cabecera LinkedIn-Version (AAAAMM). LinkedIn retira versiones antiguas: ajústala si deja de funcionar. */
  version?: string;
}

export class LinkedInPublisher implements Publisher {
  readonly platform = "linkedin" as const;
  constructor(private readonly o: LinkedInOptions) {}
  private get secrets() {
    return [this.o.accessToken];
  }
  private headers() {
    return {
      authorization: `Bearer ${this.o.accessToken}`,
      "linkedin-version": this.o.version ?? "202411",
      "x-restli-protocol-version": "2.0.0",
      "content-type": "application/json"
    };
  }

  async validate() {
    const problems: string[] = [];
    if (!this.o.accessToken || this.o.accessToken.length < 20) problems.push("Falta accessToken");
    if (!/^urn:li:(person|organization):[\w-]+$/.test(this.o.authorUrn))
      problems.push("authorUrn debe ser urn:li:person:… o urn:li:organization:…");
    if (this.o.version && !/^\d{6}$/.test(this.o.version)) problems.push("version debe tener el formato AAAAMM");
    return { ok: problems.length === 0, problems };
  }
  async connect(): Promise<void> {
    await this.getAccountInfo();
  }
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(
      this.o,
      "https://api.linkedin.com/v2/userinfo",
      { headers: { authorization: `Bearer ${this.o.accessToken}` } },
      this.secrets
    );
    const j = r.json as { sub?: string; name?: string } | undefined;
    if (!r.ok || !j?.sub) throw new Error(`LinkedIn: ${apiMessage(r, this.secrets)}`);
    return { id: j.sub, name: j.name ?? j.sub };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    // 1) registrar la subida (nada publicado)
    let init;
    try {
      init = await send(
        this.o,
        "https://api.linkedin.com/rest/videos?action=initializeUpload",
        {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({
            initializeUploadRequest: {
              owner: this.o.authorUrn,
              fileSizeBytes: size,
              uploadCaptions: false,
              uploadThumbnail: false
            }
          })
        },
        this.secrets
      );
    } catch (e) {
      return { status: "FAILED", error: `No se pudo registrar la subida: ${(e as Error).message}` };
    }
    const v = (
      init.json as
        | {
            value?: {
              video?: string;
              uploadToken?: string;
              uploadInstructions?: { uploadUrl: string; firstByte: number; lastByte: number }[];
            };
          }
        | undefined
    )?.value;
    if (!init.ok || !v?.video || !v.uploadInstructions?.length)
      return { status: "FAILED", error: `LinkedIn rechazó registrar la subida (${apiMessage(init, this.secrets)})` };
    // 2) subir los trozos y recoger sus ETag
    const etags: string[] = [];
    for (const ins of v.uploadInstructions) {
      try {
        const up = await send(
          this.o,
          ins.uploadUrl,
          {
            method: "PUT",
            headers: { "content-type": "application/octet-stream" },
            body: await readChunk(input.videoPath, ins.firstByte, ins.lastByte - ins.firstByte + 1)
          },
          this.secrets
        );
        const etag = up.headers.get("etag");
        if (!up.ok || !etag)
          return { status: "FAILED", error: `LinkedIn rechazó un trozo (${apiMessage(up, this.secrets)})` };
        etags.push(etag.replace(/"/g, ""));
      } catch (e) {
        return { status: "FAILED", error: `Fallo al subir un trozo: ${(e as Error).message}` };
      }
    }
    // 3) finalizar la subida (todavía sin publicar)
    try {
      const fin = await send(
        this.o,
        "https://api.linkedin.com/rest/videos?action=finalizeUpload",
        {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({
            finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken ?? "", uploadedPartIds: etags }
          })
        },
        this.secrets
      );
      if (!fin.ok)
        return { status: "FAILED", error: `LinkedIn rechazó finalizar la subida (${apiMessage(fin, this.secrets)})` };
    } catch (e) {
      return { status: "FAILED", error: `Fallo al finalizar la subida: ${(e as Error).message}` };
    }
    // 4) crear la publicación: aquí un fallo ambiguo es UNKNOWN
    let post;
    try {
      post = await send(
        this.o,
        "https://api.linkedin.com/rest/posts",
        {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify({
            author: this.o.authorUrn,
            commentary: buildCaption(
              {
                title: input.title,
                description: input.description,
                hashtags: input.hashtags,
                sourceUrl: input.sourceUrl
              },
              3000
            ),
            visibility: "PUBLIC",
            distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
            content: { media: { title: input.title.slice(0, 200), id: v.video } },
            lifecycleState: "PUBLISHED",
            isReshareDisabledByAuthor: false
          })
        },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: `Fallo de red al publicar: ${(e as Error).message}` };
    }
    const urn = post.headers.get("x-restli-id");
    if (post.status === 201 && urn)
      return { status: "PUBLISHED", remoteId: urn, remoteUrl: `https://www.linkedin.com/feed/update/${urn}` };
    if (isAmbiguous(post.status)) return { status: "UNKNOWN", error: `LinkedIn respondió ${post.status} al publicar` };
    return { status: "FAILED", error: `LinkedIn rechazó la publicación (${apiMessage(post, this.secrets)})` };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    try {
      return (
        await send(
          this.o,
          `https://api.linkedin.com/rest/posts/${encodeURIComponent(remoteId)}`,
          { headers: this.headers() },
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
    return (
      (
        await send(
          this.o,
          `https://api.linkedin.com/rest/posts/${encodeURIComponent(remoteId)}`,
          { method: "DELETE", headers: this.headers() },
          this.secrets
        )
      ).status === 204
    );
  }
}
