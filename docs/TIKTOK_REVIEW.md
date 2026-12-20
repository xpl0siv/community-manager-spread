# TikTok: revisión de la app (App review)

Guía para rellenar el formulario de TikTok for Developers y grabar el vídeo de demostración. Lo que TikTok hará con la app (auditoría,
aprobación de `video.publish`) **no está verificado**: depende de su revisión.

## 0. Productos y scopes que debe tener la app (y nada más)

| Producto | Scope | Para qué |
|---|---|---|
| Login Kit | `user.info.basic` | conectar la cuenta y mostrar su nombre |
| Content Posting API (Direct Post) | `video.publish` | publicar el vídeo aprobado |

Es exactamente lo que pide el código (`apps/api/src/oauth/providers.ts`, `TIKTOK_SCOPES`). **No añadas Share Kit**: el 17-dic-2026 TikTok rechazó
la app para producción por «Scopes mismatch» con la nota *«Share Kit is only supported for mobile (iOS and Android) apps. Please remove Share Kit
from your requested scopes or add a valid mobile platform configuration»*. Nuestra app es web, así que la solución es quitar Share Kit (no
declarar una plataforma móvil que no existe). Si la consola añadió `video.upload` con Content Posting API y te deja quitarlo, quítalo también:
no lo usamos.

## 0.1 Desktop URL: un dominio propio (rechazo del 20-dic-2026)

TikTok rechazó la app para producción porque la **Desktop URL** apuntaba a GitHub Pages: *«The Desktop URL must be a permanent official
website hosted on your own domain rather than a third-party hosting subdomain»*. `xpl0siv.github.io` no vale; hace falta un dominio propio.

1. Compra un dominio (cualquier registrador; p. ej. `cmspread.app`).
2. En el DNS del dominio, apunta a GitHub Pages: registros **A** del dominio raíz a `185.199.108.153`, `185.199.109.153`, `185.199.110.153` y
   `185.199.111.153` (y **AAAA** a `2606:50c0:8000::153` … `2606:50c0:8003::153`), y un **CNAME** `www` → `xpl0siv.github.io`.
3. En GitHub: Settings → Pages → *Custom domain* → el dominio → Save; cuando el certificado esté listo, marca *Enforce HTTPS*. Esto crea
   `docs/CNAME`. Con dominio propio, las páginas quedan en la raíz: `https://<dominio>/`, `/terms.html`, `/privacy.html`, `/oauth.html`.
4. En TikTok (Production): **App details → URL properties** → verifica el dominio (registro TXT en el DNS); cambia **Desktop URL** a
   `https://<dominio>/`, y **Terms of Service URL** y **Privacy Policy URL** a las del dominio. En **Login Kit → Redirect URI**, pon
   `https://<dominio>/oauth.html` y en `docker.env` `OAUTH_RELAY_URL=https://<dominio>/oauth.html`; reinicia el panel.
5. Vuelve a enviar la app a revisión.

## 1. Texto de «Explain how each product and scope works» (máx. 1000 caracteres)

```text
Community Manager Spread is a self-hosted tool: its owner turns news into short vertical videos and publishes them to their OWN accounts after manual approval. Nothing is posted automatically.

Login Kit / user.info.basic: the owner connects their TikTok account through OAuth. We only read the display name and open_id to show which account is linked in the admin panel.

Content Posting API / video.publish (Direct Post): after reviewing a video, the owner chooses the connected TikTok account and presses "Publish now". The app uploads the video file (FILE_UPLOAD, no URL pulling) and posts it to that account.

We do not use video.upload (drafts): please note we only need Direct Post.
```

Si quitas `video.upload` en **Scopes** de la consola (TikTok lo pide si no se usa), borra la última frase.

## 2. Vídeo de demostración (mp4/mov, hasta 50 MB)

TikTok exige ver **el flujo completo y real** en el entorno **Sandbox**: autorizar con Login Kit y publicar. Por eso el guion de Playwright
(`tools/record-tiktok-demo.cjs`) conduce nuestra aplicación y pone rótulos en inglés, pero **la pantalla de TikTok y la publicación son
reales**: se abre una ventana, tú inicias sesión con tu cuenta Sandbox y aceptas. No simula nada de TikTok.

