# Avisos de terceros

El código de este repositorio es MIT (ver `LICENSE`). Incluye o usa lo siguiente, con sus propias licencias:

| Componente | Uso | Licencia |
|---|---|---|
| **Noto Emoji** (Google) | Ilustraciones de las escenas, en `packages/icons/assets/` (217 SVG) | Apache-2.0 — texto en `packages/icons/LICENSE-NOTO-EMOJI.txt` |
| **HyperFrames** (HeyGen) | Renderizado de los vídeos (dependencia npm, versión fijada) | Apache-2.0 |
| **GSAP** (GreenSock) | Animaciones. Es una dependencia npm que se copia a cada proyecto de render temporal; **no** se redistribuye en este repositorio | Licencia «Standard no charge» de GreenSock (https://gsap.com/standard-license) — **no es MIT**. Léela antes de usar el proyecto comercialmente o de redistribuirlo |
| **Edge TTS** | Locución (se instala aparte con `pip`; no se redistribuye aquí) | LGPL-3.0-only y MIT; usa el servicio online de Microsoft |
| **Openverse** | Búsqueda de fotos libres (servicio externo) | Cada imagen tiene su propia licencia (por defecto solo CC0 y dominio público); se guarda en `article_visuals` |
| Otras dependencias npm | Fastify, BullMQ, pg, zod, pino… | MIT (ver `package-lock.json`) |

Los vídeos generados contienen ilustraciones de Noto Emoji; Apache-2.0 permite su uso en obras derivadas sin
atribución en pantalla, pero conserva el aviso de licencia al redistribuir el repositorio.
