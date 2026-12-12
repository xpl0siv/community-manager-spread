<p align="center"><img src="assets/logo-readme.png" alt="CommunityManager SPREAD" width="300"></p>

<h1 align="center">📖 Documentación</h1>

<p align="center">Índice completo de <b>community-manager-spread</b>, ordenado como un libro: de lo general a lo específico.<br>
<a href="../README.md">← Volver a la portada</a></p>

---

## Contenido

- [Parte I. Primeros pasos](#parte-i-primeros-pasos)
- [Parte II. Uso diario](#parte-ii-uso-diario)
- [Parte III. Motor de vídeo](#parte-iii-motor-de-vídeo)
- [Parte IV. Datos y contenido](#parte-iv-datos-y-contenido)
- [Parte V. Inteligencia artificial local](#parte-v-inteligencia-artificial-local)
- [Parte VI. Redes y publicación](#parte-vi-redes-y-publicación)
- [Parte VII. Calidad y forma de trabajo](#parte-vii-calidad-y-forma-de-trabajo)

---

## Parte I. Primeros pasos

_Qué es, cómo se instala y en qué estado está._

1. **[Portada del proyecto](../README.md)**: demos, instalación, seguridad y límites.
2. **[Estado del proyecto y plan](STATUS.md)**: criterios de aceptación y qué falta.
   - [Fases](STATUS.md#fases)
   - [Hecho desde la sesión nocturna (ver VERIFIED.md, V-079…V-091)](STATUS.md#hecho-desde-la-sesión-nocturna-ver-verifiedmd-v-079v-091)
   - [Qué nos queda (en orden de prioridad)](STATUS.md#qué-nos-queda-en-orden-de-prioridad)
   - [Revisión de seguridad (independiente, sobre el código nuevo)](STATUS.md#revisión-de-seguridad-independiente-sobre-el-código-nuevo)
3. **[Siguientes pasos](NEXT_STEPS.md)**: relevo para continuar en local.
   - [Hecho y verificado (ver V-219)](NEXT_STEPS.md#hecho-y-verificado-ver-v-219)
   - [Estado tras la sesión del 9-dic-2026 (V-221)](NEXT_STEPS.md#estado-tras-la-sesión-del-9-dic-2026-v-221)
   - [Estado del bot de Telegram (local, sin HTTPS) y pendientes](NEXT_STEPS.md#estado-del-bot-de-telegram-local-sin-https-y-pendientes)
   - [Por hacer, en orden](NEXT_STEPS.md#por-hacer-en-orden)
   - [Arquitectura objetivo](NEXT_STEPS.md#arquitectura-objetivo)
   - [Cifras orientativas (estimaciones, no medidas)](NEXT_STEPS.md#cifras-orientativas-estimaciones-no-medidas)
   - [Reglas del repo a recordar](NEXT_STEPS.md#reglas-del-repo-a-recordar)

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte II. Uso diario

_Las dos interfaces y las fuentes de noticias._

4. **[Panel /admin](ADMIN.md)**: secciones, acciones, accesibilidad y demo en línea.
   - [Secciones (10, en 6 grupos)](ADMIN.md#secciones-10-en-6-grupos)
   - [Teclado](ADMIN.md#teclado)
   - [Accesibilidad](ADMIN.md#accesibilidad)
   - [Diseño y navegación (v3)](ADMIN.md#diseño-y-navegación-v3)
   - [Contexto del canal por vídeo y editor compacto](ADMIN.md#contexto-del-canal-por-vídeo-y-editor-compacto)
   - [Editor de vídeo: orden de las cajas y portada](ADMIN.md#editor-de-vídeo-orden-de-las-cajas-y-portada)
   - [Móvil](ADMIN.md#móvil)
   - [Cortes y microcortes de conexión](ADMIN.md#cortes-y-microcortes-de-conexión)
   - [Estado de los modelos](ADMIN.md#estado-de-los-modelos)
   - [Fondos al crear un vídeo](ADMIN.md#fondos-al-crear-un-vídeo)
   - [Tutorial: requisitos previos, ejemplo real y plan de curso](ADMIN.md#tutorial-requisitos-previos-ejemplo-real-y-plan-de-curso)
   - [Guion completo en «Tema» (ingesta directa)](ADMIN.md#guion-completo-en-tema-ingesta-directa)
   - [Avisos del montaje](ADMIN.md#avisos-del-montaje)
   - [Demo en línea](ADMIN.md#demo-en-línea)
5. **[Catálogo de feeds RSS](FEEDS.md)**: ≈ 830 feeds con notas A/B/C/X.
   - [Uso](FEEDS.md#uso)
   - [Suscribirse (lo que sondea n8n)](FEEDS.md#suscribirse-lo-que-sondea-n8n)
   - [Atlas Feed (opcional, 8 892 feeds más)](FEEDS.md#atlas-feed-opcional-8-892-feeds-más)
   - [Cosas que conviene saber](FEEDS.md#cosas-que-conviene-saber)
   - [Regenerar el catálogo](FEEDS.md#regenerar-el-catálogo)
   - [Validar todo el catálogo (qué feeds sirven de verdad)](FEEDS.md#validar-todo-el-catálogo-qué-feeds-sirven-de-verdad)
   - [Importar tu propia lista (OPML o URLs)](FEEDS.md#importar-tu-propia-lista-opml-o-urls)
   - [Escudo SSRF: open redirect y DNS rebinding](FEEDS.md#escudo-ssrf-open-redirect-y-dns-rebinding)
   - [Proteger tu IP al comprobar y leer URLs ajenas](FEEDS.md#proteger-tu-ip-al-comprobar-y-leer-urls-ajenas)
6. **[n8n y automatización](n8n.md)**: feeds RSS → vídeos, aprobación por Telegram.
   - [Dos formas de usarlo](n8n.md#dos-formas-de-usarlo)
   - [Qué hace el workflow](n8n.md#qué-hace-el-workflow)
   - [Elegir los feeds](n8n.md#elegir-los-feeds)
   - [Seguridad (léelo)](n8n.md#seguridad-léelo)
   - [Estado](n8n.md#estado)
   - [Todo en 1 (un solo docker compose)](n8n.md#todo-en-1-un-solo-docker-compose)
   - [Solución de problemas: «InvalidCredentialError: Node "Leer suscripciones" uses invalid credential»](n8n.md#solución-de-problemas-invalidcredentialerror-node-leer-suscripciones-uses-invalid-credential)
   - [«unauthorized» y «no trae mis suscripciones» (n8n o el puerto 3100)](n8n.md#unauthorized-y-no-trae-mis-suscripciones-n8n-o-el-puerto-3100)
   - [Actualizar el stack Docker tras un git pull](n8n.md#actualizar-el-stack-docker-tras-un-git-pull)
   - [Bot de Telegram: autonomía con aprobación humana (telegram-video-bot.json)](n8n.md#bot-de-telegram-autonomía-con-aprobación-humana-telegram-video-botjson)

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte III. Motor de vídeo

_Cómo se construye cada fotograma._

7. **[Render nativo (Rust)](NATIVE.md)**: cms-render, rendimiento y vídeo de ejemplo.
   - [Qué cambia respecto a HyperFrames](NATIVE.md#qué-cambia-respecto-a-hyperframes)
   - [Cómo comprobar la paridad](NATIVE.md#cómo-comprobar-la-paridad)
   - [GIPHY (opcional)](NATIVE.md#giphy-opcional)
   - [Retención (master class de vídeos virales)](NATIVE.md#retención-master-class-de-vídeos-virales)
   - [Parallax (fotos con profundidad y luz, sin GPU)](NATIVE.md#parallax-fotos-con-profundidad-y-luz-sin-gpu)
   - [GPU (opcional, RENDER_NATIVE_GPU)](NATIVE.md#gpu-opcional-render_native_gpu)
   - [Rendimiento del motor (V-208)](NATIVE.md#rendimiento-del-motor-v-208)
   - [Apertura épica con la miniatura (RENDER_OPENER)](NATIVE.md#apertura-épica-con-la-miniatura-render_opener)
   - [Columnas 3D en «de X a Y»](NATIVE.md#columnas-3d-en-de-x-a-y)
   - [Mapas fuera del catálogo con OpenStreetMap (MAP_GEOCODE, apagado por defecto)](NATIVE.md#mapas-fuera-del-catálogo-con-openstreetmap-map_geocode-apagado-por-defecto)
8. **[Director de escenas](SCENES.md)**: zonas del lienzo y reglas de cambio.
   - [Zonas del lienzo 1080×1920 (no se pisan)](SCENES.md#zonas-del-lienzo-10801920-no-se-pisan)
   - [Reglas de escena](SCENES.md#reglas-de-escena)
   - [Fuera de este contrato](SCENES.md#fuera-de-este-contrato)
9. **[El camarógrafo](CAMERA.md)**: plano, ángulo y movimiento.
   - [Núcleo de la teoría que aplica](CAMERA.md#núcleo-de-la-teoría-que-aplica)
   - [Límites y rendimiento (medido)](CAMERA.md#límites-y-rendimiento-medido)
   - [Y el 3D de HyperFrames](CAMERA.md#y-el-3d-de-hyperframes)
   - [Transiciones coordinadas con la cámara](CAMERA.md#transiciones-coordinadas-con-la-cámara)
   - [Cámara de llegada (V-209): coste casi nulo](CAMERA.md#cámara-de-llegada-v-209-coste-casi-nulo)
10. **[Plantillas de vídeo](templates.md)**: escenas, fotos, mapas y gráficos.
   - [Quién compone qué](templates.md#quién-compone-qué)
   - [Dirección de arte (direction)](templates.md#dirección-de-arte-direction)
   - [Las 14 escenas](templates.md#las-14-escenas)
   - [Subtítulos](templates.md#subtítulos)
   - [Iconos (packages/icons)](templates.md#iconos-packagesicons)
   - [Imágenes de archivo sin copyright](templates.md#imágenes-de-archivo-sin-copyright)
   - [Añadir una escena, un layout o un formato](templates.md#añadir-una-escena-un-layout-o-un-formato)
11. **[Clips de vídeo](CLIPS.md)**: Pixabay, NASA, biblioteca y Telegram.
   - [Dónde va el vídeo](CLIPS.md#dónde-va-el-vídeo)
   - [De dónde sale el clip (orden de preferencia, apps/workers/src/main.ts → fetchClip)](CLIPS.md#de-dónde-sale-el-clip-orden-de-preferencia-appsworkerssrcmaints--fetchclip)
   - [Clips anclados a un concepto (tabla de conceptos)](CLIPS.md#clips-anclados-a-un-concepto-tabla-de-conceptos)
   - [Variables de entorno](CLIPS.md#variables-de-entorno)
   - [Reglas que no se discuten](CLIPS.md#reglas-que-no-se-discuten)
   - [Qué falta probar (NOT_RUN)](CLIPS.md#qué-falta-probar-not_run)
   - [Cómo probar Pixabay (con la clave en el entorno)](CLIPS.md#cómo-probar-pixabay-con-la-clave-en-el-entorno)
12. **[Catálogo de iconos](../packages/icons/README.md)**: 740 iconos y licencias.

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte IV. Datos y contenido

_Los números los pone una API, nunca un modelo._

13. **[APIs de confianza](APIS.md)**: qué se contrasta por categoría.
   - [Cómo encajaría en el flujo](APIS.md#cómo-encajaría-en-el-flujo)
   - [Reglas y límites](APIS.md#reglas-y-límites)
   - [Siguientes categorías (orden propuesto)](APIS.md#siguientes-categorías-orden-propuesto)
14. **[Bolsa, divisas y cripto](MARKET.md)**: gráficos con series reales y portadas.
15. **[Conceptos de bolsa](BOLSA_CONCEPTS.md)**: 39 conceptos para vídeos tutoriales.
   - [1. Mapa del manual → qué tenemos](BOLSA_CONCEPTS.md#1-mapa-del-manual--qué-tenemos)
   - [2. Qué decisiones de diseño se desprenden del manual](BOLSA_CONCEPTS.md#2-qué-decisiones-de-diseño-se-desprenden-del-manual)
   - [3. Cómo se elegirían los conceptos (propuesta)](BOLSA_CONCEPTS.md#3-cómo-se-elegirían-los-conceptos-propuesta)
   - [4. Siguientes pasos por retorno (esfuerzo ≈ días de trabajo, 1 = pequeño)](BOLSA_CONCEPTS.md#4-siguientes-pasos-por-retorno-esfuerzo--días-de-trabajo-1--pequeño)
   - [5. Riesgos y reglas a mantener](BOLSA_CONCEPTS.md#5-riesgos-y-reglas-a-mantener)
   - [6. Preguntas abiertas (a decidir)](BOLSA_CONCEPTS.md#6-preguntas-abiertas-a-decidir)
16. **[Retención real](METRICS.md)**: curva de audiencia × línea de tiempo.
   - [Qué se mide y de dónde sale](METRICS.md#qué-se-mide-y-de-dónde-sale)
   - [Cómo funciona](METRICS.md#cómo-funciona)
   - [Límites](METRICS.md#límites)
   - [Viralidad con criterio («Zero to One» aplicado): nicho, gancho contrario, ley de potencia y canal único](VIRALIDAD.md)

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte V. Inteligencia artificial local

17. **[Modelos locales](MODELS.md)**: cómo elegir y comparar modelos de Ollama.
   - [Qwen4-35B-A3B (post de X): qué se puede y qué no se puede afirmar](MODELS.md#qwen4-35b-a3b-post-de-x-qué-se-puede-y-qué-no-se-puede-afirmar)
   - [Comparar modelos con las tareas reales](MODELS.md#comparar-modelos-con-las-tareas-reales)
   - [Ajustes recomendados (cualquier modelo con razonamiento)](MODELS.md#ajustes-recomendados-cualquier-modelo-con-razonamiento)
   - [Qwen4 con llama.cpp (llama-server) — soporte añadido](MODELS.md#qwen4-con-llamacpp-llama-server--soporte-añadido)
   - [Usar LM Studio (en lugar de Ollama o llama-server)](MODELS.md#usar-lm-studio-en-lugar-de-ollama-o-llama-server)
   - [Usar el motor de Strata (Qwen4 ya servido en el puerto 18500) — probado](MODELS.md#usar-el-motor-de-strata-qwen4-ya-servido-en-el-puerto-18500--probado)

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte VI. Redes y publicación

18. **[Plataformas de publicación](PLATFORMS.md)**: Telegram, YouTube, Facebook, Instagram, TikTok, LinkedIn y X.
19. **[Vincular cuentas («Conectar»)](OAUTH.md)**: OAuth por red.
   - [Idea](OAUTH.md#idea)
   - [Lo verificado, por red](OAUTH.md#lo-verificado-por-red)
   - [Qué implica para el diseño](OAUTH.md#qué-implica-para-el-diseño)
   - [Seguridad que habría que cumplir](OAUTH.md#seguridad-que-habría-que-cumplir)
   - [Siguiente paso propuesto](OAUTH.md#siguiente-paso-propuesto)
   - [TikTok: PKCE (error «code_challenge») y la opción Desktop](OAUTH.md#tiktok-pkce-error-code_challenge-y-la-opción-desktop)
   - [TikTok: redirección https mediante la página «relé»](OAUTH.md#tiktok-redirección-https-mediante-la-página-relé)
   - [TikTok: «non_sandbox_target» (progreso confirmado con una prueba real, 5-dic-2026)](OAUTH.md#tiktok-non_sandbox_target-progreso-confirmado-con-una-prueba-real-5-dic-2026)
   - [TikTok: «redirect_uri» con https://127.0.0.1:3100/… (segunda prueba real, 5-dic-2026)](OAUTH.md#tiktok-redirect_uri-con-https1270013100-segunda-prueba-real-5-dic-2026)
   - [TikTok Desktop: Redirect URI http://127.0.0.1:3100/oauth/callback/tiktok aceptada (tercera prueba, 5-dic-2026)](OAUTH.md#tiktok-desktop-redirect-uri-http1270013100oauthcallbacktiktok-aceptada-tercera-prueba-5-dic-2026)
   - [TikTok: error «scope» (cuarta prueba real, 5-dic-2026)](OAUTH.md#tiktok-error-scope-cuarta-prueba-real-5-dic-2026)
   - [TikTok: publicar con una app sin auditar (quinta prueba real, 5-dic-2026)](OAUTH.md#tiktok-publicar-con-una-app-sin-auditar-quinta-prueba-real-5-dic-2026)
20. **[Revisión de la app de TikTok](TIKTOK_REVIEW.md)**: material para el App review.
   - [1. Texto de «Explain how each product and scope works» (máx. 1000 caracteres)](TIKTOK_REVIEW.md#1-texto-de-explain-how-each-product-and-scope-works-máx-1000-caracteres)
   - [2. Vídeo de demostración (mp4/mov, hasta 50 MB)](TIKTOK_REVIEW.md#2-vídeo-de-demostración-mp4mov-hasta-50-mb)
   - [3. Pantalla de publicación de TikTok (lo que verá el revisor)](TIKTOK_REVIEW.md#3-pantalla-de-publicación-de-tiktok-lo-que-verá-el-revisor)
   - [4. Lista de comprobación antes de subir el vídeo](TIKTOK_REVIEW.md#4-lista-de-comprobación-antes-de-subir-el-vídeo)
   - [5. Ejemplo grabado (con datos sensibles pixelados)](TIKTOK_REVIEW.md#5-ejemplo-grabado-con-datos-sensibles-pixelados)

<p align="right"><a href="#contenido">↑ Contenido</a></p>

## Parte VII. Calidad y forma de trabajo

21. **[Registro de verificaciones](VERIFIED.md)**: todo lo ejecutado y observado (check.record).
22. **[Protocolo de trabajo](WORKING_PROTOCOL.md)**: autoridad, evidencia y delegación.
   - [Delegación a subagentes (Opus / Sonnet / Haiku)](WORKING_PROTOCOL.md#delegación-a-subagentes-opus--sonnet--haiku)
   - [Convención de commits](WORKING_PROTOCOL.md#convención-de-commits)
23. **[Convenciones de código](CONVENTIONS.md)**: estructura, nombres, tamaño de funciones, polimorfismo, reutilización, tipos, tests y trinquete de lint.

<p align="right"><a href="#contenido">↑ Contenido</a></p>

---

## Apéndices

- **Páginas legales:** [Privacidad](privacy.html) · [Términos](terms.html) · [OAuth](oauth.html)
- **Demo estática del panel:** [`docs/demo/`](demo/) (datos ficticios)
- **Vídeos y GIF de las demos:** [`docs/media/`](media/)
- **Licencias de terceros:** [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) · [LICENSE](../LICENSE)
