# TikTok: revisión de la app (App review)

Guía para rellenar el formulario de TikTok for Developers y grabar el vídeo de demostración. Lo que TikTok hará con la app (auditoría,
aprobación de `video.publish`) **no está verificado**: depende de su revisión.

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

**Parte final con el móvil (cuenta privada):** graba la pantalla del móvil (Perfil → pestaña del candado 🔒, donde aparece el vídeo publicado) y únela al final. En PowerShell, con `ffmpeg` (el vídeo del móvil se centra con barras negras a 1280×720 y el resultado debe pesar ≤ 50 MB, mp4 o mov):

```powershell
ffmpeg -y -i demo-out\tiktok-demo.mp4 -i movil.mp4 -filter_complex "[0:v]scale=1280:720,setsar=1[a];[1:v]scale=-2:720,pad=1280:720:(ow-iw)/2:0:black,setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]" -map "[v]" -c:v libx264 -pix_fmt yuv420p -crf 26 demo-out\tiktok-demo-final.mp4
```

Si pesa demasiado, sube `-crf` (28–30). El comando se probó aquí con dos vídeos de prueba (1280×720 y vertical): sale un mp4 de 1280×720 con la duración sumada.

Cosas que el guion NO puede hacer por ti:

- **Mostrar la publicación en TikTok**: abre la app o la web de TikTok y graba esa parte (con cualquier grabadora de pantalla); añádela al final.
- **Dominio de la web**: TikTok pide que el dominio visible en el vídeo coincida con la «Web URL» registrada. Nuestro panel corre en
  `127.0.0.1`; la Web URL es el sitio de GitHub Pages. Es posible que TikTok lo señale: si pregunta, explica que la app es de uso local y
  que el sitio solo aloja los términos, la privacidad y la página de redirección.
- **Directrices de «Direct Post»**: según recuerdo (no verificado), TikTok exige para publicar en directo mostrar al usuario su nombre,
  elegir privacidad y permisos de comentarios/dúo/stitch, y declarar contenido comercial. Nuestro adaptador **no lo implementa todavía**;
  puede ser motivo de rechazo en la auditoría. Mientras no se audite, todo se publica en privado.
