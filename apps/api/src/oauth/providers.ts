import { createHash, randomBytes } from "node:crypto";

/**
 * Definición de cada red para «Conectar con…» (OAuth 2.0, flujo de código de autorización con redirección local).
 * Las URL de autorización/token y los permisos salen de la documentación oficial leída el 4-dic-2026 (ver docs/OAUTH.md); lo que no
 * se pudo comprobar está marcado en `unverified` y se avisa en la interfaz. NINGUNA se ha probado todavía contra la red real.
 */
export type OAuthPlatform = "youtube" | "linkedin" | "x" | "meta" | "tiktok";
/** Cuentas de publicación (tabla social_accounts) que puede crear cada conexión. */
export type AccountPlatform = "youtube" | "linkedin" | "x" | "facebook" | "instagram" | "tiktok";

export interface ProviderSpec {
  id: OAuthPlatform;
  name: string;
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
  scopeSep: " " | ",";
  pkce: boolean;
  /** Cómo se codifica el SHA-256 del verificador: RFC 7636 (base64url) o hexadecimal (TikTok, que lo exige así). Por defecto base64url. */
  pkceEncoding?: "base64url" | "hex";
  clientIdParam: "client_id" | "client_key";
  clientAuth: "body" | "basic-if-secret";
  extraAuth: Record<string, string>;
  /** Qué hay que registrar de aplicación en la consola de la red. */
  appFields: { id: string; secret: "required" | "optional"; idLabel: string; secretLabel: string };
}

export const PROVIDERS: Record<OAuthPlatform, ProviderSpec> = {
  youtube: {
    id: "youtube",
    name: "YouTube",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    // yt-analytics.readonly: vistas, tiempo medio y curva de retención de cada vídeo (métricas de audiencia del panel)
    scopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/yt-analytics.readonly"
    ],
    scopeSep: " ",
    pkce: true,
    clientIdParam: "client_id",
    clientAuth: "body",
    extraAuth: { access_type: "offline", prompt: "consent" },
    appFields: { id: "clientId", secret: "required", idLabel: "ID de cliente", secretLabel: "Secreto del cliente" }
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    authUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    scopes: ["w_member_social", "openid", "profile"],
    scopeSep: " ",
    pkce: false,
    clientIdParam: "client_id",
    clientAuth: "body",
    extraAuth: {},
    appFields: { id: "clientId", secret: "required", idLabel: "Client ID", secretLabel: "Client Secret" }
  },
  x: {
    id: "x",
    name: "X",
    authUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    scopes: ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"],
    scopeSep: " ",
    pkce: true,
    clientIdParam: "client_id",
    clientAuth: "basic-if-secret",
    extraAuth: {},
    appFields: {
      id: "clientId",
      secret: "optional",
      idLabel: "Client ID (OAuth 2.0)",
      secretLabel: "Client Secret (solo si la app es «confidencial»)"
    }
  },
  meta: {
    id: "meta",
    name: "Facebook e Instagram",
    authUrl: "https://www.facebook.com/v27.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v27.0/oauth/access_token",
    scopes: [
      "pages_show_list",
      "pages_manage_posts",
      "pages_read_engagement",
      "instagram_basic",
      "instagram_content_publish",
      // métricas de audiencia: video_insights de la página (read_insights + pages_manage_engagement) e insights de los reels
      "read_insights",
      "pages_manage_engagement",
      "instagram_manage_insights"
    ],
    scopeSep: ",",
    pkce: false,
    clientIdParam: "client_id",
    clientAuth: "body",
    extraAuth: {},
    appFields: {
      id: "appId",
      secret: "required",
      idLabel: "Identificador de la app (App ID)",
      secretLabel: "Clave secreta de la app (App Secret)"
    }
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    authUrl: "https://www.tiktok.com/v2/auth/authorize/",
    tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    scopes: ["user.info.basic", "video.publish"],
    scopeSep: ",",
    // TikTok exige PKCE (code_challenge + S256) y, a diferencia del RFC 7636, el SHA-256 va en HEXADECIMAL
    pkce: true,
    pkceEncoding: "hex",
    clientIdParam: "client_key",
    clientAuth: "body",
    extraAuth: {},
    appFields: { id: "clientKey", secret: "required", idLabel: "Client key", secretLabel: "Client secret" }
  }
};
export const isOAuthPlatform = (v: unknown): v is OAuthPlatform => typeof v === "string" && Object.hasOwn(PROVIDERS, v);

const b64u = (b: Buffer) => b.toString("base64url");
export const newState = () => b64u(randomBytes(32));
export const newVerifier = () => b64u(randomBytes(48)); // 64 caracteres (43–128 exigidos por PKCE)
export const challengeOf = (verifier: string, encoding: "base64url" | "hex" = "base64url") =>
  encoding === "hex"
    ? createHash("sha256").update(verifier).digest("hex")
    : b64u(createHash("sha256").update(verifier).digest());

