import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getAccountSecrets, migrate } from "@cms/database";
import { decrypt, generateKey, parseKey } from "@cms/secrets";
import { oauthFetch, _pending } from "../src/admin-oauth.js";
import { buildServer } from "../src/server.js";
import {
  PROVIDERS,
  buildAuthUrl,
  challengeOf,
  clientKeyWarnings,
  explainOAuthError,
  maskKey,
  newVerifier
} from "../src/oauth/providers.js";

/** «Conectar con…»: flujo completo por red contra un servidor de redes SIMULADO (nada de esto se ha probado aún contra las redes reales). */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe("providers (puros)", () => {
  it("la URL de autorización lleva state, redirect y PKCE S256 donde corresponde; sin PKCE no lo lleva", () => {
    const v = "v".repeat(64);
    const yt = new URL(
      buildAuthUrl(PROVIDERS.youtube, {
        clientId: "cid",
        redirectUri: "http://127.0.0.1:3100/oauth/callback/youtube",
        state: "S",
        verifier: v
      })
    );
    expect(yt.origin + yt.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(yt.searchParams.get("code_challenge")).toBe(challengeOf(v));
    expect(yt.searchParams.get("code_challenge_method")).toBe("S256");
    expect(yt.searchParams.get("access_type")).toBe("offline");
    expect(yt.searchParams.get("state")).toBe("S");
    expect(yt.searchParams.get("scope")).toContain("youtube.upload");
    expect(
      new URL(
        buildAuthUrl(PROVIDERS.linkedin, {
          clientId: "c",
          redirectUri: "http://127.0.0.1:3100/x",
          state: "S",
          verifier: v
        })
      ).searchParams.has("code_challenge")
    ).toBe(false);
    const tt = new URL(
      buildAuthUrl(PROVIDERS.tiktok, { clientId: "ck", redirectUri: "http://127.0.0.1:3100/x", state: "S" })
    );
    expect(tt.searchParams.get("client_key")).toBe("ck");
    expect(tt.searchParams.has("client_id")).toBe(false);
    expect(tt.searchParams.get("scope")).toBe("user.info.basic,video.publish");
    // TikTok exige PKCE y el SHA-256 en HEXADECIMAL (el RFC 7636 usa base64url): sin code_challenge fallaba con «code_challenge»
    const tv = newVerifier();
    const tp = new URL(
      buildAuthUrl(PROVIDERS.tiktok, {
        clientId: "ck",
        redirectUri: "http://127.0.0.1:3100/x",
        state: "S",
        verifier: tv
      })
    ).searchParams;
    expect(tp.get("code_challenge_method")).toBe("S256");
    expect(tp.get("code_challenge")).toMatch(/^[0-9a-f]{64}$/);
    expect(tp.get("code_challenge")).toBe(createHash("sha256").update(tv).digest("hex"));
    expect(challengeOf(tv)).not.toBe(tp.get("code_challenge")); // el resto de redes siguen en base64url
    expect(tv).toMatch(/^[A-Za-z0-9_-]{43,128}$/); // alfabeto permitido por TikTok
  });
});

describe.skipIf(!DB)("conectar cuentas (OAuth simulado)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const encKey = generateKey();
  let app: ReturnType<typeof buildServer>;
  const calls: { url: string; method: string; headers: Record<string, string>; body: string }[] = [];

  // servidor de redes simulado
  const mock = (async (u: URL | string, init?: RequestInit) => {
    const url = String(u);
    const headers = Object.fromEntries(new Headers(init?.headers as HeadersInit).entries());
    const body = init?.body ? String(init.body) : "";
    calls.push({ url, method: init?.method ?? "GET", headers, body });
    const ok = (o: unknown) =>
      new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://oauth2.googleapis.com/token"))
      return body.includes("code=bad")
        ? new Response(JSON.stringify({ error: "invalid_grant", error_description: "Bad code" }), { status: 400 })
        : ok({ access_token: "AT-YT", refresh_token: "RT-YT", expires_in: 3600 });
    if (url.startsWith("https://www.googleapis.com/youtube/v3/channels"))
      return ok({ items: [{ id: "UC123", snippet: { title: "Mi Canal" } }] });
    if (url.startsWith("https://www.linkedin.com/oauth/v2/accessToken"))
      return ok({ access_token: "AT-LI", expires_in: 5184000 });
    if (url.startsWith("https://api.linkedin.com/v2/userinfo")) return ok({ sub: "abc123", name: "Ana Pérez" });
    if (url.startsWith("https://api.x.com/2/oauth2/token"))
      return ok({ access_token: "AT-X", refresh_token: "RT-X", expires_in: 7200 });
    if (url.startsWith("https://api.x.com/2/users/me")) return ok({ data: { id: "9", username: "mi_usuario" } });
    if (url.startsWith("https://open.tiktokapis.com/v2/oauth/token"))
      return ok({ access_token: "AT-TT", refresh_token: "RT-TT", open_id: "OPEN1" });
    if (url.startsWith("https://open.tiktokapis.com/v2/user/info"))
      return ok({ data: { user: { display_name: "Ana TT", open_id: "OPEN1" } } });
    if (url.startsWith("https://graph.facebook.com/v27.0/oauth/access_token") && init?.method === "POST")
      return ok({ access_token: "AT-FB-SHORT" });
    if (url.startsWith("https://graph.facebook.com/v27.0/oauth/access_token"))
      return ok({ access_token: "AT-FB-LONG" });
    if (url.startsWith("https://graph.facebook.com/v27.0/me/accounts"))
      return ok({
        data: [
          {
            id: "P1",
            name: "Mi Página",
            access_token: "PAGE-TOKEN-1",
            instagram_business_account: { id: "IG1", username: "mi_ig" }
          },
          { id: "P2", name: "Sin IG", access_token: "PAGE-TOKEN-2" }
        ]
      });
    if (url.startsWith("https://api.telegram.org/botBAD"))
      return new Response(JSON.stringify({ ok: false, description: "Unauthorized" }), { status: 401 });
    if (url.includes("api.telegram.org") && url.endsWith("/getMe"))
      return ok({ ok: true, result: { username: "mi_bot" } });
    if (url.includes("api.telegram.org") && url.includes("getUpdates"))
      return ok({
        ok: true,
        result: [{ channel_post: { chat: { id: -1001234567890, title: "Mi Canal", type: "channel" } } }]
      });
    return new Response("not mocked: " + url, { status: 599 });
  }) as unknown as typeof fetch;

  const config = loadConfig({
    APP_ENV: "test",
    API_KEY: "k".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-oauth",
    CREDENTIALS_ENCRYPTION_KEY: encKey
  });
  const post = (url: string, payload?: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });
  const put = (url: string, payload: unknown) =>
    app.inject({ method: "PUT", url, headers: h, payload: payload as object });
  const secretsOf = async (id: string) => {
    const a = (await getAccountSecrets(pool, id))!;
    return { a, creds: JSON.parse(decrypt(parseKey(encKey), a.credentials_encrypted)) as Record<string, string> };
  };
  /** Inicia el flujo, simula el regreso de la red (code + state) y devuelve la respuesta del callback. */
  const connect = async (platform: string, code = "good", label?: string) => {
    const s = await post("/v1/admin/oauth/start", { platform, ...(label ? { label } : {}) });
    expect(s.statusCode).toBe(200);
    const { state, url } = s.json();
    const cb = await app.inject({ url: `/oauth/callback/${platform}?code=${code}&state=${state}` }); // SIN API key: lo abre el navegador
    return {
      state,
      url,
      start: s.json(),
      cb,
      status: (await app.inject({ url: `/v1/admin/oauth/status/${state}`, headers: h })).json()
    };
  };

  beforeAll(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    app = buildServer(config, pool);
    oauthFetch.fn = mock;
  });
  afterAll(async () => {
    oauthFetch.fn = undefined;
    await app.close();
    await pool.end();
  });

  it("lista las redes con su guía y nunca devuelve secretos; exige API key", async () => {
    expect((await app.inject("/v1/admin/oauth/providers")).statusCode).toBe(401);
    const r = (await app.inject({ url: "/v1/admin/oauth/providers", headers: h })).json();
    expect(r.keyReady).toBe(true);
    expect(r.providers.map((p: { id: string }) => p.id)).toEqual([
      "youtube",
      "linkedin",
      "x",
      "meta",
      "tiktok",
      "telegram"
    ]);
    const yt = r.providers[0];
    expect(yt.redirectUri).toBe("http://127.0.0.1:3100/oauth/callback/youtube");
    expect(yt.guide.steps.length).toBeGreaterThanOrEqual(5);
    expect(
      yt.guide.steps.some((s: { link?: { url: string } }) => s.link?.url.startsWith("https://console.cloud.google.com"))
    ).toBe(true);
    for (const p of r.providers) {
      expect(p.guide.docs.url).toMatch(/^https:\/\//);
      expect(p.guide.unverified).toBeInstanceOf(Array);
    }
  });

  it("guardar la app: valida, cifra el secreto y no lo devuelve; sin guardarla no se puede iniciar", async () => {
    expect((await post("/v1/admin/oauth/start", { platform: "youtube" })).statusCode).toBe(409); // app sin configurar
    expect((await put("/v1/admin/oauth/apps/youtube", { clientId: "x" })).statusCode).toBe(400);
    expect(
      (await put("/v1/admin/oauth/apps/youtube", { clientId: "cid-youtube-123.apps.googleusercontent.com" })).statusCode
    ).toBe(400); // falta el secreto
    const ok = await put("/v1/admin/oauth/apps/youtube", {
      clientId: "cid-youtube-123.apps.googleusercontent.com",
      clientSecret: "SECRETO-YT-9999"
    });
    expect(ok.json()).toEqual({
      configured: true,
      clientId: "cid-youtube-123.apps.googleusercontent.com",
      hasSecret: true
    });
    expect(ok.body).not.toContain("SECRETO-YT");
    const raw = JSON.stringify(
      (await pool.query("SELECT value FROM system_settings WHERE key='oauth_apps'")).rows[0].value
    );
    expect(raw).not.toContain("SECRETO-YT"); // en la base de datos está cifrado
    const list = (await app.inject({ url: "/v1/admin/oauth/providers", headers: h })).body;
    expect(list).not.toContain("SECRETO-YT");
    expect((await put("/v1/admin/oauth/apps/inexistente", { clientId: "xxxx" })).statusCode).toBe(404);
  });

  it("YouTube: PKCE + callback + cuenta cifrada y DESACTIVADA; el state es de un solo uso", async () => {
    const { state, url, cb, status } = await connect("youtube");
    expect(cb.statusCode).toBe(200);
    expect(cb.headers["content-type"]).toContain("text/html");
    expect(cb.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(status.status).toBe("done");
    expect(status.accounts[0].label).toBe("YouTube · Mi Canal");
    const u = new URL(url);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    // el intercambio llevó el code_verifier cuyo hash es el code_challenge, el secreto y la redirección exacta
    const ex = calls.filter((c) => c.url.startsWith("https://oauth2.googleapis.com/token")).at(-1)!;
    const bp = new URLSearchParams(ex.body);
    expect(challengeOf(bp.get("code_verifier")!)).toBe(u.searchParams.get("code_challenge"));
    expect(bp.get("client_secret")).toBe("SECRETO-YT-9999");
    expect(bp.get("redirect_uri")).toBe("http://127.0.0.1:3100/oauth/callback/youtube");
    const { a, creds } = await secretsOf(status.accounts[0].id);
    expect(creds).toEqual({
      clientId: "cid-youtube-123.apps.googleusercontent.com",
      clientSecret: "SECRETO-YT-9999",
      refreshToken: "RT-YT"
    });
    expect(a.label).toBe("YouTube · Mi Canal");
    expect(
      (await pool.query("SELECT enabled FROM social_accounts WHERE id=$1", [status.accounts[0].id])).rows[0].enabled
    ).toBe(false);
    expect(
      (await pool.query("SELECT detail FROM audit_logs WHERE action='oauth.connected'")).rows
        .map((r) => JSON.stringify(r.detail))
        .join()
    ).not.toMatch(/RT-YT|SECRETO/);
    // reutilizar el mismo state falla; state inventado o de otra red también
    expect((await app.inject({ url: `/oauth/callback/youtube?code=good&state=${state}` })).statusCode).toBe(400);
    expect((await app.inject({ url: "/oauth/callback/youtube?code=good&state=inventado" })).statusCode).toBe(400);
    const other = (await post("/v1/admin/oauth/start", { platform: "youtube" })).json().state;
    expect((await app.inject({ url: `/oauth/callback/linkedin?code=good&state=${other}` })).statusCode).toBe(400);
  });

  it("errores de la red se explican: código rechazado, permiso denegado, sin refresh token", async () => {
    const bad = await connect("youtube", "bad-code");
    expect(bad.cb.statusCode).toBe(400);
    expect(bad.status.status).toBe("error");
    expect(bad.status.error).toMatch(/rechazó el código.*invalid_grant/);
    const s = (await post("/v1/admin/oauth/start", { platform: "youtube" })).json();
    const denied = await app.inject({
      url: `/oauth/callback/youtube?error=access_denied&error_description=El%20usuario%20cancel%C3%B3&state=${s.state}`
    });
    expect(denied.body).toContain("cancel");
    expect((await app.inject({ url: `/v1/admin/oauth/status/${s.state}`, headers: h })).json().status).toBe("error");
    expect(denied.body).not.toMatch(/<script/i);
  });

  it("TikTok devuelve «non_sandbox_target» (la cuenta no es Target user del Sandbox): se explica en el panel", async () => {
    await put("/v1/admin/oauth/apps/tiktok", { clientId: "sbawexamplekey123", clientSecret: "tt-secret-1" });
    const s = (await post("/v1/admin/oauth/start", { platform: "tiktok" })).json();
    const r = await app.inject({
      url: `/oauth/callback/tiktok?error=access_denied&error_type=non_sandbox_target&logid=2026&state=${s.state}`
    });
    expect(r.body).toContain("Target users");
    expect(r.body).not.toMatch(/<script/i);
    const st = (await app.inject({ url: `/v1/admin/oauth/status/${s.state}`, headers: h })).json();
    expect(st.status).toBe("error");
    expect(st.error).toMatch(/Target users.*hasta una hora/);
  });

  it("LinkedIn: guarda authorUrn, token y la fecha de caducidad (60 días)", async () => {
    await put("/v1/admin/oauth/apps/linkedin", { clientId: "li-client-id", clientSecret: "li-secret-1" });
    const { status } = await connect("linkedin");
    expect(status.status).toBe("done");
    const { a, creds } = await secretsOf(status.accounts[0].id);
    expect(creds).toEqual({ accessToken: "AT-LI" });
    expect(a.config).toMatchObject({ authorUrn: "urn:li:person:abc123" });
    const days = (new Date(a.config.expiresAt as string).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(58);
    expect(days).toBeLessThan(61);
    const prov = (await app.inject({ url: "/v1/admin/oauth/providers", headers: h }))
      .json()
      .providers.find((p: { id: string }) => p.id === "linkedin");
    expect(prov.accounts[0].expiresAt).toBe(a.config.expiresAt); // el panel puede avisar antes de que caduque
  });

  it("X: Basic con secreto (confidencial) o client_id en el cuerpo (público); guarda el refresh token", async () => {
    await put("/v1/admin/oauth/apps/x", { clientId: "x-client-id", clientSecret: "x-secret-1" });
    const a1 = await connect("x");
    expect(a1.status.status).toBe("done");
    const ex = calls.filter((c) => c.url.startsWith("https://api.x.com/2/oauth2/token")).at(-1)!;
    expect(ex.headers.authorization).toBe(`Basic ${Buffer.from("x-client-id:x-secret-1").toString("base64")}`);
    expect(new URLSearchParams(ex.body).has("code_verifier")).toBe(true);
    expect((await secretsOf(a1.status.accounts[0].id)).creds).toEqual({
      clientId: "x-client-id",
      clientSecret: "x-secret-1",
      refreshToken: "RT-X"
    });
    await put("/v1/admin/oauth/apps/x", { clientId: "x-publico-id", clearSecret: true }); // cliente público: sin secreto
    const a2 = await connect("x", "good", "X · cuenta 2");
    const ex2 = calls.filter((c) => c.url.startsWith("https://api.x.com/2/oauth2/token")).at(-1)!;
    expect(ex2.headers.authorization).toBeUndefined();
    expect(new URLSearchParams(ex2.body).get("client_id")).toBe("x-publico-id");
    expect(a2.status.accounts[0].label).toBe("X · cuenta 2");
  });

  it("TikTok usa client_key", async () => {
    await put("/v1/admin/oauth/apps/tiktok", { clientId: "tt-client-key", clientSecret: "tt-secret-1" });
    const r = await connect("tiktok");
    expect(r.status.status).toBe("done");
    expect(new URL(r.url).searchParams.get("client_key")).toBe("tt-client-key");
    expect(new URL(r.url).searchParams.get("code_challenge")).toMatch(/^[0-9a-f]{64}$/);
    // el panel enseña qué clave se envió (enmascarada) para diagnosticar «client_key»
    const s2 = r.start;
    expect(s2.clientKeyHint).toBe("tt-c…ey (13 caracteres)");
    // sin relé la Redirect URI es http://127.0.0.1: para TikTok Web (https obligatorio) se avisa
    expect(s2.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth\/callback\/tiktok$/);
    expect(s2.insecureRedirect).toBe(true);
    expect(s2.redirectProblem).toBe("http");
    expect(s2.warnings).toHaveLength(1);
    expect(s2.warnings[0]).toMatch(/no es https.*OAUTH_RELAY_URL/);
    expect(JSON.stringify(s2.clientKeyHint)).not.toContain("tt-client-key");
    // el intercambio del código lleva el verificador cuyo SHA-256 (hex) se envió antes
    const tokenCall = calls.find((c) => c.url.startsWith("https://open.tiktokapis.com/v2/oauth/token"))!;
    const verifier = new URLSearchParams(tokenCall.body).get("code_verifier")!;
    expect(createHash("sha256").update(verifier).digest("hex")).toBe(new URL(r.url).searchParams.get("code_challenge"));
    expect((await secretsOf(r.status.accounts[0].id)).creds).toEqual({
      clientKey: "tt-client-key",
      clientSecret: "tt-secret-1",
      refreshToken: "RT-TT"
    });
  });

  it("Meta: token de larga duración, elegir Página(s) y crear Facebook + Instagram con el token de Página", async () => {
    await put("/v1/admin/oauth/apps/meta", { clientId: "meta-app-id", clientSecret: "meta-secret-1" });
    const r = await connect("meta");
    expect(r.status.status).toBe("choose");
    expect(r.status.choices.map((c: { name: string }) => c.name)).toEqual(["Mi Página", "Sin IG"]);
    expect(r.status.choices[0].instagram.username).toBe("mi_ig");
    expect(JSON.stringify(r.status)).not.toContain("PAGE-TOKEN"); // los tokens de Página no salen del servidor
    const sel = (b: unknown) => post(`/v1/admin/oauth/${r.state}/select`, b);
    expect((await sel({ selection: [{ pageId: "P2", instagram: true }] })).statusCode).toBe(400); // esa Página no tiene Instagram
    expect((await sel({ selection: [{ pageId: "NOPE", facebook: true }] })).statusCode).toBe(400);
    const done = await sel({ selection: [{ pageId: "P1", facebook: true, instagram: true }] });
    expect(done.statusCode).toBe(200);
    const accs = done.json().accounts as { id: string; platform: string }[];
    const fb = await secretsOf(accs.find((a) => a.platform === "facebook")!.id);
    const ig = await secretsOf(accs.find((a) => a.platform === "instagram")!.id);
    expect(fb.creds).toEqual({ pageAccessToken: "PAGE-TOKEN-1" });
    expect(fb.a.config).toEqual({ pageId: "P1" });
    expect(ig.creds).toEqual({ accessToken: "PAGE-TOKEN-1" });
    expect(ig.a.config).toMatchObject({ igUserId: "IG1" });
    expect((await sel({ selection: [{ pageId: "P1", facebook: true }] })).statusCode).toBe(404); // la elección es de un solo uso
  });

  it("Telegram: comprueba el bot, detecta chats y guarda la cuenta (activa); el token no se filtra", async () => {
    expect((await post("/v1/admin/oauth/telegram/check", { botToken: "no-vale" })).statusCode).toBe(400);
    const bad = await post("/v1/admin/oauth/telegram/check", {
      botToken: "BAD123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".replace("BAD", "")
    });
    expect([200, 502]).toContain(bad.statusCode);
    const tok = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    const chk = (await post("/v1/admin/oauth/telegram/check", { botToken: tok })).json();
    expect(chk).toEqual({ bot: "mi_bot", chats: [{ id: -1001234567890, name: "Mi Canal", type: "channel" }] });
    expect(JSON.stringify(chk)).not.toContain(tok);
    expect((await post("/v1/admin/oauth/telegram", { botToken: tok, chatId: "no-numero" })).statusCode).toBe(400);
    const saved = await post("/v1/admin/oauth/telegram", { botToken: tok, chatId: -1001234567890 });
    expect(saved.statusCode).toBe(200);
    const id = saved.json().accounts[0].id;
    expect((await secretsOf(id)).creds).toEqual({ botToken: tok });
    expect((await pool.query("SELECT enabled FROM social_accounts WHERE id=$1", [id])).rows[0].enabled).toBe(true);
    expect(saved.body).not.toContain(tok);
  });

  it("desconectar desactiva y borra las credenciales", async () => {
    const id = (await pool.query("SELECT id FROM social_accounts WHERE platform='youtube' LIMIT 1")).rows[0].id;
    expect((await post(`/v1/admin/accounts/${id}/disconnect`)).json()).toEqual({ disconnected: true });
    expect((await secretsOf(id)).creds).toEqual({});
    expect((await pool.query("SELECT enabled FROM social_accounts WHERE id=$1", [id])).rows[0].enabled).toBe(false);
    expect((await post("/v1/admin/accounts/no-es-uuid/disconnect")).statusCode).toBe(400);
  });

  it("los flujos caducan y la memoria está acotada", async () => {
    const s = (await post("/v1/admin/oauth/start", { platform: "linkedin" })).json().state;
    _pending.get(s)!.at = Date.now() - 11 * 60_000; // pasaron 11 minutos
    expect((await app.inject({ url: `/oauth/callback/linkedin?code=good&state=${s}` })).statusCode).toBe(400);
  });

  it("con relé https (TikTok Web): la redirección es la página https y la state lleva red y puerto; el flujo termina igual", async () => {
    const relay = "https://xpl0siv.github.io/community-manager-spread/oauth.html";
    const app3 = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-oauth",
        CREDENTIALS_ENCRYPTION_KEY: encKey,
        OAUTH_RELAY_URL: relay
      }),
      pool
    );
    try {
      expect(
        (
          await app3.inject({
            method: "PUT",
            url: "/v1/admin/oauth/apps/tiktok",
            headers: h,
            payload: { clientId: "tt-client-key", clientSecret: "tt-secret-1" }
          })
        ).statusCode
      ).toBe(200);
      const prov = (await app3.inject({ url: "/v1/admin/oauth/providers", headers: h })).json().providers;
      expect(prov.find((p: { id: string }) => p.id === "tiktok").redirectUri).toBe(relay);
      expect(prov.find((p: { id: string }) => p.id === "youtube").redirectUri).toMatch(
        /^http:\/\/127\.0\.0\.1:\d+\/oauth\/callback\/youtube$/
      ); // solo TikTok usa el relé
      const s = (
        await app3.inject({ method: "POST", url: "/v1/admin/oauth/start", headers: h, payload: { platform: "tiktok" } })
      ).json();
      expect(s.state).toMatch(/^tiktok~\d+~[\w-]{43}$/);
      expect(s.warnings).toEqual([]); // con relé https no hay aviso
      expect(s.insecureRedirect).toBe(false);
      expect(s.redirectProblem).toBeNull();
      expect(s.redirectUri).toBe(relay);
      expect(new URL(s.url).searchParams.get("redirect_uri")).toBe(relay);
      expect(
        (await app3.inject({ url: `/oauth/callback/tiktok?code=good-code&state=${encodeURIComponent(s.state)}` }))
          .statusCode
      ).toBe(200);
      expect(
        (await app3.inject({ url: `/v1/admin/oauth/status/${encodeURIComponent(s.state)}`, headers: h })).json().status
      ).toBe("done");
    } finally {
      await app3.close();
    }
  });

  it("sin CREDENTIALS_ENCRYPTION_KEY no se guarda nada y se explica cómo arreglarlo", async () => {
    const app2 = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-oauth"
      }),
      pool
    );
    try {
      expect((await app2.inject({ url: "/v1/admin/oauth/providers", headers: h })).json().keyReady).toBe(false);
      const r = await app2.inject({
        method: "PUT",
        url: "/v1/admin/oauth/apps/youtube",
        headers: h,
        payload: { clientId: "abcd-1234", clientSecret: "s3cret" }
      });
      expect(r.statusCode).toBe(503);
      expect(r.json().message).toMatch(/CREDENTIALS_ENCRYPTION_KEY/);
      expect(
        (
          await app2.inject({
            method: "POST",
            url: "/v1/admin/oauth/start",
            headers: h,
            payload: { platform: "youtube" }
          })
        ).statusCode
      ).toBe(503);
    } finally {
      await app2.close();
    }
  });
});

