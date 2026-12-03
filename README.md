# community-manager-spread — Local AI Media Distribution Engine

Plataforma local-first que convierte noticias (RSS u otras fuentes) en vídeos y los distribuye
a redes sociales, con IA local (Ollama), Edge TTS, HyperFrames y FFmpeg. n8n orquesta; Media
Factory gestiona el ciclo de vida de los contenidos.

> Estado: **Fase 1 (Core) en curso**. No hay versión estable; ver criterios en `docs/`.

## Desarrollo

```
npm install
npm run typecheck
npm test
API_KEY=<32+ chars> DATABASE_URL=... REDIS_URL=... DATA_ROOT=... npm run start:api
```

- Infra aislada (solo loopback): `POSTGRES_PASSWORD=... docker compose up -d`. No toca tu n8n.
- Diagnóstico: `.\scripts\doctor.ps1`
- Modo editorial inicial: `review_all`. Sin fallback silencioso a IA en la nube.
- Protocolo de trabajo: [docs/WORKING_PROTOCOL.md](docs/WORKING_PROTOCOL.md)

## Licencia

[PolyForm Noncommercial 1.0.0](LICENSE). Puedes usarlo localmente, modificarlo, evolucionarlo y
hacer forks, siempre que **cites el origen** (conserva `NOTICE`/`Required Notice` y enlaza a
<https://github.com/xpl0siv/community-manager-spread>) y **no lo comercialices**.
Nota: no es una licencia "open source" según la OSI, sino *source-available* no comercial.