**Importante: el vídeo se graba con las credenciales de SANDBOX, no con las de producción.** TikTok dice que, si la app nunca ha sido aprobada, la demo debe usar el Sandbox; y una app de producción sin aprobar probablemente no puede iniciar sesión todavía (la documentación no lo dice expresamente; es lo que cuadra con un error «client_key» que no se explica por la clave, la Redirect URI ni el PKCE). Cómo:

1. En el portal de TikTok for Developers, abre tu app y cambia el interruptor de arriba de **Production** a **Sandbox** (se pueden crear hasta 5 sandboxes).
2. En el Sandbox añade los productos **Login Kit** y **Content Posting API** (con «Direct Post»), registra la **misma Redirect URI https** del relé y añade tu cuenta en **Target users** (hasta 10, cuentas tuyas).
3. En **App details → Credentials** del Sandbox copia su **Client key** y **Client secret** (no son los de producción: las claves de producción que ya probaste empiezan por «aw…»; no está confirmado en la documentación que las de Sandbox sean distintas, pero es lo habitual del portal). Pégalas en `/admin → Cuentas → TikTok → Guardar credenciales`.
4. Pulsa «Conectar» (o ejecuta `npm run demo:tiktok`) y graba el vídeo. Cuando TikTok apruebe la app, vuelve a guardar las credenciales de **producción**.

**Privacidad «Solo yo» (obligatorio mientras la app no esté auditada):** en la pantalla de publicación elige «Solo yo» (`SELF_ONLY`). En el segundo vídeo de demostración se eligió «Seguidores» y TikTok respondió `unaudited_client_can_only_post_to_private_accounts` con la cuenta YA privada: ese código también aparece por la privacidad de la publicación, no solo por la de la cuenta (el guion ya elige «Solo yo»).

