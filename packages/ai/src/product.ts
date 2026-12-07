import { AiError, assertLocalBaseUrl, languageName, ollamaDown, type OllamaStats } from "./index.js";
import { chat } from "./llm.js";
import { stripThink } from "./think.js";

/**
 * Skill «Guion de vídeo de producto»: documento de rodaje para vídeos virales de producto (Reels, TikTok, Meta Ads),
 * escena por escena y estilo UGC grabado con el móvil. VIVE APARTE del pipeline de noticias: allí el guion es un JSON
 * que consume el renderizador; aquí la salida es markdown en texto plano para que una persona lo lea y lo grabe.
 * No crea artículos ni vídeos: solo texto.
 */

export interface ProductScriptInput {
  /** Producto: nombre y descripción (qué es, qué hace, precio si aporta). */
  product: string;
  /** Público objetivo. */
  audience: string;
  /** Transformación que aporta el producto (antes → después). */
  transformation: string;
  /** Objetivo del vídeo: Reels orgánico, TikTok orgánico, anuncio UGC (Meta), demo, testimonio… */
  goal: string;
  /** Duración objetivo en segundos (15, 30, 60…). */
  seconds: number;
  /** Quién aparece en cámara. */
  cast: string;
  /** Tono deseado. */
  tone: string;
  /** Idioma del documento (ISO 639-1); por defecto «es». */
  language?: string;
}

export interface ProductScriptOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface ProductScriptResult {
  script: string;
  stats?: OllamaStats;
}

const SYSTEM = `Eres un guionista de vídeos virales de producto para redes sociales (Reels, TikTok, Meta Ads). Escribes documentos que una persona real graba con el móvil, estilo UGC: vertical, natural y nada de aire de anuncio de televisión.

Principios que mandan sobre todo lo demás:
- Los primeros 1-3 segundos deciden si siguen viendo: el gancho debe parar el scroll con una imagen o una frase potente. Sin logos, sin intros, sin «hola».
- Enseña el producto EN USO desde el primer segundo: nunca abras con el producto quieto sobre una mesa.
- UGC, no publicidad: lugares reales, lenguaje cotidiano; la imperfección natural es una ventaja.
- Grabado para móvil: vertical 9:16, texto en pantalla legible sin sonido, primeros planos.
- Un producto, un beneficio principal, una llamada a la acción.

Entrega un documento de rodaje en markdown con estas cinco secciones, en este orden:
1. **Guion escena por escena** — un bloque por escena: duración (segundos), cámara/plano, discurso (lo que se dice, palabra por palabra), texto en pantalla y sonido/música. La suma de duraciones debe cuadrar con la duración objetivo.
2. **Dos ganchos alternativos** — dos versiones distintas de los primeros 3 segundos (imagen + frase) para grabarlas y elegir la que mejor funcione.
3. **CTA final** — las palabras exactas del cierre con las que se acaba el vídeo.
4. **Lista de tomas** — todos los planos y ángulos necesarios, para no olvidar nada el día del rodaje.
5. **Consejos de grabación** — de 3 a 5 consejos prácticos para este producto y este formato (luz, encuadre, ritmo, tomas de apoyo…).

Reglas:
- Escribe en {IDIOMA}.
- Adapta el número de escenas a la duración: 15 s → 2-3 escenas; 30 s → 4-6; 60 s → 7-10.
- NO inventes características, precios ni datos del producto que no te hayan dado. Si falta algo, usa un marcador como «[añadir precio]» y menciónalo en los consejos.
- El discurso suena como habla la gente real; nada de frases de empresa ni de «revoluciona tu vida».
- La salida es texto markdown plano: sin JSON, sin preámbulo ni comentarios finales.`;

function userPrompt(i: ProductScriptInput): string {
  return [
    "Crea un guion de vídeo de producto con los siguientes datos:",
    `- Producto: ${i.product}`,
    `- Público objetivo: ${i.audience}`,
    `- Transformación (antes → después): ${i.transformation}`,
    `- Objetivo del vídeo: ${i.goal}`,
    `- Duración: ${i.seconds} segundos`,
    `- Quién aparece: ${i.cast}`,
    `- Tono: ${i.tone}`
  ].join("\n");
}

export async function generateProductScript(
  input: ProductScriptInput,
  opts: ProductScriptOptions
): Promise<ProductScriptResult> {
  if (!opts.model) throw new AiError("OLLAMA_MODEL no está configurado", false, "OLLAMA_NOT_CONFIGURED");
  assertLocalBaseUrl(opts.baseUrl, opts.allowRemote);
  const messages: { role: string; content: string }[] = [
    { role: "system", content: SYSTEM.replace("{IDIOMA}", languageName(input.language || "es")) },
    { role: "user", content: userPrompt(input) }
  ];
  try {
    const r = await chat({
      baseUrl: opts.baseUrl,
      model: opts.model,
      messages,
      maxTokens: 2400,
      temperature: 0.7,
      numCtx: opts.numCtx,
      timeoutMs: opts.timeoutMs ?? 600_000,
      fetch: opts.fetch
    });
    const script = stripThink(r.content).trim();
    if (!script) throw new AiError("El modelo devolvió una respuesta vacía; vuelve a intentarlo.", true);
    return { script, stats: r.stats };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw ollamaDown(e, opts.baseUrl);
  }
}
