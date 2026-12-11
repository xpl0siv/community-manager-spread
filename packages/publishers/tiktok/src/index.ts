import { stat } from "node:fs/promises";
import type { PublicationStatus } from "@cms/contracts";
import {
  apiMessage,
  metricNum,
  buildCaption,
  readChunk,
  realSleep,
  refreshOAuth,
  send,
  type AccountInfo,
  type PublishInput,
  type PublishResult,
  type Publisher,
  type Rotating,
  type PublicationMetrics
} from "@cms/publisher-core";

// ESTADO: sin probar contra la Content Posting API real (sin credenciales). Ver docs/VERIFIED.md (V-053).
// Las apps de TikTok sin auditar solo pueden publicar en modo privado (SELF_ONLY): es el valor por defecto.
const API = "https://open.tiktokapis.com/v2";

/**
 * Qué hacer ante cada código de error del inicio de Direct Post (tabla de la documentación de TikTok, leída el 5-dic-2026). Solo se añade
 * el texto si el código se conoce; nunca se inventa una causa para uno desconocido.
 */
export const TIKTOK_ERROR_HELP: Record<string, string> = {
  unaudited_client_can_only_post_to_private_accounts:
    "Mientras tu app de TikTok no esté auditada, TikTok solo acepta publicar con la privacidad «Solo yo» (SELF_ONLY) y desde una cuenta PRIVADA. Revisa las dos cosas: 1) al publicar, elige «Solo yo» en «¿Quién puede ver este vídeo?» (otra opción, como «Seguidores», se rechaza con este mismo código); 2) la cuenta debe ser privada (Perfil → menú ☰ → Ajustes y privacidad → Visibilidad → Cuenta privada). Después pulsa «Reintentar» eligiendo «Solo yo»; reintentar sin cambiarlo fallará igual.",
  spam_risk_too_many_posts: "Se alcanzó el tope diario de publicaciones de TikTok para esta cuenta; inténtalo mañana.",
  spam_risk_user_banned_from_posting: "TikTok ha bloqueado a esta cuenta para publicar; no depende de la app.",
  reached_active_user_cap:
    "Tu app alcanzó su tope diario de usuarios que publican (sin auditar: 5 en 24 h); inténtalo más tarde.",
  scope_not_authorized:
    "El permiso video.publish no está concedido para esta cuenta: vuelve a conectarla desde Cuentas y acepta todos los permisos.",
  access_token_invalid: "El token de TikTok caducó o no es válido: vuelve a conectar la cuenta desde Cuentas.",
  privacy_level_option_mismatch:
    "La privacidad pedida no está entre las que TikTok permite a esta cuenta (consulta de creador); hoy se envía siempre SELF_ONLY.",
  url_ownership_unverified: "TikTok exige verificar la propiedad de la URL (no se usa con la subida de archivo).",
  rate_limit_exceeded: "Demasiadas peticiones seguidas a TikTok; espera un minuto y reintenta."
};
const CHUNK = 32 * 1024 * 1024;

export type TikTokPrivacy = "SELF_ONLY" | "MUTUAL_FOLLOW_FRIENDS" | "FOLLOWER_OF_CREATOR" | "PUBLIC_TO_EVERYONE";
const PRIVACIES: TikTokPrivacy[] = ["SELF_ONLY", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "PUBLIC_TO_EVERYONE"];

/** Ajustes de una publicación elegidos a mano por el usuario (Content Sharing Guidelines de TikTok: nada viene marcado por defecto). */
export interface TikTokPostOptions {
  privacy: TikTokPrivacy;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  /** Contenido comercial: promociona tu propia marca («Promotional content»). */
  yourBrand: boolean;
  /** Contenido comercial: colaboración pagada con un tercero («Paid partnership»). */
  brandedContent: boolean;
}

/** Valida los ajustes llegados del panel (`undefined` si faltan o son inválidos). El contenido de marca no puede ser privado. */
export function parseTikTokOptions(raw: unknown): TikTokPostOptions | undefined {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.privacy !== "string" || !PRIVACIES.includes(o.privacy as TikTokPrivacy)) return undefined;
  const b = (k: string) => o[k] === true;
  return {
    privacy: o.privacy as TikTokPrivacy,
    allowComment: b("allowComment"),
    allowDuet: b("allowDuet"),
    allowStitch: b("allowStitch"),
    yourBrand: b("yourBrand"),
    brandedContent: b("brandedContent")
  };
}

