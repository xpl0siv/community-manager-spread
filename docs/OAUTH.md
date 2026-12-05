# Vincular cuentas de redes con «Conectar» (estudio)

> Estado: **implementado** en `/admin → Cuentas` («Conectar con…» para YouTube, Facebook+Instagram, LinkedIn, X y TikTok, y token de bot para Telegram, con guía paso a paso en la propia interfaz; ver V-103). Probado solo con redes simuladas, NO contra las reales. Necesita `CREDENTIALS_ENCRYPTION_KEY`. Estudio original: Leído de la documentación oficial el 4-dic-2026 (las URL están en cada fila). Lo que no pude comprobar está marcado **«no verificado»**: no se debe dar por cierto.
> Esto corrige dos afirmaciones que hice antes de memoria: en YouTube los vídeos de proyectos sin verificar **no** quedan en privado (ver abajo), y la auditoría de TikTok **sí** hace falta para publicar en público.

## Idea

Un botón «Conectar con X» en `/admin → Cuentas`: se abre la pantalla de permisos de la red, vuelves al panel y la cuenta queda guardada (tokens cifrados con `CREDENTIALS_ENCRYPTION_KEY`), con renovación automática. Es el flujo OAuth 2.0 de «código de autorización» con una redirección local (`http://127.0.0.1:<puerto>/oauth/callback/<red>`).

**«2 clics» solo es posible después de un paso previo, una vez por red**: crear la app de desarrollador en la consola de esa red y copiar su `client id` (y `secret`). Ninguna aplicación puede hacerlo por ti. El panel te daría la URL de redirección exacta que hay que registrar y los permisos que pedir.

## Lo verificado, por red