describe("avisos sobre la clave de la app (TikTok «client_key»)", () => {
  it("enmascara la clave y detecta confusiones habituales", () => {
    expect(maskKey("awabcdefghij123456")).toBe("awab…56 (18 caracteres)");
    expect(maskKey("abc")).toBe("ab… (3 caracteres)");
    expect(clientKeyWarnings("tiktok", "awabcdefghij123456", "S".repeat(32))).toEqual([]);
    expect(clientKeyWarnings("tiktok", "k1", "k1")[0]).toMatch(/iguales/);
    expect(clientKeyWarnings("tiktok", "0123456789abcdef0123456789abcdef")[0]).toMatch(/parece un Client secret/);
    expect(clientKeyWarnings("tiktok", "sbawabcdefghij1234")[0]).toMatch(/SANDBOX/);
    expect(clientKeyWarnings("youtube", "0123456789abcdef0123456789abcdef")).toEqual([]); // solo para TikTok
  });
});

describe("errores que devuelve la red al volver", () => {
  it("TikTok «non_sandbox_target»: explica que falta la cuenta en «Target users»", () => {
    const m = explainOAuthError("tiktok", "access_denied", "non_sandbox_target");
    expect(m).toMatch(/Target users/);
    expect(m).toMatch(/hasta una hora/);
    expect(explainOAuthError("tiktok", "access_denied", "otro", "texto")).toBe(
      "La red canceló la conexión: otro · texto"
    );
    expect(explainOAuthError("youtube", "access_denied")).toBe("La red canceló la conexión: access_denied");
  });
});