/** Lo que TikTok permite a ESTE creador ahora mismo (consulta `creator_info`). */
export interface TikTokCreatorInfo {
  nickname: string;
  username?: string;
  privacyOptions: TikTokPrivacy[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxDurationSec: number | null;
}

export interface TikTokOptions extends Rotating {
  clientKey: string;
  clientSecret: string;
  refreshToken: string;
  privacy?: "SELF_ONLY" | "MUTUAL_FOLLOW_FRIENDS" | "FOLLOWER_OF_CREATOR" | "PUBLIC_TO_EVERYONE";
  pollMs?: number;
  maxPolls?: number;
}

export class TikTokPublisher implements Publisher {
  readonly platform = "tiktok" as const;
  private access?: string;
  constructor(private readonly o: TikTokOptions) {}
  private newRefresh?: string;
  private get secrets() {
    return [this.o.clientSecret, this.o.refreshToken, this.access ?? "", this.newRefresh ?? ""];
  }

  async validate() {
    const problems: string[] = [];
    if (!this.o.clientKey || !this.o.clientSecret || !this.o.refreshToken)
      problems.push("Faltan clientKey, clientSecret o refreshToken");
    return { ok: problems.length === 0, problems };
  }
  private async token(): Promise<string> {
    if (this.access) return this.access;
    const t = await refreshOAuth(
      this.o,
      {
        tokenUrl: `${API}/oauth/token/`,
        params: {
          client_key: this.o.clientKey,
          client_secret: this.o.clientSecret,
          grant_type: "refresh_token",
          refresh_token: this.o.refreshToken
        }
      },
      this.secrets
    );
    this.access = t.accessToken;
    if (t.refreshToken && t.refreshToken !== this.o.refreshToken) this.newRefresh = t.refreshToken;
    if (t.refreshToken && t.refreshToken !== this.o.refreshToken)
      await this.o.onRotate?.({ refreshToken: t.refreshToken });
    return this.access;
  }
  private async headers() {
    return { authorization: `Bearer ${await this.token()}`, "content-type": "application/json; charset=UTF-8" };
  }

  async connect(): Promise<void> {
    await this.token();
  }
  async getAccountInfo(): Promise<AccountInfo> {
    const r = await send(
      this.o,
      `${API}/user/info/?fields=open_id,display_name`,
      { headers: await this.headers() },
      this.secrets
    );
    const u = (r.json as { data?: { user?: { open_id?: string; display_name?: string } } } | undefined)?.data?.user;
    if (!r.ok || !u?.open_id)
      return { id: "desconocido", name: "(sin permiso de lectura: falta el scope user.info.basic)" };
    return { id: u.open_id, name: u.display_name ?? u.open_id };
  }

