/**
 * Guías paso a paso que muestra el panel antes de conectar cada red. Los enlaces son las páginas oficiales; las consolas cambian de aspecto
 * con frecuencia: si un paso no coincide, manda lo que diga el enlace «Documentación oficial». `verified` = comprobado en la documentación
 * (4-dic-2026); `unverified` = no se pudo comprobar. Aviso general en la interfaz: nada se ha probado aún contra la red real.
 */
export interface GuideStep {
  text: string;
  link?: { label: string; url: string };
}
export interface Guide {
  id: string;
  name: string;
  summary: string;
  minutes: number;
  docs: { label: string; url: string };
  steps: GuideStep[];
  /** `title`: frase corta; el panel muestra los avisos largos plegados bajo ese título y el detalle se despliega a petición. */
  warnings: { level: "info" | "warn"; title?: string; text: string }[];
  verified: string[];
  unverified: string[];
}

export const GUIDES: Record<string, Guide> = {
  youtube: {
    id: "youtube",
    name: "YouTube",
    minutes: 10,
    summary:
      "Publica vídeos en tu canal. Es la red con el flujo más sencillo: la redirección local es oficial y no exige auditoría para publicar en público.",
    docs: {
      label: "Documentación oficial (OAuth para apps de escritorio)",
      url: "https://developers.google.com/identity/protocols/oauth2/native-app"
    },
    steps: [
      {
        text: "Crea un proyecto en Google Cloud (si no tienes uno).",
        link: { label: "Crear proyecto", url: "https://console.cloud.google.com/projectcreate" }
      },
      {
        text: "Activa la «YouTube Data API v3» en ese proyecto.",
        link: { label: "Abrir la API", url: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" }
      },
      {
        text: "Configura la pantalla de consentimiento OAuth: tipo «Externo», nombre y tu correo. Añade los permisos youtube.upload y youtube.readonly y pon tu cuenta como usuario de prueba.",
        link: { label: "Pantalla de consentimiento", url: "https://console.cloud.google.com/apis/credentials/consent" }
      },
      {
        text: "IMPORTANTE: pulsa «Publicar aplicación» (estado «En producción»). Mientras esté en «Pruebas» el permiso de renovación caduca a los 7 días y tendrías que reconectar cada semana."
      },
      {
        text: "Crea las credenciales: «ID de cliente de OAuth» de tipo «Aplicación de escritorio» (no necesita registrar la URL de redirección). Si eliges «Aplicación web», registra EXACTAMENTE la URL de redirección que se muestra más abajo.",
        link: { label: "Credenciales", url: "https://console.cloud.google.com/apis/credentials" }
      },
      {
        text: "Copia el ID de cliente y el secreto, pégalos aquí abajo y pulsa «Conectar». Google avisará de que la app no está verificada: pulsa «Avanzado → Continuar» (es tu propia app)."
      }
    ],
    warnings: [
      { level: "info", text: "Cuota por defecto: 100 subidas al día por proyecto." },
      {
        level: "warn",
        title: "Las cuentas nuevas nacen desactivadas",
        text: "Las cuentas nuevas nacen desactivadas y el proyecto publica por defecto en privado; actívalas y cambia la privacidad cuando hayas probado."
      }
    ],
    verified: [
      "Redirección a http://127.0.0.1:puerto con PKCE",
      "Los vídeos de proyectos sin verificar no se fuerzan a privado ni exigen auditoría",
      "Con la pantalla en «Pruebas» el refresh token caduca a los 7 días",
      "100 subidas (videos.insert) al día por defecto"
    ],
    unverified: ["Los nombres exactos de los menús de Google Cloud Console (cambian a menudo)"]
  },
  meta: {
    id: "meta",
    name: "Facebook e Instagram",
    minutes: 20,
    summary:
      "Publica vídeos en una Página de Facebook y Reels en la cuenta profesional de Instagram vinculada a esa Página, con una sola conexión.",
    docs: {
      label: "Documentación oficial (flujo de inicio de sesión)",
      url: "https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow"
    },
    steps: [
      {
        text: "Necesitas una Página de Facebook y, para Instagram, una cuenta PROFESIONAL (empresa o creador) vinculada a esa Página."
      },
      {
        text: "Crea una app de tipo «Negocio» en Meta for Developers.",
        link: { label: "Mis apps", url: "https://developers.facebook.com/apps" }
      },
      {
        text: "Añade el producto «Inicio de sesión con Facebook» y, en su configuración, añade la URL de redirección que se muestra más abajo en «URI de redireccionamiento de OAuth válidos»."
      },
      {
        text: "En «Configuración de la app → Básica» copia el Identificador de la app y la Clave secreta, y pégalos aquí abajo."
      },
      {
        text: "Mientras la app esté en modo «Desarrollo» solo funcionan las personas con rol en la app (tú como administrador): para uso propio basta. Publicar en cuentas de terceros exige pasar «App Review» y poner la app en «Live»."
      },
      { text: "Pulsa «Conectar», acepta los permisos y elige la Página (y su Instagram) que quieres vincular." }
    ],
    warnings: [
      {
        level: "warn",
        title: "Instagram necesita S3/R2 para publicar",
        text: "Instagram necesita que el vídeo esté en una URL pública: configura S3/R2 (variables S3_*) o la publicación en Instagram fallará."
      },
      { level: "info", text: "El token de Página que se guarda no caduca mientras no revoques el acceso." }
    ],
    verified: [
      "En modo Desarrollo solo funcionan usuarios con rol; en Live solo permisos aprobados por App Review",
      "Instagram descarga el vídeo desde una URL pública",
      "Permisos de Instagram: instagram_basic e instagram_content_publish",
      "El token de Página derivado de uno de larga duración no tiene caducidad"
    ],
    unverified: [
      "Si Meta acepta http://127.0.0.1 como URI de redirección (hay que probarlo con tu app)",
      "Los permisos exactos de publicación en Páginas (se pide pages_manage_posts)",
      "Nombres exactos de los menús de la consola"
    ]
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    minutes: 15,
    summary:
      "Publica en tu perfil de LinkedIn. El acceso dura 60 días y LinkedIn no permite renovarlo sin volver a conectar.",
    docs: {
      label: "Documentación oficial (Compartir en LinkedIn)",
      url: "https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin"
    },
    steps: [
      {
        text: "Crea una app en LinkedIn Developers (te pedirá asociarla a una Página de empresa).",
        link: { label: "Crear app", url: "https://www.linkedin.com/developers/apps/new" }
      },
      {
        text: "En la pestaña «Products», solicita «Share on LinkedIn» (es de autoservicio) y «Sign In with LinkedIn using OpenID Connect» (para leer tu identificador)."
      },
      {
        text: "En la pestaña «Auth», añade la URL de redirección que se muestra más abajo en «Authorized redirect URLs for your app»."
      },
      { text: "Copia el Client ID y el Client Secret de esa pestaña y pégalos aquí abajo." },
      {
        text: "Pulsa «Conectar» y acepta. Anota la fecha de caducidad que aparecerá en la lista de cuentas: tendrás que reconectar antes de que pasen 60 días."
      }
    ],
    warnings: [
      {
        level: "warn",
        title: "Sin renovación automática del token",
        text: "Sin renovación automática: los refresh tokens de LinkedIn solo existen para algunos socios."
      }
    ],
    verified: [
      "Permiso w_member_social mediante el producto Share on LinkedIn (autoservicio)",
      "La URI de redirección debe coincidir con una registrada",
      "Tokens de acceso de 60 días; refresh tokens solo para un conjunto limitado de socios"
    ],
    unverified: [
      "Si LinkedIn acepta http://127.0.0.1 como redirección",
      "Que el producto OpenID Connect sea el necesario para leer el identificador del perfil (userinfo)",
      "Nombres exactos de las pestañas"
    ]
  },
  x: {
    id: "x",
    name: "X",
    minutes: 15,
    summary: "Publica el vídeo con su texto en tu cuenta de X.",
    docs: {
      label: "Documentación oficial (OAuth 2.0 con PKCE)",
      url: "https://docs.x.com/resources/fundamentals/authentication/oauth-2-0/authorization-code"
    },
    steps: [
      {
        text: "Entra en la consola de desarrolladores de X y crea un proyecto y una app.",
        link: { label: "Consola de desarrolladores", url: "https://developer.x.com/en/portal/dashboard" }
      },
      {
        text: "En «User authentication settings» activa OAuth 2.0, permisos «Read and write», y añade la URL de redirección que se muestra más abajo como «Callback URI» (debe coincidir exactamente)."
      },
      { text: "Copia el Client ID (y el Client Secret si tu app es «confidencial») y pégalos aquí abajo." },
      { text: "Pulsa «Conectar» y acepta. Se pide el permiso offline.access para que la conexión se renueve sola." }
    ],
    warnings: [
      {
        level: "warn",
        title: "Subir vídeo a X puede ser de pago",
        text: "Subir vídeo a X puede requerir un plan de pago de la API: compruébalo antes de depender de esta red (no se pudo verificar)."
      }
    ],
    verified: [
      "OAuth 2.0 con PKCE; la URL de callback debe coincidir exactamente",
      "El token de acceso dura 2 horas; con offline.access hay refresh token",
      "Permiso media.write para subir medios; los vídeos van por subida en trozos"
    ],
    unverified: [
      "Si X acepta http://127.0.0.1 como callback",
      "Plan y precio de la API necesarios para publicar vídeo",
      "Nombres exactos de la consola"
    ]
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    minutes: 20,
    summary: "Publica en TikTok. Hasta que TikTok audite tu app, todo lo que publiques quedará en modo privado.",
    docs: {
      label: "Documentación oficial (Content Posting API)",
      url: "https://developers.tiktok.com/doc/content-posting-api-get-started"
    },
    steps: [
      {
        text: "Regístrate como desarrollador y crea una app.",
        link: { label: "TikTok for Developers", url: "https://developers.tiktok.com/apps/" }
      },
      {
        text: "Añade SOLO los productos «Login Kit» y «Content Posting API» y activa «Direct Post». No añadas «Share Kit»: es solo para apps móviles (iOS/Android) y la revisión de TikTok rechaza la app por «Scopes mismatch» (17-dic-2026)."
      },
      {
        text: "TikTok Web exige una redirección https (comprobado: rechaza http://127.0.0.1). Solución: publica la página docs/oauth.html del proyecto en GitHub Pages, verifica su prefijo URL en TikTok (App details → URL properties), pon su dirección en OAUTH_RELAY_URL (docker.env o .env), reinicia y registra esa misma dirección como Redirect URI (pestaña Web). La página solo reenvía el navegador a tu 127.0.0.1."
      },
      {
        text: "Opción Desktop (sin relé): en una prueba real (5-dic-2026) la consola de Sandbox acabó aceptando http://127.0.0.1:3100/oauth/callback/tiktok como Redirect URI de Login Kit (antes rechazó otros valores con «localhost is not supported»; puede que importe qué valor exacto se teclea). Si te deja guardarla: pon TIKTOK_APP_TYPE=desktop, deja OAUTH_RELAY_URL y OAUTH_REDIRECT_BASE vacíos y reinicia; el panel envía PKCE (code_challenge = SHA-256 en hexadecimal, S256)."
      },
      { text: "Copia la Client key y el Client secret y pégalos aquí abajo; pulsa «Conectar» y acepta." },
      {
        text: "Para publicar en abierto tu app debe pasar la auditoría de TikTok: solicítala cuando hayas probado en privado."
      }
    ],
    warnings: [
      {
        level: "warn",
        title: "Error «scope»: faltan permisos en tu app",
        text: "Si TikTok responde «scope», la app no tiene habilitado alguno de los permisos pedidos. user.info.basic va incluido con Login Kit; video.publish exige añadir el producto «Content Posting API» (con Direct Post) y, en la sección «Scopes» de la app, pulsar «Add Scopes» (la documentación dice además que video.publish requiere aprobación de la app). La documentación no explica el error exacto ni si Sandbox admite video.publish. Para comprobar solo el inicio de sesión: TIKTOK_SCOPES=user.info.basic en docker.env, reinicia y vuelve a conectar; el diálogo muestra los permisos pedidos."
      },
      {
        level: "warn",
        title: "Error «client_key»: TikTok no reconoce la clave",
        text: "Si TikTok responde «client_key» al conectar, la red no reconoce la clave enviada. Causas habituales (no puedo saber cuál es la tuya): 1) pegaste el Client secret o el App ID en vez de la «Client key»; 2) app de producción aún sin aprobar: la documentación de TikTok no dice si su clave de producción puede iniciar sesión antes de la aprobación (sí dice que, si la app nunca se aprobó, el vídeo de demostración debe grabarse en Sandbox, donde solo entran tus «Target Users»); no confirmado: si fuera ese el caso, tendrías que pasar la revisión primero; 3) la app no tiene añadido el producto «Login Kit» o no se guardaron los cambios; 4) espacios o saltos de línea al copiar. Al pulsar «Conectar» el panel muestra la clave enviada, enmascarada (primeras letras y longitud) para que la compares."
      },
      {
        level: "warn",
        title: "Sin auditoría de TikTok solo se publica en privado",
        text: "Sin auditoría, todo el contenido queda en modo privado (verificado en la documentación). No tiene sentido empezar por esta red."
      }
    ],
    verified: [
      "TikTok Web rechaza redirecciones que no sean https válidas (probado en la consola, 4-dic-2026)",
      "El permiso video.publish debe estar aprobado para tu app",
      "El contenido de clientes sin auditar queda restringido a modo privado"
    ],
    unverified: [
      "Si la pestaña Desktop de TikTok acepta http://127.0.0.1",
      "Los parámetros exactos del intercambio de tokens",
      "Duración y renovación de los tokens"
    ]
  },
  telegram: {
    id: "telegram",
    name: "Telegram",
    minutes: 3,
    summary: "Publica en un canal o grupo. No usa OAuth: es un bot que tú creas en 1 minuto.",
    docs: { label: "Documentación oficial de bots", url: "https://core.telegram.org/bots#how-do-i-create-a-bot" },
    steps: [
      {
        text: "En Telegram, habla con @BotFather y envía /newbot. Te dará el token del bot.",
        link: { label: "Abrir @BotFather", url: "https://t.me/BotFather" }
      },
      { text: "Añade el bot como administrador de tu canal (o al grupo) con permiso para publicar." },
      {
        text: "Pega el token aquí abajo y pulsa «Buscar chats»: envía antes un mensaje en el canal para que aparezca. Elige el chat y guarda."
      }
    ],
    warnings: [{ level: "info", text: "El token del bot se guarda cifrado y nunca se muestra." }],
    verified: [],
    unverified: ["Los pasos de Telegram no se han contrastado con su documentación en esta sesión"]
  }
};
