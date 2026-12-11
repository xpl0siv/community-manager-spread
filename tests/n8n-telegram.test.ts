import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

/** Workflow de n8n «Telegram»: idea o guion → vídeo, 3 propuestas diarias y aprobación con botones. Se prueba su estructura y su código real. */
const root = path.resolve(import.meta.dirname, "..");
const text = readFileSync(path.join(root, "n8n/workflows/telegram-video-bot.json"), "utf8");
const localText = readFileSync(path.join(root, "n8n/workflows/telegram-video-bot-local.json"), "utf8");
const wf = JSON.parse(text) as {
  active: boolean;
  nodes: {
    name: string;
    type: string;
    parameters: Record<string, any>;
    credentials?: Record<string, { id: string }>;
  }[];
  connections: Record<string, { main: { node: string }[][] }>;
  settings: Record<string, unknown>;
};
const byName = (n: string) => wf.nodes.find((x) => x.name === n)!;
const UUID = "0f8b4c2e-1d3a-4b5c-8d9e-0a1b2c3d4e5f";

describe("workflow de Telegram: estructura", () => {
  it("coherente, desactivado al importarse, sin secretos y solo con nodos permitidos", () => {
    const names = wf.nodes.map((n) => n.name);
    expect(new Set(names).size).toBe(names.length);
    for (const [from, c] of Object.entries(wf.connections)) {
      expect(names).toContain(from);
      for (const to of c.main.flat()) expect(names).toContain(to.node);
    }
    expect(wf.active).toBe(false);
    const allowed = new Set([
      "n8n-nodes-base.telegramTrigger",
      "n8n-nodes-base.telegram",
      "n8n-nodes-base.scheduleTrigger",
      "n8n-nodes-base.set",
      "n8n-nodes-base.httpRequest",
      "n8n-nodes-base.splitOut",
      "n8n-nodes-base.switch",
      "n8n-nodes-base.if",
      "n8n-nodes-base.code"
    ]);
    for (const n of wf.nodes) expect(allowed.has(n.type), n.type).toBe(true);
    // credenciales vacías (las crea la persona en n8n): ni la clave de la API, ni la del LLM, ni el token del bot van en el JSON
    for (const n of wf.nodes) for (const c of Object.values(n.credentials ?? {})) expect(c.id).toBe("");
    expect(text).not.toMatch(/\d{8,10}:[A-Za-z0-9_-]{30,}/); // token de bot de Telegram
    expect(text).not.toMatch(/api[_-]?key["']?\s*[:=]\s*["'][A-Za-z0-9_-]{20,}/i);
    // la única petición sin credencial es la descarga del vídeo, que va por la URL firmada de 10 minutos
    for (const n of wf.nodes.filter((x) => x.type.endsWith("httpRequest")))
      if (n.name !== "Descargar vídeo" && !String(n.parameters.url).includes("api.telegram.org"))
        expect(n.parameters.authentication).toBe("genericCredentialType");
    expect(
      byName("Configuración").parameters.assignments.assignments.find((a: any) => a.name === "ownerChat").value
    ).toBe("");
  });
  it("cada salida de cada «switch» lleva a algún sitio y todo nodo se alcanza desde un disparador", () => {
    for (const n of wf.nodes.filter((x) => x.type.endsWith("switch"))) {
      const outs = wf.connections[n.name]!.main;
      expect(outs.length, n.name).toBe(n.parameters.numberOutputs);
      for (const o of outs) expect(o.length, n.name).toBeGreaterThan(0);
    }
    const seen = new Set<string>();
    const walk = (n: string) => {
      if (seen.has(n)) return;
      seen.add(n);
      for (const to of wf.connections[n]?.main.flat() ?? []) walk(to.node);
    };
    for (const t of ["Telegram", "Cada minuto", "Cada día 08:41"]) walk(t);
    expect([...seen].sort()).toEqual(wf.nodes.map((n) => n.name).sort());
  });
  it("las llamadas van a la API de automatización", () => {
    const urls = wf.nodes.filter((n) => n.type.endsWith("httpRequest")).map((n) => String(n.parameters.url));
    for (const p of [
      "/v1/auto/videos",
      "/v1/auto/pending",
      "/v1/auto/ideas",
      "/v1/auto/prompt",
      "/notified",
      "/decision"
    ])
      expect(
        urls.some((u) => u.includes(p)),
        p
      ).toBe(true);
  });
});

describe("workflow de Telegram: código real de los nodos", () => {
  const cfg: Record<string, string> = { apiBase: "http://api:3100", llmModel: "m", ownerChat: "777", dailyCount: "3" };
  const AsyncFn = Object.getPrototypeOf(async () => {}).constructor as new (
    ...a: string[]
  ) => (...a: unknown[]) => Promise<any[]>;
  const fetched: string[] = [];
  let state: Record<string, any> = {};
  beforeEach(() => {
    state = {};
  });
  const repartir = async (items: any[], updates: any[] = []) =>
    (
      await new AsyncFn("$input", "$", "$getWorkflowStaticData", byName("Repartir").parameters.jsCode).call(
        { helpers: { httpRequest: async (o: any) => (fetched.push(o.url), { result: updates }) } },
        { all: () => items.map((json) => ({ json })) },
        (n: string) => (n === "Configuración" ? { first: () => ({ json: cfg }) } : undefined),
        () => state
      )
    ).map((x: any) => x.json);
  /** Nodo de código «por elemento»: `$json` y `$('Nodo').item.json`. */
  const each = (name: string, $json: any, refs: Record<string, any> = {}) =>
    (new Function("$json", "$", "$getWorkflowStaticData", byName(name).parameters.jsCode) as any)(
      $json,
      (n: string) => (n === "Configuración" ? { first: () => ({ json: cfg }) } : { item: { json: refs[n] } }),
      () => state
    ).json;

  it("/comandos (y /ayuda, /start) lista lo disponible", async () => {
    for (const c of ["/comandos", "/ayuda", "/help", "/start"]) {
      const r = (await repartir([{ message: { chat: { id: 777 }, text: c } }]))[0];
      expect(r.route).toBe(6);
      expect(r.reply).toMatch(/Comandos disponibles[\s\S]*\/idea[\s\S]*\/stop[\s\S]*\/reanudar/);
    }
  });
  it("cableado: ambos caminos de reescritura pasan por «Revisar cambio» y vuelven a «Después del LLM»", () => {
    for (const w of [wf, JSON.parse(localText) as typeof wf]) {
      const to = (n: string) => w.connections[n]?.main[0]?.map((x) => x.node);
      expect(to("Pedir reescritura")).toEqual(["Preparar cambio"]);
      expect(to("Pedir reescritura (guion)")).toEqual(["Preparar cambio"]);
      expect(to("Preparar cambio")).toEqual(["Revisar cambio"]);
      expect(to("Revisar cambio")).toEqual(["Leer cambio"]);
      expect(to("Leer cambio")).toEqual(["¿Quedan puntos?"]);
      expect(to("¿Quedan puntos?")).toEqual(["Aviso: repaso", "Preparar repaso"]);
      expect(wf.connections["¿Quedan puntos?"].main[1].map((x) => x.node)).toEqual(["Después del LLM"]);
      expect(to("Preparar repaso")).toEqual(["Preparar cambio"]);
      expect(w.connections["Después del LLM"]!.main[3]!.map((x) => x.node)).toEqual(["Primera revisión"]);
      expect(to("Primera revisión")).toEqual(["Preparar cambio"]);
    }
  });
  it("un vídeo enviado al bot: solo con leyenda «origen | licencia», solo del propietario y hasta 20 MB; llega a la API con credencial", async () => {
    const vmsg = (caption: string | undefined, extra: object = {}) => ({
      message: { chat: { id: 777 }, caption, video: { file_id: "F1", file_size: 1000, ...extra } }
    });
    const [ok] = await repartir([vmsg("Mi canal | propio | sports")]);
    expect(ok).toMatchObject({
      route: 15,
      chat: "777",
      fileId: "F1",
      origin: "Mi canal",
      license: "propio",
      category: "sports"
    });
    expect((await repartir([vmsg("Mi canal | robado")]))[0]).toMatchObject({ route: 6 });
    expect((await repartir([vmsg(undefined)]))[0].reply).toMatch(/origen \| licencia/);
    expect((await repartir([vmsg("Mi canal | propio", { file_size: 30_000_000 })]))[0].reply).toMatch(/20 MB/);
    expect(
      await repartir([{ message: { chat: { id: 123 }, caption: "Mi canal | propio", video: { file_id: "F" } } }])
    ).toEqual([]);
    for (const w of [wf, JSON.parse(localText) as typeof wf]) {
      const to = (n: string) => w.connections[n]?.main[0]?.map((x) => x.node);
      expect(w.connections["Qué hacer"]!.main[15]!.map((x) => x.node)).toEqual(["Archivo del clip"]);
      expect(to("Archivo del clip")).toEqual(["Descargar clip"]);
      expect(to("Descargar clip")).toEqual(["Subir clip"]);
      expect(to("Subir clip")).toEqual(["Resultado clip"]);
      expect(to("Resultado clip")).toEqual(["Responder"]);
      const up = w.nodes.find((n) => n.name === "Subir clip")!;
      expect(up.parameters.authentication).toBe("genericCredentialType");
    }
  });
  it("«Resultado clip» confirma o explica el error de la API", () => {
    const run = (statusCode: number, body: object) =>
      each("Resultado clip", { statusCode, body }, { "Qué hacer": { chat: "777", mid: 5 } });
    expect(run(201, { license: "propio", origin: "Mi canal", category: "sports" }).reply).toMatch(/Clip guardado/);
    expect(run(400, { message: "Indica la licencia" }).reply).toMatch(/No se guardó[\s\S]*licencia/);
  });
  it("«Leer guion» quita caracteres de otros alfabetos y se queda con UNA versión", () => {
    const run = (content: string) =>
      new Function("$json", "$", byName("Leer guion").parameters.jsCode)(
        { choices: [{ message: { content } }] },
        () => ({ item: { json: { llmBody: 1, user: "x", chat: "1" } } })
      ).json.script as string;
    expect(run("¿Dónde llega a终 fin de mes?")).toBe("¿Dónde llega a fin de mes?");
    expect(run("Versión uno.\n\n---\n\nVersión dos mejorada.")).toBe("Versión dos mejorada.");
  });
  it("solo atiende al chat del propietario (id o @usuario); sin propietario solo da el id para configurarlo", async () => {
    const msg = (chat: number, text: string, extra: object = {}) => ({
      message: { chat: { id: chat }, text, ...extra }
    });
    expect(await repartir([msg(123, "una idea")])).toEqual([]);
    expect((await repartir([msg(777, "una idea")]))[0]).toMatchObject({ route: 3, text: "una idea", chat: "777" });
    // por @usuario (el id numérico es más seguro: un usuario puede cambiar de nombre)
    cfg.ownerChat = "@Ana_Dev";
    expect((await repartir([msg(5, "idea", { from: { username: "ana_dev" } })]))[0]).toMatchObject({ route: 3 });
    expect(await repartir([msg(5, "idea", { from: { username: "otra" } })])).toEqual([]);
    cfg.ownerChat = "";
    const setup = await repartir([msg(777, "hola", { from: { username: "ana" } })]);
    expect(setup).toHaveLength(1);
    expect(setup[0]).toMatchObject({ route: 7 });
    expect(setup[0].reply).toMatch(/777.*@ana.*ownerChat/);
    cfg.ownerChat = "777";
  });
  it("sin HTTPS (variante local): el tic de sondeo consulta getUpdates y procesa lo recibido; sin token no hace nada", async () => {
    const upd = [{ update_id: 9, message: { chat: { id: 777 }, text: "una idea" } }];
    expect(await repartir([{ task: "poll" }], upd)).toEqual([]); // sin botToken
    cfg.botToken = "123:abc";
    const out = await repartir([{ task: "poll" }], upd);
    expect(fetched.pop()).toBe("https://api.telegram.org/bot123:abc/getUpdates");
    expect(out[0]).toMatchObject({ route: 3, text: "una idea" });
    delete cfg.botToken;
  });
  it("clasifica: guion completo, cambio (respuesta a un vídeo), botones, ayuda y tareas programadas", async () => {
    const guion = "El Ibex sube hoy con fuerza tras los datos. ".repeat(6).trim();
    const out = await repartir([
      { message: { chat: { id: 777 }, text: guion } },
      { message: { chat: { id: 777 }, text: "más corto", reply_to_message: { caption: `🎬 Título\n\nID: ${UUID}` } } },
      { callback_query: { id: "q1", data: `acc:${UUID}`, message: { chat: { id: 777 } } } },
      { callback_query: { id: "q2", data: `reg:${UUID}`, message: { chat: { id: 777 } } } },
      { callback_query: { id: "q3", data: "acc:../../x", message: { chat: { id: 777 } } } },
      { message: { chat: { id: 777 }, text: "/start" } },
      { task: "notify" },
      { task: "daily" }
    ]);
    expect(out.map((x: any) => x.route)).toEqual([3, 2, 0, 1, 6, 4, 5]);
    expect(out[0].isScript).toBe(true);
    expect(out[1]).toMatchObject({ id: UUID, change: "más corto" });
    expect(out[2]).toMatchObject({ decision: "accept", queryId: "q1" });
    expect(out[4].reply).toMatch(/IDEA/);
  });
  it("/stop y /reanudar son órdenes (nunca una idea): una orden desconocida da la ayuda y no crea nada", async () => {
    const m = (text: string) => ({ message: { chat: { id: 777 }, text } });
    const out = await repartir([m("/stop"), m("/parar"), m("/reanudar"), m("/loquesea"), m("/start")]);
    expect(out.map((x: any) => x.route)).toEqual([8, 8, 9, 6, 6]);
    expect(out[0]).toMatchObject({ halt: true });
    expect(out[2]).toMatchObject({ halt: false });
    expect(out[3].reply).toMatch(/\/stop/);
    expect(await repartir([{ message: { chat: { id: 123 }, text: "/stop" } }])).toEqual([]); // solo el propietario
  });
  it("tras una parada larga no se reproducen mensajes antiguos (más de 15 min), pero los botones sí", async () => {
    cfg.botToken = "123:abc";
    const now = Math.floor(Date.now() / 1000);
    const upd = [
      { update_id: 1, message: { chat: { id: 777 }, text: "vieja", date: now - 3600 } },
      { update_id: 2, message: { chat: { id: 777 }, text: "reciente", date: now - 5 } },
      {
        update_id: 3,
        callback_query: { id: "q", data: `acc:${UUID}`, message: { chat: { id: 777 }, date: now - 7200 } }
      }
    ];
    const out = await repartir([{ task: "poll" }], upd);
    expect(out.map((x: any) => x.route)).toEqual([3, 0]);
    expect(out[0].text).toBe("reciente");
    delete cfg.botToken;
  });
  it("confirma los mensajes en Telegram al leerlos (el offset de datos estáticos no basta si las ejecuciones se solapan)", async () => {
    cfg.botToken = "123:abc";
    const calls: any[] = [];
    const run = new AsyncFn("$input", "$", "$getWorkflowStaticData", byName("Repartir").parameters.jsCode);
    await run.call(
      {
        helpers: {
          httpRequest: async (o: any) => (
            calls.push(o),
            { result: calls.length === 1 ? [{ update_id: 41, message: { chat: { id: 777 }, text: "x" } }] : [] }
          )
        }
      },
      { all: () => [{ json: { task: "poll" } }] },
      (n: string) => (n === "Configuración" ? { first: () => ({ json: cfg }) } : undefined),
      () => ({})
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].qs).toMatchObject({ offset: 42 });
    delete cfg.botToken;
  });
  it("acusa recibo al momento, avisa de la pausa y no deja pasar la idea si está parado", () => {
    const base = { route: 3, chat: "777", text: "alquiler en Madrid" };
    expect(each("Ver pausa", { halted: false }, { "Qué hacer": base })).toMatchObject({
      halted: false,
      text: base.text
    });
    expect(each("Ver pausa", { halted: false }, { "Qué hacer": base }).reply).toMatch(/Recibido/);
    expect(each("Ver pausa", { halted: true }, { "Qué hacer": base })).toMatchObject({ halted: true });
    expect(each("Ver pausa", { halted: true }, { "Qué hacer": base }).reply).toMatch(/reanudar/);
    expect(each("Ver pausa", { halted: false }, { "Qué hacer": { ...base, route: 10 } }).reply).toMatch(/Aprobado/);
    expect(each("Ver pausa", { halted: false }, { "Qué hacer": { ...base, route: 11 } }).reply).toMatch(/cambio/);
    // el interruptor del «switch»: pausa → sin salida útil; 10 → crear; 11 → reescribir; resto → guion/idea
    const sw = (j: object) =>
      new Function("$json", `return ${String(byName("¿Guion o idea?").parameters.output).slice(3, -2)}`)(j);
    expect([
      sw({ halted: true, route: 3 }),
      sw({ route: 10 }),
      sw({ route: 11 }),
      sw({ route: 3, isScript: true }),
      sw({ route: 3 })
    ]).toEqual([2, 4, 3, 0, 1]);
  });
  it("la parada responde con su estado y los avisos/propuestas se detienen si hay pausa", () => {
    expect(each("Resultado parada", { halted: true }, { "Qué hacer": { chat: "777", halt: true } }).reply).toMatch(
      /PARADO/
    );
    expect(each("Resultado parada", { halted: false }, { "Qué hacer": { chat: "777", halt: false } }).reply).toMatch(
      /Reanudado/
    );
    expect(each("Resultado parada", {}, { "Qué hacer": { chat: "777", halt: true } }).reply).toMatch(/No pude/);
    const guard = (name: string, j: object) => (new Function("$json", byName(name).parameters.jsCode) as any)(j);
    for (const n of ["Seguir si no hay pausa (avisos)", "Seguir si no hay pausa (propuestas)"]) {
      expect(guard(n, { halted: true })).toEqual([]);
      expect(guard(n, { halted: false })).toHaveLength(1);
    }
  });
  it("un guion de una IDEA se envía para aprobarlo antes de montar el vídeo (y 0 palabras no se manda como guion)", () => {
    const ok = each("Enviar guion", {
      chat: "777",
      script:
        "**Guion 1 — Madrid**\n\n¿Sabías que Madrid atrae a muchos? Muchos buscan casa y no hay oferta. ¿Tú qué opinas?"
    });
    expect(ok.reply).toMatch(/^📝 GUION · \d+ palabras\n\n¿Sabías/);
    expect(ok.reply).not.toMatch(/\*|Guion 1/);
    expect(ok.reply).toMatch(/\n\n— — —\n/);
    expect(each("Enviar guion", { chat: "777", script: "" }).reply).toMatch(/0 palabras/);
    const sw = (j: object) =>
      new Function("$json", `return ${String(byName("Después del LLM").parameters.output).slice(3, -2)}`)(j);
    expect([
      sw({ after: "create", origin: "telegram" }),
      sw({ after: "create", origin: "telegram", approved: true }),
      sw({ after: "create", origin: "telegram", fixed: true }),
      sw({ after: "create", origin: "daily" }),
      sw({ after: "regenerate", origin: "telegram" })
    ]).toEqual([2, 0, 0, 0, 1]);
  });
  it("«Crear vídeo» con 423 (parado) avisa de la parada y no pide corregir; la corrección conserva la aprobación", () => {
    const p = { script: "x", origin: "telegram", chat: "777", fixed: false, approved: true };
    expect(
      each("Resultado creación", { statusCode: 423, body: { error: "halted" } }, { "Preparar creación": p })
    ).toMatchObject({ route: 0 });
    expect(each("Resultado creación", { statusCode: 423, body: {} }, { "Preparar creación": p }).reply).toMatch(
      /Parado/
    );
    expect(
      each("Resultado creación", { statusCode: 422, body: { issues: ["corto"] } }, { "Preparar creación": p })
    ).toMatchObject({ route: 1, approved: true });
  });
  it("el LLM local se llama sin razonamiento y con margen de tokens (si no, el guion llega vacío)", () => {
    const src = byName("Mensajes LLM").parameters.jsCode as string;
    expect(src).toMatch(/enable_thinking:\s*false/);
    expect(Number(/max_tokens:\s*(\d+)/.exec(src)![1])).toBeGreaterThanOrEqual(2000);
  });
  it("lee la respuesta del LLM en formato OpenAI y Ollama, y quita el razonamiento <think>", () => {
    const m = { kind: "idea", after: "create", chat: "777", origin: "telegram", llmBody: {}, user: "u" };
    expect(
      each("Leer guion", { choices: [{ message: { content: "<think>x</think> Hola." } }] }, { "Mensajes LLM": m })
    ).toEqual({
      kind: "idea",
      after: "create",
      chat: "777",
      origin: "telegram",
      script: "Hola."
    });
    expect(each("Leer guion", { message: { content: "Guion." } }, { "Mensajes LLM": m }).script).toBe("Guion.");
  });
  it("si la API rechaza el guion (422) se pide UNA corrección al LLM; a la segunda se avisa por Telegram", () => {
    const p = { script: "x", origin: "telegram", chat: "777", fixed: false };
    const r1 = each(
      "Resultado creación",
      { statusCode: 422, body: { issues: ["demasiado corto"] } },
      { "Preparar creación": p }
    );
    expect(r1).toMatchObject({ route: 1, kind: "fix", fixed: true });
    expect(r1.user).toMatch(/demasiado corto/);
    const r2 = each(
      "Resultado creación",
      { statusCode: 422, body: { issues: ["demasiado corto"] } },
      { "Preparar creación": { ...p, fixed: true } }
    );
    expect(r2).toMatchObject({ route: 0 });
    expect(r2.reply).toMatch(/No se pudo crear/);
    expect(
      each("Resultado creación", { statusCode: 202, body: { title: "T", warnings: [] } }, { "Preparar creación": p })
        .reply
    ).toMatch(/En marcha: «T»/);
  });
  it("el cambio pedido viaja como DATO junto al guion actual: el API lo interpreta con el modelo", () => {
    const r = each(
      "Pedir reescritura",
      { script: "Guion viejo.", title: "T" },
      { Repartir: { id: UUID, change: "más corto", chat: "777" } }
    );
    expect(r).toMatchObject({ after: "regenerate", id: UUID });
    expect(r.req).toMatchObject({ script: "Guion viejo.", change: "más corto", title: "T" });
  });
});

const byName2 = (w: any, n: string) => w.nodes.find((x: any) => x.name === n);
describe("pie del vídeo", () => {
  it("nunca pasa de 1024 caracteres (límite de Telegram) y conserva el ID para responder", () => {
    for (const w of [wf, JSON.parse(localText) as typeof wf]) {
      const expr = String(byName2(w, "Enviar vídeo").parameters.additionalFields.caption).replace(/^=\{\{|\}\}$/g, "");
      const v = {
        title: "T".repeat(300),
        script: "palabra ".repeat(400),
        rounds: 3,
        warnings: ["aviso largo ".repeat(40), "otro", "otro más"],
        id: "6f2e92c4-321a-4851-a42a-49e401555d8a"
      };
      const cap = new Function("$", `return ${expr}`)(() => ({ item: { json: v } })) as string;
      expect(cap.length).toBeLessThanOrEqual(1024);
      expect(cap).toContain(`ID: ${v.id}`);
    }
  });
  it("lleva la descripción + hashtags para publicar en un bloque copiable (<code>, ≤ 100: título de YouTube), en HTML escapado y sin pasar de 1024", () => {
    for (const w of [wf, JSON.parse(localText) as typeof wf]) {
      const node = byName2(w, "Enviar vídeo");
      expect(node.parameters.additionalFields.parse_mode).toBe("HTML");
      const expr = String(node.parameters.additionalFields.caption).replace(/^=\{\{|\}\}$/g, "");
      const social = "ASML multiplicó por 136 su precio desde 2003 <dato> & más.\n#ASML #bolsa #acciones";
      const v = {
        title: "ASML <b>",
        script: "palabra ".repeat(400),
        rounds: 0,
        warnings: [],
        id: "6f2e92c4-321a-4851-a42a-49e401555d8a",
        social
      };
      const cap = new Function("$", `return ${expr}`)(() => ({ item: { json: v } })) as string;
      const block = /<code>([\s\S]*)<\/code>/.exec(cap)![1]!;
      const plain = block.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      expect(plain).toBe(social);
      expect([...plain].length).toBeLessThanOrEqual(100);
      expect(cap).toContain("ASML &lt;b&gt;"); // el resto del texto también se escapa
      // longitud que cuenta Telegram: el texto sin etiquetas y con las entidades resueltas
      const visible = cap.replace(/<\/?code>/g, "").replace(/&lt;|&gt;|&amp;/g, "x");
      expect(visible.length).toBeLessThanOrEqual(1024);
      expect(cap).toContain(`ID: ${v.id}`);
    }
  });
});

describe("variante local (sin HTTPS)", () => {
  const lw = JSON.parse(localText) as typeof wf;
  it("sustituye el disparador de Telegram (webhook HTTPS) por un sondeo cada 3 s y mantiene el resto", () => {
    expect(lw.nodes.some((n) => n.type.endsWith("telegramTrigger"))).toBe(false);
    expect(lw.nodes.map((n) => n.name)).toContain("Cada 3 segundos");
    expect(lw.nodes.length).toBe(wf.nodes.length + 1);
    expect(lw.active).toBe(false);
    expect(localText).not.toMatch(/\d{8,10}:[A-Za-z0-9_-]{30,}/);
    expect(lw.connections["Tarea: sondear"]!.main[0]![0]!.node).toBe("Configuración");
  });
  it("los tres disparadores están conectados: sondeo, avisos de vídeo listo (cada minuto) y propuestas diarias", () => {
    const to = (t: string) => lw.connections[t]?.main[0]?.map((x) => x.node);
    expect(to("Cada 3 segundos")).toEqual(["Tarea: sondear"]);
    expect(to("Cada minuto")).toEqual(["Tarea: avisar"]); // sin esto el vídeo terminado nunca llega al chat
    expect(to("Cada día 08:41")).toEqual(["Tarea: propuestas"]);
    const seen = new Set<string>();
    const walk = (n: string) => {
      if (seen.has(n)) return;
      seen.add(n);
      for (const x of lw.connections[n]?.main.flat() ?? []) walk(x.node);
    };
    for (const n of lw.nodes.filter((x) => x.type.endsWith("scheduleTrigger"))) walk(n.name);
    expect([...seen].sort()).toEqual(lw.nodes.map((n) => n.name).sort());
  });
});

describe("avisos, botones por mensaje y respuestas en hilo", () => {
  const cfg: Record<string, string> = {
    apiBase: "http://api:3100",
    llmModel: "m",
    llmUrl: "http://host.docker.internal:1337/v1/chat/completions",
    ownerChat: "777",
    botToken: "T0KEN",
    dailyCount: "3"
  };
  const AsyncFn = Object.getPrototypeOf(async () => {}).constructor as new (
    ...a: string[]
  ) => (...a: unknown[]) => Promise<any[]>;
  let state: Record<string, any> = {};
  beforeEach(() => {
    state = {};
  });
  const wfx = (raw: string) => {
    const w = JSON.parse(raw);
    const N = (n: string) => w.nodes.find((x: any) => x.name === n);
    const repartir = async (items: any[]) =>
      (
        await new AsyncFn("$input", "$", "$getWorkflowStaticData", N("Repartir").parameters.jsCode).call(
          { helpers: { httpRequest: async () => ({ result: [] }) } },
          { all: () => items.map((json) => ({ json })) },
          (n: string) => (n === "Configuración" ? { first: () => ({ json: cfg }) } : undefined),
          () => state
        )
      ).map((x: any) => x.json);
    const each = (name: string, $json: any, refs: Record<string, any> = {}) =>
      (new Function("$json", "$", "$getWorkflowStaticData", N(name).parameters.jsCode) as any)(
        $json,
        (n: string) =>
          n === "Configuración"
            ? { first: () => ({ json: cfg }) }
            : n === "Qué hacer"
              ? { item: { json: refs["Qué hacer"] } }
              : { item: { json: refs[n] } },
        () => state
      ).json;
    return { w, N, repartir, each };
  };
  const GUION = "📝 GUION · 3 palabras\n\nuno dos tres\n\n🏷 Título del vídeo: X\n\n— — —\n⚡ 🎨 montar";
  for (const [label, raw] of [
    ["nube", text],
    ["local", localText]
  ] as const) {
    const { w, N, repartir, each } = wfx(raw);
    it(`${label}: «He recibido petición» (en hilo) sale al instante, «Estoy generando» tras investigar, y el tema llega al prompt`, () => {
      const c = w.connections;
      expect(c["Pedir guion (idea)"].main[0].map((x: any) => x.node)).toEqual(
        expect.arrayContaining(["Preparar LLM", "Aviso: recibido"])
      );
      expect(N("Aviso: recibido").parameters.jsonBody).toMatch(/He recibido tu petición/);
      expect(N("Aviso: recibido").parameters.jsonBody).toMatch(/reply_parameters/);
      expect(c["Prompt del guionista"].main[0].map((x: any) => x.node)).toEqual(
        expect.arrayContaining(["Mensajes LLM", "¿Idea del chat?"])
      );
      expect(c["¿Idea del chat?"].main[0][0].node).toBe("Aviso: generando");
      expect(N("Aviso: generando").parameters.jsonBody).toMatch(/Estoy generando/);
      expect(N("Prompt del guionista").parameters.url).toMatch(/topic=\{\{ encodeURIComponent/);
    });
    it(`${label}: toda respuesta del bot va como respuesta al mensaje concreto (reply_parameters) y por la API de Telegram`, () => {
      for (const n of ["Responder", "Aviso: recibido", "Aviso: generando", "Guion con botones"]) {
        expect(N(n).parameters.url, n).toMatch(/api\.telegram\.org\/bot/);
        expect(N(n).parameters.jsonBody, n).toMatch(/reply_parameters: .*allow_sending_without_reply: true/);
      }
      expect(N("Responder").parameters.jsonBody).toContain("$json.mid");
    });
    it(`${label}: el guion sale con 4 botones y se guarda su borrador con la clave chat:mensaje`, () => {
      const sent = each("Enviar guion", {
        chat: "777",
        mid: 55,
        script: "¿Cuánto cuesta alquilar? ".repeat(10),
        title: "Alquiler",
        topic: "tema",
        brief: { scenes: [{ layout: "hero" }] }
      });
      expect(sent).toMatchObject({ chat: "777", mid: 55, title: "Alquiler", topic: "tema" });
      expect(sent.reply).toMatch(/🏷 Título del vídeo: Alquiler[\s\S]*— — —/);
      expect(sent).not.toHaveProperty("draft");
      expect(state.draft).toBeUndefined(); // ya no hay «último guion» compartido
      const kb = JSON.parse(JSON.stringify(N("Guion con botones").parameters.jsonBody));
      for (const d of ["sc:ok:native", "sc:ok:hyperframes", "sc:chg", "sc:del"]) expect(kb).toContain(d);
      expect(N("Guardar borrador").parameters.method).toBe("PUT");
      expect(N("Guardar borrador").parameters.url).toMatch(/\/v1\/auto\/drafts\//);
      expect(w.connections["Enviar guion"].main[0][0].node).toBe("Guion con botones");
      expect(w.connections["Guion con botones"].main[0][0].node).toBe("Guardar borrador");
    });
    it(`${label}: botones del guion → «Cargar borrador» de ESE mensaje; el texto suelto no se adivina`, async () => {
      expect(N("Qué hacer").parameters.numberOutputs).toBe(16);
      expect(w.connections["Qué hacer"].main[14][0].node).toBe("Cargar borrador");
      expect(w.connections["Aplicar borrador"].main[0][0].node).toBe("Qué hacer");
      const cb = (data: string) => ({
        callback_query: {
          id: "q1",
          data,
          from: { id: 777 },
          message: { chat: { id: 777 }, message_id: 55, text: GUION }
        }
      });
      const out = await repartir([cb("sc:ok:hyperframes")]);
      expect(out.map((x: any) => x.route)).toEqual([13, 14]);
      expect(out[1]).toMatchObject({ key: "777:55", act: "ok:hyperframes", fb: "uno dos tres", mid: 55 });
      // responder a un guion con texto: mismo camino, con el mensaje al que responde
      const r = await repartir([
        {
          message: {
            chat: { id: 777 },
            message_id: 60,
            text: "más corto",
            reply_to_message: { message_id: 55, text: GUION }
          }
        }
      ]);
      expect(r[0]).toMatchObject({
        route: 14,
        key: "777:55",
        act: "text",
        text: "más corto",
        fb: "uno dos tres",
        mid: 60
      });
      // sin responder: «ok» o un cambio suelto NO se asignan a «el último guion»; se pide responder al concreto
      for (const t of ["ok", "más corto", "quita la última frase"]) {
        const x = (await repartir([{ message: { chat: { id: 777 }, message_id: 61, text: t } }]))[0];
        expect(x, t).toMatchObject({ route: 6, mid: 61 });
        expect(x.reply).toMatch(/Responde al mensaje del GUION/);
      }
      // una idea nueva sí es idea, y lleva su mensaje para responder en hilo
      expect(
        (
          await repartir([{ message: { chat: { id: 777 }, message_id: 62, text: "el precio del alquiler en Madrid" } }])
        )[0]
      ).toMatchObject({ route: 3, mid: 62 });
    });
    it(`${label}: dos sondeos solapados no procesan el mismo mensaje dos veces (clave atómica en la API antes de «Qué hacer»)`, async () => {
      expect(w.connections["Repartir"].main[0][0].node).toBe("Visto");
      expect(w.connections["Visto"].main[0][0].node).toBe("Solo nuevos");
      expect(w.connections["Solo nuevos"].main[0][0].node).toBe("Qué hacer");
      expect(N("Visto").parameters.url).toMatch(/\/v1\/auto\/seen$/);
      const out = await repartir([
        { message: { chat: { id: 777 }, message_id: 70, text: "el precio del alquiler" } },
        {
          callback_query: {
            id: "q9",
            data: "sc:chg",
            from: { id: 777 },
            message: { chat: { id: 777 }, message_id: 55, text: GUION }
          }
        }
      ]);
      expect(out.map((x: any) => x.seen)).toEqual(["m:777:70|3", "cb:q9|13", "cb:q9|14"]); // cada salida lleva su clave (un botón da dos rutas)
      // «Solo nuevos»: deja pasar lo fresco y descarta lo ya visto por otra ejecución
      const run = new Function("$", "$input", N("Solo nuevos").parameters.jsCode);
      const orig = out.map((json: any) => ({ json }));
      const keep = run((_n: string) => ({ all: () => orig }), {
        all: () => [{ json: { fresh: true } }, { json: { fresh: false } }, { json: { fresh: true } }]
      });
      expect(keep.map((x: any) => x.json.seen)).toEqual(["m:777:70|3", "cb:q9|14"]);
    });
    it(`${label}: repaso final: si el guion completado aún incumple puntos, avisa y lo vuelve a validar solo en esos puntos (máx. 2 veces) antes de enseñarlo`, () => {
      const cond = N("¿Quedan puntos?").parameters.conditions.conditions[0].leftValue.replace(/^=\{\{|\}\}$/g, "");
      const pass = (j: object) => new Function("$json", `return ${cond}`)(j);
      const base = {
        ok: false,
        problems: ["falta explicar el porqué"],
        script: "guion de más de veinte caracteres.",
        warn: ""
      };
      expect(pass(base)).toBe(true);
      expect(pass({ ...base, pass: 1 })).toBe(true);
      expect(pass({ ...base, pass: 2 })).toBe(false); // tras 2 repasos se enseña igualmente, con sus avisos
      expect(pass({ ...base, ok: true, problems: [] })).toBe(false);
      expect(pass({ ...base, warn: "Parado con /stop" })).toBe(false);
      expect(pass({ ...base, script: "" })).toBe(false);
      expect(N("Aviso: repaso").parameters.jsonBody).toMatch(
        /Guion completado[\s\S]*Lo vuelvo a validar solo en esos puntos[\s\S]*reply_parameters/
      );
      const rp = each("Preparar repaso", {
        after: "create",
        origin: "telegram",
        chat: "777",
        mid: 9,
        pass: 0,
        script: "guion",
        problems: ["falta X", "sobra Y"],
        topic: "tema",
        title: "T"
      });
      expect(rp).toMatchObject({
        after: "create",
        pass: 1,
        mid: 9,
        req: { script: "guion", fix: true, generated: true, topic: "tema", title: "T" }
      });
      expect(rp.req.change).toMatch(/REPASO FINAL[\s\S]*falta X; sobra Y[\s\S]*Corrige SOLO eso/);
      expect(
        each(
          "Leer cambio",
          { ok: false, script: "g", problems: ["p"] },
          { "Preparar cambio": { after: "create", origin: "telegram", chat: "1", pass: 1 } }
        ).pass
      ).toBe(1);
    });
    it(`${label}: «Aplicar borrador»: montar con el motor del botón, cambiar, descartar, «ok» a secas y cambios con el tema y el título del borrador`, () => {
      const d = {
        found: true,
        script: "palabra ".repeat(80).trim(),
        title: "Mi título",
        topic: "mi tema",
        brief: { scenes: [{ layout: "hero" }] }
      };
      const q = (o: object) => ({ "Qué hacer": { route: 14, chat: "777", mid: 55, ...o } });
      expect(each("Aplicar borrador", d, q({ act: "ok:hyperframes" }))).toMatchObject({
        route: 10,
        approved: true,
        engine: "hyperframes",
        title: "Mi título",
        topic: "mi tema",
        brief: d.brief,
        mid: 55
      });
      expect(each("Aplicar borrador", d, q({ act: "ok:native" }))).toMatchObject({ route: 10, engine: "native" });
      expect(each("Aplicar borrador", d, q({ act: "chg" }))).toMatchObject({ route: 6 });
      expect(each("Aplicar borrador", d, q({ act: "del" })).reply).toMatch(/descartado/);
      expect(each("Aplicar borrador", d, q({ act: "text", text: "ok" })).reply).toMatch(/Pulsa ⚡/);
      expect(each("Aplicar borrador", d, q({ act: "text", text: "ok con hyperframes" }))).toMatchObject({
        route: 10,
        engine: "hyperframes"
      });
      const c = each("Aplicar borrador", d, q({ act: "text", text: "explica también Barcelona" }));
      expect(c).toMatchObject({ route: 11, change: "explica también Barcelona", topic: "mi tema", title: "Mi título" });
      expect(each("Pedir reescritura (guion)", c).req).toMatchObject({
        topic: "mi tema",
        change: "explica también Barcelona"
      });
      // borrador no encontrado: se usa el guion del propio mensaje (sin título); sin nada, se avisa
      expect(each("Aplicar borrador", { found: false }, q({ act: "ok:native", fb: "uno dos tres" }))).toMatchObject({
        route: 10,
        script: "uno dos tres"
      });
      expect(each("Aplicar borrador", { found: false }, q({ act: "ok:native" })).reply).toMatch(/No encuentro/);
      // más de 277 palabras no se monta
      expect(
        each("Aplicar borrador", { found: true, script: "palabra ".repeat(300) }, q({ act: "ok:native" })).reply
      ).toMatch(/300 palabras/);
    });
    it(`${label}: el cambio y el motor viajan con el guion hasta el vídeo; la confirmación dice el motor elegido`, () => {
      const pc = each("Preparar creación", {
        route: 10,
        script: "g",
        engine: "hyperframes",
        title: "T",
        brief: { a: 1 },
        chat: "777"
      });
      expect(pc).toMatchObject({ engine: "hyperframes", title: "T", brief: { a: 1 } });
      expect(String(N("Crear vídeo").parameters.jsonBody)).toContain("engine: $json.engine");
      const say = (engine: string) =>
        new Function("$json", "$", N("Ver pausa").parameters.jsCode)({ halted: false }, () => ({
          item: { json: { route: 10, engine } }
        })).json.reply;
      expect(say("hyperframes")).toMatch(/HyperFrames[\s\S]*90 s/);
      expect(say("native")).toMatch(/nativo/);
      // Leer cambio conserva el mensaje y el tema para el borrador del guion nuevo
      const l = each(
        "Leer cambio",
        { ok: true, script: "guion", summary: "x", problems: [] },
        { "Preparar cambio": { after: "create", origin: "telegram", chat: "777", mid: 60, req: { topic: "mi tema" } } }
      );
      expect(l).toMatchObject({ mid: 60, topic: "mi tema" });
      expect(each("Primera revisión", { chat: "1", mid: 9, script: "guion", topic: "tema X" })).toMatchObject({
        mid: 9,
        req: { topic: "tema X" }
      });
    });
  }
});

describe("el guion llega limpio al chat", () => {
  for (const [label, raw] of [
    ["nube", text],
    ["local", localText]
  ] as const) {
    it(`${label}: una objeción solo del revisor (soft) no se enseña tras los repasos; una regla dura sí`, () => {
      const w = JSON.parse(raw);
      const code = w.nodes.find((x: any) => x.name === "Enviar guion").parameters.jsCode;
      const send = (j: object) =>
        (new Function("$json", "$getWorkflowStaticData", code) as any)(
          { chat: "1", script: "palabra ".repeat(80), ...j },
          () => ({})
        ).json.reply;
      expect(send({ ok: false, problems: ["tono"], soft: true, pass: 2 })).not.toMatch(/No he conseguido cumplir/);
      expect(send({ ok: false, problems: ["tono"], soft: true, pass: 0 })).toMatch(/No he conseguido cumplir/);
      expect(send({ ok: false, problems: ["cifras que nadie ha dado (9)"], soft: false, pass: 2 })).toMatch(
        /No he conseguido cumplir/
      );
      const leer = w.nodes.find((x: any) => x.name === "Leer cambio").parameters.jsCode;
      const l = (new Function("$json", "$", leer) as any)(
        { ok: false, script: "g", problems: ["x"], soft: true },
        (_n: string) => ({ item: { json: { after: "create", chat: "1", pass: 1 } } })
      ).json;
      expect(l).toMatchObject({ soft: true, pass: 1 });
    });
  }
});
