# Community Manager Spread: imagen única para la API y los workers (todo en 1).
# Etapa 1: motor de render nativo (Rust). Etapa 2: Node + FFmpeg + Edge TTS.
FROM rust:1-bookworm AS render
WORKDIR /src
COPY native/cms-render ./native/cms-render
RUN cd native/cms-render && cargo build --release --locked && cp target/release/cms-render /cms-render

FROM node:26-bookworm-slim AS app
ENV NODE_ENV=production CMS_RENDER_BIN=/opt/cms/cms-render RENDER_ENGINE=native PIP_NO_CACHE_DIR=1
# FFmpeg (codificación y mezcla), Python + edge-tts (voz). Sin herramientas de compilación en la imagen final.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates tini \
 && python3 -m venv /opt/tts && /opt/tts/bin/pip install "edge-tts" \
 && apt-get clean && rm -rf /var/lib/apt/lists/*
ENV TTS_COMMAND=/opt/tts/bin/edge-tts
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
COPY infra ./infra
COPY templates ./templates
RUN npm ci --include=dev --ignore-scripts && npm cache clean --force
COPY --from=render /cms-render /opt/cms/cms-render
# usuario sin privilegios; los datos (vídeos, caché) van a un volumen
RUN mkdir -p /data && chown -R node:node /data /app
USER node
ENV DATA_ROOT=/data
VOLUME ["/data"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--import", "tsx", "apps/api/src/main.ts"]