/** Máscara de una clave para mostrarla sin exponerla entera: «awxx…yz (18 caracteres)». */
export const maskKey = (k: string) =>
  k.length <= 8
    ? `${k.slice(0, 2)}… (${k.length} caracteres)`
    : `${k.slice(0, 4)}…${k.slice(-2)} (${k.length} caracteres)`;

/**
 * Avisos sobre el identificador de la app que se va a enviar a la red (la causa más habitual de «client_key» en TikTok es una clave
 * equivocada). Son orientativos: no se bloquea nada.
 */
export function clientKeyWarnings(platform: string, clientId: string, clientSecret?: string): string[] {
  const w: string[] = [];
  if (platform !== "tiktok") return w;
  if (clientSecret && clientId === clientSecret)
    w.push("La Client key y el Client secret son iguales: seguramente has pegado el secret en los dos campos.");
  else if (/^[0-9a-f]{32}$/i.test(clientId))
    w.push(
      "Esa clave tiene 32 caracteres hexadecimales: parece un Client secret, no la Client key. La Client key es más corta y empieza por letras (p. ej. «aw…»)."
    );
  if (/^sb/i.test(clientId))
    w.push(
      "Parece una clave de SANDBOX: solo funciona con la app en modo Sandbox y con tu cuenta añadida como «Target User». Una clave de producción empieza distinto."
    );
  return w;
}

/**
 * Mensaje claro para los errores que la red devuelve al volver (`error`, `error_type`, `error_description`). Si no se conoce, se muestra lo que
 * dijo la red.
 */
export function explainOAuthError(platform: string, error: string, errorType?: string, description?: string): string {
  if (platform === "tiktok" && errorType === "non_sandbox_target")
    return "TikTok: la cuenta con la que iniciaste sesión no está en «Target users» del Sandbox de tu app. En el portal (Sandbox → Target users) añade esa misma cuenta (hasta 10; TikTok avisa de que puede tardar hasta una hora en aplicarse) e inicia sesión con ella. Si usas la app en producción en vez de Sandbox, la clave de Sandbox («sb…») no sirve.";
  const extra = [errorType, description].filter(Boolean).join(" · ");
  return `La red canceló la conexión: ${String(extra || error).slice(0, 200)}`;
}

/** URL a la que se envía a la persona para que dé el permiso. */
export function buildAuthUrl(
  p: ProviderSpec,
  o: { clientId: string; redirectUri: string; state: string; verifier?: string }
): string {
  const u = new URL(p.authUrl);
  u.searchParams.set("response_type", "code");
  u.searchParams.set(p.clientIdParam, o.clientId);
  u.searchParams.set("redirect_uri", o.redirectUri);
  u.searchParams.set("scope", p.scopes.join(p.scopeSep));
  u.searchParams.set("state", o.state);
  if (p.pkce && o.verifier) {
    u.searchParams.set("code_challenge", challengeOf(o.verifier, p.pkceEncoding));
    u.searchParams.set("code_challenge_method", "S256");
  }
  for (const [k, v] of Object.entries(p.extraAuth)) u.searchParams.set(k, v);
  return u.toString();
}

export interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  open_id?: string;
  [k: string]: unknown;
}

/** Cambia el código por tokens (POST application/x-www-form-urlencoded). El secreto viaja en el cuerpo o, en X confidencial, en la cabecera Basic. */
export async function exchangeCode(
  p: ProviderSpec,
  o: {
    clientId: string;
    clientSecret?: string;
    code: string;
    redirectUri: string;
    verifier?: string;
    fetch: typeof fetch;
  }
): Promise<TokenResponse> {
  const body = new URLSearchParams({ grant_type: "authorization_code", code: o.code, redirect_uri: o.redirectUri });
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    accept: "application/json"
  };
  if (p.clientAuth === "basic-if-secret" && o.clientSecret)
    headers.authorization = `Basic ${Buffer.from(`${o.clientId}:${o.clientSecret}`).toString("base64")}`;
  else {
    body.set(p.clientIdParam, o.clientId);
    if (o.clientSecret) body.set("client_secret", o.clientSecret);
  }
  if (p.pkce && o.verifier) body.set("code_verifier", o.verifier);
  const res = await o.fetch(p.tokenUrl, { method: "POST", headers, body, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  let j: TokenResponse & { error?: string | { message?: string }; error_description?: string; message?: string } = {};
  try {
    j = JSON.parse(text);
  } catch {
    /* respuesta no JSON */
  }
  if (!res.ok || !j.access_token) {
    // el mensaje de la red ayuda a diagnosticar (redirect_uri distinta, secreto mal copiado…); nunca incluye nuestros secretos
    const why = typeof j.error === "string" ? j.error : (j.error?.message ?? j.message ?? "");
    throw new Error(
      `${p.name} rechazó el código (HTTP ${res.status})${why ? `: ${why}${j.error_description ? ` · ${j.error_description}` : ""}` : ""}`
    );
  }
  return j;
}
