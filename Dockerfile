# Community Manager Spread: imagen única para la API y los workers (todo en 1).
# Etapa 1: motor de render nativo (Rust). Etapa 2: Node + FFmpeg + Edge TTS.
FROM rust:1-bookworm AS render
WORKDIR /src
COPY native/cms-render ./native/cms-render
RUN cd native/cms-render && cargo build --release --locked && cp target/release/cms-render /cms-render

FROM node:26-bookworm-slim AS app
ENV NODE_ENV=production CMS_RENDER_BIN=/opt/cms/cms-render RENDER_ENGINE=native PIP_NO_CACHE_DIR=1
# FFmpeg (codificación y mezcla), Python + edge-tts (voz). Sin herramientas de compilación en la imagen final.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates tini libvulkan1 \
 && python3 -m venv /opt/tts && /opt/tts/bin/pip install "edge-tts" \
 && apt-get clean && rm -rf /var/lib/apt/lists/*
ENV TTS_COMMAND=/opt/tts/bin/edge-tts
# GPU NVIDIA (opcional, con docker-compose.gpu.yml): el runtime de NVIDIA monta los controladores si se piden estas capacidades
ENV NVIDIA_DRIVER_CAPABILITIES=compute,utility,video,graphics
WORKDIR /app
# Manifiestos primero: así `npm ci` queda en su propia capa y solo se repite si cambian
# las dependencias, no con cada cambio de código fuente (antes, cualquier archivo de
# apps/ o packages/ invalidaba la instalación y re-descargaba ~400 MB de npm).
COPY package.json package-lock.json tsconfig.json ./
COPY apps/api/package.json apps/api/
COPY apps/cli/package.json apps/cli/
COPY apps/workers/package.json apps/workers/
COPY packages/ai/package.json packages/ai/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/culture/package.json packages/culture/
COPY packages/database/package.json packages/database/
COPY packages/domain/package.json packages/domain/
COPY packages/dossier/package.json packages/dossier/
COPY packages/facts/package.json packages/facts/
COPY packages/icons/package.json packages/icons/
COPY packages/indicators/package.json packages/indicators/
COPY packages/local/package.json packages/local/
COPY packages/market/package.json packages/market/
COPY packages/media-search/package.json packages/media-search/
COPY packages/netwatch/package.json packages/netwatch/
COPY packages/politics/package.json packages/politics/
COPY packages/quakes/package.json packages/quakes/
COPY packages/queue/package.json packages/queue/
COPY packages/renderer/package.json packages/renderer/
COPY packages/secrets/package.json packages/secrets/
COPY packages/sports/package.json packages/sports/
COPY packages/storage/package.json packages/storage/
COPY packages/tech/package.json packages/tech/
COPY packages/tts/package.json packages/tts/
COPY packages/publishers/core/package.json packages/publishers/core/
COPY packages/publishers/facebook/package.json packages/publishers/facebook/
COPY packages/publishers/instagram/package.json packages/publishers/instagram/
COPY packages/publishers/linkedin/package.json packages/publishers/linkedin/
COPY packages/publishers/registry/package.json packages/publishers/registry/
COPY packages/publishers/telegram/package.json packages/publishers/telegram/
COPY packages/publishers/tiktok/package.json packages/publishers/tiktok/
COPY packages/publishers/x/package.json packages/publishers/x/
COPY packages/publishers/youtube/package.json packages/publishers/youtube/
RUN npm ci --include=dev --ignore-scripts && npm cache clean --force
# Ahora sí el código fuente: cambiarlo no re-ejecuta npm ci.
COPY apps ./apps
COPY packages ./packages
COPY infra ./infra
COPY templates ./templates
# Opcional «parallax» (fotos con profundidad en CPU): PARALLAX=true en docker.env y `docker compose ... up -d --build`. Instala onnxruntime-node
# (solo el binario de la arquitectura de la imagen) y descarga el modelo Depth Anything V2 Small (Apache-2.0, 19 MB) comprobando su SHA-256.
# Apagado por defecto: sin él la imagen no crece (≈ +320 MB) y las fotos van planas.
ARG PARALLAX=false
RUN if [ "$PARALLAX" = "true" ]; then \
      set -e; \
      npm install --include=dev --no-save --no-audit --no-fund --ignore-scripts onnxruntime-node@1.31.1; \
      case "$(uname -m)" in x86_64) keep=x64 ;; aarch64) keep=arm64 ;; *) keep=none ;; esac; \
      rm -rf node_modules/onnxruntime-node/bin/napi-v6/darwin node_modules/onnxruntime-node/bin/napi-v6/win32; \
      for d in node_modules/onnxruntime-node/bin/napi-v6/linux/*; do [ "$(basename "$d")" = "$keep" ] || rm -rf "$d"; done; \
      mkdir -p /opt/cms/models /tmp/par; cd /tmp/par; \
      npm pack img-auto-parallax@0.3.2 --silent; \
      tar -xzf img-auto-parallax-0.3.2.tgz package/models/depth-anything-v2-small-q4f16.onnx; \
      echo "eca72971aea64216d767c70c534160de53b5435b588d362bac6dbd5a73f9bf1e  package/models/depth-anything-v2-small-q4f16.onnx" | sha256sum -c -; \
      mv package/models/depth-anything-v2-small-q4f16.onnx /opt/cms/models/; \
      cd /app; rm -rf /tmp/par /root/.npm; \
    fi
# Opcional «HyperFrames»: motor de render por Chrome headless (composiciones HTML). HYPERFRAMES=true en docker.env y `up -d --build`.
# Instala las librerías de Chrome y descarga SU chrome-headless-shell fijado por la CLI (`hyperframes browser ensure`), a una ruta de solo lectura.
# Sin esto el motor nativo funciona igual y la imagen no crece. Medido: 20 s de vídeo en 32 s con 4 procesos (draft, 24 fps).
ARG HYPERFRAMES=false
ENV HYPERFRAMES_HOME=/opt/hf-home
RUN if [ "$HYPERFRAMES" = "true" ]; then \
      set -e; \
      apt-get update; \
      apt-get install -y --no-install-recommends fonts-liberation fonts-noto-color-emoji libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libxshmfence1 unzip; \
      apt-get clean; rm -rf /var/lib/apt/lists/*; \
      mkdir -p /opt/hf-home; \
      HOME=/opt/hf-home node node_modules/hyperframes/dist/cli.js browser ensure; \
      HOME=/opt/hf-home node node_modules/hyperframes/dist/cli.js browser path > /opt/hf-home/chrome-path; \
      chmod -R a+rX /opt/hf-home; \
    fi
ENV PARALLAX_MODEL=/opt/cms/models/depth-anything-v2-small-q4f16.onnx
COPY --from=render /cms-render /opt/cms/cms-render
# usuario sin privilegios; los datos (vídeos, caché) van a un volumen
RUN mkdir -p /data && chown -R node:node /data /app
USER node
ENV DATA_ROOT=/data
VOLUME ["/data"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--import", "tsx", "apps/api/src/main.ts"]
