# Modelos locales: cómo elegir y comparar (Qwen4 y otros)

## Qwen4-35B-A3B (post de X): qué se puede y qué no se puede afirmar

**No he podido verificar el modelo ni las cifras del post** (esta sesión no tiene acceso a internet y no consta en mi conocimiento): trátalas como lo que dice quien las publica, en su equipo (RTX 3060 12 GB) y con `llama-server`, no con Ollama. Lo que sí puedo hacer es decirte qué importa para esta aplicación y darte una forma objetiva de comprobarlo en tu equipo.

**Qué parte del post nos sirve y cuál no**
- **262K de contexto: no nos aporta nada.** Nuestras peticiones caben en ~4-6K tokens (informe + contexto de noticias ≤ 14.000 caracteres). Con `OLLAMA_NUM_CTX=12288` sobra, y un contexto enorme solo gasta memoria de caché. Es útil para otras cosas, no para esto.
- **Velocidad de decodificación (~44 tok/s):** nuestro guion son ~200 tokens (≈ 5 s) y el plan de búsqueda ~300 (≈ 7 s). El tiempo lo dominan la carga del modelo, el *prefill* de ~4K tokens (con ~780 tok/s ≈ 5 s) y las rondas de revisión. En tu RTX 5060 Ti de 16 GB, un MoE de ~3B parámetros activos es buena idea por velocidad; mide, no supongas.
- **Lo que de verdad nos importa es la calidad:** que **no invente cifras ni fechas**, que respete el informe, que escriba buen español y que cumpla el JSON del plan. Eso solo se sabe midiendo con nuestras tareas.
- **Modo razonamiento (`--reasoning on` en el post):** para nuestras tareas (JSON corto, guion de ~200 palabras) el razonamiento solo añade latencia, y con nuestros topes de tokens puede dejar la respuesta **vacía** (se gasta pensando). Recomendado: `OLLAMA_THINK=off`.
- **Temperatura 1,0 / top-p 0,95 del post:** es un ajuste para conversación. Para JSON y guiones fieles al informe usamos 0,2-0,3; no lo cambies.
- **Compatibilidad:** la aplicación habla con **Ollama** (`/api/chat`). El `llama-server` del post usa otra API (compatible con OpenAI) que **no está soportada**. Si Ollama ya ofrece el modelo, `ollama pull <nombre>` y `OLLAMA_MODEL=<nombre>`. Si solo funciona con `llama-server`, habría que añadir un adaptador (puedo hacerlo, pero no lo he hecho sin poder probarlo).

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
