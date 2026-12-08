import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { addAccount, getSetting, listAccounts, setAccountEnabled, setSetting } from "@cms/database";
import { decrypt, encrypt, parseKey } from "@cms/secrets";
import { forgetTikTokCreator } from "./admin-tiktok.js";
import { GUIDES } from "./oauth/guides.js";
import {
  PROVIDERS,
  buildAuthUrl,
  clientKeyWarnings,
  exchangeCode,
  explainOAuthError,
  isOAuthPlatform,
  maskKey,
  newState,
  newVerifier,
  type AccountPlatform,
  type OAuthPlatform,
  type ProviderSpec,
  type TokenResponse
} from "./oauth/providers.js";

/**
 * «Conectar con…» de /admin → Cuentas: guarda la app de desarrollador de cada red (cifrada), inicia el flujo OAuth con `state` de un solo uso
 * (y PKCE donde existe), completa el intercambio en el callback local y crea la cuenta (desactivada) con los tokens cifrados.
 * Nada de esto se ha probado todavía contra las redes reales (solo con un servidor simulado): ver docs/OAUTH.md.
 */
/** Solo para tests: sustituye `fetch` en las llamadas a las redes. */
export const oauthFetch: { fn?: typeof fetch } = {};
const f = (): typeof fetch => oauthFetch.fn ?? fetch;

interface Draft {
  platform: AccountPlatform;
  label: string;
  config: Record<string, unknown>;
  credentials: Record<string, string>;
}
interface Choice {
  pageId: string;
  name: string;
  instagram?: { id: string; username: string };
}
interface Pending {
  platform: OAuthPlatform;
  label?: string;
  verifier?: string;
  at: number;
  status: "waiting" | "done" | "error" | "choose";
  error?: string;
  accounts?: { id: string; platform: string; label: string }[];
  choices?: Choice[];
  pageTokens?: Map<string, string>;
  app?: { clientId: string; clientSecret?: string };
}
const pending = new Map<string, Pending>();
const WAIT_TTL = 10 * 60_000,
  CHOOSE_TTL = 15 * 60_000;
const sweep = () => {
  const now = Date.now();
  for (const [k, v] of pending) if (now - v.at > (v.status === "choose" ? CHOOSE_TTL : WAIT_TTL)) pending.delete(k);
  while (pending.size > 60) pending.delete(pending.keys().next().value as string);
};
export const _pending = pending; // tests

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const page = (ok: boolean, title: string, msg: string) =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/admin/app.css"></head><body><main class="main" style="max-width:560px"><div class="card"><h1>${ok ? "✔ " : "✗ "}${esc(title)}</h1><p>${esc(msg)}</p><p class="dim">Puedes cerrar esta ventana y volver al panel.</p></div></main></body></html>`;