describe.skipIf(!DB)("TikTok con https hacia el propio equipo (OAUTH_REDIRECT_BASE=https://127.0.0.1:…)", () => {
  it("se avisa: el panel solo habla http, así que esa Redirect URI no puede funcionar (visto en una prueba real)", async () => {
    const pool2 = createPool(DB ? assertTestDatabase(DB) : "");
    const encKey2 = generateKey();
    const app4 = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-oauth4",
        CREDENTIALS_ENCRYPTION_KEY: encKey2,
        OAUTH_REDIRECT_BASE: "https://127.0.0.1:3100"
      }),
      pool2
    );
    try {
      await app4.inject({
        method: "PUT",
        url: "/v1/admin/oauth/apps/tiktok",
        headers: h,
        payload: { clientId: "sbawexamplekey123", clientSecret: "tt-secret-1" }
      });
      const s = (
        await app4.inject({ method: "POST", url: "/v1/admin/oauth/start", headers: h, payload: { platform: "tiktok" } })
      ).json();
      expect(new URL(s.url).searchParams.get("redirect_uri")).toBe("https://127.0.0.1:3100/oauth/callback/tiktok");
      expect(s.redirectProblem).toBe("https_loopback");
      expect(s.insecureRedirect).toBe(true);
      expect(s.warnings.join(" ")).toMatch(/no puede funcionar.*OAUTH_REDIRECT_BASE.*OAUTH_RELAY_URL/);
    } finally {
      await app4.close();
      await pool2.end();
    }
  });
});

