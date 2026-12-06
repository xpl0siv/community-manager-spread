/**
 * Modelos con RAZONAMIENTO (p. ej. la familia Qwen3/Qwen4 con «thinking»): gastan tokens pensando antes de contestar. Para nuestras tareas (JSON
 * corto, guiones de ~200 palabras, planes de búsqueda) eso es latencia sin beneficio y, con topes de tokens pequeños, puede dejar la respuesta vacía.
 * `OLLAMA_THINK=off` envía `think:false` a Ollama; `on` lo activa; `auto` (por defecto) no toca nada. Además, cualquier bloque <think>…</think>
 * que llegue dentro del texto se quita siempre.
 */
export function thinkField(env: Record<string, string | undefined> = process.env): { think?: boolean } {
  const v = (env.OLLAMA_THINK ?? "auto").trim().toLowerCase();
  if (v === "off" || v === "false" || v === "0") return { think: false };
  if (v === "on" || v === "true" || v === "1") return { think: true };
  return {};
}

/** Quita el razonamiento embebido: bloques <think>…</think> o un `</think>` suelto (entonces vale lo que va después). */
export function stripThink(s: string): string {
  let out = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const k = out.toLowerCase().lastIndexOf("</think>");
  if (k >= 0) out = out.slice(k + "</think>".length);
  return out.replace(/^\s*<think>[\s\S]*$/i, "").trim();
}
