# Modelos locales: cómo elegir y comparar (Qwen4 y otros)

## Qwen4-35B-A3B (post de X): qué se puede y qué no se puede afirmar

**No he podido verificar el modelo ni las cifras del post** (esta sesión no tiene acceso a internet y no consta en mi conocimiento): trátalas como lo que dice quien las publica, en su equipo (RTX 3060 12 GB) y con `llama-server`, no con Ollama. Lo que sí puedo hacer es decirte qué importa para esta aplicación y darte una forma objetiva de comprobarlo en tu equipo.

**Qué parte del post nos sirve y cuál no**
- **262K de contexto: no nos aporta nada.** Nuestras peticiones caben en ~4-6K tokens (informe + contexto de noticias ≤ 14.000 caracteres). Con `OLLAMA_NUM_CTX=12288` sobra, y un contexto enorme solo gasta memoria de caché. Es útil para otras cosas, no para esto.
- **Velocidad de decodificación (~44 tok/s):** nuestro guion son ~200 tokens (≈ 5 s) y el plan de búsqueda ~300 (≈ 7 s). El tiempo lo dominan la carga del modelo, el *prefill* de ~4K tokens (con ~780 tok/s ≈ 5 s) y las rondas de revisión. En tu RTX 5060 Ti de 16 GB, un MoE de ~3B parámetros activos es buena idea por velocidad; mide, no supongas.
- **Lo que de verdad nos importa es la calidad:** que **no invente cifras ni fechas**, que respete el informe, que escriba buen español y que cumpla el JSON del plan. Eso solo se sabe midiendo con nuestras tareas.
- **Modo razonamiento (`--reasoning on` en el post):** para nuestras tareas (JSON corto, guion de ~200 palabras) el razonamiento solo añade latencia, y con nuestros topes de tokens puede dejar la respuesta **vacía** (se gasta pensando). Recomendado: `OLLAMA_THINK=off`.
- **Temperatura 1,0 / top-p 0,95 del post:** es un ajuste para conversación. Para JSON y guiones fieles al informe usamos 0,2-0,3; no lo cambies.
- **Compatibilidad:** la aplicación habla con **Ollama** (`/api/chat`) y, con `LLM_API=openai`, con **`llama-server`** de llama.cpp (ver la sección de abajo). Si Ollama ya ofrece el modelo, `ollama pull <nombre>` y `OLLAMA_MODEL=<nombre>`.

## Comparar modelos con las tareas reales

```
npm run model:bench                       # con el OLLAMA_MODEL de .env
npm run model:bench -- --model qwen4:35b  # otro modelo (el nombre que le des en Ollama)
```

Ejecuta las tareas reales con el mismo código de producción y las mismas comprobaciones deterministas:
1. **Plan de búsqueda** (3 temas, entre ellos «bolsa españa con elecciones 2026 respecto 2023», que debe pedir las fechas de los dos hechos).
2. **Guion desde un informe verificado** con contexto de canal de 40 s y *cifras señuelo* en el contexto: cuenta las frases con **cifras o fechas inventadas** y cuántas cifras del informe usa.
3. **Revisión de un guion con errores**: le pasa la lista de lo que no cuadra y comprueba que lo corrige y conserva lo correcto.

Salida: ✓/✗ por tarea, ms y tok/s, y el resumen. Lanza el banco con cada modelo y compara: **menos frases inventadas > más tok/s**. Sale con código 1 si alguna tarea falla.

## Ajustes recomendados (cualquier modelo con razonamiento)
- `OLLAMA_THINK=off` si el modelo piensa antes de contestar.
- `OLLAMA_NUM_CTX=12288` (o 16384 si usas informes muy largos); no hace falta más.
- Si Ollama carga el modelo cada vez (lento al empezar): `keep_alive` ya se envía a 30 min.

> Estado: el banco y las salvaguardas están probados con un modelo simulado; **no se ha probado con Qwen4 ni con ningún modelo real**.

## Qwen4 con llama.cpp (`llama-server`) — soporte añadido