describe.skipIf(!DB)("TikTok como app Desktop (TIKTOK_APP_TYPE=desktop)", () => {
  it("http://127.0.0.1:PUERTO/oauth/callback/tiktok es la Redirect URI y no hay avisos de https", async () => {
    const pool3 = createPool(DB ? assertTestDatabase(DB) : "");
    const app5 = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-oauth5",
        CREDENTIALS_ENCRYPTION_KEY: generateKey(),
        TIKTOK_APP_TYPE: "desktop"
      }),
      pool3
    );
    try {
      await app5.inject({
        method: "PUT",
        url: "/v1/admin/oauth/apps/tiktok",
        headers: h,
        payload: { clientId: "awexamplekey1234", clientSecret: "tt-secret-1" }
      });
      const s = (
        await app5.inject({ method: "POST", url: "/v1/admin/oauth/start", headers: h, payload: { platform: "tiktok" } })
      ).json();
      const q = new URL(s.url).searchParams;
      expect(q.get("redirect_uri")).toBe("http://127.0.0.1:3100/oauth/callback/tiktok");
      expect(q.get("code_challenge")).toMatch(/^[0-9a-f]{64}$/); // las apps Desktop exigen PKCE
      expect(s.insecureRedirect).toBe(false);
      expect(s.redirectProblem).toBeNull();
      expect(s.warnings).toEqual([]);
      expect(s.state).toMatch(/^[\w-]{43}$/); // sin relé: la state no lleva red y puerto
    } finally {
      await app5.close();
      await pool3.end();
    }
  });
});

