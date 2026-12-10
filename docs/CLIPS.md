# Clips de vídeo en las escenas (léelo antes de tocar nada)

**Ya está implementado y en `main`** (V-267 y V-268 en `docs/VERIFIED.md`). No hay que volver a diseñarlo: solo probarlo con claves reales y mejorarlo.

## Dónde va el vídeo
- Es **una escena `hero`** (la de solo icono): el clip sustituye al icono, en un marco redondeado cuadrado. Se elige la `hero` más larga (≥ 3,5 s) que no sea la primera ni la última. No es un fondo ni una escena nueva.
- Código: `native.ts` (`case "hero"` dibuja el clip; la asignación está justo antes de `planCamera`), `PlannedScene.clip` (`scenes.ts`), `BuildProjectInput.clip` (`project.ts`).
- El render (`native/cms-render`, nodo `gif` en `draw.rs`) reproduce **MP4/WebM/MOV** (ffmpeg → RGBA, ≤ 8 s, 15 fps, sin audio, en bucle) además de GIF.

## De dónde sale el clip (orden de preferencia, `apps/workers/src/main.ts` → `fetchClip`)
1. **Biblioteca de clips autorizados** (`packages/media-search/src/cliplib.ts`, `<DATA_ROOT>/clip-library`): vídeos subidos con **origen y licencia obligatorios** por `POST /v1/admin/clips` (cuerpo binario + `?origin=&license=&category=`) o enviados al bot de Telegram con la leyenda `origen | licencia | categoría`.
2. **Stock** (`packages/media-search/src/clips.ts`): Pixabay Vídeos (necesita `PIXABAY_API_KEY`) y NASA (sin clave, solo ciencia/espacio/tecnología). Las palabras de búsqueda salen de un **catálogo cerrado por categoría**, nunca del texto de la noticia.
3. Si no hay ninguno o algo falla: el icono de siempre.

## Variables de entorno
`CLIPS_ENABLED=true`, `PIXABAY_ENABLED=true`, `PIXABAY_API_KEY=…` (desactivado por defecto; la clave nunca va al repo ni al chat).

## Reglas que no se discuten
- **No se descargan clips de redes sociales ni de cuentas ajenas.** Solo biblioteca con licencia declarada, stock con licencia libre o fuentes públicas.
- Pixabay/NASA son material **genérico**, no la jugada ni la noticia real: el pie dice «Vídeo ilustrativo: …».
- La IA no escribe HTML/JS; el texto en pantalla debe figurar literalmente en la fuente.

## Qué falta probar (NOT_RUN)
Pixabay Vídeos en vivo con clave, subida real desde Telegram con n8n en marcha, botón de subida en el panel, audio de los clips.

## Cómo probar Pixabay (con la clave en el entorno)
```
node --import tsx -e "import('./packages/media-search/src/index.js').then(async m=>console.log(await m.fetchClip({category:'sports',seed:'demo',dir:'/tmp/clipdemo',pixabayKey:process.env.PIXABAY_API_KEY})))"
```
Ejecútalo desde la raíz del repo (tsx falla desde otros directorios). Anota el resultado como V-269.