**Cuenta de pruebas en privado (obligatorio mientras la app no esté auditada):** TikTok devuelve `unaudited_client_can_only_post_to_private_accounts` si la cuenta que publica es pública. En el móvil: Perfil → menú ☰ → **Ajustes y privacidad → Visibilidad → Cuenta privada** → activar. Para el vídeo de demostración deja la cuenta de Sandbox así; el vídeo se publicará solo para ti (`SELF_ONLY`). Ver [OAUTH.md](OAUTH.md#tiktok-publicar-con-una-app-sin-auditar-quinta-prueba-real-5-dic-2026).

Requisitos previos: la app de TikTok guardada en `/admin → Cuentas → TikTok` (el secreto no se teclea en el vídeo), tu cuenta añadida como
«Target user» en Sandbox, la redirección registrada (ver [OAUTH.md](OAUTH.md), relé https) y **un vídeo ya aprobado** (estado RENDERED).

```powershell
npm i -g playwright
npx playwright install chromium
$env:NODE_PATH = (npm root -g)
npm run demo:tiktok
```

Ejecútalo **desde la carpeta del proyecto**: la clave se lee sola de `API_KEY` en `docker.env` (o `.env`). Si no la encuentra, defínela antes con `$env:CMS_KEY = "<tu API_KEY>"`.

Se genera `demo-out/tiktok-demo.mp4` (necesita `ffmpeg`; sin él deja un `.webm`, que TikTok no acepta).

**Cuánto dura y cuándo termina:** tras pulsar «Publicar ahora», el guion recarga «Publicaciones» cada 4 s hasta que la publicación de TikTok figura como **Publicada** (o **Fallida**) y entonces cierra con un rótulo; como máximo espera 90 s (antes esperaba 120 s buscando un texto que no existía, «Published», y por eso parecía colgado). La publicación privada no tiene enlace: el panel muestra «Publicada solo para ti (privada). Ábrela en TikTok: Perfil → pestaña del candado 🔒».

**Parte final con el móvil (cuenta privada):** graba la pantalla del móvil (Perfil → pestaña del candado 🔒, donde aparece el vídeo publicado) y únela al final. En PowerShell, con `ffmpeg` (el vídeo del móvil se centra con barras negras a 1920×1080 y el resultado debe pesar ≤ 50 MB, mp4 o mov):

```powershell
ffmpeg -y -i demo-out\tiktok-demo.mp4 -i movil.mp4 -filter_complex "[0:v]scale=1920:1080,setsar=1[a];[1:v]scale=-2:1080,pad=1920:1080:(ow-iw)/2:0:black,setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]" -map "[v]" -c:v libx264 -pix_fmt yuv420p -crf 28 demo-out\tiktok-demo-final.mp4
```

Si pesa demasiado, sube `-crf` (30–32). El comando se probó aquí con dos vídeos de prueba (1920×1080 y vertical): sale un mp4 de 1920×1080 con la duración sumada.

Cosas que el guion NO puede hacer por ti:

- **Mostrar la publicación en TikTok**: abre la app o la web de TikTok y graba esa parte (con cualquier grabadora de pantalla); añádela al final.
- **Dominio de la web**: TikTok pide que el dominio visible en el vídeo coincida con la «Web URL» registrada. Nuestro panel corre en
  `127.0.0.1`; la Web URL es el sitio de GitHub Pages. Es posible que TikTok lo señale: si pregunta, explica que la app es de uso local y
  que el sitio solo aloja los términos, la privacidad y la página de redirección.
- **Directrices de «Direct Post» (Content Sharing Guidelines)**: la pantalla de publicación de TikTok del panel ya las implementa (ver el
  apartado siguiente). Quedan fuera: la edición del texto antes de publicar (la guía lo marca como «should»), el aviso de duración si el
  vídeo supera lo permitido solo se comprueba con la duración que conoce el panel, y la marca de agua (ver más abajo).

## 3. Pantalla de publicación de TikTok (lo que verá el revisor)

Documentado en las [Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines) (leídas el 5-dic-2026). Al marcar una cuenta de TikTok en «Publicar en tus cuentas» el panel muestra:

| Requisito de TikTok | Qué hace el panel |
|---|---|
| Consultar los ajustes más recientes del creador y mostrar su nickname | Llama a `creator_info/query` (y de nuevo al publicar) y muestra «Cuenta: nickname @usuario» |
| Privacidad elegida a mano, **sin valor por defecto**, solo entre las opciones que TikTok permite | Desplegable que empieza en «Elige quién puede ver el vídeo…» con las `privacy_level_options` de la cuenta |
| Comentarios, dúo y stitch **sin marcar** por defecto; **desactivados y en gris** si el creador los tiene desactivados | Tres casillas desmarcadas; las desactivadas por TikTok salen en gris con su motivo (y se ignoran aunque llegaran) |
| Divulgación de contenido comercial **apagada** por defecto; «Your brand» / «Branded content»; textos de etiquetado; sin elegir ninguna → no se puede publicar; marca no puede ser privada | Interruptor con las dos casillas y los textos literales de la guía («Promotional content», «Paid partnership», «Branded content visibility cannot be set to private.») |
| Declaración antes de publicar | «By posting, you agree to TikTok's Music Usage Confirmation» (o con «Branded Content Policy» si hay contenido de marca), con sus enlaces |
| Consentimiento expreso antes de enviar el archivo | Casilla «Autorizo que Community Manager Spread envíe este vídeo…»; el servidor rechaza (400) cualquier publicación de TikTok sin ella |
| Avisar de que tarda unos minutos y consultar el estado | Texto bajo el formulario; el trabajador consulta `publish/status/fetch` hasta `PUBLISH_COMPLETE` |
| No superponer marcas de agua ni logotipos | **Aviso** si `WATERMARK=true`: desactívalo (`WATERMARK=false`), regenera y publica |
| Comprobar `max_video_post_duration_sec` | Si el vídeo dura más, no deja publicar |

Lo elegido se guarda con el trabajo de publicación (`publication_jobs.options`, migración `0006`) y el publicador lo valida otra vez contra `creator_info` antes de enviar nada. **No se ha probado contra TikTok real**: los nombres de campo (`brand_content_toggle`, `brand_organic_toggle`, `disable_*`, `privacy_level`) y los textos salen de la documentación, y la columna «obligatorio» de su tabla era ambigua. Con una app sin auditar, TikTok solo ofrecerá (o aceptará) `SELF_ONLY`.

**Marca de agua:** nuestros vídeos llevan por defecto el logotipo del proyecto en una esquina. TikTok dice «avoid adding unwanted material… watermarks, logos, promotion». Para la auditoría conviene `WATERMARK=false` en `docker.env` y regenerar el vídeo antes de publicar en TikTok (no hay todavía un interruptor por vídeo).

## 4. Lista de comprobación antes de subir el vídeo

1. **Un vídeo nuevo sin publicar en TikTok** (aprobado, estado RENDERED) y la cuenta de TikTok **activa**: si el vídeo ya se publicó en esa cuenta, la casilla sale desactivada y no aparece la pantalla de publicación. El guion ahora lo detecta y se detiene con un mensaje en lugar de grabar una demo vacía.
2. **Se ve la pantalla de TikTok completa**: «Cuenta: nickname», privacidad sin valor por defecto, comentarios/dúo/stitch sin marcar, divulgación comercial apagada, la declaración «By posting, you agree to TikTok's Music Usage Confirmation» y el consentimiento.
3. **`WATERMARK=false`** y el vídeo regenerado (sin logotipos superpuestos).
4. **Credenciales de Sandbox, tu cuenta como Target user y la cuenta de TikTok en privado.**
5. **Parte del móvil añadida al final** (Perfil → candado 🔒 con el vídeo publicado) con el comando de `ffmpeg` de arriba; ≤ 50 MB, mp4 o mov.
6. **Demo completa desde cero (conexión incluida):** en «Cuentas» pulsa **Desconectar** en la fila de TikTok. La cuenta no desaparece de la lista: queda «Desactivada» y con las credenciales BORRADAS (token, clave y secreto de esa cuenta; los datos de la app de TikTok guardados en «Conectar» se conservan). Al volver a conectar se reutiliza la misma fila (mismo nombre) y el historial se mantiene, por eso los vídeos ya publicados en ella siguen con la casilla desactivada: elige un vídeo aprobado que no esté publicado en TikTok. La cuenta sale desactivada: el guion pulsa «Activar». Si TikTok rechaza la publicación, el guion termina con un aviso «NO subas este vídeo» (casi siempre: la cuenta dejó de ser privada).
7. Revisar el vídeo entero antes de enviarlo: no deben verse claves secretas, correos ni datos personales (la clave de cliente de Sandbox y el nombre de la cuenta de pruebas sí pueden verse).

## 5. Ejemplo grabado (con datos sensibles pixelados)

Capturas de una demostración real grabada con `npm run demo:tiktok` contra TikTok **Sandbox** con una cuenta de pruebas privada (1920×1080, ≈ 2 min). El vídeo en sí (`.mp4`) no se guarda en el repositorio (`.gitignore` excluye `*.mp4`); estas capturas salen de la copia con los datos sensibles pixelados.

| Conexión (Login Kit) | Pantalla de publicación | Resultado |
| --- | --- | --- |
| ![Conexión](media/tiktok-demo-conexion.png) | ![Pantalla de TikTok](media/tiktok-demo-pantalla.png) | ![Resultado](media/tiktok-demo-resultado.png) |

La demostración recorre: conexión con Login Kit desde cero, cuenta conectada, aprobación del vídeo, pantalla de publicación (privacidad «Solo yo» elegida a mano, comentarios marcado, dúo/stitch desactivados por la cuenta, divulgación comercial apagada, confirmación de música y consentimiento) y publicación privada.

**Pixelado:** la *Client key* de Sandbox y el código QR de inicio de sesión de TikTok. Se dejan visibles el nombre de la app, el nombre de la cuenta de pruebas y la etiqueta de un canal de YouTube de pruebas. **No incluye** la parte final del móvil (Perfil → candado 🔒), que hay que grabar y añadir aparte (§2). Sirve de referencia; el vídeo que se envía a TikTok no debe pixelarse.