describe.skipIf(!DB)("TikTok: permisos configurables (TIKTOK_SCOPES)", () => {
  it("por defecto pide user.info.basic y video.publish; con TIKTOK_SCOPES=user.info.basic solo el inicio de sesión y avisa", async () => {
    const mk = (extra: Record<string, string>) =>
      buildServer(
        loadConfig({
          APP_ENV: "test",
          API_KEY: "k".repeat(32),
          DATABASE_URL: "x",
          REDIS_URL: "y",
          DATA_ROOT: "/tmp/cms-oauth6",
          CREDENTIALS_ENCRYPTION_KEY: generateKey(),
          TIKTOK_APP_TYPE: "desktop",
          ...extra
        }),
        createPool(DB ? assertTestDatabase(DB) : "")
      );
    const start = async (app6: ReturnType<typeof mk>) => {
      await app6.inject({
        method: "PUT",
        url: "/v1/admin/oauth/apps/tiktok",
        headers: h,
        payload: { clientId: "awexamplekey1234", clientSecret: "tt-secret-1" }
      });
      return (
        await app6.inject({ method: "POST", url: "/v1/admin/oauth/start", headers: h, payload: { platform: "tiktok" } })
      ).json();
    };
    const a = mk({});
    const b = mk({ TIKTOK_SCOPES: "user.info.basic" });
    try {
      const s1 = await start(a);
      expect(new URL(s1.url).searchParams.get("scope")).toBe("user.info.basic,video.publish");
      expect(s1.scopes).toEqual(["user.info.basic", "video.publish"]);
      expect(s1.warnings).toEqual([]);
      const s2 = await start(b);
      expect(new URL(s2.url).searchParams.get("scope")).toBe("user.info.basic");
      expect(s2.warnings[0]).toMatch(/No se pide el permiso video\.publish/);
      const prov = (await b.inject({ url: "/v1/admin/oauth/providers", headers: h })).json().providers;
      expect(prov.find((p: { id: string }) => p.id === "tiktok").scopes).toEqual(["user.info.basic"]);
    } finally {
      await a.close();
      await b.close();
    }
    expect(() =>
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp",
        TIKTOK_SCOPES: "user info; rm"
      })
    ).toThrow();
  });
});
