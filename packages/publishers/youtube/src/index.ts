import { stat, readFile } from "node:fs/promises";
import type { PublicationStatus } from "@cms/contracts";
import {
  NetworkError,
  apiMessage,
  metricNum,
  buildCaption,
  isAmbiguous,
  refreshOAuth,
  send,
  type AccountInfo,
  type Fetcher,
  type PublishInput,
  type PublishResult,
  type Publisher,
  type PublicationMetrics
} from "@cms/publisher-core";

// ESTADO: sin probar contra la API real de YouTube (sin credenciales). Ver docs/VERIFIED.md (V-050).
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos";
const API = "https://www.googleapis.com/youtube/v3";
const MAX_SIMPLE = 256 * 1024 * 1024; // subida en una sola petición; por encima habría que trocear

export interface YouTubeOptions extends Fetcher {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** Las pruebas iniciales deben ser privadas o no listadas. */
  privacy?: "private" | "unlisted" | "public";
  categoryId?: string;
}

export class YouTubePublisher implements Publisher {
  readonly platform = "youtube" as const;
  private access?: string;
  constructor(private readonly o: YouTubeOptions) {}
  private get secrets() {
    return [this.o.clientSecret, this.o.refreshToken, this.access ?? ""];
  }

  async validate() {
    const problems: string[] = [];
    if (!this.o.clientId || !this.o.clientSecret || !this.o.refreshToken)
      problems.push("Faltan clientId, clientSecret o refreshToken");
    if (this.o.privacy && !["private", "unlisted", "public"].includes(this.o.privacy))
      problems.push("privacy debe ser private, unlisted o public");
    return { ok: problems.length === 0, problems };
  }

  private async token(): Promise<string> {
    if (this.access) return this.access;
    const t = await refreshOAuth(
      this.o,
      {
        tokenUrl: "https://oauth2.googleapis.com/token",
        params: {
          client_id: this.o.clientId,
          client_secret: this.o.clientSecret,
          refresh_token: this.o.refreshToken,
          grant_type: "refresh_token"
        }
      },
      this.secrets
    );
    this.access = t.accessToken;
    return this.access;
  }
  private auth = async () => ({ authorization: `Bearer ${await this.token()}` });

  async connect(): Promise<void> {
    await this.token();
  }

  /** Con solo el permiso youtube.upload esta consulta devuelve 403: no es un error de la cuenta. */
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(
      this.o,
      `${API}/channels?part=snippet&mine=true`,
      { headers: await this.auth() },
      this.secrets
    );
    const item = (r.json as { items?: { id: string; snippet?: { title?: string } }[] } | undefined)?.items?.[0];
    if (r.ok && item) return { id: item.id, name: item.snippet?.title ?? item.id };
    return { id: "desconocido", name: "(sin permiso de lectura: falta el scope youtube.readonly)" };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    if (size > MAX_SIMPLE)
      return {
        status: "FAILED",
        error: `Vídeo de ${(size / 1e6).toFixed(0)} MB: supera el límite de la subida simple`
      };
    let headers: Record<string, string>;
    try {
      headers = await this.auth();
    } catch (e) {
      return { status: "FAILED", error: (e as Error).message };
    }

    // 1) iniciar la sesión de subida reanudable (si falla aquí no se ha subido nada)
    const meta = {
      snippet: {
        title: input.title.slice(0, 100),
        description: buildCaption(
          { title: "", description: input.description, hashtags: input.hashtags, sourceUrl: input.sourceUrl },
          5000
        ),
        tags: input.hashtags.slice(0, 15),
        categoryId: this.o.categoryId ?? "25"
      },
      status: { privacyStatus: this.o.privacy ?? "private", selfDeclaredMadeForKids: false }
    };
    let init;
    try {
      init = await send(
        this.o,
        `${UPLOAD}?uploadType=resumable&part=snippet,status`,
        {
          method: "POST",
          body: JSON.stringify(meta),
          headers: {
            ...headers,
            "content-type": "application/json; charset=UTF-8",
            "x-upload-content-length": String(size),
            "x-upload-content-type": "video/mp4"
          }
        },
        this.secrets
      );
    } catch (e) {
      return { status: "FAILED", error: `No se pudo iniciar la subida: ${(e as Error).message}` };
    }
    const session = init.headers.get("location");
    if (!init.ok || !session)
      return { status: "FAILED", error: `YouTube rechazó iniciar la subida (${apiMessage(init, this.secrets)})` };

