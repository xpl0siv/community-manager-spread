# Plataformas de publicación

Estado: **todas implementadas y probadas solo con API simulada** (ver V-050…V-055 en [VERIFIED.md](VERIFIED.md)). Ninguna se ha
probado contra la red real: empieza siempre con cuentas de prueba y publicación privada.

Las cuentas nacen **desactivadas** (salvo Telegram). Flujo: `accounts:add` → `accounts:verify` (solo lectura) → `accounts:enable`.

```powershell
npm run cms -- accounts:add youtube --label canal-pruebas        # pide clientId, clientSecret, refreshToken
npm run cms -- accounts:add facebook --label pagina --pageId 1234 # pide pageAccessToken
npm run cms -- accounts:verify <id>
npm run cms -- accounts:enable <id>
```

| Plataforma | Config (pública) | Secretos (cifrados) | Notas |
|---|---|---|---|
| youtube | — | clientId, clientSecret, refreshToken | Subida reanudable. Por defecto **privado** (decisión de seguridad del proyecto). Según la documentación de YouTube (leída el 4-dic-2026) los vídeos de proyectos sin verificar **no** se fuerzan a privado ni exigen auditoría; la cuota por defecto es de 100 subidas al día. |
| facebook | pageId | pageAccessToken | Vídeo a una Página; token de página, no de usuario. |
| instagram | igUserId | accessToken | Reels. **Exige URL pública**: configura `S3_*` (S3/R2); el vídeo se sube con URL prefirmada y se borra al terminar. |
| tiktok | — | clientKey, clientSecret, refreshToken | Por defecto `SELF_ONLY`. Las apps sin auditar solo pueden publicar en privado. El refresh token rota y se guarda solo. |
| linkedin | authorUrn | accessToken | Perfil (`urn:li:person:…`) u organización. LinkedIn retira versiones de API: ajusta `version` si falla. |
| x | — | clientId, [clientSecret], refreshToken | El refresh token es de un solo uso y se guarda solo. Texto ≤ 280 con la fuente siempre incluida. |

## Errores ambiguos (UNKNOWN)

Si la red corta justo al confirmar, el trabajo queda `UNKNOWN` (nunca se reintenta a ciegas) y guarda una **pista**
(sesión de subida, `publish_id`, contenedor). Resuélvelo:

- `npm run cms -- publications:reconcile <id>` — el worker pregunta a la plataforma y marca PUBLISHED o FAILED si puede asegurarlo.
- `POST /v1/publications/:id/resolve` — decisión manual tras mirar la red social.
