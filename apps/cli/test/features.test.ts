import { describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { features, summary } from "../src/features.js";

const cfg = (o: Record<string, string> = {}) =>
  loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: "/d", ...o });

describe("resumen de funciones activables por .env", () => {
  it("refleja activo/apagado/revisar y nunca incluye valores secretos", () => {
    const c = cfg({
      OLLAMA_MODEL: "qwen2.5:14b",
      PIXABAY_ENABLED: "true",
      PIXABAY_API_KEY: "SECRETO-PIXABAY-123",
      GIPHY_ENABLED: "true",
      CREDENTIALS_ENCRYPTION_KEY: "SECRETO-CIFRADO",
      S3_SECRET_ACCESS_KEY: "SECRETO-S3"
    });
    const f = features(c, { ollama: true, n8n: false, ffmpeg: true, tts: true, nativeBinary: true });
    const by = (n: string) => f.find((x) => x.name === n)!;
    expect(by("Pixabay").state).toBe("on");
    expect(by("GIPHY").state).toBe("warn");
    expect(by("GIPHY").detail).toMatch(/falta GIPHY_API_KEY/);
    expect(by("Subida S3/R2").state).toBe("warn");
    expect(by("n8n").state).toBe("off");
    expect(by("Fotos libres").state).toBe("on");
    expect(JSON.stringify(f)).not.toMatch(/SECRETO/);
    expect(summary(f).on + summary(f).off + summary(f).warn + summary(f).bad).toBe(f.length);
  });
  it("sin modelo, sin cms-render o con Ollama caído avisa", () => {
    const f = features(cfg({ RENDER_ENGINE: "native" }), { ollama: false, nativeBinary: false });
    expect(f.find((x) => x.name === "Ollama")!.state).toBe("warn");
    expect(f.find((x) => x.name === "Motor")!.state).toBe("bad");
    expect(f.find((x) => x.name === "Cifrado de cuentas")!.state).toBe("warn");
  });
});