    // 2) subir los bytes: a partir de aquí un fallo ambiguo puede significar que el vídeo ya está publicado
    const hint = `${session}|${size}`;
    let up;
    try {
      up = await send(
        this.o,
        session,
        {
          method: "PUT",
          headers: { "content-type": "video/mp4", "content-length": String(size) },
          body: await readFile(input.videoPath)
        },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: `Fallo de red durante la subida: ${(e as Error).message}`, hint };
    }
    const res = this.fromUpload(up, hint);
    // miniatura elegida en el panel: opcional y NUNCA hace fallar una publicación ya hecha (el vídeo ya está en YouTube)
    if (res.status === "PUBLISHED" && input.thumbnailPath) {
      try {
        const t = await send(
          this.o,
          `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(res.remoteId)}&uploadType=media`,
          {
            method: "POST",
            headers: { ...headers, "content-type": "image/jpeg" },
            body: await readFile(input.thumbnailPath)
          },
          this.secrets
        );
        if (!t.ok)
          return {
            ...res,
            note: `Publicado, pero la miniatura no se pudo poner (${apiMessage(t, this.secrets)}). Las miniaturas personalizadas exigen un canal verificado en YouTube Studio.`
          };
      } catch (e) {
        return { ...res, note: `Publicado, pero la miniatura no se pudo poner (${(e as Error).message})` };
      }
    }
    return res;
  }

  private fromUpload(r: Awaited<ReturnType<typeof send>>, hint: string): PublishResult {
    const id = (r.json as { id?: string } | undefined)?.id;
    if ((r.status === 200 || r.status === 201) && id)
      return { status: "PUBLISHED", remoteId: id, remoteUrl: `https://youtu.be/${id}` };
    if (isAmbiguous(r.status))
      return { status: "UNKNOWN", error: `YouTube respondió ${r.status} durante la subida`, hint };
    return { status: "FAILED", error: `YouTube rechazó la subida (${apiMessage(r, this.secrets)})` };
  }

  /** Pregunta a la sesión de subida cuántos bytes recibió: 200/201 = completada (publicada); 308 = incompleta (no publicada). */
  async reconcile(hint: string): Promise<PublishResult> {
    const [session, size] = hint.split("|");
    if (!session || !size) return { status: "UNKNOWN", error: "Pista de reconciliación no válida" };
    let r;
    try {
      r = await send(
        this.o,
        session,
        { method: "PUT", headers: { "content-range": `bytes */${size}`, "content-length": "0" } },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: (e as Error).message, hint };
    }
    if (r.status === 308) return { status: "FAILED", error: "La subida quedó incompleta: no se publicó" };
    // Solo 308 prueba que no se publicó. Un 404/410/4xx (sesión caducada, cuota) es ambiguo: nunca FAILED, o un reintento duplicaría.
    const id = (r.json as { id?: string } | undefined)?.id;
    if ((r.status === 200 || r.status === 201) && id)
      return { status: "PUBLISHED", remoteId: id, remoteUrl: `https://youtu.be/${id}` };
    return {
      status: "UNKNOWN",
      error: `No se pudo confirmar (YouTube respondió ${r.status}); comprueba en YouTube Studio y usa /resolve`,
      hint
    };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    try {
      const r = await send(
        this.o,
        `${API}/videos?part=status&id=${encodeURIComponent(remoteId)}`,
        { headers: await this.auth() },
        this.secrets
      );
      return r.ok && ((r.json as { items?: unknown[] } | undefined)?.items?.length ?? 0) > 0 ? "PUBLISHED" : "UNKNOWN";
    } catch (e) {
      if (e instanceof NetworkError || e instanceof Error) return "UNKNOWN";
      throw e;
    }
  }

  async deletePublication(remoteId: string): Promise<boolean> {
    const r = await send(
      this.o,
      `${API}/videos?id=${encodeURIComponent(remoteId)}`,
      { method: "DELETE", headers: await this.auth() },
      this.secrets
    );
    return r.status === 204;
  }

  /**
   * YouTube Analytics API v2 (youtubeanalytics.googleapis.com/v2/reports): totales del vídeo y curva `audienceWatchRatio` por
   * `elapsedVideoTimeRatio` (un vídeo por consulta). Necesita los permisos yt-analytics.readonly y youtube.readonly en el refresh token.
   */
  async getMetrics(remoteId: string, publishedAt?: Date): Promise<PublicationMetrics> {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const q = async (extra: Record<string, string>) => {
      const u = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
      u.searchParams.set("ids", "channel==MINE");
      u.searchParams.set("startDate", day(publishedAt ?? new Date(Date.UTC(2005, 1, 14))));
      u.searchParams.set("endDate", day(new Date()));
      u.searchParams.set("filters", `video==${remoteId}`);
      for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
      const r = await send(this.o, u, { headers: await this.auth() }, this.secrets);
      if (r.status === 401 || r.status === 403)
        throw new Error("YouTube Analytics: sin permiso (añade yt-analytics.readonly y youtube.readonly al token)");
      if (!r.ok) throw new Error(`YouTube Analytics ${r.status}: ${apiMessage(r, this.secrets)}`);
      const j = r.json as { columnHeaders?: { name: string }[]; rows?: unknown[][] } | undefined;
      const cols = (j?.columnHeaders ?? []).map((c) => c.name);
      return (j?.rows ?? []).map((row) => Object.fromEntries(cols.map((c, k) => [c, row[k]])));
    };
    const [tot] = await q({ metrics: "views,averageViewDuration,likes,comments,shares" });
    const curve = await q({ dimensions: "elapsedVideoTimeRatio", metrics: "audienceWatchRatio" });
    const retention = curve
      .map((r) => ({ at: metricNum(r.elapsedVideoTimeRatio), ratio: metricNum(r.audienceWatchRatio) }))
      .filter((p): p is { at: number; ratio: number } => p.at !== undefined && p.ratio !== undefined)
      .sort((a, b) => a.at - b.at);
    return {
      views: metricNum(tot?.views),
      avgViewSec: metricNum(tot?.averageViewDuration),
      likes: metricNum(tot?.likes),
      comments: metricNum(tot?.comments),
      shares: metricNum(tot?.shares),
      ...(retention.length >= 2 ? { retention } : {}),
      unavailable: ["saves", "reach", ...(retention.length >= 2 ? [] : ["retention"])]
    };
  }
}