Lo que consta (leído en la página del PR; las páginas de Hugging Face estaban bloqueadas y **no pude leerlas**): el soporte de Qwen4 en llama.cpp es el PR #33626, **mergeado el 3 dic 2026** (commit `74e7f44`). Tú indicas que hace falta **llama.cpp b12974 o más nuevo** y los pesos `unsloth/Qwen4-35B-A3B-GGUF` (UD-IQ4_XS); yo no he podido comprobar ni el número de build ni el contenido de esas páginas. Como Ollama lleva su propia versión del motor, que lo soporte depende de ellos: si `ollama pull` no lo ofrece, se usa `llama-server`.

La aplicación ya habla con `llama-server` (API compatible con OpenAI):

```
# .env
LLM_API=openai
OLLAMA_BASE_URL=http://127.0.0.1:8080     # el llama-server
OLLAMA_MODEL=qwen4                         # cualquier nombre; llama-server sirve el modelo con el que se arrancó
OLLAMA_THINK=off                           # recomendado: sin razonamiento para guiones y JSON
OLLAMA_NUM_CTX=12288                       # solo informativo con llama-server: el contexto se fija al arrancar (-c)
```

Arranque de ejemplo, **adaptado de la configuración del post (no verificada)** para esta aplicación: contexto corto (basta con 16K), sin razonamiento por defecto y con la temperatura baja que usamos nosotros (la aplicación la manda en cada petición):

```
llama-server -m Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf -ngl 99 --n-cpu-moe 25 -c 16384 -fa on --jinja -np 1 --cache-type-k q4_0 --cache-type-v q4_0 -b 2048 -ub 1024 --port 8080
```
Ajusta `--n-cpu-moe` a tu VRAM (tu RTX 5060 Ti tiene 16 GB, más que la 3060 del post). Las opciones de la tabla de n-gramas desde SSD (`--lazy-mode`, `-ot per_layer_token_embd=CPU`, `--cache-ram`) y del proyector de visión (`--mmproj … --no-mmproj-offload`) son del post: no hacen falta para texto y no las he validado. No uses 262K de contexto: no aporta nada aquí.

Qué cambia en la aplicación con `LLM_API=openai`: las tareas (plan, guion, revisión, análisis) usan `POST /v1/chat/completions` con `response_format: json_object` cuando piden JSON, `max_tokens` y la temperatura; `OLLAMA_THINK=off` envía `chat_template_kwargs: {enable_thinking:false}` (nombre típico de la plantilla de Qwen; **si Qwen4 usa otro, el razonamiento no se desactivaría y habría que ver su plantilla**); el estado del panel y `doctor` consultan `/v1/models`; no hay precarga (llama-server ya cargó el modelo). Un 503 mientras carga se trata como reintentable.

Para comparar con tu modelo actual: `LLM_API=openai npm run model:bench` (contra el llama-server) y `npm run model:bench` con Ollama; mismas tareas, mismas comprobaciones.

> Estado: el dialecto llama-server está probado con respuestas simuladas; **no se ha probado contra un llama-server real ni con Qwen4**.

## Usar LM Studio (en lugar de Ollama o llama-server)

LM Studio expone una API compatible con OpenAI, así que se usa con el mismo dialecto:

1. En LM Studio: pestaña **Developer** → carga el modelo → **Start Server** (puerto 1234 por defecto).
2. `.env` (aplicación fuera de Docker):
   ```
   LLM_API=openai
   OLLAMA_BASE_URL=http://127.0.0.1:1234
   OLLAMA_MODEL=<identificador que muestra LM Studio para el modelo cargado>
   OLLAMA_THINK=off
   ```
   En Docker (`docker.env`): `OLLAMA_BASE_URL=http://host.docker.internal:1234` y activa en LM Studio «Serve on Local Network» (si solo escucha en 127.0.0.1, el contenedor no llega). Tras cambiar `.env`/`docker.env`: reinicia (`docker compose … up -d`).
3. Comprueba en el panel (estado del modelo) o con `npm run cms -- doctor`, y después `LLM_API=openai npm run model:bench`.

**Qué parte de tu configuración de `llama-server` se puede aplicar en LM Studio** (nombres de los ajustes de la ventana de carga del modelo según mi conocimiento; pueden variar por versión y **no los he podido comprobar aquí**):