  /** Consulta los ajustes vigentes del creador (nickname, privacidades permitidas, interacciones desactivadas, duración máxima). */
  async queryCreatorInfo(): Promise<{ ok: true; info: TikTokCreatorInfo } | { ok: false; error: string }> {
    let r;
    try {
      r = await send(
        this.o,
        `${API}/post/publish/creator_info/query/`,
        { method: "POST", headers: await this.headers(), body: "{}" },
        this.secrets
      );
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const j = r.json as
      | {
          data?: {
            creator_nickname?: string;
            creator_username?: string;
            privacy_level_options?: string[];
            comment_disabled?: boolean;
            duet_disabled?: boolean;
            stitch_disabled?: boolean;
            max_video_post_duration_sec?: number;
          };
          error?: { code?: string; message?: string };
        }
      | undefined;
    if (!r.ok || (j?.error?.code && j.error.code !== "ok") || !j?.data) {
      const code = j?.error?.code ?? apiMessage(r, this.secrets);
      return {
        ok: false,
        error: `${code}${j?.error?.message ? `: ${j.error.message}` : ""}${TIKTOK_ERROR_HELP[code] ? ` → ${TIKTOK_ERROR_HELP[code]}` : ""}`
      };
    }
    const d = j.data;
    return {
      ok: true,
      info: {
        nickname: String(d.creator_nickname ?? d.creator_username ?? ""),
        username: d.creator_username ? String(d.creator_username) : undefined,
        privacyOptions: (d.privacy_level_options ?? []).filter((x): x is TikTokPrivacy =>
          PRIVACIES.includes(x as TikTokPrivacy)
        ),
        commentDisabled: d.comment_disabled === true,
        duetDisabled: d.duet_disabled === true,
        stitchDisabled: d.stitch_disabled === true,
        maxDurationSec: typeof d.max_video_post_duration_sec === "number" ? d.max_video_post_duration_sec : null
      }
    };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    let size: number;
    try {
      size = (await stat(input.videoPath)).size;
    } catch {
      return { status: "FAILED", error: "No existe el archivo de vídeo" };
    }
    const chunk = size <= CHUNK ? size : CHUNK,
      total = Math.ceil(size / chunk);
    let headers;
    try {
      headers = await this.headers();
    } catch (e) {
      return { status: "FAILED", error: (e as Error).message };
    }
    // 0) ajustes: los elegidos por el usuario en el panel; sin ellos, lo más restrictivo (solo yo, sin comentarios/dúo/stitch ni marca)
    const chosen = parseTikTokOptions(input.platformOptions);
    const opts: TikTokPostOptions = chosen ?? {
      privacy: this.o.privacy ?? "SELF_ONLY",
      allowComment: false,
      allowDuet: false,
      allowStitch: false,
      yourBrand: false,
      brandedContent: false
    };
    if (opts.brandedContent && opts.privacy === "SELF_ONLY")
      return {
        status: "FAILED",
        error:
          "TikTok no permite contenido de marca con visibilidad privada («Branded content visibility cannot be set to private»)."
      };
    // la guía exige consultar siempre los ajustes más recientes del creador y respetarlos
    const ci = await this.queryCreatorInfo();
    if (!ci.ok)
      return { status: "FAILED", error: `No se pudieron consultar los ajustes del creador en TikTok (${ci.error})` };
    if (!ci.info.privacyOptions.includes(opts.privacy))
      return {
        status: "FAILED",
        error: `TikTok no permite la privacidad «${opts.privacy}» a esta cuenta ahora mismo (permitidas: ${ci.info.privacyOptions.join(", ") || "ninguna"}). Elige otra en el panel y reintenta.`
      };
    // 1) iniciar (no se publica nada todavía)
    let init;
    try {
      init = await send(
        this.o,
        `${API}/post/publish/video/init/`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            post_info: {
              title: buildCaption(
                { title: input.title, description: "", hashtags: input.hashtags, sourceUrl: input.sourceUrl },
                2200
              ),
              privacy_level: opts.privacy,
              // «disable_*»: se permite solo lo que el usuario marcó Y el creador tiene habilitado en TikTok
              disable_comment: !(opts.allowComment && !ci.info.commentDisabled),
              disable_duet: !(opts.allowDuet && !ci.info.duetDisabled),
              disable_stitch: !(opts.allowStitch && !ci.info.stitchDisabled),
              brand_content_toggle: opts.brandedContent,
              brand_organic_toggle: opts.yourBrand
            },
            source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunk, total_chunk_count: total }
          })
        },
        this.secrets
      );
    } catch (e) {
      return { status: "FAILED", error: `No se pudo iniciar la publicación: ${(e as Error).message}` };
    }
    const d = init.json as
      | { data?: { publish_id?: string; upload_url?: string }; error?: { code?: string; message?: string } }
      | undefined;
    if (!init.ok || (d?.error?.code && d.error.code !== "ok") || !d?.data?.publish_id || !d.data.upload_url) {
      return {
        status: "FAILED",
        error: `TikTok rechazó iniciar la publicación (${d?.error?.code ?? apiMessage(init, this.secrets)}: ${d?.error?.message ?? ""})${
          d?.error?.code && TIKTOK_ERROR_HELP[d.error.code] ? ` → ${TIKTOK_ERROR_HELP[d.error.code]}` : ""
        }`
      };
    }
    const publishId = d.data.publish_id;
    // 2) subir los trozos
    for (let k = 0; k < total; k++) {
      const start = k * chunk,
        end = Math.min(size, start + chunk) - 1;
      try {
        const up = await send(
          this.o,
          d.data.upload_url,
          {
            method: "PUT",
            headers: {
              "content-type": "video/mp4",
              "content-length": String(end - start + 1),
              "content-range": `bytes ${start}-${end}/${size}`
            },
            body: await readChunk(input.videoPath, start, end - start + 1)
          },
          this.secrets
        );
        if (!up.ok && up.status !== 206)
          return up.status >= 500
            ? { status: "UNKNOWN", error: `TikTok respondió ${up.status} al subir`, hint: publishId }
            : { status: "FAILED", error: `TikTok rechazó la subida (${apiMessage(up, this.secrets)})` };
      } catch (e) {
        return { status: "UNKNOWN", error: `Fallo de red al subir: ${(e as Error).message}`, hint: publishId };
      }
    }
    // 3) esperar el resultado
    const sleep = this.o.sleep ?? realSleep;
    for (let i = 0; i < (this.o.maxPolls ?? 40); i++) {
      const r = await this.reconcile(publishId);
      if (r.status !== "UNKNOWN") return r;
      await sleep(this.o.pollMs ?? 3000);
    }
    return { status: "UNKNOWN", error: "TikTok sigue procesando el vídeo", hint: publishId };
  }

  /** Consulta el estado de la publicación por su publish_id. */
  async reconcile(publishId: string): Promise<PublishResult> {
    let r;
    try {
      r = await send(
        this.o,
        `${API}/post/publish/status/fetch/`,
        { method: "POST", headers: await this.headers(), body: JSON.stringify({ publish_id: publishId }) },
        this.secrets
      );
    } catch (e) {
      return { status: "UNKNOWN", error: (e as Error).message, hint: publishId };
    }
    const dd = (
      r.json as
        | { data?: { status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] } }
        | undefined
    )?.data;
    if (r.ok && dd?.status === "PUBLISH_COMPLETE")
      return { status: "PUBLISHED", remoteId: String(dd.publicaly_available_post_id?.[0] ?? publishId) };
    if (r.ok && dd?.status === "FAILED")
      return { status: "FAILED", error: `TikTok no pudo publicar (${dd.fail_reason ?? "sin motivo"})` };
    return { status: "UNKNOWN", error: `Estado en TikTok: ${dd?.status ?? `HTTP ${r.status}`}`, hint: publishId };
  }

  async getPublicationStatus(remoteId: string): Promise<PublicationStatus> {
    return (await this.reconcile(remoteId)).status === "PUBLISHED" ? "PUBLISHED" : "UNKNOWN";
  }

  /** Display API `POST /v2/video/query/` (permiso video.list): solo contadores. TikTok no da tiempo visto ni retención por API pública. */
  async getMetrics(remoteId: string): Promise<PublicationMetrics> {
    const r = await send(
      this.o,
      `${API}/video/query/?fields=id,view_count,like_count,comment_count,share_count`,
      { method: "POST", headers: await this.headers(), body: JSON.stringify({ filters: { video_ids: [remoteId] } }) },
      this.secrets
    );
    if (!r.ok) throw new Error(`TikTok video/query ${r.status}: ${apiMessage(r, this.secrets)}`);
    const v = (r.json as { data?: { videos?: Record<string, unknown>[] } } | undefined)?.data?.videos?.find(
      (x) => String(x.id) === remoteId
    );
    if (!v) throw new Error("TikTok: el vídeo no aparece en la cuenta (¿aún procesándose o es de otra cuenta?)");
    return {
      views: metricNum(v.view_count),
      likes: metricNum(v.like_count),
      comments: metricNum(v.comment_count),
      shares: metricNum(v.share_count),
      unavailable: ["avgViewSec", "retention", "saves", "reach"]
    };
  }
}
