# Gráficos de bolsa con datos reales y portadas (miniaturas)

## Gráficos animados de bolsa/cripto

El vídeo incluye una escena de **gráfico animado** (línea que se dibuja, precio que cuenta del primer al último valor, variación del periodo,
máximo/mínimo y la **fuente** con la fecha de cierre) cuando la noticia trata de un instrumento del **catálogo cerrado**
([`packages/market/src/catalog.ts`](../packages/market/src/catalog.ts)).

**Cómo se infiere (sin IA, sin inventar):**

1. Se busca en el título y el guion el instrumento por alias literal (palabra completa, sin tildes). Gana el más mencionado (el título pesa ×3);
   hace falta una mención en el título o dos en el texto. «meta» (objetivo) no se confunde con Meta Platforms.
2. El periodo sale del texto: *semana* → 10 días, *trimestre* → 65, *año* → 250; por defecto, 30 días.
3. Se descarga la serie real y se valida (≥ 8 puntos, valores positivos, fechas crecientes). Si algo falla, **el vídeo sale igual sin gráfico**.

**Los números del gráfico no los escribe ningún modelo**: vienen del proveedor y se rotulan con su nombre y la fecha. Es la única excepción
a «todo texto del vídeo figura en la fuente»: la fuente aquí es la serie de mercado, citada en pantalla. Los instrumentos que son un ETF
(S&P 500 → SPY, oro → GLD, petróleo → USO) se rotulan como tal para no presentar el ETF como el índice.

| Instrumentos | Proveedor | Clave |
|---|---|---|
| Cripto (BTC, ETH, SOL, XRP, BNB, DOGE, ADA) | Binance (datos públicos) | ninguna |
| Acciones (NVDA, AAPL, MSFT, AMZN, GOOGL, META, TSLA, NFLX, AMD, INTC, PLTR, COIN, ORCL), ETF (SPY, QQQ, GLD, USO) y EUR/USD | Twelve Data | `TWELVEDATA_API_KEY` (gratuita en twelvedata.com) |

Ajustes: `MARKET_DATA=true|false` (por defecto, sí) y `TWELVEDATA_API_KEY`. Las series se guardan en caché una hora y media en `DATA_ROOT/market`.
Solo con el motor de render nativo. Los datos son informativos, pueden tener retraso y **no son asesoramiento financiero**: revisa el vídeo antes de publicar.

Stooq se descartó: bloquea las peticiones automáticas con una comprobación de JavaScript.

## Portadas (miniaturas) con el título

En `/admin → Vídeos → (un vídeo)`, tarjeta **Portada (miniatura)**: escribe el título que quieres sobre la imagen (por defecto, el del vídeo),
elige formato (horizontal 16:9 para YouTube o vertical 9:16) y fondo (una foto del vídeo o solo color) y pulsa **Generar portadas**.
Salen hasta cuatro estilos — *Impacto*, *Dividida*, *Neón* y *Bolsa* (solo si hay datos de mercado: línea real, precio y variación) —;
pulsa el que quieras para **elegirlo**. Se compone con el mismo motor nativo que el vídeo (sin HTML) y se guarda como JPEG de menos de 2 MB.

La elegida se sube como miniatura a **YouTube** justo después de publicar. Es opcional y **nunca hace fallar una publicación ya hecha**; si YouTube la
rechaza (las miniaturas personalizadas exigen un canal verificado) queda un aviso en el registro. Las demás redes no permiten subir una imagen
por API en nuestro adaptador y usan un fotograma del vídeo.
