import type { Config } from "@cms/config";

/**
 * Resumen compacto de TODO lo que se activa por `.env` y en qué estado está. Nunca devuelve valores secretos (solo «clave configurada»).
 * Estados: on (activo y listo) · off (apagado a propósito) · warn (activo pero falta algo) · bad (no disponible).
 */
export type FeatureState = "on" | "off" | "warn" | "bad";
export interface Feature {
  group: string;
  name: string;
  state: FeatureState;
  detail: string;
}
export interface Probes {
  ollama?: boolean;
  n8n?: boolean;
  ffmpeg?: boolean;
  tts?: boolean;
  nativeBinary?: boolean;
}

export function features(c: Config, p: Probes = {}): Feature[] {
  const f: Feature[] = [];
  const add = (group: string, name: string, state: FeatureState, detail: string) =>
    f.push({ group, name, state, detail });
  const probe = (v: boolean | undefined, ok: string, no: string): [FeatureState, string] =>
    v === undefined ? ["on", ok] : v ? ["on", ok] : ["bad", no];

  // IA y texto
  const [os, od] = probe(p.ollama, `${c.OLLAMA_BASE_URL.replace(/^https?:\/\//, "")}`, "Ollama no responde");
  add(
    "IA",
    "Ollama",
    !c.OLLAMA_MODEL ? "warn" : os,
    c.OLLAMA_MODEL ? `${c.OLLAMA_MODEL} · ${od}` : "falta OLLAMA_MODEL"
  );
  add(
    "IA",
    "Modo de IA",
    "on",
    `${c.AI_MODE}${c.AI_MODE === "fast" ? " (solo guion)" : " (guion + escenas)"}${c.ALLOW_REMOTE_OLLAMA ? " · remoto permitido" : ""}`
  );
  add("IA", "Idioma", "on", `${c.CONTENT_LANGUAGE} (traduce si la fuente es otra)`);
  add("IA", "Aprobación", "on", c.EDITORIAL_MODE);
  // voz y render
  const [ts, td] = probe(p.tts, c.TTS_COMMAND, `${c.TTS_COMMAND} no encontrado`);
  add("Voz", "Edge TTS", ts, `${td}${c.TTS_VOICE ? ` · ${c.TTS_VOICE}` : ""} · palabras ${c.TTS_WORDS ? "sí" : "no"}`);
  const native = p.nativeBinary;
  const engine =
    c.RENDER_ENGINE === "hyperframes"
      ? ["on", "HyperFrames"]
      : native === false
        ? c.RENDER_ENGINE === "native"
          ? ["bad", "falta cms-render"]
          : ["warn", "auto → HyperFrames (sin cms-render)"]
        : ["on", `nativo (Rust)${c.RENDER_ENGINE === "auto" ? " · auto" : ""}`];
  add(
    "Render",
    "Motor",
    engine[0] as FeatureState,
    `${engine[1]} · ${c.RENDER_NATIVE_ENCODER} · ${c.RENDER_FPS} fps · ${c.RENDER_QUALITY}`
  );
  const [fs, fd] = probe(p.ffmpeg, c.FFMPEG_PATH, `${c.FFMPEG_PATH} no encontrado`);
  add("Render", "FFmpeg", fs, fd);
  const viral = [
    ["gancho", c.VIRAL_HOOK],
    ["zoom", c.VIRAL_PUNCH],
    ["sonido", c.VIRAL_SFX],
    ["cierre", c.VIRAL_CTA]
  ] as const;
  add(
    "Render",
    "Retención",
    viral.some(([, v]) => v) ? "on" : "off",
    viral.map(([n, v]) => `${n} ${v ? "✔" : "·"}`).join("  ")
  );
  // imágenes y GIF
  add(
    "Visual",
    "Fotos libres",
    c.IMAGES_ENABLED ? "on" : "off",
    c.IMAGES_ENABLED ? `Openverse (${c.IMAGE_LICENSES.join(", ")})` : "apagado"
  );
  add(
    "Visual",
    "Pixabay",
    !c.PIXABAY_ENABLED ? "off" : c.PIXABAY_API_KEY ? "on" : "warn",
    !c.PIXABAY_ENABLED
      ? "PIXABAY_ENABLED=false"
      : c.PIXABAY_API_KEY
        ? "clave configurada · 100/min"
        : "activo pero falta PIXABAY_API_KEY"
  );
  add(
    "Visual",
    "GIPHY",
    !c.GIPHY_ENABLED ? "off" : c.GIPHY_API_KEY ? "on" : "warn",
    !c.GIPHY_ENABLED
      ? "GIPHY_ENABLED=false"
      : c.GIPHY_API_KEY
        ? `clave configurada · ${c.GIPHY_KIND} · ${c.GIPHY_RATING}`
        : "activo pero falta GIPHY_API_KEY"
  );
  // infraestructura
  const s3 = [c.S3_ENDPOINT, c.S3_BUCKET, c.S3_ACCESS_KEY_ID, c.S3_SECRET_ACCESS_KEY];
  add(
    "Infra",
    "Subida S3/R2",
    s3.every(Boolean) ? "on" : s3.some(Boolean) ? "warn" : "off",
    s3.every(Boolean)
      ? `bucket ${c.S3_BUCKET} (Instagram)`
      : s3.some(Boolean)
        ? "configuración incompleta"
        : "sin configurar (solo Instagram la necesita)"
  );
  add(
    "Infra",
    "Cifrado de cuentas",
    c.CREDENTIALS_ENCRYPTION_KEY ? "on" : "warn",
    c.CREDENTIALS_ENCRYPTION_KEY
      ? "clave configurada"
      : "falta CREDENTIALS_ENCRYPTION_KEY (necesaria para guardar cuentas)"
  );
  const [ns, nd] =
    p.n8n === undefined
      ? ["off" as FeatureState, "sin comprobar"]
      : p.n8n
        ? ["on" as FeatureState, "127.0.0.1:5679"]
        : ["off" as FeatureState, "no está en marcha (opcional)"];
  add("Infra", "n8n", ns, nd);
  add(
    "Infra",
    "Ingesta",
    c.INGEST_MAX_PER_HOUR === 0 ? "off" : "on",
    c.INGEST_MAX_PER_HOUR === 0
      ? "sin límite por hora"
      : `máx. ${c.INGEST_MAX_PER_HOUR}/h · ${c.RENDER_CONCURRENCY} render(es) a la vez`
  );
  return f;
}

export const ICON: Record<FeatureState, { fancy: string; plain: string }> = {
  on: { fancy: "●", plain: "+" },
  off: { fancy: "○", plain: "-" },
  warn: { fancy: "▲", plain: "!" },
  bad: { fancy: "✗", plain: "x" }
};
export const STATE_LABEL: Record<FeatureState, string> = {
  on: "activo",
  off: "apagado",
  warn: "revisar",
  bad: "no disponible"
};

export function summary(list: Feature[]): { on: number; off: number; warn: number; bad: number } {
  return {
    on: list.filter((x) => x.state === "on").length,
    off: list.filter((x) => x.state === "off").length,
    warn: list.filter((x) => x.state === "warn").length,
    bad: list.filter((x) => x.state === "bad").length
  };
}
