# community-manager-spread

Sigue el protocolo de trabajo de [docs/WORKING_PROTOCOL.md](docs/WORKING_PROTOCOL.md)
en todas las tareas: resolver autoridad antes de actuar, probar con evidencia
(`check.record`) y devolver el resultado con `return to_thread`.

Delegación: usa subagentes según la tabla del protocolo
(Haiku = búsquedas/tareas simples, Sonnet = implementación, Opus = diseño,
seguridad y revisión), siempre dentro de la autoridad aprobada.

Rama de desarrollo: `claude/public-repo-security-30f7kw`. No crear PRs sin petición explícita.

## Hechos verificados (leer antes de investigar de nuevo)

[docs/VERIFIED.md](docs/VERIFIED.md) es la memoria del proyecto según el protocolo: registros `check.record` de lo que
se **ejecutó y observó** (CLI de HyperFrames, Edge TTS, red del sandbox, Windows, licencias…) y de lo que está
`NOT_RUN`. Consúltalo primero, añade una entrada al verificar algo nuevo y reevalúa las afectadas si cambia una
versión fijada (`tests/verified.test.ts` lo exige para HyperFrames).

Clips de vídeo en escenas (Pixabay/NASA/biblioteca/Telegram): ya implementado, lee [docs/CLIPS.md](docs/CLIPS.md) antes de tocarlo.

Reglas que ya se decidieron (no reabrir sin motivo):

- La IA **no escribe HTML/JS** que se ejecute en el render: produce un plan JSON validado que compila nuestro código.
- Todo texto mostrado en el vídeo debe figurar **literalmente** en la fuente; nunca se retrata a personas reales.
- Los commits siguen Conventional Commits; los scripts `.ps1` deben funcionar en Windows PowerShell 5.1 (UTF-8 con BOM).
- Sandbox: Openverse y Wikimedia están bloqueados; usa `curl` desde el contenedor para webs permitidas (el agente
  `web-fetch` tiene otra red). Playwright solo con `require` (CJS).
