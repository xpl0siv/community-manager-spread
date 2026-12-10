import type { PublicationStatus } from "@cms/contracts";
import {
  apiMessage,
  metricNum,
  buildCaption,
  isAmbiguous,
  realSleep,
  send,
  type AccountInfo,
  type PublishInput,
  type PublishResult,
  type Publisher,
  type Rotating,
  type PublicationMetrics
} from "@cms/publisher-core";

// ESTADO: sin probar contra la Graph API real (sin credenciales). Ver docs/VERIFIED.md (V-052).
// Instagram solo acepta una URL HTTPS pública del vídeo: hay que subirlo antes a S3/R2 (STORAGE_*).
export interface InstagramOptions extends Rotating {
  igUserId: string;
  accessToken: string;
  graphVersion?: string;
  pollMs?: number;
  maxPolls?: number;
}

export class InstagramPublisher implements Publisher {
  readonly platform = "instagram" as const;
  readonly needsPublicUrl = true;
  constructor(private readonly o: InstagramOptions) {}
  private get v() {
    return this.o.graphVersion ?? "v21.0";
  }
  private get base() {
    return `https://graph.facebook.com/${this.v}`;
  }
  private get secrets() {
    return [this.o.accessToken];
  }
  private headers() {
    return { authorization: `Bearer ${this.o.accessToken}` };
  }

  async validate() {
    const problems: string[] = [];
    if (!/^\d+$/.test(this.o.igUserId)) problems.push("igUserId debe ser numérico (cuenta profesional)");
    if (!this.o.accessToken || this.o.accessToken.length < 20) problems.push("Falta accessToken");
    return { ok: problems.length === 0, problems };
  }
  async connect(): Promise<void> {
    await this.getAccountInfo();
  }
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(
      this.o,
      `${this.base}/${this.o.igUserId}?fields=id,username`,
      { headers: this.headers() },
      this.secrets
    );
    const j = r.json as { id?: string; username?: string } | undefined;
    if (!r.ok || !j?.id) throw new Error(`Instagram: ${apiMessage(r, this.secrets)}`);
    return { id: j.id, name: j.username ?? j.id };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    if (!input.publicUrl?.startsWith("https://"))
      return {
        status: "FAILED",
        error: "Instagram exige una URL HTTPS pública del vídeo: configura el almacenamiento S3/R2 (STORAGE_*)"
      };
    // 1) crear el contenedor (aún no se publica nada)
    let c;
    try {
      c = await send(
        this.o,
        `${this.base}/${this.o.igUserId}/media`,
        {
          method: "POST",
          headers: { ...this.headers(), "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            media_type: "REELS",
            video_url: input.publicUrl,
            caption: buildCaption(
              {
                title: input.title,
                description: input.description,
                hashtags: input.hashtags,
                sourceUrl: input.sourceUrl
              },
              2200
            ),
            share_to_feed: "true"
          }).toString()
        },
        this.secrets
      );
    } catch (e) {
      return { status: "FAILED", error: `No se pudo crear el contenedor: ${(e as Error).message}` };
    }
    const container = (c.json as { id?: string } | undefined)?.id;
    if (!c.ok || !container)
      return { status: "FAILED", error: `Instagram rechazó el contenedor (${apiMessage(c, this.secrets)})` };

    // 2) esperar a que Meta procese el vídeo
    const sleep = this.o.sleep ?? realSleep;
    for (let i = 0; i < (this.o.maxPolls ?? 60); i++) {
      let s;
      try {
        s = await send(
          this.o,
          `${this.base}/${container}?fields=status_code`,
          { headers: this.headers() },
          this.secrets
        );
      } catch {
        await sleep(this.o.pollMs ?? 5000);
        continue;
      }
      const code = (s.json as { status_code?: string } | undefined)?.status_code;
      if (code === "FINISHED") return this.commit(container);
      if (code === "ERROR" || code === "EXPIRED")
        return { status: "FAILED", error: `Instagram no pudo procesar el vídeo (${code})` };
      if (code === "PUBLISHED") return { status: "PUBLISHED", remoteId: container };
      await sleep(this.o.pollMs ?? 5000);
    }
    return { status: "FAILED", error: "Tiempo de espera agotado procesando el vídeo (no se publicó)" };
  }

  /** Paso que publica: aquí un fallo ambiguo es UNKNOWN. */
  private async commit(container: string): Promise<PublishResult> {
    let r;
    try {
      r = await send(
        this.o,
        `${this.base}/${this.o.igUserId}/media_publish`,
        {
          method: "POST",
          headers: { ...this.headers(), "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ creation_id: container }).toString()
        },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: `Fallo de red al publicar: ${(e as Error).message}`, hint: container };
    }
    const id = (r.json as { id?: string } | undefined)?.id;
    if (r.ok && id) return { status: "PUBLISHED", remoteId: id };
    if (isAmbiguous(r.status))
      return { status: "UNKNOWN", error: `Instagram respondió ${r.status} al publicar`, hint: container };
    return { status: "FAILED", error: `Instagram rechazó la publicación (${apiMessage(r, this.secrets)})` };
  }

  /** El contenedor dice si llegó a publicarse; si sigue sin publicar (FINISHED) se publica ahora. */
  async reconcile(container: string): Promise<PublishResult> {
    let s;
    try {
      s = await send(
        this.o,
        `${this.base}/${encodeURIComponent(container)}?fields=status_code`,
        { headers: this.headers() },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: (e as Error).message, hint: container };
    }
    const code = (s.json as { status_code?: string } | undefined)?.status_code;
    if (code === "PUBLISHED") return { status: "PUBLISHED", remoteId: container };
    if (code === "FINISHED") return this.commit(container);
    if (code === "ERROR" || code === "EXPIRED")
      return { status: "FAILED", error: `El contenedor no se publicó (${code})` };
    return { status: "UNKNOWN", error: `Estado del contenedor: ${code ?? "desconocido"}`, hint: container };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    try {
      const r = await send(
        this.o,
        `${this.base}/${encodeURIComponent(remoteId)}?fields=id`,
        { headers: this.headers() },
        this.secrets
      );
      return r.ok ? "PUBLISHED" : "UNKNOWN";
    } catch {
      return "UNKNOWN";
    }
  }

  /**
   * Graph API `/{media-id}/insights` de un reel: vistas, alcance, interacciones y `ig_reels_avg_watch_time`. Instagram NO da curva de
   * retención por API. La documentación no dice la unidad del tiempo medio: un valor ≥ 200 se toma como milisegundos (un reel dura ≤ 180 s).
   */
  async getMetrics(remoteId: string): Promise<PublicationMetrics> {
    const u = new URL(`${this.base}/${encodeURIComponent(remoteId)}/insights`);
    u.searchParams.set("metric", "views,reach,likes,comments,shares,saved,ig_reels_avg_watch_time");
    const r = await send(this.o, u, { headers: this.headers() }, this.secrets);
    if (!r.ok) throw new Error(`Instagram insights ${r.status}: ${apiMessage(r, this.secrets)}`);
    const data = (r.json as { data?: { name: string; values?: { value: unknown }[] }[] } | undefined)?.data ?? [];
    const val = (n: string) => metricNum(data.find((d) => d.name === n)?.values?.[0]?.value);
    const avg = val("ig_reels_avg_watch_time");
    return {
      views: val("views"),
      reach: val("reach"),
      likes: val("likes"),
      comments: val("comments"),
      shares: val("shares"),
      saves: val("saved"),
      ...(avg !== undefined ? { avgViewSec: avg >= 200 ? avg / 1000 : avg } : {}),
      unavailable: ["retention"]
    };
  }
}
