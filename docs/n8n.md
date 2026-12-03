# Integración con n8n

n8n **no se modifica ni se reinstala**: solo envía noticias a Media Factory.

1. Importa `n8n/workflows/rss-to-media-factory.json` en tu n8n existente (Workflows → Import from file).
2. Cambia la URL del nodo *Leer RSS*.
3. En el nodo *Enviar a Media Factory* crea una credencial **Header Auth** con nombre `x-api-key` y como valor la `API_KEY` de tu `.env` (la clave nunca va en el JSON del workflow).
4. Desde Docker, Media Factory se alcanza en `http://host.docker.internal:3100`. Como la API escucha por defecto en `127.0.0.1`, cámbialo a `API_HOST=0.0.0.0` **solo** si n8n corre en Docker y limita el puerto 3100 con el firewall de Windows a la red de Docker. No lo abras a otras redes.

> Estado: plantilla **no probada** contra una instancia real de n8n (sí está probado el endpoint `POST /v1/articles` al que llama). El vídeo nunca pasa por n8n: solo viajan metadatos.