| Red | Redirección local | Permisos para publicar | Qué limita la publicación pública | Duración de los tokens |
|---|---|---|---|---|
| **YouTube** | **Sí**: `http://127.0.0.1:puerto` o `http://[::1]:puerto` para apps de escritorio · [native-app](https://developers.google.com/identity/protocols/oauth2/native-app). PKCE (S256) soportado; `client_secret` figura como *opcional* en el intercambio del código | `youtube.upload` · [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert) | Los vídeos de proyectos sin verificar **no** se restringen a privado y **no** hace falta auditoría para público o no listado · [uploading_a_video](https://developers.google.com/youtube/v3/guides/uploading_a_video). Cuota por defecto: **100 subidas (`videos.insert`) al día** · [cuota](https://developers.google.com/youtube/v3/determine_quota_cost) | Con la pantalla de consentimiento en **«Testing», el refresh token caduca a los 7 días**; hay que pasarla a «In production» · [oauth2](https://developers.google.com/identity/protocols/oauth2). Máx. 100 refresh tokens por cuenta y cliente |
| **Facebook / Instagram (Meta)** | **No verificado** (las páginas leídas dicen que la URI debe figurar en «Valid OAuth redirect URIs» de la app, sin mencionar localhost) · [manual-flow](https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow) | Instagram: `instagram_basic` + `instagram_content_publish` (+ `pages_read_engagement` con Facebook Login) · [content-publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing). Permisos de Página: no verificado | En modo **Desarrollo** solo funcionan los usuarios con rol en la app; en **Live**, solo los permisos aprobados por **App Review** · [app-modes](https://developers.facebook.com/docs/development/build-and-test/app-modes). Instagram: el vídeo debe estar en un **servidor público** (Meta lo descarga), y la subida resumible es solo para apps con Facebook Login for Business | Token de usuario de larga duración ≈ 60 días; **el de Página no tiene caducidad** si sale de uno de larga duración · [long-lived](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived) |
| **LinkedIn** | La URI debe coincidir con una registrada; localhost: **no verificado** · [authorization-code-flow](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow). PKCE: no mencionado | `w_member_social` mediante el producto **«Share on LinkedIn»** (autoservicio) · [share-on-linkedin](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin). El vídeo se registra, se sube y luego se crea la publicación | No consta aprobación adicional en esa página | Access token **60 días**; los refresh tokens solo existen para un conjunto limitado de socios: **hay que volver a conectar cada ~60 días** |
| **X** | PKCE; la URL de callback debe coincidir exactamente; localhost: **no verificado** · [authorization-code](https://docs.x.com/resources/fundamentals/authentication/oauth-2-0/authorization-code) | Permiso `media.write` (subir medios) más el de publicar posts · [media](https://docs.x.com/x-api/media/introduction). Los vídeos van siempre por subida en trozos (hasta 20 min / 8 GB sin Premium) | Precios y plan de acceso a la API: **no verificado** | Access token **2 h**; con `offline.access` hay refresh token |
| **TikTok** | **No verificado** (la página de gestión de tokens no se pudo leer en detalle) | `video.publish` y configuración «Direct Post»; la app debe estar aprobada para ese permiso · [get-started](https://developers.tiktok.com/doc/content-posting-api-get-started) | Todo lo publicado por clientes **sin auditar queda en modo privado** hasta superar una auditoría de TikTok (misma página) | No verificado |
| **Telegram** | No usa OAuth: token de bot (@BotFather) + id del chat | — | — | No caduca |

## Qué implica para el diseño

1. **YouTube es el candidato ideal para empezar**: redirección local oficial, PKCE, subida pública sin auditoría. Único requisito práctico: dejar la pantalla de consentimiento «In production» para que el refresh token no caduque a los 7 días (y aceptar la advertencia de «app no verificada» al conectar).
2. **Meta**: Página con token que no caduca es cómodo; Instagram exige que el vídeo esté en una URL pública (ya tenemos subida a S3/R2 con URL firmada temporal). Publicar en cuentas de terceros requiere App Review.
3. **LinkedIn**: reconexión cada ~60 días (el panel debe avisar antes de que caduque).
4. **X**: depende del plan de la API (no verificado): comprobarlo antes de construir nada.
5. **TikTok**: solo privado hasta pasar la auditoría; no merece la pena hasta tener la app aprobada.

## Seguridad que habría que cumplir

`state` aleatorio de un solo uso y con caducidad; PKCE donde exista; redirección solo a `127.0.0.1` con puerto fijo configurado; el callback no lleva API key (se valida por `state`); tokens y `client secret` cifrados en reposo y nunca devueltos por la API ni escritos en los registros; botón «Desconectar» que además revoque el token en la red; caducidad visible en la lista de cuentas.

## Siguiente paso propuesto

Construir un marco OAuth genérico (PKCE, `state`, callback, almacenamiento cifrado, renovación) y empezar **solo con YouTube**, probado con un servidor OAuth simulado (sin tus claves no se puede probar de verdad). Después LinkedIn y Meta; X cuando se confirme el plan de la API. **Pendiente de tu decisión.**


## TikTok: PKCE (error «code_challenge») y la opción Desktop

Si TikTok responde «We couldn't log in with TikTok … code_challenge», es que la app exige PKCE. Según [Login Kit para escritorio](https://developers.tiktok.com/docs/en/login-kit-desktop):

- `code_challenge_method` = `S256` y `code_challenge` = **SHA-256 del `code_verifier` en HEXADECIMAL** («You must use hex encoding of SHA256»), no base64url como pide el RFC 7636. Es una desviación de TikTok.
- `code_verifier`: 43–128 caracteres de `A-Z a-z 0-9 - . _ ~`, nuevo en cada intento (el panel genera 64 caracteres base64url, dentro del alfabeto).
- En el intercambio del código se envía el `code_verifier` (el panel lo hace) además de `client_key`, `client_secret`, `code`, `grant_type` y `redirect_uri`.
- **Aviso (prueba real, 5-dic-2026):** en un Sandbox con la plataforma Desktop, la consola de TikTok rechazó la Redirect URI con «Enter a valid redirect uri (localhost is not supported)», aunque su documentación dice que `localhost` y `127.0.0.1` con puerto son válidos. Fuera de esa contradicción, la salida práctica es la plataforma **Web** con el relé https (en Sandbox no hace falta verificar el prefijo de URL salvo para Content Posting API, según la documentación).
- Redirect URI de escritorio: solo `localhost` o `127.0.0.1`, **con puerto** (admite `*`), estática (sin parámetros ni fragmento), http o https. Por tanto, si tu app usa la pestaña **Desktop**, puedes registrar `http://127.0.0.1:3100/oauth/callback/tiktok` y **no hace falta el relé** (deja `OAUTH_RELAY_URL` vacío).
- La guía **Web** no menciona PKCE y exige https; si tu app es Web seguirás necesitando el relé.

**Si ahora responde «client_key»:** TikTok no reconoce la clave enviada (el PKCE ya pasó). Causas habituales, sin que yo pueda saber cuál es la tuya: pegaste el Client secret o el App ID en vez de la **Client key**; **app de producción todavía sin aprobar**: la documentación de TikTok no dice si su clave de producción puede iniciar sesión antes de la aprobación (sí dice que, si la app nunca se aprobó, el vídeo de demostración debe grabarse en **Sandbox**, solo con tus «Target Users»). **No confirmado** que ese sea tu caso; (corrijo aquí una afirmación mía anterior: que «cada entorno tiene su propia clave» no figura en la documentación); falta el producto **Login Kit** o no se guardaron los cambios; espacios al copiar. Al pulsar «Conectar» el panel muestra la clave enviada enmascarada (primeras letras y longitud) y avisa si parece un secret, si Client key y secret son iguales o si parece de Sandbox.

**Prueba real (5-dic-2026, vídeo de tu navegador):** la URL de autorización llevaba `client_key=aw…` (16 caracteres, formato de clave de producción) y `redirect_uri=http://127.0.0.1:3100/oauth/callback/tiktok`, es decir, **sin relé**, y TikTok respondía «client_key». Mi hipótesis (no confirmada por TikTok) es que, al ser una app Web que solo admite https, TikTok no puede casar la clave con esa Redirect URI y lo comunica como «client_key». Desde ahora el panel pide confirmación antes de abrir TikTok si la Redirect URI no es https.

**Si tu Login Kit pide https (app Web):** necesitas el relé (sección siguiente): `OAUTH_RELAY_URL` con la dirección de `docs/oauth.html` publicada en GitHub Pages, esa misma dirección como Redirect URI en TikTok y su prefijo URL verificado. Si no está configurado, el panel avisa al pulsar «Conectar» («La Redirect URI enviada … no es https») y muestra la Redirect URI enviada para que la compares con la registrada.

Estado: corregido en el código (V-136) y probado solo con un TikTok simulado; **no verificado contra el TikTok real**. Un detalle de su documentación: el ejemplo Node escribe `&code_challenge={CODE_VERIFIER}` (envía el verificador en vez del challenge): es un error de la doc, no se debe copiar.

## TikTok: redirección https mediante la página «relé»

La consola de TikTok (pestaña Web) rechaza `http://127.0.0.1` y exige una URL https (probado: «Enter a valid URL beginning with https://»). Solución sin servidor propio:

1. Activa GitHub Pages sobre `docs/` y verifica el prefijo URL en TikTok (archivo `docs/tiktok….txt`).
2. Pon en `OAUTH_RELAY_URL` la dirección de `docs/oauth.html` (p. ej. `https://xpl0siv.github.io/community-manager-spread/oauth.html`) y reinicia. Solo se aplica a las redes de `OAUTH_RELAY_PLATFORMS` (por defecto `tiktok`).
3. Registra esa misma dirección como Redirect URI de TikTok (pestaña Web).

La página solo reenvía el navegador a `http://127.0.0.1:<puerto>/oauth/callback/tiktok` con el mismo `code` y `state` (el `state` lleva `red~puerto~aleatorio`). Va siempre a 127.0.0.1, nunca a otra dirección. El código de autorización llega a GitHub Pages como parte de la URL (puede quedar en sus registros), pero no sirve sin el secreto de la app, que solo está en tu equipo. Probado solo con red simulada.

## TikTok: «non_sandbox_target» (progreso confirmado con una prueba real, 5-dic-2026)

Con la clave de **Sandbox** (`sb…`), la Redirect URI https del relé y PKCE, TikTok **aceptó la aplicación** y devolvió a la página relé `error=access_denied&error_type=non_sandbox_target`. Significa que la cuenta de TikTok con la que iniciaste sesión **no está en «Target users»** del Sandbox. Solución: en el portal, **Sandbox → Target users**, añade esa cuenta (hasta 10; la documentación avisa de que puede tardar hasta una hora) e inicia sesión con ella. El panel ahora explica este error en lugar de decir solo «cancelada».

## TikTok: «redirect_uri» con `https://127.0.0.1:3100/…` (segunda prueba real, 5-dic-2026)

En el vídeo, la URL de autorización llevaba `client_key=sbaw…` (Sandbox) y `redirect_uri=https://127.0.0.1:3100/oauth/callback/tiktok`, y TikTok respondió «redirect_uri». Es lo que sale al poner `OAUTH_REDIRECT_BASE=https://127.0.0.1:3100` (y/o quitar el relé): **no puede funcionar** aunque TikTok aceptara esa dirección, porque el panel solo habla http (no tiene certificado) y el navegador no podría abrirla. La dirección que **sí avanzó** en la prueba anterior (hasta `non_sandbox_target`) fue el relé:

```text
OAUTH_REDIRECT_BASE=            # vacío (quítalo)
OAUTH_RELAY_URL=https://xpl0siv.github.io/community-manager-spread/oauth.html
```

y esa misma dirección registrada como Redirect URI en TikTok (plataforma **Web**; en Sandbox, sin verificar prefijo). El panel ahora avisa («https hacia tu equipo no puede funcionar») antes de abrir TikTok.

## TikTok Desktop: Redirect URI `http://127.0.0.1:3100/oauth/callback/tiktok` aceptada (tercera prueba, 5-dic-2026)

La consola de Sandbox dejó guardar esa dirección como Redirect URI de Login Kit. Con ella **no hace falta el relé**:

```text
TIKTOK_APP_TYPE=desktop
OAUTH_RELAY_URL=             # vacío
OAUTH_REDIRECT_BASE=         # vacío
```

Reconstruye Docker, pulsa «Conectar» y el diálogo debe mostrar «Redirect URI enviada: http://127.0.0.1:3100/oauth/callback/tiktok» sin avisos de https (`TIKTOK_APP_TYPE=desktop` los desactiva; con el valor por defecto `web` siguen apareciendo). El PKCE ya se envía. Sigue siendo necesario que tu cuenta esté en **Sandbox → Target users** (error `non_sandbox_target` si no). No está verificado contra el TikTok real que el resto del flujo (token, `video.publish` en Sandbox) funcione.

## TikTok: error «scope» (cuarta prueba real, 5-dic-2026)

Con Desktop, clave de Sandbox, Redirect URI `http://127.0.0.1:3100/oauth/callback/tiktok` y PKCE, TikTok ya no cita la clave ni la Redirect URI, sino **`scope`**: algún permiso pedido no está habilitado en la app. El panel pide `user.info.basic,video.publish` (configurable con `TIKTOK_SCOPES`). Según la documentación de TikTok:

- `user.info.basic` «will be added by default for all apps with Login Kit».
- `video.publish` pertenece a Content Posting API: hay que **añadir ese producto** (con «Direct Post») y, en la sección **Scopes** de la app, pulsar **Add Scopes**; además la app debe estar **aprobada** para `video.publish` para usarlo con usuarios reales. Lo que **no** dice la documentación es qué error sale cuando falta un scope ni si el Sandbox admite `video.publish` (sí dice que Sandbox no ofrece Content Posting API para vídeos públicos).

Cómo avanzar: 1) comprueba solo el inicio de sesión con `TIKTOK_SCOPES=user.info.basic` (reinicia; el diálogo muestra «Permisos pedidos»); 2) si eso funciona, el problema era `video.publish`: añade Content Posting API y el scope en el Sandbox y vuelve a poner `TIKTOK_SCOPES=user.info.basic,video.publish`.

## TikTok: publicar con una app sin auditar (quinta prueba real, 5-dic-2026)

La conexión ya funciona. Al publicar, TikTok respondió `unaudited_client_can_only_post_to_private_accounts` (HTTP 403): según sus guías, con una app **sin auditar** (`SELF_ONLY` obligatorio) **la cuenta que publica debe estar en privado en el momento de publicar**. Pon tu cuenta en privado en la app de TikTok (en el móvil: **Perfil → menú ☰ → Ajustes y privacidad → Visibilidad → Cuenta privada** y activar el interruptor; el perfil muestra un candado y «Tu cuenta es privada». Ruta comprobada con capturas del usuario el 5-dic-2026, con la app en español; TikTok no la documenta), pulsa «Reintentar» y el vídeo debería subirse en modo solo yo. Límites documentados para clientes sin auditar: 5 usuarios distintos en 24 h y unas 15 publicaciones diarias por cuenta (compartidas entre apps).

**Para la auditoría** (cuya página no pude leer, 401) las guías de TikTok piden en cualquier cliente que publica: mostrar el **nickname** del creador (consulta `creator_info`), elegir la **privacidad a mano** sin valor por defecto, comentarios/dúos/stitch **desmarcados** por defecto, **confirmación de uso de música**, divulgación de contenido comercial, consentimiento antes de enviar el archivo y consultar el estado de la publicación. **Hoy el panel no implementa esa pantalla** (publica siempre en `SELF_ONLY`): es trabajo pendiente antes de pedir la auditoría, y TikTok además dice que los clientes no deben ser «solo aplicaciones de prueba o de uso interno».