interface StoredApp {
  id: string;
  secret?: string;
}
export function registerAdminOAuth(app: FastifyInstance, config: Config, pool: Pool) {
  const redirectBase = (config.OAUTH_REDIRECT_BASE || `http://127.0.0.1:${config.API_PORT}`).replace(/\/+$/, "");
  const relayUrl = /^https:\/\/[^\s?#]+$/.test(config.OAUTH_RELAY_URL) ? config.OAUTH_RELAY_URL : "";
  const relayFor = new Set(
    config.OAUTH_RELAY_PLATFORMS.split(",")
      .map((x) => x.trim())
      .filter(Boolean)
  );
  const useRelay = (p: OAuthPlatform) => !!relayUrl && relayFor.has(p);
  /** Con relé, la red redirige a una página https que reenvía el código a http://127.0.0.1:<puerto>/oauth/callback/<red> (ver docs/oauth.html). */
  /** El proveedor con los permisos configurados (TikTok: `TIKTOK_SCOPES`). */
  const specOf = (p: OAuthPlatform): ProviderSpec =>
    p === "tiktok" ? { ...PROVIDERS.tiktok, scopes: config.TIKTOK_SCOPES.split(",") } : PROVIDERS[p];
  const redirectUri = (p: OAuthPlatform) => (useRelay(p) ? relayUrl : `${redirectBase}/oauth/callback/${p}`);
  const key = (): Buffer | null => {
    try {
      return config.CREDENTIALS_ENCRYPTION_KEY ? parseKey(config.CREDENTIALS_ENCRYPTION_KEY) : null;
    } catch {
      return null;
    }
  };
  const noKey = {
    error: "encryption_key_missing",
    message: "Falta CREDENTIALS_ENCRYPTION_KEY (clave de cifrado de cuentas): defínela en .env o docker.env y reinicia."
  };
  const readApps = async () => (await getSetting<Record<string, StoredApp>>(pool, "oauth_apps")) ?? {};
  const appOf = async (p: OAuthPlatform): Promise<{ clientId: string; clientSecret?: string } | undefined> => {
    const a = (await readApps())[p];
    const k = key();
    if (!a?.id) return undefined;
    return { clientId: a.id, clientSecret: a.secret && k ? decrypt(k, Buffer.from(a.secret, "base64")) : undefined };
  };
  const audit = (actor: string, action: string, target: string, detail: object) =>
    pool.query("INSERT INTO audit_logs (actor, action, target, detail) VALUES ($1,$2,$3,$4)", [
      actor,
      action,
      target,
      JSON.stringify(detail)
    ]);
  let starts: number[] = [];

  // ---- estado de cada red para la interfaz (nunca devuelve secretos) ----
  app.get("/v1/admin/oauth/providers", async () => {
    const apps = await readApps();
    const accounts = (await listAccounts(pool)) as {
      id: string;
      platform: string;
      label: string;
      enabled: boolean;
      config: Record<string, unknown>;
    }[];
    const mapPlatforms: Record<string, string[]> = {
      youtube: ["youtube"],
      linkedin: ["linkedin"],
      x: ["x"],
      meta: ["facebook", "instagram"],
      tiktok: ["tiktok"]
    };
    return {
      keyReady: !!key(),
      providers: [
        ...(Object.values(PROVIDERS) as ProviderSpec[]).map((p) => ({
          id: p.id,
          name: p.name,
          kind: "oauth" as const,
          redirectUri: redirectUri(p.id),
          scopes: specOf(p.id).scopes,
          fields: p.appFields,
          configured: !!apps[p.id]?.id && (p.appFields.secret === "optional" || !!apps[p.id]?.secret),
          clientId: apps[p.id]?.id ?? "",
          hasSecret: !!apps[p.id]?.secret,
          accounts: accounts
            .filter((a) => mapPlatforms[p.id]!.includes(a.platform))
            .map((a) => ({
              id: a.id,
              platform: a.platform,
              label: a.label,
              enabled: a.enabled,
              expiresAt: (a.config.expiresAt as string | undefined) ?? null
            })),
          guide: GUIDES[p.id]
        })),
        {
          id: "telegram",
          name: "Telegram",
          kind: "bot" as const,
          accounts: accounts
            .filter((a) => a.platform === "telegram")
            .map((a) => ({ id: a.id, platform: a.platform, label: a.label, enabled: a.enabled, expiresAt: null })),
          guide: GUIDES.telegram
        }
      ]
    };
  });

  app.put<{
    Params: { platform: string };
    Body: { clientId?: unknown; clientSecret?: unknown; clearSecret?: unknown };
  }>("/v1/admin/oauth/apps/:platform", async (req, reply) => {
    if (!isOAuthPlatform(req.params.platform)) return reply.code(404).send({ error: "unknown_platform" });
    const k = key();
    if (!k) return reply.code(503).send(noKey);
    const p = PROVIDERS[req.params.platform];
    const { clientId, clientSecret, clearSecret } = req.body ?? {};
    if (typeof clientId !== "string" || !/^[\w.\-~:/+=@]{4,300}$/.test(clientId.trim()))
      return reply
        .code(400)
        .send({ error: "client_id_invalid", message: `Revisa ${p.appFields.idLabel}: no parece válido.` });
    if (
      clientSecret !== undefined &&
      (typeof clientSecret !== "string" || clientSecret.length > 400 || /\s/.test(clientSecret.trim()))
    )
      return reply.code(400).send({ error: "client_secret_invalid" });
    const apps = await readApps();
    const prev = apps[p.id];
    // sin `clientSecret` se conserva el guardado; `clearSecret` lo quita (solo en redes donde es opcional: app pública de X)
    const secret =
      clearSecret === true && p.appFields.secret === "optional"
        ? undefined
        : typeof clientSecret === "string" && clientSecret.trim()
          ? encrypt(k, clientSecret.trim()).toString("base64")
          : prev?.secret;
    if (p.appFields.secret === "required" && !secret)
      return reply.code(400).send({ error: "client_secret_required", message: `Falta ${p.appFields.secretLabel}.` });
    apps[p.id] = { id: clientId.trim(), ...(secret ? { secret } : {}) };
    await setSetting(pool, "oauth_apps", apps);
    await audit("admin-panel", "oauth.app.saved", p.id, {
      platform: p.id,
      secretChanged: !!(typeof clientSecret === "string" && clientSecret.trim())
    });
    return { configured: true, clientId: apps[p.id]!.id, hasSecret: !!secret };
  });

  app.delete<{ Params: { platform: string } }>("/v1/admin/oauth/apps/:platform", async (req, reply) => {
    if (!isOAuthPlatform(req.params.platform)) return reply.code(404).send({ error: "unknown_platform" });
    const apps = await readApps();
    delete apps[req.params.platform];
    await setSetting(pool, "oauth_apps", apps);
    await audit("admin-panel", "oauth.app.removed", req.params.platform, {});
    return { configured: false };
  });

  // ---- iniciar ----
  app.post<{ Body: { platform?: unknown; label?: unknown } }>("/v1/admin/oauth/start", async (req, reply) => {
    const { platform, label } = req.body ?? {};
    if (!isOAuthPlatform(platform)) return reply.code(400).send({ error: "unknown_platform" });
    if (!key()) return reply.code(503).send(noKey);
    const now = Date.now();
    starts = starts.filter((t) => now - t < 60_000);
    if (starts.length >= 12) return reply.code(429).send({ error: "too_many_requests" });
    starts.push(now);
    const p = specOf(platform);
    const a = await appOf(platform);
    if (!a || (p.appFields.secret === "required" && !a.clientSecret))
      return reply.code(409).send({
        error: "app_not_configured",
        message: `Primero guarda ${p.appFields.idLabel} y ${p.appFields.secretLabel}.`
      });
    sweep();
    // con relé, la propia `state` lleva red y puerto para que la página https sepa adónde reenviar (la parte aleatoria sigue siendo de 256 bits)
    const state = useRelay(platform) ? `${platform}~${config.API_PORT}~${newState()}` : newState();
    const verifier = p.pkce ? newVerifier() : undefined;
    const lbl = typeof label === "string" && label.trim() ? label.trim().slice(0, 60) : undefined;
    pending.set(state, { platform, label: lbl, verifier, at: now, status: "waiting", app: a });
    return {
      state,
      url: buildAuthUrl(p, { clientId: a.clientId, redirectUri: redirectUri(platform), state, verifier }),
      redirectUri: redirectUri(platform),
      // lo que se envía a la red, enmascarado: si responde «client_key» se ve enseguida qué clave se usó
      clientKeyHint: maskKey(a.clientId),
      // permisos pedidos (se enseñan en el diálogo: «scope» es otro error típico de TikTok)
      scopes: p.scopes,
      // TikTok Web exige https, pero el servidor del panel solo habla http: sin relé la Redirect URI sería http://127.0.0.1 (TikTok la rechaza) y
      // `https://127.0.0.1:PUERTO` (p. ej. con OAUTH_REDIRECT_BASE) no funciona porque aquí no hay TLS. Visto en pruebas reales: «client_key» y «redirect_uri».
      ...(() => {
        const ru = redirectUri(platform);
        const problem =
          platform !== "tiktok" || config.TIKTOK_APP_TYPE === "desktop"
            ? null
            : /^https:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(ru)
              ? ("https_loopback" as const)
              : !ru.startsWith("https://")
                ? ("http" as const)
                : null;
        return { redirectProblem: problem, insecureRedirect: problem !== null };
      })(),
      warnings: [
        ...clientKeyWarnings(platform, a.clientId, a.clientSecret),
        ...(platform === "tiktok" && !p.scopes.includes("video.publish")
          ? [
              "No se pide el permiso video.publish: podrás conectar la cuenta pero no publicar vídeos hasta añadirlo a TIKTOK_SCOPES."
            ]
          : []),
        ...(platform === "tiktok" && config.TIKTOK_APP_TYPE === "web" && !redirectUri(platform).startsWith("https://")
          ? [
              `La Redirect URI enviada es «${redirectUri(platform)}» y no es https: si tu app de TikTok es Web, no la aceptará. Configura OAUTH_RELAY_URL (la página docs/oauth.html en GitHub Pages), reinicia y registra esa misma dirección en TikTok.`
            ]
          : []),
        ...(platform === "tiktok" &&
        config.TIKTOK_APP_TYPE === "web" &&
        /^https:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i.test(redirectUri(platform))
          ? [
              `La Redirect URI enviada es «${redirectUri(platform)}»: https hacia tu propio equipo no puede funcionar, porque el panel solo habla http (no tiene certificado). Quita OAUTH_REDIRECT_BASE de docker.env/.env, pon OAUTH_RELAY_URL con la página de GitHub Pages y registra esa dirección en TikTok (plataforma Web).`
            ]
          : [])
      ]
    };
  });

  app.get<{ Params: { state: string } }>("/v1/admin/oauth/status/:state", async (req, reply) => {
    const e = pending.get(req.params.state);
    if (!e)
      return reply.code(404).send({ status: "error", error: "La conexión caducó o no existe: vuelve a empezar." });
    return { status: e.status, error: e.error ?? null, accounts: e.accounts ?? [], choices: e.choices ?? [] };
  });

  const save = async (drafts: Draft[], enabled: (d: Draft) => boolean = () => false) => {
    const k = key()!;
    const out: { id: string; platform: string; label: string }[] = [];
    for (const d of drafts) {
      const id = await addAccount(pool, {
        platform: d.platform,
        label: d.label,
        credentials: encrypt(k, JSON.stringify(d.credentials)),
        config: d.config,
        enabled: enabled(d)
      });
      forgetTikTokCreator(id); // reconectar = sesión nueva: no se reutilizan ajustes del creador de la anterior
      out.push({ id, platform: d.platform, label: d.label });
    }
    return out;
  };

  // ---- callback público: lo llama el navegador al volver de la red. Solo vale para flujos iniciados con `state`. ----
  app.get<{
    Params: { platform: string };
    Querystring: { code?: string; state?: string; error?: string; error_description?: string; error_type?: string };
  }>("/oauth/callback/:platform", async (req, reply) => {
    const html = (ok: boolean, title: string, msg: string, code = 200) =>
      reply
        .code(code)
        .header("content-type", "text/html; charset=utf-8")
        .header(
          "content-security-policy",
          "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        )
        .header("referrer-policy", "no-referrer")
        .header("cache-control", "no-store")
        .send(page(ok, title, msg));
    const { code, state, error, error_description, error_type } = req.query;
    const e = typeof state === "string" ? pending.get(state) : undefined;
    if (!e || e.status !== "waiting" || e.platform !== req.params.platform || Date.now() - e.at > WAIT_TTL)
      return html(
        false,
        "Enlace no válido",
        "Esta conexión no existe, ya se usó o caducó. Vuelve al panel y pulsa «Conectar» otra vez.",
        400
      );
    if (error) {
      e.status = "error";
      e.error = explainOAuthError(e.platform, String(error), error_type, error_description);
      return html(false, "Conexión cancelada", e.error);
    }
    if (typeof code !== "string" || code.length < 4 || code.length > 2000) {
      e.status = "error";
      e.error = "La red no devolvió un código válido.";
      return html(false, "Error", e.error, 400);
    }
    const p = PROVIDERS[e.platform],
      verifier = e.verifier;
    e.verifier = undefined; // un solo uso
    try {
      const tok = await exchangeCode(p, {
        clientId: e.app!.clientId,
        clientSecret: e.app!.clientSecret,
        code,
        redirectUri: redirectUri(e.platform),
        verifier,
        fetch: f()
      });
      const r = await finish(e, tok);
      if (r.choose) {
        e.status = "choose";
        e.choices = r.choose;
        e.pageTokens = r.tokens;
        e.at = Date.now();
        return html(true, "Casi listo", "Vuelve al panel para elegir qué Página (e Instagram) vincular.");
      }
      e.accounts = await save(r.drafts);
      e.status = "done";
      e.app = undefined;
      await audit("admin-panel", "oauth.connected", e.platform, {
        accounts: e.accounts.map((a) => ({ id: a.id, platform: a.platform }))
      });
      return html(
        true,
        "Cuenta conectada",
        `${e.accounts.map((a) => a.label).join(", ")}. Nace desactivada: actívala en el panel cuando quieras publicar.`
      );
    } catch (err) {
      e.status = "error";
      e.error = (err as Error).message.slice(0, 300);
      e.app = undefined;
      return html(false, "No se pudo conectar", e.error, 400);
    }
  });

  // ---- lo que hace cada red al terminar: leer el perfil y preparar la(s) cuenta(s) ----
  const json = async <T>(url: string, token: string): Promise<T> => {
    const res = await f()(url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  };
  async function finish(
    e: Pending,
    tok: TokenResponse
  ): Promise<
    | { drafts: Draft[]; choose?: undefined; tokens?: undefined }
    | { drafts: Draft[]; choose: Choice[]; tokens: Map<string, string> }
  > {
    const a = e.app!,
      at = tok.access_token!;
    switch (e.platform) {
      case "youtube": {
        if (!tok.refresh_token)
          throw new Error(
            "Google no devolvió el permiso de renovación. Quita el acceso de esta app en https://myaccount.google.com/permissions y vuelve a conectar."
          );
        const ch = await json<{ items?: { id: string; snippet?: { title?: string } }[] }>(
          "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
          at
        ).catch((err) => {
          throw new Error(`No se pudo leer tu canal (${(err as Error).message}).`);
        });
        const c = ch.items?.[0];
        if (!c) throw new Error("Esa cuenta de Google no tiene un canal de YouTube.");
        return {
          drafts: [
            {
              platform: "youtube",
              label: e.label ?? `YouTube · ${c.snippet?.title ?? c.id}`,
              config: { channelId: c.id, channelTitle: c.snippet?.title ?? "" },
              credentials: { clientId: a.clientId, clientSecret: a.clientSecret ?? "", refreshToken: tok.refresh_token }
            }
          ]
        };
      }
      case "linkedin": {
        const me = await json<{ sub?: string; name?: string }>("https://api.linkedin.com/v2/userinfo", at).catch(() => {
          throw new Error(
            "No se pudo leer tu perfil de LinkedIn: ¿activaste el producto «Sign In with LinkedIn using OpenID Connect» en tu app?"
          );
        });
        if (!me.sub) throw new Error("LinkedIn no devolvió tu identificador.");
        const expiresAt = new Date(Date.now() + (Number(tok.expires_in) || 60 * 86400) * 1000).toISOString();
        return {
          drafts: [
            {
              platform: "linkedin",
              label: e.label ?? `LinkedIn · ${me.name ?? me.sub}`,
              config: { authorUrn: `urn:li:person:${me.sub}`, expiresAt },
              credentials: { accessToken: at }
            }
          ]
        };
      }
      case "x": {
        if (!tok.refresh_token)
          throw new Error("X no devolvió el permiso de renovación (offline.access): revisa los permisos de tu app.");
        const me = await json<{ data?: { username?: string; id?: string } }>("https://api.x.com/2/users/me", at).catch(
          (err) => {
            throw new Error(`No se pudo leer tu cuenta de X (${(err as Error).message}).`);
          }
        );
        return {
          drafts: [
            {
              platform: "x",
              label: e.label ?? `X · @${me.data?.username ?? me.data?.id ?? "cuenta"}`,
              config: {},
              credentials: {
                clientId: a.clientId,
                ...(a.clientSecret ? { clientSecret: a.clientSecret } : {}),
                refreshToken: tok.refresh_token
              }
            }
          ]
        };
      }
      case "tiktok": {
        if (!tok.refresh_token) throw new Error("TikTok no devolvió el permiso de renovación.");
        const me = await json<{ data?: { user?: { display_name?: string; open_id?: string } } }>(
          "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",
          at
        ).catch(() => ({ data: undefined }));
        const u = me.data?.user;
        return {
          drafts: [
            {
              platform: "tiktok",
              label: e.label ?? `TikTok · ${u?.display_name ?? tok.open_id ?? "cuenta"}`,
              config: { openId: u?.open_id ?? tok.open_id ?? "" },
              credentials: {
                clientKey: a.clientId,
                clientSecret: a.clientSecret ?? "",
                refreshToken: tok.refresh_token
              }
            }
          ]
        };
      }
      case "meta": {
        // 1) token de larga duración  2) Páginas que administra la persona (con su token, que no caduca) y su Instagram profesional
        const x = new URL("https://graph.facebook.com/v27.0/oauth/access_token");
        x.search = new URLSearchParams({
          grant_type: "fb_exchange_token",
          client_id: a.clientId,
          client_secret: a.clientSecret ?? "",
          fb_exchange_token: at
        }).toString();
        const long = await f()(x, { signal: AbortSignal.timeout(20_000) })
          .then(async (r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return (await r.json()) as { access_token?: string };
          })
          .catch((err) => {
            throw new Error(`Meta no dio el token de larga duración (${(err as Error).message}).`);
          });
        const pages = await json<{
          data?: {
            id: string;
            name: string;
            access_token?: string;
            instagram_business_account?: { id: string; username?: string };
          }[];
        }>(
          "https://graph.facebook.com/v27.0/me/accounts?fields=id,name,access_token,instagram_business_account%7Bid,username%7D&limit=50",
          long.access_token ?? at
        );
        const list = (pages.data ?? []).filter((p) => p.access_token);
        if (!list.length)
          throw new Error(
            "No se encontró ninguna Página que administres con este acceso. Comprueba que tienes rol en la Página y que aceptaste el permiso pages_show_list."
          );
        return {
          drafts: [],
          choose: list.map((p) => ({
            pageId: p.id,
            name: p.name,
            ...(p.instagram_business_account
              ? {
                  instagram: {
                    id: p.instagram_business_account.id,
                    username: p.instagram_business_account.username ?? p.instagram_business_account.id
                  }
                }
              : {})
          })),
          tokens: new Map(list.map((p) => [p.id, p.access_token!]))
        };
      }
    }
  }

  // Meta: la persona elige qué Páginas (y su Instagram) vincular
  app.post<{ Params: { state: string }; Body: { selection?: unknown } }>(
    "/v1/admin/oauth/:state/select",
    async (req, reply) => {
      const e = pending.get(req.params.state);
      if (!e || e.status !== "choose" || !e.choices || !e.pageTokens)
        return reply.code(404).send({ error: "expired", message: "La elección caducó: vuelve a conectar." });
      const sel = req.body?.selection;
      if (!Array.isArray(sel) || !sel.length || sel.length > 20)
        return reply.code(400).send({ error: "selection_invalid" });
      const drafts: Draft[] = [];
      for (const s of sel as { pageId?: unknown; facebook?: unknown; instagram?: unknown }[]) {
        const c = e.choices.find((x) => x.pageId === s.pageId);
        const tkn = typeof s.pageId === "string" ? e.pageTokens.get(s.pageId) : undefined;
        if (!c || !tkn) return reply.code(400).send({ error: "unknown_page" });
        if (s.facebook === true)
          drafts.push({
            platform: "facebook",
            label: `Facebook · ${c.name}`.slice(0, 80),
            config: { pageId: c.pageId },
            credentials: { pageAccessToken: tkn }
          });
        if (s.instagram === true) {
          if (!c.instagram)
            return reply.code(400).send({
              error: "no_instagram",
              message: `La Página «${c.name}» no tiene Instagram profesional vinculado.`
            });
          drafts.push({
            platform: "instagram",
            label: `Instagram · @${c.instagram.username}`.slice(0, 80),
            config: { igUserId: c.instagram.id, igUsername: c.instagram.username },
            credentials: { accessToken: tkn }
          });
        }
      }
      if (!drafts.length) return reply.code(400).send({ error: "nothing_selected" });
      e.accounts = await save(drafts);
      e.status = "done";
      e.pageTokens = undefined;
      e.app = undefined;
      e.choices = [];
      await audit("admin-panel", "oauth.connected", "meta", {
        accounts: e.accounts.map((a) => ({ id: a.id, platform: a.platform }))
      });
      return { accounts: e.accounts };
    }
  );

  // ---- Telegram: sin OAuth, token de bot ----
  const TG = /^\d{5,}:[\w-]{30,}$/;
  const tg = async <T>(token: string, method: string): Promise<T> => {
    const res = await f()(`https://api.telegram.org/bot${token}/${method}`, { signal: AbortSignal.timeout(15_000) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (!j.ok) throw new Error(j.description ? `Telegram: ${j.description}` : `Telegram respondió ${res.status}`);
    return j.result as T;
  };
  app.post<{ Body: { botToken?: unknown } }>("/v1/admin/oauth/telegram/check", async (req, reply) => {
    const t = req.body?.botToken;
    if (typeof t !== "string" || !TG.test(t.trim()))
      return reply
        .code(400)
        .send({ error: "bot_token_invalid", message: "El token no tiene el formato de @BotFather (123456:ABC…)." });
    try {
      const bot = await tg<{ username?: string }>(t.trim(), "getMe");
      const ups = await tg<
        {
          message?: { chat: { id: number; title?: string; username?: string; first_name?: string; type: string } };
          channel_post?: { chat: { id: number; title?: string; username?: string; type: string } };
          my_chat_member?: { chat: { id: number; title?: string; type: string } };
        }[]
      >(t.trim(), "getUpdates?limit=100").catch(() => []);
      const seen = new Map<number, { id: number; name: string; type: string }>();
      for (const u of ups) {
        const c = u.message?.chat ?? u.channel_post?.chat ?? u.my_chat_member?.chat;
        if (c)
          seen.set(c.id, {
            id: c.id,
            name:
              (c as { title?: string }).title ??
              (c as { username?: string }).username ??
              (c as { first_name?: string }).first_name ??
              String(c.id),
            type: c.type
          });
      }
      return { bot: bot.username ?? "", chats: [...seen.values()] };
    } catch (e) {
      return reply.code(502).send({ error: "telegram_failed", message: (e as Error).message.replace(t.trim(), "•••") });
    }
  });
  app.post<{ Body: { botToken?: unknown; chatId?: unknown; label?: unknown } }>(
    "/v1/admin/oauth/telegram",
    async (req, reply) => {
      if (!key()) return reply.code(503).send(noKey);
      const { botToken, chatId, label } = req.body ?? {};
      if (typeof botToken !== "string" || !TG.test(botToken.trim()))
        return reply.code(400).send({ error: "bot_token_invalid" });
      if (
        (typeof chatId !== "string" && typeof chatId !== "number") ||
        !/^(-?\d{5,20}|@[A-Za-z]\w{4,31})$/.test(String(chatId))
      )
        return reply
          .code(400)
          .send({ error: "chat_id_invalid", message: "El chat debe ser un número (p. ej. -100123…) o @nombrecanal." });
      try {
        const bot = await tg<{ username?: string }>(botToken.trim(), "getMe");
        const accounts = await save(
          [
            {
              platform: "telegram" as AccountPlatform,
              label:
                typeof label === "string" && label.trim()
                  ? label.trim().slice(0, 60)
                  : `Telegram · @${bot.username ?? "bot"}`,
              config: { chatId: String(chatId) },
              credentials: { botToken: botToken.trim() }
            }
          ],
          () => true
        );
        await audit("admin-panel", "oauth.connected", "telegram", { accounts: accounts.map((a) => ({ id: a.id })) });
        return { accounts };
      } catch (e) {
        return reply
          .code(502)
          .send({ error: "telegram_failed", message: (e as Error).message.replace(botToken.trim(), "•••") });
      }
    }
  );

  // ---- desconectar: desactiva la cuenta y borra sus credenciales (la revocación en la red se hace desde su propia configuración) ----
  app.post<{ Params: { id: string } }>("/v1/admin/accounts/:id/disconnect", async (req, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))
      return reply.code(400).send({ error: "invalid_id" });
    const k = key();
    if (!k) return reply.code(503).send(noKey);
    const r = await pool.query(
      "UPDATE social_accounts SET credentials_encrypted=$2, enabled=false WHERE id=$1 RETURNING platform, label",
      [req.params.id, encrypt(k, "{}")]
    );
    if (!r.rows[0]) return reply.code(404).send({ error: "not_found" });
    await setAccountEnabled(pool, req.params.id, false);
    forgetTikTokCreator(req.params.id);
    await audit("admin-panel", "account.disconnected", req.params.id, { platform: r.rows[0].platform });
    return { disconnected: true };
  });
}
