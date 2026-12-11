import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const wf = JSON.parse(read("n8n/workflows/media-factory-feeds.json")) as {
  name: string;
  active: boolean;
  nodes: {
    name: string;
    type: string;
    parameters: Record<string, any>;
    credentials?: Record<string, { id: string; name: string }>;
    onError?: string;
  }[];
  connections: Record<string, { main: { node: string }[][] }>;
  settings: Record<string, unknown>;
};

describe("workflow de n8n (feeds → vídeos)", () => {
  it("es un workflow coherente: nodos únicos, conexiones válidas, desactivado y sin secretos", () => {
    const names = wf.nodes.map((n) => n.name);
    expect(new Set(names).size).toBe(names.length);
    for (const [from, c] of Object.entries(wf.connections)) {
      expect(names).toContain(from);
      for (const to of c.main.flat()) expect(names).toContain(to.node);
    }
    expect(wf.active).toBe(false);
    expect(wf.settings.executionOrder).toBe("v1");
    const allowed = new Set([
      "n8n-nodes-base.scheduleTrigger",
      "n8n-nodes-base.manualTrigger",
      "n8n-nodes-base.set",
      "n8n-nodes-base.httpRequest",
      "n8n-nodes-base.splitOut",
      "n8n-nodes-base.rssFeedRead",
      "n8n-nodes-base.code"
    ]);
    for (const n of wf.nodes) expect(allowed.has(n.type), n.type).toBe(true);
    const text = read("n8n/workflows/media-factory-feeds.json");
    expect(text).not.toMatch(/api[_-]?key["']?\s*[:=]\s*["'][A-Za-z0-9_-]{20,}/i);
    for (const n of wf.nodes.filter((x) => x.type.endsWith("httpRequest"))) {
      expect(n.parameters.authentication).toBe("genericCredentialType");
      expect(n.credentials?.httpHeaderAuth?.id).toBe(""); // la credencial la crea el usuario: nunca va la clave en el JSON
    }
  });
  it("el flujo es: disparo → configuración → suscripciones → un feed por elemento → RSS → normalizar → POST → resumen", () => {
    const chain: string[] = [];
    let cur = "Cada 15 minutos";
    while (cur) {
      chain.push(cur);
      cur = wf.connections[cur]?.main[0]?.[0]?.node ?? "";
    }
    expect(chain).toEqual([
      "Cada 15 minutos",
      "Configuración",
      "Leer suscripciones",
      "Un feed por elemento",
      "Leer RSS",
      "Normalizar y limitar",
      "Enviar a Media Factory",
      "Resumen"
    ]);
    expect(wf.connections["Disparo manual"]!.main[0]![0]!.node).toBe("Configuración");
    expect(wf.nodes.find((n) => n.name === "Leer RSS")!.onError).toBe("continueRegularOutput"); // un feed roto no frena al resto
    expect(wf.nodes.find((n) => n.name === "Leer suscripciones")!.parameters.url).toContain("/v1/feeds/subscriptions");
    expect(wf.nodes.find((n) => n.name === "Enviar a Media Factory")!.parameters.url).toContain("/v1/articles");
  });

  // Se ejecuta el código real del nodo «Normalizar y limitar» con entradas simuladas de n8n.
  const run = (rssItems: any[], feeds: any[], maxItems = 2) => {
    const code = wf.nodes.find((n) => n.name === "Normalizar y limitar")!.parameters.jsCode as string;
    const split = feeds.map((feed) => ({ json: { feed, maxItems } }));
    const $ = (name: string) => {
      if (name !== "Un feed por elemento") throw new Error(name);
      return { all: () => split, first: () => split[0] };
    };
    return (new Function("$input", "$", code) as (a: unknown, b: unknown) => { json: any }[])(
      { all: () => rssItems },
      $
    ).map((x) => x.json);
  };
  const long = "Texto de la noticia con suficiente contenido para poder verificar un guion después. ".repeat(2);
  const now = Date.now();
  const iso = (h: number) => new Date(now - h * 3600_000).toISOString();

  it("normaliza: usa content:encoded, idioma del feed, ids estables, y descarta lo viejo, lo vacío y los feeds caídos", () => {
    const feeds = [
      { id: "f1", lang: "es" },
      { id: "f2", lang: "en" }
    ];
    const out = run(
      [
        {
          json: { title: "A", link: "https://e/a", guid: "g-a", isoDate: iso(1), "content:encoded": long },
          pairedItem: { item: 0 }
        },
        { json: { title: "Vieja", link: "https://e/v", isoDate: iso(200), content: long }, pairedItem: { item: 0 } },
        { json: { title: "Vacía", link: "https://e/e", isoDate: iso(1), content: "corto" }, pairedItem: { item: 0 } },
        { json: { error: "boom" }, pairedItem: { item: 1 } },
        { json: { title: "B", link: "https://e/b", isoDate: iso(2), contentSnippet: long }, pairedItem: { item: 1 } }
      ],
      feeds
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      sourceId: "feed:f1",
      externalId: "g-a",
      url: "https://e/a",
      title: "A",
      language: "es"
    });
    expect(out[1]).toMatchObject({ sourceId: "feed:f2", externalId: "https://e/b", language: "en" }); // sin guid → el enlace
    for (const o of out)
      expect(Object.keys(o).sort()).toEqual(
        ["content", "externalId", "language", "publishedAt", "sourceId", "title", "url"].sort()
      );
    expect(new Date(out[0].publishedAt).toISOString()).toBe(out[0].publishedAt);
  });
  it("limita las noticias nuevas por feed (las más recientes) para no desbordar el pipeline", () => {
    const items = [5, 1, 3, 2, 4].map((h, _i) => ({
      json: { title: `T${h}`, link: `https://e/${h}`, isoDate: iso(h), content: long },
      pairedItem: { item: 0 }
    }));
    const out = run(items, [{ id: "f1", lang: "es" }], 2);
    expect(out.map((o) => o.title)).toEqual(["T1", "T2"]);
  });
});

describe("docker de n8n", () => {
  const c = read("n8n/docker-compose.yml");
  it("está aislado y endurecido", () => {
    expect(c).toContain("name: media-engine-n8n");
    expect(c).toContain("127.0.0.1:${N8N_PORT:-5679}:5678"); // solo loopback y otro puerto que el n8n habitual
    expect(c).toMatch(/N8N_ENCRYPTION_KEY: \$\{N8N_ENCRYPTION_KEY:\?/); // obligatoria, nunca por defecto
    expect(c).toContain('N8N_DIAGNOSTICS_ENABLED: "false"');
    expect(c).toContain("n8n-nodes-base.executeCommand");
    expect(c).toContain("no-new-privileges:true");
    expect(c).not.toMatch(/0\.0\.0\.0|network_mode:\s*host|privileged:\s*true|docker\.sock/);
    expect(read("n8n/.env.example")).toMatch(/^N8N_ENCRYPTION_KEY=$/m);
    expect(read("n8n/.gitignore")).toContain(".env");
  });
});

describe("todo en 1 (Docker)", () => {
  const compose = readFileSync(path.join(root, "docker-compose.full.yml"), "utf8");
  it("pasa a los contenedores la configuración del modelo local (Ollama, LM Studio o llama-server)", () => {
    for (const v of ["OLLAMA_BASE_URL", "OLLAMA_MODEL", "LLM_API", "OLLAMA_THINK", "OLLAMA_NUM_CTX"]) {
      expect(compose).toMatch(new RegExp(`${v}: \\$\\{${v}:-`));
      expect(readFileSync(path.join(root, "docker.env.example"), "utf8")).toMatch(new RegExp(`^${v}=`, "m"));
    }
  });
  it("solo publica API y n8n en loopback, sin privilegios y sin secretos en el repositorio", () => {
    const ports = [...compose.matchAll(/ports:\s*\[(.*?)\]/g)].map((m) => m[1]!);
    expect(ports.length).toBeGreaterThanOrEqual(2);
    for (const p of ports) expect(p).toMatch(/"127\.0\.0\.1:/);
    expect(compose).toMatch(/no-new-privileges/);
    expect(compose).toMatch(/cap_drop: \["ALL"\]/);
    expect(compose).toMatch(/read_only: true/);
    expect(compose).not.toMatch(/(API_KEY|PASSWORD|ENCRYPTION_KEY): ["']?[A-Za-z0-9]{20,}/);
    expect(compose).toMatch(/http:\/\/api:3100/); // el workflow importado habla con la API por su nombre interno
    // la credencial se crea al importar (id fijo, clave desde el entorno del contenedor efímero): el JSON del repositorio no lleva ningún secreto
    expect(compose).toMatch(/n8n import:credentials/);
    expect(compose).toMatch(/\$\$API_KEY/);
    expect(compose).toMatch(/API_KEY: "\$\{API_KEY:\?/);
    const df = readFileSync(path.join(root, "Dockerfile"), "utf8");
    expect(df).toMatch(/USER node/);
    expect(df).toMatch(/cargo build --release --locked/);
    expect(readFileSync(path.join(root, ".dockerignore"), "utf8")).toMatch(/^\.env$/m);
  });
});
