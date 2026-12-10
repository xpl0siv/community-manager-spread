import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { PublicationStatus } from "@cms/contracts";
import {
  apiMessage,
  curveFromBuckets,
  metricNum,
  buildCaption,
  isAmbiguous,
  send,
  type AccountInfo,
  type Fetcher,
  type PublishInput,
  type PublishResult,
  type Publisher,
  type PublicationMetrics
} from "@cms/publisher-core";

// ESTADO: sin probar contra la Graph API real (sin credenciales). Ver docs/VERIFIED.md (V-051).
const MAX_BYTES = 1024 * 1024 * 1024;

export interface FacebookOptions extends Fetcher {
  pageId: string;
  pageAccessToken: string;
  /** Versión de la Graph API; las versiones caducan, ajústala si Meta la retira. */
  graphVersion?: string;
}

export class FacebookPublisher implements Publisher {
  readonly platform = "facebook" as const;
  constructor(private readonly o: FacebookOptions) {}
  private get v() {
    return this.o.graphVersion ?? "v21.0";
  }
  private get secrets() {
    return [this.o.pageAccessToken];
  }
  private headers() {
    return { authorization: `Bearer ${this.o.pageAccessToken}` };
  }

  async validate() {
    const problems: string[] = [];
    if (!/^\d+$/.test(this.o.pageId)) problems.push("pageId debe ser numérico");
    if (!this.o.pageAccessToken || this.o.pageAccessToken.length < 20)
      problems.push("Falta pageAccessToken (token de la página)");
    if (this.o.graphVersion && !/^v\d+\.\d+$/.test(this.o.graphVersion))
      problems.push("graphVersion debe tener el formato v21.0");
    return { ok: problems.length === 0, problems };
  }
  async connect(): Promise<void> {
    await this.getAccountInfo();
  }
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(
      this.o,
      `https://graph.facebook.com/${this.v}/${this.o.pageId}?fields=id,name`,
      { headers: this.headers() },
      this.secrets
    );
    const j = r.json as { id?: string; name?: string } | undefined;
    if (!r.ok || !j?.id) throw new Error(`Facebook: ${apiMessage(r, this.secrets)}`);
    return { id: j.id, name: j.name ?? j.id };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    if (size > MAX_BYTES) return { status: "FAILED", error: "Vídeo demasiado grande para la subida simple (1 GB)" };
    const form = new FormData();
    form.set("title", input.title.slice(0, 255));
    form.set(
      "description",
      buildCaption(
        { title: "", description: input.description, hashtags: input.hashtags, sourceUrl: input.sourceUrl },
        5000
      )
    );
    form.set("published", "true");
    form.set(
      "source",
      new Blob([await readFile(input.videoPath)], { type: "video/mp4" }),
      path.basename(input.videoPath)
    );
    let r;
    try {
      r = await send(
        this.o,
        `https://graph-video.facebook.com/${this.v}/${this.o.pageId}/videos`,
        { method: "POST", headers: this.headers(), body: form },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: `Fallo de red tras enviar: ${(e as Error).message}` };
    }
    const id = (r.json as { id?: string } | undefined)?.id;
    if (r.ok && id)
      return { status: "PUBLISHED", remoteId: id, remoteUrl: `https://www.facebook.com/${this.o.pageId}/videos/${id}` };
    if (isAmbiguous(r.status)) return { status: "UNKNOWN", error: `Facebook respondió ${r.status}` };
    return { status: "FAILED", error: `Facebook rechazó la publicación (${apiMessage(r, this.secrets)})` };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    try {
      const r = await send(
        this.o,
        `https://graph.facebook.com/${this.v}/${encodeURIComponent(remoteId)}?fields=id`,
        { headers: this.headers() },
        this.secrets
      );
      return r.ok && (r.json as { id?: string } | undefined)?.id ? "PUBLISHED" : "UNKNOWN";
    } catch {
      return "UNKNOWN";
    }
  }
  async deletePublication(remoteId: string): Promise<boolean> {
    const r = await send(
      this.o,
      `https://graph.facebook.com/${this.v}/${encodeURIComponent(remoteId)}`,
      { method: "DELETE", headers: this.headers() },
      this.secrets
    );
    return r.ok && (r.json as { success?: boolean } | undefined)?.success === true;
  }

  /**
   * Graph API `/{video-id}/video_insights` (periodo lifetime): reproducciones ≥ 3 s, tiempo medio (ms) y `total_video_retention_graph`
   * (40 tramos iguales, % de las reproducciones). Permisos: read_insights y pages_manage_engagement con token de página.
   */
  async getMetrics(remoteId: string): Promise<PublicationMetrics> {
    const u = new URL(`https://graph.facebook.com/${this.v}/${encodeURIComponent(remoteId)}/video_insights`);
    u.searchParams.set("metric", "total_video_views,total_video_avg_time_watched,total_video_retention_graph");
    u.searchParams.set("period", "lifetime");
    const r = await send(this.o, u, { headers: this.headers() }, this.secrets);
    if (!r.ok) throw new Error(`Facebook insights ${r.status}: ${apiMessage(r, this.secrets)}`);
    const data = (r.json as { data?: { name: string; values?: { value: unknown }[] }[] } | undefined)?.data ?? [];
    const val = (n: string) => data.find((d) => d.name === n)?.values?.[0]?.value;
    const avgMs = metricNum(val("total_video_avg_time_watched"));
    const retention = curveFromBuckets(val("total_video_retention_graph"));
    return {
      views: metricNum(val("total_video_views")),
      ...(avgMs !== undefined ? { avgViewSec: avgMs / 1000 } : {}),
      ...(retention ? { retention } : {}),
      unavailable: ["likes", "comments", "shares", "saves", "reach", ...(retention ? [] : ["retention"])]
    };
  }
}