| Parámetro de `llama-server` | En LM Studio |
|---|---|
| `-c 262144` | «Context Length». Para esta aplicación basta 16384–32768 (los prompts son cortos); 262144 solo gasta memoria. |
| `-ngl 99` | «GPU Offload» al máximo de capas. |
| `--n-cpu-moe 25` | «Number of layers for which to force MoE weights onto CPU» (en modelos MoE) = 25. Es el ajuste que de verdad permite correr un 35B-A3B en 12 GB. |
| `-fa on` | «Flash Attention» activado. |
| `--cache-type-k/v q4_0` | «K Cache Quantization» / «V Cache Quantization» (experimental; hay que activar antes Flash Attention). |
| `--load-mode mmap` | «Try mmap()» activado. |
| `--jinja` | LM Studio usa la plantilla del propio modelo. |
| `-np 1`, `-b`, `-ub` | No se exponen o no de forma equivalente; se pueden dejar por defecto. |
| `--temp 1.0 --top-p 0.95 --top-k 20 --min-p 0` | Pestaña «Inference» (o «My Models» → preset del modelo). La aplicación envía su propia temperatura por tarea. |
| `-ot …`, `--cache-ram`, `--lazy-mode`, `--no-mmproj-offload`, `--mmproj` | **No existen en LM Studio.** (`--lazy-mode` y `--load-mode` tampoco los reconozco como opciones de llama.cpp: verifica con `llama-server --help` antes de depender de ellos.) |
| `--reasoning on` | El razonamiento se controla en el modelo/plantilla; para esta aplicación se recomienda **apagado** (`OLLAMA_THINK=off`): con razonamiento las respuestas tardan mucho y los guiones no ganan fidelidad. |

Si necesitas los parámetros exactos (`-ot`, `--cache-ram`), usa `llama-server` directamente, no LM Studio.

> Estado: NO probado contra LM Studio real. Lo que sí está probado (simulado) es el dialecto `openai`. LM Studio puede ignorar `chat_template_kwargs.enable_thinking`; si el modelo razona de todas formas, la aplicación descarta los bloques `<think>` (y LM Studio puede enviar el razonamiento aparte en `reasoning_content`, que no se usa), pero tardará más.

## Usar el motor de Strata (Qwen4 ya servido en el puerto 18500) — probado

Strata sirve su propio modelo (`qwen4-35b-a3b-ud-iq4_xs`) con una API compatible con OpenAI en `http://127.0.0.1:18500`, **con autenticación**: cada petición `/v1/*` necesita la API key de la instancia (`Authorization: Bearer <clave>` o `x-api-key`). La clave y el puerto están en `~/.strata/data/native-instances/<id-de-la-instancia>.json` (campos `api_key` y `port`; el modelo se ve en `/v1/models` como `qwen4-35b-a3b-ud-iq4_xs`).

```
# .env (configuración actual, verificada)
LLM_API=openai
OLLAMA_BASE_URL=http://127.0.0.1:18500
OLLAMA_MODEL=qwen4-35b-a3b-ud-iq4_xs
LLM_API_KEY=<api_key de ~/.strata/data/native-instances/<id>.json>
OLLAMA_THINK=off          # verificado: Strata respeta chat_template_kwargs.enable_thinking (reasoning_tokens: 0)
OLLAMA_NUM_CTX=12288      # solo informativo: el contexto lo fija el motor (131072)
```

Ventajas frente a arrancar `llama-server` a mano: el modelo **ya está cargado** (sin espera de ~16 min), trae decodificación especulativa MTP y KV int8, y acepta imágenes. **No lances un segundo servidor del mismo modelo a la vez**: compiten por los mismos 16 GB de VRAM.

Comprobación rápida sin arrancar toda la app: `npx tsx tools/qwen4-check.mts` (lee `.env`, hace una petición de texto y otra JSON y valida el resultado). El estado del panel y `doctor` consultan `/v1/models` con la clave.

> Estado: probado contra el servidor real de Strata (texto, JSON estructurado y `enable_thinking:false`), y `doctor` confirma «llama-server en http://127.0.0.1:18500 · qwen4-35b-a3b-ud-iq4_xs». Pendiente de medir con `npm run model:bench` (necesita PostgreSQL y Redis levantados).
