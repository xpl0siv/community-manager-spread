/** Contexto editorial: crear una publicación (idea, noticia, tema, guion) y revisar guiones. */
import { api, post } from "../core/api.js";
import { el, player, progressBar, toast } from "../core/dom.js";
import { tag } from "../core/format.js";
import { netNotice } from "../core/net.js";
import { keysOn } from "../core/prefs.js";
import { badge, deepLink, go, render } from "../core/router.js";
import { ui } from "../core/state.js";
import { contrastList, ttKit } from "./shared.js";

/** Reacción del mercado en cada hecho con fecha (p. ej. elecciones 2023 y 2026): fecha según la fuente y cifras de la serie. */
export const compareList = (cmp) =>
  el(
    "div",
    { class: "vm-checks" },
    el("h4", {}, `${cmp.title} · ${cmp.name}`),
    cmp.rows.map((r) =>
      el(
        "div",
        { class: r.confidence === "alta" ? "dim" : "rv-warn" },
        `${r.confidence === "alta" ? "✓" : "⚠"} ${r.label} (${r.date}, según ${r.source || "las fuentes"}): ${r.dayPct > 0 ? "+" : ""}${String(r.dayPct).replace(".", ",")} % en la sesión del ${r.sessionDate}${r.weekPct === undefined ? "" : ` · 5 ses. ${r.weekPct > 0 ? "+" : ""}${String(r.weekPct).replace(".", ",")} %`}${r.monthPct === undefined ? "" : ` · 21 ses. ${r.monthPct > 0 ? "+" : ""}${String(r.monthPct).replace(".", ",")} %`}`
      )
    )
  );

/** Qué se buscó (consultas planificadas a partir del texto y la 2.ª ronda con los nombres nuevos): plegado, para poder comprobarlo. */
export const planLine = (plan) =>
  plan && ((plan.searched && plan.searched.length) || plan.model)
    ? el(
        "details",
        { class: "vm-warns" },
        el(
          "summary",
          {},
          "Búsquedas realizadas",
          el(
            "span",
            { class: "dim" },
            ` · ${(plan.searched || []).length}${plan.model && plan.model.used ? " · con el modelo local" : ""}`
          )
        ),
        plan.model
          ? el(
              "p",
              { class: plan.model.used ? "dim" : "rv-warn" },
              plan.model.used
                ? `Modelo local: ${
                    [
                      plan.model.instruments.length ? `valores a graficar: ${plan.model.instruments.join(", ")}` : "",
                      plan.model.events.length ? `hechos a fechar: ${plan.model.events.join(", ")}` : ""
                    ]
                      .filter(Boolean)
                      .join(" · ") || "plan de consultas"
                  }`
                : `Sin el modelo local (${plan.model.reason || "no disponible"}): se buscó con reglas.`
            )
          : null,
        plan.entities && plan.entities.length
          ? el("p", { class: "dim" }, `Entidades detectadas: ${plan.entities.join(", ")}`)
          : null,
        (plan.searched || []).map((s) =>
          el(
            "div",
            { class: s.error ? "rv-warn" : "dim" },
            `${s.round === 2 ? "↪ 2.ª ronda" : "1.ª ronda"} · «${s.q}» → ${s.error ? `falló (${s.error})` : `${s.n} nuevas`}`
          )
        )
      )
    : null;

/**
 * Ayuda cuando Ollama no responde o falta el modelo: qué pasa, cómo arrancarlo (comandos para copiar), comprobación automática cada 4 s y
 * «Comprobar de nuevo» / «Reintentar». El panel no puede arrancar programas de tu equipo: lo arrancas tú y él detecta que ya responde.
 */
export function ollamaPanel(st, { onRetry, retryLabel = "Reintentar" }) {
  const box = el("div", { class: "card attn ol", role: "alert" });
  let cur = st,
    note = "",
    busy = false,
    retrying = false;
  const ok = () => cur.reachable && cur.modelInstalled;
  const cmd = (text) =>
    el(
      "div",
      { class: "ol-cmd" },
      el("code", {}, text),
      el(
        "button",
        {
          class: "ghost",
          type: "button",
          "aria-label": `Copiar: ${text}`,
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast("Copiado");
            } catch {
              toast("No se pudo copiar: selecciónalo a mano", true);
            }
          }
        },
        "Copiar"
      )
    );
  const draw = () => {
    const m = cur.model || "<modelo>";
    const title = ok()
      ? "✓ Ollama ya responde"
      : cur.problem === "model_missing"
        ? `Falta el modelo «${cur.model}» en Ollama`
        : cur.problem === "not_configured"
          ? "No hay ningún modelo configurado"
          : cur.problem === "not_allowed"
            ? "La dirección de Ollama no está permitida"
            : cur.problem === "auth"
              ? "El servidor del modelo rechazó la clave de API"
              : "No se pudo contactar con Ollama";
    const why = ok()
      ? `Responde en ${cur.host} y tiene «${cur.model}».`
      : cur.problem === "model_missing"
        ? `Ollama responde, pero no tiene «${cur.model}».${cur.models.length ? ` Instalados: ${cur.models.join(", ")}.` : ""}`
        : cur.problem === "not_configured"
          ? "Define OLLAMA_MODEL en tu .env o docker.env con uno de los modelos instalados."
          : cur.problem === "not_allowed" || cur.problem === "auth"
            ? cur.detail || ""
            : `El guion lo escribe Ollama y no responde en ${cur.host}${cur.detail ? ` (${cur.detail})` : ""}. Se ha parado tras 3 intentos para no dejarte esperando.`;
    const steps = ok()
      ? []
      : cur.problem === "model_missing"
        ? [
            el("p", {}, "Descarga el modelo (una sola vez) y vuelve aquí:"),
            cmd(`ollama pull ${m}`),
            cur.models.length
              ? el(
                  "p",
                  { class: "dim" },
                  `O cambia OLLAMA_MODEL en tu .env / docker.env a uno de los instalados y reinicia.`
                )
              : null
          ]
        : cur.problem === "not_configured"
          ? [el("p", {}, "Mira qué modelos tienes:"), cmd("ollama list")]
          : cur.problem === "not_allowed"
            ? []
            : cur.problem === "auth"
              ? [el("p", {}, "En Windows, desde la carpeta del proyecto:"), cmd(".\\scripts\\start-system.ps1")]
              : [
                  el(
                    "p",
                    {},
                    "1. Arranca Ollama: abre la aplicación Ollama (icono de la bandeja de Windows) o ejecuta en una terminal:"
                  ),
                  cmd("ollama serve"),
                  el("p", {}, "2. Comprueba que responde y que ves tu modelo:"),
                  cmd("ollama list"),
                  el("p", { class: "dim" }, "Si usas el Ollama de Docker:"),
                  cmd("docker compose -f docker-compose.full.yml --env-file docker.env --profile ollama up -d ollama")
                ];
    box.replaceChildren(
      ...[
        el("h3", { class: "ol-t" }, title),
        el("p", {}, why),
        ...steps,
        el(
          "div",
          { class: "row" },
          el(
            "button",
            { type: "button", disabled: busy, onclick: () => check(true) },
            busy ? "Comprobando…" : "Comprobar de nuevo"
          ),
          el(
            "button",
            {
              type: "button",
              class: "on",
              disabled: !ok() || retrying,
              onclick: async () => {
                retrying = true;
                draw();
                try {
                  await onRetry();
                } catch (e) {
                  toast(e.message, true);
                  retrying = false;
                  draw();
                }
              }
            },
            retrying ? "Reintentando…" : retryLabel
          ),
          el(
            "span",
            { class: "dim", role: "status" },
            note || (ok() ? "Listo: pulsa «" + retryLabel + "»." : "Se comprueba solo cada 4 s.")
          )
        )
      ].filter(Boolean)
    );
  };
  const check = async (manual) => {
    if (busy || retrying) return;
    busy = true;
    if (manual) draw();
    try {
      cur = await api("/v1/admin/ollama/status");
      note = manual && !ok() ? "Sigue sin responder." : "";
    } catch (e) {
      note = e.message;
    }
    busy = false;
    if (box.isConnected) draw();
  };
  draw();
  let misses = 0;
  const t = setInterval(() => {
    if (!box.isConnected) {
      // aún no está en la página (se está montando) o ya se quitó: se detiene si ya estuvo montado o si nunca llegó a montarse
      // (una caja sustituida antes del primer tic quedaría con su temporizador vivo para siempre)
      if (box.dataset.mounted || ++misses >= 3) clearInterval(t);
      return;
    }
    box.dataset.mounted = "1";
    if (!ok()) check(false);
  }, 4000);
  return box;
}

export async function nueva() {
  const root = el("div", { class: "nw" });
  // cuentas con contexto guardado: se elige cuál se aplica al guion de ESTE vídeo (por defecto, la marcada como predeterminada)
  const ctxAccounts = await api("/v1/admin/accounts").then(
    (r) => r.items.filter((a) => a.context),
    () => []
  );
  const W = {
    ctx: "",
    // casillas de la creación: sin imágenes de fondo (marcada por defecto) y parallax (desmarcada; solo con imágenes)
    noImages: true,
    parallax: false,
    dossier: null,
    topicv: null,
    step: "source",
    mode: "catalog",
    q: "",
    feeds: [],
    cats: [],
    category: "",
    sort: "grade",
    items: null,
    art: null,
    busy: "",
    err: "",
    created: null,
    child: null,
    ollama: null,
    draft: { url: "", topic: "", title: "", body: "", lang: "" }
  };
  root.cleanup = () => {
    W.child?.cleanup?.();
  };
  const STEPS = [
    ["S", "Fuente"],
    ["P", "Guion IA"],
    ["R", "Revisar"],
    ["E", "Renderizar"],
    ["A", "Aprobar"],
    ["D", "Publicar"]
  ];
  const cur = () => (W.step === "source" ? 0 : W.step === "pick" ? 0 : W.step === "confirm" ? 0 : 1);
  const clean = (a) => a.filter((x) => x != null && x !== false);
  const track = () =>
    el(
      "div",
      { class: "rv-track" },
      STEPS.map(([k, n], i) =>
        el(
          "div",
          {
            class: `rv-step ${i === cur() && !W.created ? "on" : ""} ${W.created ? "done" : i < cur() ? "done" : ""}`
          },
          el("span", { class: "rv-k" }, W.created ? "✓" : k),
          el("span", { class: "rv-n" }, n)
        )
      )
    );
  const go = async (fn) => {
    W.busy = "x";
    W.err = "";
    paint();
    try {
      await fn();
    } catch (e) {
      W.err = e.message;
    }
    W.busy = "";
    paint();
  };
  const MODES = [
    ["catalog", "Catálogo de feeds"],
    ["mine", "Mis feeds"],
    ["url", "URL"],
    ["topic", "Tema"],
    ["sports", "Deportes"],
    ["text", "Mi propio texto"]
  ];

  const SORTS = [
    ["grade", "Nota (mejores primero)"],
    ["category", "Categoría"],
    ["title", "Nombre (A–Z)"],
    ["country", "País o tema"]
  ];
  const CAT_ES = {
    economy: "Economía",
    politics: "Política",
    society: "Sociedad",
    local: "Local",
    sports: "Deportes",
    technology: "Tecnología",
    world: "Mundo",
    culture: "Cultura",
    science: "Ciencia",
    other: "Otros",
    general: "General"
  };
  const catName = (c) => CAT_ES[c] || c;
  const loadFeeds = async () => {
    const u = new URLSearchParams({ grade: "usable", size: "30", sort: W.sort });
    if (W.q) u.set("q", W.q);
    if (W.category) u.set("category", W.category);
    if (W.mode === "mine") {
      u.set("subscribed", "1");
      u.set("grade", "all");
    }
    const r = await api(`/v1/admin/feeds?${u}`);
    W.feeds = r.items;
    W.cats = r.categories;
  };
  const openFeed = (body) =>
    go(async () => {
      W.items = (await post("/v1/admin/sources/feed", body)).items;
      W.step = "pick";
      if (!W.items.length) throw new Error("El feed no tiene entradas.");
    });
  const openArticle = (token) =>
    go(async () => {
      W.art = await post("/v1/admin/sources/resolve", { token });
      W.step = "confirm";
    });
  // Antes de crear: si Ollama no responde se explica aquí (con cómo arrancarlo) en vez de crear un vídeo que fallará.
  const ensureOllama = async (again) => {
    const st = await api("/v1/admin/ollama/status");
    if (st.reachable && st.modelInstalled) {
      W.ollama = null;
      return true;
    }
    W.ollama = { st, again };
    return false;
  };
  /** Selector del contexto del canal para este vídeo. Vacío = el predeterminado. */
  const ctxPicker = (o = {}) => {
    const def = ctxAccounts.find((a) => a.context.default);
    const sel = el(
      "select",
      { "aria-label": "Contexto del canal para este vídeo" },
      el(
        "option",
        { value: "" },
        def ? `Predeterminado · ${def.label} (${def.context.seconds} s)` : "Predeterminado (ninguno definido)"
      ),
      el("option", { value: "none" }, "Sin contexto"),
      ctxAccounts.map((a) => el("option", { value: a.id }, `${a.platform} · ${a.label} (${a.context.seconds} s)`))
    );
    sel.value = W.ctx;
    sel.addEventListener("change", () => (W.ctx = sel.value));
    return el(
      "div",
      { class: "vm-f" },
      el(
        "span",
        { class: "vm-l" },
        "Contexto del canal",
        el("span", { class: "dim" }, " · plantilla de enfoque y duración del guion")
      ),
      sel,
      ctxAccounts.length
        ? null
        : el("span", { class: "dim" }, "Aún no hay contexto guardado: créalo en Cuentas → «Contexto»."),
      o.tutorial ? null : visualsPicker() // un tutorial nunca lleva fotos de fondo
    );
  };
  const ctxBody = (o = {}) => ({
    ...(W.ctx ? { context: W.ctx } : {}),
    ...(o.tutorial ? {} : { visuals: { images: !W.noImages, parallax: !W.noImages && W.parallax } })
  });
  /** Casillas de fondos para ESTE vídeo. Se pueden cambiar luego en el editor (Fondos). */
  const visualsPicker = () => {
    const chk = (checked, disabled, onChange, label, hint) => {
      const c = el("input", { type: "checkbox", disabled: disabled ? "" : null });
      c.checked = checked;
      c.addEventListener("change", () => onChange(c.checked));
      return el("label", { class: "tt-chk" }, c, el("span", {}, label), el("span", { class: "dim" }, hint));
    };
    const par = chk(
      W.parallax && !W.noImages,
      W.noImages,
      (v) => (W.parallax = v),
      "Parallax",
      " · profundidad sobre las fotos (motor nativo)"
    );
    const noImg = chk(
      W.noImages,
      false,
      (v) => {
        W.noImages = v;
        const box = par.querySelector("input");
        box.disabled = v;
        if (v) box.checked = false;
        else box.checked = W.parallax;
      },
      "Sin imágenes de fondo",
      " · solo fondo animado y escenas"
    );
    return el("div", { class: "vm-f vm-vis", role: "group", "aria-label": "Fondos del vídeo" }, noImg, par);
  };
  const create = () =>
    go(async () => {
      if (!(await ensureOllama(create))) return;
      const r = W.art.token ? await post("/v1/admin/sources/create", { token: W.art.token, ...ctxBody() }) : null;
      await startFollow(r.id);
    });
  const startFollow = async (id) => {
    W.created = id;
    W.step = "follow";
    W.child = await revision({ focus: id });
  };

  const sourceStep = () => {
    const tabs = el(
      "div",
      { class: "fm-chips" },
      MODES.map(([m, l]) =>
        el(
          "button",
          {
            class: `chip ${W.mode === m ? "on" : ""}`,
            onclick: () => {
              W.mode = m;
              W.dossier = null;
              W.topicv = null;
              W.q = "";
              W.err = "";
              if (m === "catalog" || m === "mine") go(loadFeeds);
              else paint();
            }
          },
          l
        )
      )
    );
    let body;
    if (W.mode === "catalog" || W.mode === "mine") {
      const q = el("input", {
        type: "search",
        placeholder: W.mode === "mine" ? "Filtrar tus feeds suscritos…" : "Buscar feed por nombre, país o tema…",
        "aria-label": W.mode === "mine" ? "Filtrar tus feeds suscritos" : "Buscar feed por nombre, país o tema",
        value: W.q,
        class: "fm-search",
        autocomplete: "off"
      });
      // Búsqueda «en el sitio»: solo se rehace la lista. El campo no se vuelve a crear (no pierde el foco ni lo escrito) y la pantalla no
      // se bloquea; si llegan respuestas fuera de orden, solo vale la última.
      const status = el("span", { class: "dim fm-status", role: "status" });
      const listBox = el("div", {});
      let t,
        seq = 0;
      const draw = () =>
        listBox.replaceChildren(
          W.feeds.length
            ? el("div", { class: "nw-list" }, rowsOf())
            : el(
                "p",
                { class: "dim" },
                W.mode === "mine"
                  ? "Aún no tienes feeds suscritos (pestaña Feeds)."
                  : "Ningún feed coincide: prueba otra categoría o búsqueda."
              )
        );
      const refresh = async () => {
        const mine = ++seq;
        status.textContent = "Buscando…";
        try {
          await loadFeeds();
        } catch (e) {
          if (mine === seq) status.textContent = e.message;
          return;
        }
        if (mine !== seq) return;
        status.textContent = "";
        draw();
      };
      q.addEventListener("input", () => {
        clearTimeout(t);
        t = setTimeout(() => {
          W.q = q.value.trim();
          refresh();
        }, 250);
      });
      q.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          clearTimeout(t);
          W.q = q.value.trim();
          refresh();
        }
      });
      const catSel = el(
        "select",
        { "aria-label": "Filtrar por categoría" },
        el("option", { value: "" }, "Todas las categorías"),
        W.cats.map((c) => el("option", { value: c }, catName(c)))
      );
      catSel.value = W.category;
      catSel.addEventListener("change", () => {
        W.category = catSel.value;
        refresh();
      });
      const sortSel = el(
        "select",
        { "aria-label": "Ordenar los feeds por" },
        SORTS.map(([v, l]) => el("option", { value: v }, `Ordenar: ${l}`))
      );
      sortSel.value = W.sort;
      sortSel.addEventListener("change", () => {
        W.sort = sortSel.value;
        refresh();
      });
      // ordenado por categoría, la lista se agrupa con un encabezado por categoría
      const rowsOf = () => {
        const out = [];
        let last = null;
        for (const f of W.feeds) {
          if (W.sort === "category" && f.category !== last) {
            last = f.category;
            out.push(el("h3", { class: "nw-grp" }, catName(f.category)));
          }
          out.push(
            el(
              "button",
              { class: "nw-item", onclick: () => openFeed({ feedId: f.id }) },
              el(
                "span",
                { class: `gb g-${f.grade || "none"}`, title: f.grade ? `Nota ${f.grade}` : "Sin validar" },
                f.grade || "—"
              ),
              el("span", { class: "nw-t" }, f.subscribed ? "★ " : "", f.title),
              el(
                "span",
                { class: "dim nw-m" },
                el("span", { class: "tag" }, catName(f.category)),
                ` ${f.lang || "?"} · ${f.country || f.groups[0] || ""}`
              )
            )
          );
        }
        return out;
      };
      draw();
      body = el(
        "div",
        {},
        el("div", { class: "row" }, el("div", { class: "fm-searchbox" }, q), catSel, sortSel),
        status,
        listBox
      );
    } else if (W.mode === "url") {
      const u = el("input", {
        type: "url",
        placeholder: "https://… (URL de una noticia o de un feed RSS/Atom)",
        "aria-label": "URL de una noticia o de un feed",
        class: "fm-search",
        autocomplete: "off",
        value: W.draft.url
      });
      u.addEventListener("input", () => (W.draft.url = u.value));
      const run = () =>
        go(async () => {
          const r = await post("/v1/admin/sources/url", { url: u.value.trim() });
          if (r.kind === "feed") {
            W.items = r.items;
            W.step = "pick";
          } else {
            W.art = r;
            W.step = "confirm";
          }
        });
      u.addEventListener("keydown", (e) => {
        if (e.key === "Enter") run();
      });
      body = el("div", { class: "row" }, u, el("button", { class: "on", onclick: run }, "Cargar"));
    } else if (W.mode === "sports") {
      // Previa (con estimación propia de probabilidades) o resumen de la jornada: el guion lo escribe el código con los datos de la fuente y la
      // persona lo revisa/edita ANTES de crear el vídeo; las escenas de datos (previa, jornada, resultados) salen del propio guion.
      const S = (W.sp = W.sp || { kind: "previa", league: "La Liga", brief: null, titleEdit: "" });
      const lg = el("input", {
        type: "text",
        class: "fm-search",
        maxlength: 60,
        "aria-label": "Liga o competición",
        placeholder: "La Liga, Premier League, NBA, Euroliga…"
      });
      lg.value = S.league;
      lg.addEventListener("input", () => (S.league = lg.value));
      const kinds = el(
        "div",
        { class: "fm-chips" },
        [
          ["previa", "Previa con probabilidades"],
          ["resumen", "Resumen de la jornada"]
        ].map(([k, l]) =>
          el(
            "button",
            {
              class: `chip ${S.kind === k ? "on" : ""}`,
              "aria-pressed": String(S.kind === k),
              onclick: () => {
                S.kind = k;
                S.brief = null;
                paint();
              }
            },
            l
          )
        )
      );
      const propose = () =>
        go(async () => {
          if (S.league.trim().length < 3) throw new Error("Escribe la liga (mínimo 3 letras).");
          S.brief = await post("/v1/admin/sports/brief", { kind: S.kind, league: S.league.trim() });
          S.titleEdit = S.brief.title;
        });
      const createSports = (ta, ti) =>
        go(async () => {
          const r = await post("/v1/admin/topic/script", {
            script: ta.value,
            ...(ti.value.trim() ? { title: ti.value.trim() } : {}),
            ...ctxBody(),
            context: "none"
          });
          S.brief = null;
          await startFollow(r.id);
        });
      let card = null;
      if (S.brief) {
        const ta = el("textarea", {
          rows: 12,
          class: "fm-search fm-topic",
          "aria-label": "Guion propuesto (editable)"
        });
        ta.value = S.brief.script;
        const ti = el("input", {
          type: "text",
          class: "fm-search",
          maxlength: 100,
          "aria-label": "Título del vídeo"
        });
        ti.value = S.titleEdit;
        card = el(
          "div",
          { class: "card", role: "group", "aria-label": "Guion propuesto" },
          el("h3", {}, S.kind === "previa" ? "Previa · estimación propia, no son cuotas" : "Resumen de la jornada"),
          el(
            "p",
            { class: "dim" },
            `${S.brief.words} palabras · ≈ ${S.brief.seconds} s de voz. Escrito por plantillas con los datos de la fuente (sin modelo): puedes editarlo; el vídeo lo locuta tal cual. No habla de VAR, lesiones ni cuotas porque la fuente no los trae.`
          ),
          el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, "Título"), ti),
          ta,
          visualsPicker(),
          el("button", { class: "on", onclick: () => createSports(ta, ti) }, "Crear vídeo con este guion")
        );
      }
      body = el(
        "div",
        { class: "nw-text" },
        kinds,
        el("div", { class: "row" }, lg, el("button", { class: "on", onclick: propose }, "Proponer guion")),
        el(
          "p",
          { class: "dim" },
          "Datos de ESPN y Euroliga (fuentes no oficiales). La previa es una estimación de este sistema, no una predicción fiable."
        ),
        card
      );
    } else if (W.mode === "topic") {
      const u = el("textarea", {
        rows: 2,
        placeholder:
          "Escribe un tema, pega un texto… o escribe el GUION COMPLETO y pulsa «Usar como guion»: se locuta tal cual",
        "aria-label": "Tema, texto a investigar o guion completo",
        class: "fm-search fm-topic",
        autocomplete: "off",
        maxlength: 6000
      });
      u.value = W.draft.topic || "";
      // un texto largo con frases parece un guion completo: se sugiere usarlo tal cual (ingesta directa, sin modelo)
      const looksScript = (s) => s.trim().split(/\s+/).length >= 40 && /[.!?…]\s/.test(s);
      const hint = el(
        "p",
        { class: "dim fm-hint", role: "status" },
        "Parece un guion completo: «Usar como guion» lo convierte en vídeo tal cual, sin reescribirlo."
      );
      hint.hidden = !looksScript(u.value);
      u.addEventListener("input", () => {
        W.draft.topic = u.value;
        hint.hidden = !looksScript(u.value);
      });
      const useScript = () =>
        go(async () => {
          const p = await post("/v1/admin/topic/script/preview", { script: u.value });
          if (p.words < p.range[0] || p.words > p.range[1])
            throw new Error(`El guion debe tener entre ${p.range[0]} y ${p.range[1]} palabras (tiene ${p.words}).`);
          W.lit = { ...p, tutorial: p.concepts.length > 0, titleEdit: "" };
          W.tut = null;
          W.dossier = null;
          W.topicv = null;
        });
      const createLiteral = () =>
        go(async () => {
          const r = await post("/v1/admin/topic/script", {
            script: u.value,
            tutorial: !!W.lit.tutorial,
            ...(W.lit.titleEdit.trim() ? { title: W.lit.titleEdit.trim() } : {}),
            ...ctxBody({ tutorial: W.lit.tutorial && W.lit.concepts.length > 0 }),
            context: "none"
          });
          W.lit = null;
          await startFollow(r.id);
        });
      const literalCard = () => {
        const L = W.lit;
        if (!L) return null;
        const ti = el("input", {
          type: "text",
          maxlength: 100,
          class: "fm-search",
          "aria-label": "Título del vídeo",
          placeholder: L.title
        });
        ti.value = L.titleEdit;
        ti.addEventListener("input", () => (L.titleEdit = ti.value));
        const tut = el("input", { type: "checkbox", id: "lit-tut" });
        tut.checked = L.tutorial;
        tut.addEventListener("change", () => {
          L.tutorial = tut.checked;
          paint();
        });
        return el(
          "div",
          { class: "card", role: "group", "aria-label": "Guion completo" },
          el("h3", {}, "Guion completo · se locuta tal cual"),
          el(
            "p",
            { class: "dim" },
            `${L.words} palabras · ≈ ${L.seconds} s de voz. No pasa por el modelo: ni se reescribe ni se contrasta. Las escenas, cifras y mapas salen del propio guion.`
          ),
          field("Título", ti, "vacío = la primera frase"),
          L.concepts.length
            ? el(
                "label",
                { class: "tt-chk", for: "lit-tut" },
                tut,
                el("span", {}, "Vídeo de clase"),
                el(
                  "span",
                  { class: "dim" },
                  ` · escenas ilustradas de ${L.concepts.map((c) => c.label).join(", ")}, sin fotos de fondo`
                )
              )
            : null,
          // el contexto del canal solo guía al modelo: con un guion literal no aplica (solo quedan los fondos)
          L.tutorial && L.concepts.length > 0 ? null : visualsPicker(),
          el("button", { class: "on", onclick: createLiteral }, "Crear vídeo con este guion")
        );
      };
      const run = () =>
        go(async () => {
          const r = await post("/v1/admin/sources/news", { q: u.value.trim() });
          W.items = r.items;
          W.plan = r.plan || null;
          W.netTopic = r.net || null;
          // sin resultados Y con fallos de red: no es «prueba otras palabras», es la conexión: se queda aquí con el botón de repetir
          if (!W.items.length && W.netTopic && W.netTopic.failed > 0) {
            W.step = "source";
            return;
          }
          W.step = "pick";
          if (!W.items.length) throw new Error("Sin resultados: prueba con otras palabras.");
        });
      W.rerunTopic = run;
      u.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          run();
        }
      });
      // Formato de bolsa: del tema a un dossier con hechos con fecha verificados contra series de precios reales (la persona lo revisa antes de crear)
      const analyze = (ranking) =>
        go(async () => {
          const q = u.value.trim();
          if (q.length < 3) throw new Error("Escribe un tema (mínimo 3 letras).");
          W.dossier = await post("/v1/admin/sources/dossier", { q, ranking });
          W.dossier.q = q; // el texto original: si la propuesta caduca se rehace con él, no con el título
          W.topicv = null; // solo una propuesta a la vez: la de bolsa sustituye a la verificada
        });
      const createDossier = () =>
        go(async () => {
          if (!(await ensureOllama(createDossier))) return;
          // se manda también el tema: si la propuesta caducó, el servidor la rehace y sigue (no hay que volver a empezar)
          const logoSite = W.logoIn && W.logoIn.value.trim();
          const r = await post("/v1/admin/sources/dossier/create", {
            token: W.dossier.token,
            q: W.dossier.q || W.dossier.dossier.topic,
            ...(logoSite ? { logoSite } : {}),
            ...ctxBody()
          });
          W.dossier = null;
          W.logoIn = null;
          if (r.degraded && r.notes && r.notes.length) toast(r.notes.join(" "));
          await startFollow(r.id);
        });
      // Tema verificado: el modelo coteja los hechos entre fuentes reales y propone informe + guion; la persona revisa ANTES de crear el vídeo
      const verifyTopicFn = () =>
        go(async () => {
          const q = u.value.trim();
          if (q.length < 3) throw new Error("Escribe un tema (mínimo 3 letras).");
          W.topicv = await post("/v1/admin/topic/verify", { q });
          W.topicv.q = q; // el texto original: si la propuesta caduca se rehace con él, no con el título
          W.dossier = null; // solo una propuesta a la vez
        });
      const createTopicv = () =>
        go(async () => {
          if (!(await ensureOllama(createTopicv))) return;
          // se manda también el tema: si la propuesta caducó, el servidor la rehace y sigue (no hay que volver a empezar)
          const r = await post("/v1/admin/topic/create", {
            token: W.topicv.token,
            q: W.topicv.q || W.topicv.topic,
            ...ctxBody()
          });
          W.topicv = null;
          if (r.notes && r.notes.length) toast(r.notes.join(" "));
          await startFollow(r.id);
        });
      const dd = W.dossier?.dossier;
      const sgn = (n) =>
        `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)
          .toFixed(Math.abs(n) >= 10 ? 0 : 1)
          .replace(".", ",")} %`;
      // propuesta de tema verificado: hechos clasificados por el cotejo + informe + guion borrador + fuentes
      const tv = W.topicv;
      const tvv = tv ? tv.verification : null;
      const claimLine = (c, mark, cls) =>
        el(
          "div",
          { class: cls },
          `${mark} ${c.date ? `${c.date} · ` : ""}${c.statement}${
            c.sources && c.sources.length > 1 ? ` · ${c.sources.length} fuentes` : ""
          }`
        );
      // Tutorial de conceptos de bolsa (tema libre SIN contraste de fuentes): se eligen 2-3 conceptos del catálogo (hasta 4) y se crea un vídeo
      // explicativo con una escena ilustrada por concepto
      const openTutorial = () =>
        go(async () => {
          if (!W.tutCat) W.tutCat = await api("/v1/admin/topic/concepts");
          W.tut = { sel: [] };
          W.lit = null;
          W.dossier = null;
          W.topicv = null;
        });
      const createTutorial = () =>
        go(async () => {
          if (!W.tut || !W.tut.sel.length) throw new Error("Elige al menos un concepto.");
          if (!(await ensureOllama(createTutorial))) return;
          const r = await post("/v1/admin/topic/tutorial", {
            concepts: W.tut.sel,
            q: u.value.trim(),
            ...(W.tut.example ? { example: W.tut.example } : {}),
            ...ctxBody()
          });
          W.tut = null;
          W.tutCourse = null; // el plan de curso marcará este episodio como hecho la próxima vez
          await startFollow(r.id);
        });
      const tutorialCard = () => {
        if (!W.tut || !W.tutCat) return null;
        const sel = W.tut.sel,
          cat = W.tutCat;
        const items = cat.families.flatMap((f) => f.items);
        const byId = (id) => items.find((c) => c.id === id);
        // prerrequisitos: lo que un concepto elegido da por sabido y no está en la selección (aviso con atajo, no bloquea)
        const missing = sel.flatMap((id) =>
          (byId(id)?.requires ?? [])
            .filter((r) => !sel.includes(r) && byId(r))
            .map((r) => ({ of: byId(id).label, id: r, label: byId(r).label }))
        );
        const realOk = sel.some((id) => byId(id)?.real);
        if (!realOk) W.tut.example = "";
        const exSel = el(
          "select",
          { "aria-label": "Ejemplo real con velas de un valor", disabled: realOk ? null : "" },
          el("option", { value: "" }, "Sin ejemplo real (velas de ilustración)"),
          (cat.examples ?? []).map((e) => el("option", { value: e.id }, e.label))
        );
        exSel.value = W.tut.example ?? "";
        exSel.addEventListener("change", () => (W.tut.example = exSel.value));
        // plan de curso: episodios en orden (se carga al abrirlo); «Usar» rellena la selección con ese episodio
        const course = W.tutCourse;
        const coursePanel = el(
          "details",
          {
            class: "tut-course",
            open: W.tutCourseOpen ? "" : null,
            ontoggle: (ev) => {
              W.tutCourseOpen = ev.target.open;
              // un repintado vuelve a crear el desplegable abierto (y dispara «toggle»): una sola petición a la vez
              if (W.tutCourseOpen && !W.tutCourse && !W.tutCourseLoading) {
                W.tutCourseLoading = true;
                go(async () => {
                  try {
                    W.tutCourse = await api("/v1/admin/topic/course");
                  } finally {
                    W.tutCourseLoading = false;
                  }
                });
              }
            }
          },
          el(
            "summary",
            {},
            "Plan de curso",
            course ? el("span", { class: "dim" }, ` · ${course.done}/${course.total} hechos`) : null
          ),
          course
            ? el(
                "ol",
                { class: "tut-eps" },
                course.episodes.map((e) =>
                  el(
                    "li",
                    { class: e.done ? "done" : "" },
                    el("span", { class: "tut-ep-t" }, e.labels.join(" · ")),
                    el("span", { class: "dim" }, ` · ${e.familyLabel}, nivel ${e.level}${e.done ? " · hecho" : ""}`),
                    el(
                      "button",
                      {
                        class: "sm",
                        "aria-label": `Usar el episodio ${e.n}: ${e.labels.join(", ")}`,
                        onclick: () => {
                          W.tut.sel = [...e.ids];
                          paint();
                        }
                      },
                      "Usar"
                    )
                  )
                )
              )
            : el("p", { class: "dim" }, "Cargando…")
        );
        const toggle = (id, on) => {
          W.tut.sel = on ? [...sel.filter((x) => x !== id), id].slice(0, cat.maxExtended) : sel.filter((x) => x !== id);
          if (on && sel.length >= cat.maxExtended) toast(`Como máximo ${cat.maxExtended} conceptos por vídeo.`, true);
          paint();
        };
        return el(
          "div",
          { class: "card", role: "group", "aria-label": "Conceptos a explicar" },
          el("h3", {}, "Tutorial de bolsa · elige los conceptos"),
          el(
            "p",
            { class: "dim" },
            `Lo ideal son 2-3 conceptos (hasta ${cat.maxExtended}). Tema libre: no se contrastan fuentes; cada concepto se dibuja como ilustración en su escena. Si escribes algo arriba, será el título del vídeo.`
          ),
          cat.families.map((f) =>
            el(
              "fieldset",
              { class: "tut-fam" },
              el("legend", {}, f.label),
              f.items.map((c) => {
                const cb = el("input", { type: "checkbox", id: `tut-${c.id}` });
                cb.checked = sel.includes(c.id);
                cb.addEventListener("change", () => toggle(c.id, cb.checked));
                return el(
                  "label",
                  { class: "tut-it", for: `tut-${c.id}`, title: c.def },
                  cb,
                  el("span", {}, c.label),
                  el("span", { class: "dim" }, ` · nivel ${c.level}`)
                );
              })
            )
          ),
          sel.length > 3
            ? el(
                "p",
                { class: "rv-warn", role: "status" },
                "Con 4 conceptos el vídeo se alarga: funciona mejor con 2-3."
              )
            : null,
          missing.length
            ? el(
                "div",
                { class: "rv-warn tut-pre", role: "status" },
                el("span", {}, "Requisitos previos: "),
                missing.map((m) =>
                  el(
                    "span",
                    { class: "tut-pre-it" },
                    `«${m.of}» da por sabido «${m.label}» `,
                    sel.length < cat.maxExtended
                      ? el("button", { class: "sm", onclick: () => toggle(m.id, true) }, `Añadir «${m.label}»`)
                      : null
                  )
                ),
                el("span", { class: "dim" }, " Si tu audiencia ya lo conoce, el guion solo lo mencionará.")
              )
            : null,
          el(
            "label",
            { class: "vm-f" },
            el(
              "span",
              { class: "vm-l" },
              "Ejemplo real",
              el(
                "span",
                { class: "dim" },
                realOk
                  ? " · velas diarias de verdad en los indicadores (medias, bandas, MACD, RSI, estocástico, volumen)"
                  : " · solo para indicadores que se calculan de los precios"
              )
            ),
            exSel
          ),
          coursePanel,
          ctxPicker({ tutorial: true }),
          el(
            "button",
            { class: "on", disabled: sel.length ? null : "", onclick: createTutorial },
            sel.length ? `Crear tutorial (${sel.length})` : "Elige un concepto"
          )
        );
      };
      body = el(
        "div",
        {},
        el(
          "div",
          { class: "row" },
          u,
          el("button", { class: "on", onclick: run }, "Buscar noticias"),
          el(
            "button",
            {
              onclick: useScript,
              title: "Tu texto es el guion: se locuta y se monta tal cual, sin pasar por el modelo"
            },
            "Usar como guion"
          ),
          el(
            "button",
            {
              onclick: () => analyze(false),
              title: "Analiza el tema, detecta valores y hechos con fecha y los contrasta con precios reales"
            },
            "Bolsa: analizar tema"
          ),
          el(
            "button",
            {
              onclick: verifyTopicFn,
              title:
                "Investiga el tema en fuentes reales; el modelo coteja los hechos entre ellas (corroborado / una sola fuente / contradicho) y propone informe y guion. Tú lo revisas antes de montar el vídeo"
            },
            "Tema verificado"
          ),
          el(
            "button",
            {
              onclick: openTutorial,
              title:
                "Vídeo tutorial de conceptos de bolsa (MACD, soporte, velas…): tema libre, sin contrastar fuentes, con una escena ilustrada por concepto"
            },
            "Tutorial de bolsa"
          )
        ),
        hint,
        literalCard(),
        tutorialCard(),
        dd
          ? el(
              "div",
              { class: "card" },
              el("h3", {}, `Dossier de bolsa · ${dd.headline}`),
              dd.tickers.length
                ? dd.tickers.map((t) =>
                    el(
                      "div",
                      {},
                      el("strong", {}, `${t.name} (${t.ticker})`),
                      el(
                        "span",
                        { class: "dim" },
                        ` · ${t.source} · ${t.last.toFixed(2)} ${t.currency} · ${sgn(t.sincePct)} desde el primer hecho`
                      ),
                      t.events.map((e) =>
                        el(
                          "div",
                          { class: e.verified ? "dim" : "rv-warn" },
                          `${e.verified ? "✓" : "⚠"} ${e.date} · ${sgn(e.dayMovePct)} · «${e.excerpt.slice(0, 140)}» (${e.source})${e.note ? ` — ${e.note}` : ""}`
                        )
                      )
                    )
                  )
                : dd.comparison
                  ? null
                  : el("p", { class: "rv-warn" }, "No se encontraron valores con hechos verificables en las noticias."),
              dd.hook.value ? el("p", {}, `Gancho: ${dd.hook.value} ${dd.hook.text}`) : null,
              netNotice(W.dossier.net, () => analyze(false), "Recrear informe"),
              planLine(W.dossier.plan),
              dd.comparison ? compareList(dd.comparison) : null,
              dd.checks && dd.checks.length ? contrastList(dd.checks) : null,
              dd.warnings.length
                ? el(
                    "details",
                    { class: "vm-warns has" },
                    el("summary", {}, "Avisos", el("span", { class: "vm-wbadge" }, `⚠ ${dd.warnings.length}`)),
                    dd.warnings.map((w) => el("div", { class: "rv-warn" }, `⚠ ${w}`))
                  )
                : null,
              el(
                "p",
                { class: "dim" },
                "Las cifras salen de las series de precios y se recalculan el día del render; la IA solo escribe el guion con estos datos. Revisa los hechos antes de crear."
              ),
              W.dossier.ready
                ? null
                : el(
                    "p",
                    { class: W.dossier.canContinue === false ? "rv-warn" : "dim", role: "status" },
                    W.dossier.canContinue === false
                      ? W.dossier.net && W.dossier.net.failed > 0
                        ? "No se pudo investigar el tema por fallos de conexión: pulsa «Recrear informe» cuando vuelva la red."
                        : "No se encontraron noticias ni datos de este tema: prueba otras palabras o pega tu propio texto en «Mi propio texto»."
                      : "No hay valores con hechos verificables: puedes continuar y se creará como vídeo normal con las noticias encontradas (sin gráficos de bolsa)."
                  ),
              ctxPicker(),
              W.dossier.ready
                ? el(
                    "label",
                    { class: "dim", for: "ds-logo" },
                    "Web oficial de la empresa (opcional, para su logotipo): ",
                    (W.logoIn ??= el("input", {
                      id: "ds-logo",
                      type: "url",
                      class: "fm-search",
                      maxlength: 200,
                      placeholder: "https://www.empresa.com",
                      "aria-label": "Web oficial de la empresa para su logotipo"
                    }))
                  )
                : null,
              el(
                "button",
                { class: "on", disabled: W.dossier.canContinue === false ? "" : null, onclick: createDossier },
                W.dossier.ready ? "Crear vídeo de bolsa" : "Crear vídeo sin gráficos de bolsa"
              )
            )
          : null,
        tv
          ? el(
              "div",
              { class: "card" },
              el("h3", {}, `Informe verificado · ${tv.topic || tv.q}`),
              el(
                "p",
                { class: "dim" },
                "✓ corroborado (dos o más fuentes de acuerdo) · ⚠ una sola fuente · ✕ fuentes contradichas"
              ),
              el(
                "div",
                {},
                tvv.claims.filter((c) => c.status === "corroborated").map((c) => claimLine(c, "✓", "dim")),
                tvv.claims.filter((c) => c.status === "unverified").map((c) => claimLine(c, "⚠", "dim")),
                tvv.claims.filter((c) => c.status === "contradicted").map((c) => claimLine(c, "✕", "rv-warn"))
              ),
              el("p", { class: "tv-report" }, tvv.report),
              el(
                "details",
                { class: "vm-warns" },
                el("summary", {}, "Guion propuesto (borrador de 30-50 s)"),
                el("pre", { class: "tv-guion" }, tvv.guion)
              ),
              el(
                "details",
                { class: "vm-warns" },
                el("summary", {}, `Fuentes (${tv.sources.length})`),
                tv.sources.map((s) =>
                  el(
                    "div",
                    { class: "dim" },
                    `· ${s.title}${s.source ? ` — ${s.source}` : ""}${s.published ? ` (${s.published})` : ""}${
                      s.wiki ? " [referencia]" : ""
                    } · ${s.url}`
                  )
                )
              ),
              netNotice(tv.net, () => verifyTopicFn(), "Rehacer informe"),
              planLine(tv.plan),
              el(
                "p",
                { class: "dim" },
                "El guion final lo escribe el modelo al montar el vídeo usando SOLO los hechos corroborados del informe; podrás revisarlo antes de renderizar."
              ),
              ctxPicker(),
              el("button", { class: "on", onclick: createTopicv }, "Crear vídeo verificado")
            )
          : null
      );
    } else {
      const ti = el("input", {
          type: "text",
          maxlength: 300,
          placeholder: "Título",
          "aria-label": "Título",
          class: "fm-search",
          value: W.draft.title
        }),
        ta = el("textarea", {
          rows: 9,
          "aria-label": "Texto del vídeo",
          placeholder: "Pega o escribe el texto del vídeo (mínimo 80 caracteres)…"
        }),
        lg = el("input", {
          type: "text",
          maxlength: 2,
          placeholder: "es",
          class: "fm-num",
          "aria-label": "Idioma ISO",
          value: W.draft.lang
        });
      // lo escrito se conserva aunque la pantalla se repinte (un error, el aviso de Ollama…)
      ta.value = W.draft.body;
      ti.addEventListener("input", () => (W.draft.title = ti.value));
      ta.addEventListener("input", () => (W.draft.body = ta.value));
      lg.addEventListener("input", () => (W.draft.lang = lg.value));
      const submit = () =>
        go(async () => {
          if (!(await ensureOllama(submit))) return;
          const r = await post("/v1/admin/sources/text", {
            title: W.draft.title,
            content: W.draft.body,
            language: W.draft.lang.trim(),
            ...ctxBody()
          });
          await startFollow(r.id);
        });
      body = el(
        "div",
        { class: "nw-text" },
        field("Título", ti),
        field("Texto", ta, "el vídeo usará solo esto"),
        field("Idioma", lg, "ISO de 2 letras; vacío = el de tus publicaciones"),
        ctxPicker(),
        el("button", { class: "on", onclick: submit }, "Crear vídeo con este texto")
      );
    }
    return el(
      "div",
      { class: "card" },
      el("h2", {}, "1 · Elige la fuente"),
      tabs,
      el("div", { class: "nw-body" }, body)
    );
  };
  const field = (label, node, hint) =>
    el(
      "label",
      { class: "vm-f" },
      el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
      node
    );

  const pickStep = () =>
    el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            class: "ghost",
            onclick: () => {
              W.step = "source";
              paint();
            }
          },
          "← Fuente"
        ),
        el("h2", {}, "2 · Elige la noticia")
      ),
      netNotice(W.netTopic, W.rerunTopic, "Repetir búsqueda"),
      planLine(W.plan),
      el(
        "div",
        { class: "nw-list" },
        W.items.map((h) =>
          el(
            "button",
            { class: "nw-item", onclick: () => openArticle(h.token) },
            el("span", { class: `tag ${h.text === "completo" ? "PUBLISHED" : ""}` }, h.text),
            el("span", { class: "nw-t" }, h.title),
            el(
              "span",
              { class: "dim" },
              [h.source, h.published ? new Date(h.published).toLocaleDateString() : ""].filter(Boolean).join(" · ")
            )
          )
        )
      )
    );

  const confirmStep = () => {
    const a = W.art;
    return el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            class: "ghost",
            onclick: () => {
              W.step = W.items ? "pick" : "source";
              paint();
            }
          },
          "← Noticias"
        ),
        el("h2", {}, "3 · Confirma")
      ),
      el("h3", { class: "nw-h" }, a.title),
      el(
        "div",
        { class: "row" },
        a.siteName ? el("span", { class: "tag" }, a.siteName) : null,
        el("span", { class: "dim" }, `${a.chars} caracteres · idioma ${a.language || "?"}`),
        el("a", { class: "btn", href: a.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir fuente")
      ),
      el("p", { class: "nw-ex" }, a.excerpt + (a.chars > 700 ? "…" : "")),
      a.translate
        ? el("div", { class: "rv-fix" }, `Traducción: ${a.language || "?"} → ${a.target} (${a.targetName}) con Ollama.`)
        : el("p", { class: "dim" }, `Sin traducción (la fuente ya está en ${a.target}).`),
      a.limited
        ? el(
            "div",
            { class: "rv-warn" },
            `⚠ Fuente limitada: la web no se pudo leer (${a.reason}); solo hay el resumen del RSS.`
          )
        : null,
      el(
        "p",
        { class: "dim" },
        "Usa solo fuentes que permitan reutilizar su contenido; el vídeo cita la fuente en el pie."
      ),
      ctxPicker(),
      el(
        "div",
        { class: "row" },
        el("button", { class: "rv-go", onclick: create }, "Crear vídeo con esta noticia"),
        el(
          "button",
          {
            class: "ghost",
            onclick: () => {
              W.step = W.items ? "pick" : "source";
              paint();
            }
          },
          "Elegir otra"
        )
      )
    );
  };

  const stage = el("div"),
    head = el("div", { class: "rv-head" });
  function paint() {
    head.replaceChildren(...(W.step === "follow" ? [] : [track()]));
    if (W.step === "follow") {
      stage.replaceChildren(
        el(
          "div",
          { class: "row" },
          el(
            "button",
            {
              class: "ghost",
              onclick: () => {
                W.child?.cleanup?.();
                W.created = null;
                W.child = null;
                W.step = "source";
                W.items = null;
                paint();
              }
            },
            "＋ Nueva publicación"
          )
        ),
        W.child
      );
      return;
    }
    stage.replaceChildren(
      ...clean([
        W.busy
          ? el("div", { class: "card rv-proc" }, el("span", { class: "vm-spin" }), el("span", {}, "Trabajando…"))
          : null,
        W.err ? el("div", { class: "rv-warn" }, `⚠ ${W.err}`) : null,
        W.ollama && !W.busy
          ? ollamaPanel(W.ollama.st, {
              retryLabel: "Crear el vídeo",
              onRetry: async () => {
                const again = W.ollama.again;
                W.ollama = null;
                again();
              }
            })
          : null,
        W.step === "source" ? sourceStep() : W.step === "pick" ? pickStep() : confirmStep()
      ])
    );
  }
  paint();
  if (W.mode === "catalog") go(loadFeeds);
  root.append(head, stage);
  return root;
}

export async function revision(opts = {}) {
  const root = el("div", { class: "rv" });
  const S = {
    q: null,
    cur: null,
    d: null,
    draft: null,
    skipped: [],
    sending: false,
    confirmReject: false,
    targets: new Set(),
    flash: null,
    fix: null,
    hint: "",
    focus: opts.focus || null,
    fs: null,
    progress: null,
    pgEl: null
  };
  let tick = 0;
  const head = el("div", { class: "rv-head", "aria-live": "polite" }),
    proc = el("div"),
    body = el("div", { class: "rv-body", "aria-live": "polite" }),
    keys = el("div", { class: "rv-keys dim" });
  let timer;
  const clean = (a) => a.filter((x) => x != null && x !== false);
  const order = () => {
    const it = S.q.items;
    return [...it.filter((x) => !S.skipped.includes(x.id)), ...it.filter((x) => S.skipped.includes(x.id))];
  };
  const idxOf = () =>
    Math.max(
      0,
      order().findIndex((x) => x.id === S.cur)
    );
  const FOCUS_STAGE = {
    RECEIVED: 1,
    ANALYZING: 1,
    APPROVED: 3,
    RENDERING: 3,
    RENDERED: 5,
    PUBLISHING: 5,
    PUBLISHED: 5
  };
  const stageOf = (it) =>
    it ? (it.kind === "script" ? 2 : 4) : S.focus && S.fs ? (FOCUS_STAGE[S.fs.status] ?? -1) : -1;

  const loadQueue = async () => {
    if (S.focus) {
      // modo «publicación individual»: UNA sola petición (noticia + cola filtrada + progreso estimado); antes eran dos
      const r = await api(`/v1/admin/follow/${S.focus}`).catch(() => null);
      if (r) {
        S.q = r.q;
        S.fs = r.fs;
        S.progress = r.progress;
      } else {
        S.fs = null;
        S.q = S.q || { items: [], processing: [], accounts: [], publications: {} };
      }
      return;
    }
    S.q = await api("/v1/admin/queue");
    badge(S.q.items.length);
  };
  /** Habilita o no «Aprobar y publicar» según lo que falte en la pantalla de TikTok (sin repintar la tarjeta: no se pierde el foco). */
  const syncApprove = () => {
    const b = typeof body !== "undefined" ? body.querySelector(".rv-go") : null;
    if (!b) return;
    const it = S.q?.items.find((x) => x.id === S.cur);
    const bad = it?.kind === "video" && S.tt ? S.tt.problem(S.targets) : "";
    b.disabled = !!S.sending || !!bad;
    b.title = bad ? `TikTok: ${bad}` : "";
  };
  const loadDetail = async () => {
    S.d = await api(`/v1/admin/videos/${S.cur}`);
    S.draft = {
      title: S.d.title,
      script: S.d.script,
      description: S.d.description,
      hashtags: S.d.hashtags.join(" "),
      voice: S.d.voice || "alvaro"
    };
    S.targets = new Set(S.d.targets.filter((t) => t.enabled && t.status === "PENDING").map((t) => t.accountId));
    // pantalla de publicación de TikTok (la misma que en «Vídeos»): si TikTok está marcado, hay que elegir a mano privacidad, permisos y consentimiento
    S.tt = ttKit({
      accs: S.d.accounts || [],
      ids: () => S.targets,
      video: S.d.video,
      watermark: S.d.watermark,
      onChange: () => syncApprove()
    });
    for (const a of S.d.accounts || []) if (S.targets.has(a.id) && a.platform === "tiktok") S.tt.loadCreator(a.id);
    S.tt.refresh();
    S.confirmReject = false;
    S.fix = null;
    S.hint = "";
  };
  const select = async (id) => {
    S.cur = id;
    S.d = null;
    if (id) {
      try {
        await loadDetail();
      } catch (e) {
        toast(e.message, true);
      }
    }
    paintBody();
    paintHead();
  };
  const advance = async (flash) => {
    body.classList.add("out");
    await new Promise((r) => setTimeout(r, 160));
    await loadQueue();
    S.flash = flash || null;
    const o = order();
    await select(o[0]?.id || null);
    body.classList.remove("out");
  };

  // El paso que parpadea es el que está trabajando de verdad: «P» (guion IA) mientras Ollama escribe, «E» (renderizar) mientras se genera el vídeo.
  const working = () => {
    const w = new Map();
    for (const x of S.q.processing) {
      const i = x.status === "APPROVED" || x.status === "RENDERING" ? 3 : 1;
      w.set(i, (w.get(i) || 0) + 1);
    }
    return w;
  };
  const track = () => {
    const cur = stageOf(S.q.items.find((x) => x.id === S.cur)),
      work = working(),
      failedAt = S.focus && S.fs?.status === "FAILED" ? (S.fs.errorKind ? 1 : 3) : -1; // un fallo de Ollama es del paso «Guion IA»
    const steps = [
      ["S", "Fuente"],
      ["P", "Guion IA"],
      ["R", "Revisar guion"],
      ["E", "Renderizar"],
      ["A", "Aprobar vídeo"],
      ["D", "Publicar"]
    ];
    return el(
      "div",
      { class: "rv-track", role: "list" },
      steps.map(([k, name], i) =>
        el(
          "div",
          {
            class: `rv-step ${i === cur ? "on" : i < cur ? "done" : ""} ${work.has(i) ? "work" : ""} ${i === failedAt ? "fail" : ""}`,
            role: "listitem"
          },
          el("span", { class: "rv-k" }, i === failedAt ? "!" : i < cur ? "✓" : k),
          el("span", { class: "rv-n" }, i === failedAt ? `${name} (falló)` : name),
          work.has(i) ? el("span", { class: "rv-bd" }, work.get(i)) : null
        )
      )
    );
  };
  const paintHead = () => {
    const q = S.q,
      n = q.items.length,
      sc = q.items.filter((x) => x.kind === "script").length,
      vd = n - sc,
      pos = idxOf() + 1;
    head.replaceChildren(
      ...clean([
        track(),
        el(
          "div",
          { class: "row rv-counts" },
          el("span", { class: "chip" }, "Guiones", el("span", { class: "chip-n" }, sc)),
          el("span", { class: "chip" }, "Vídeos", el("span", { class: "chip-n" }, vd)),
          el("span", { class: "chip" }, "En proceso", el("span", { class: "chip-n" }, q.processing.length)),
          n ? el("span", { class: "dim" }, `Pendiente ${Math.min(pos, n)} de ${n}`) : null
        )
      ])
    );
    proc.replaceChildren(
      ...clean([
        q.processing.length && !S.focus
          ? el(
              "div",
              { class: "card rv-proc" },
              el("span", { class: "vm-spin" }),
              el(
                "span",
                {},
                `En proceso: ${q.processing
                  .slice(0, 3)
                  .map((x) => x.title)
                  .join(" · ")}${q.processing.length > 3 ? ` y ${q.processing.length - 3} más` : ""}`
              ),
              el("span", { class: "dim" }, "Cuando terminen aparecerán aquí para aprobar.")
            )
          : null
      ])
    );
  };
  const platforms = (set) =>
    [...new Set(S.d.targets.filter((t) => set.has(t.accountId)).map((t) => t.platform))].join(", ");

  const patch = async (c) => {
    if (Object.keys(c).length) await api(`/v1/admin/videos/${S.cur}`, { method: "PATCH", body: JSON.stringify(c) });
  };
  const scriptChanges = () => {
    const c = {};
    if (S.draft.title !== S.d.title) c.title = S.draft.title;
    if (S.draft.script !== S.d.script) c.script = S.draft.script;
    return c;
  };
  const videoChanges = () => {
    const c = {};
    if (S.draft.description !== S.d.description) c.description = S.draft.description;
    const h = S.draft.hashtags.split(/[\s,#]+/).filter(Boolean);
    if (JSON.stringify(h) !== JSON.stringify(S.d.hashtags)) c.hashtags = h;
    return c;
  };

  const run = async (fn, flash) => {
    if (S.sending) return;
    S.sending = true;
    S.flash = null;
    paintBody();
    try {
      await fn();
      await advance(flash);
    } catch (e) {
      toast(e.message, true);
      S.sending = false;
      paintBody();
      return;
    }
    S.sending = false;
    paintBody();
  };
  const approve = () => {
    const it = S.q.items.find((x) => x.id === S.cur);
    if (!it || !S.d) return;
    if (it.kind === "script")
      return run(
        async () => {
          await patch(scriptChanges());
          await post(`/v1/articles/${S.cur}/decision`, {
            decision: "approve",
            decidedBy: "admin-panel",
            voice: S.draft.voice
          });
        },
        { ok: true, text: "Guion aprobado: se está generando la voz y el vídeo." }
      );
    const sel = S.targets,
      where = platforms(sel);
    const ttBad = S.tt.problem(sel);
    if (ttBad) {
      S.tt.box.scrollIntoView?.({ block: "center" });
      return toast(`TikTok: ${ttBad}`, true);
    }
    return run(
      async () => {
        await patch(videoChanges());
        await post(`/v1/articles/${S.cur}/video-decision`, {
          decision: "approve",
          decidedBy: "admin-panel",
          accountIds: [...sel],
          ...S.tt.payload(sel)
        });
      },
      { ok: true, text: sel.size ? `Aprobado: se publica en ${where}.` : "Aprobado sin publicar." }
    );
  };
  const reject = () => {
    if (!S.d) return;
    if (!S.confirmReject) {
      S.confirmReject = true;
      paintBody();
      return;
    }
    const it = S.q.items.find((x) => x.id === S.cur);
    return run(
      () =>
        post(`/v1/articles/${S.cur}/${it.kind === "script" ? "decision" : "video-decision"}`, {
          decision: "reject",
          decidedBy: "admin-panel"
        }),
      { ok: false, text: "Rechazado." }
    );
  };
  const skip = async () => {
    if (S.q.items.length < 2) return;
    S.skipped = [...S.skipped.filter((x) => x !== S.cur), S.cur];
    S.flash = null;
    body.classList.add("out");
    await new Promise((r) => setTimeout(r, 140));
    await select(order()[0].id);
    body.classList.remove("out");
  };
  // Al pasar al editor completo: primero se guardan los cambios pendientes (no se pierde lo escrito) y se recuerda de dónde vienes
  // para ofrecer «Volver a la revisión» directamente en este mismo vídeo.
  const openEditor = async () => {
    if (!S.d || S.sending) return;
    const it = S.q.items.find((x) => x.id === S.cur);
    try {
      await patch(it?.kind === "script" ? scriptChanges() : videoChanges());
    } catch (e) {
      return toast(`No se pudo guardar antes de abrir el editor: ${e.message}`, true);
    }
    deepLink.video = S.cur;
    deepLink.back = { id: S.cur };
    ui.tab = "videos";
    render({ focus: true });
  };

  const field = (label, node, hint) =>
    el(
      "label",
      { class: "vm-f" },
      el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
      node
    );
  const actions = (it) => {
    const dis = S.sending;
    const videoNoTargets = it.kind === "video" && !S.targets.size;
    const ttBad = it.kind === "video" ? S.tt.problem(S.targets) : "";
    return el(
      "div",
      { class: "rv-actions" },
      el(
        "button",
        { class: "rv-go", disabled: dis || !!ttBad, title: ttBad ? `TikTok: ${ttBad}` : null, onclick: approve },
        it.kind === "script"
          ? "Aprobar y renderizar"
          : videoNoTargets
            ? "Aprobar sin publicar"
            : `Aprobar y publicar en ${platforms(S.targets) || S.targets.size}`,
        el("kbd", {}, "A")
      ),
      el(
        "button",
        { class: S.confirmReject ? "no on" : "no", disabled: dis, onclick: reject },
        S.confirmReject ? "Confirmar: rechazar" : "Rechazar",
        el("kbd", {}, "R")
      ),
      el(
        "button",
        { disabled: dis, onclick: openEditor },
        it.kind === "script" ? "Editor completo" : "Editar y regenerar",
        el("kbd", {}, "E")
      ),
      el(
        "button",
        { class: "ghost", disabled: dis || S.q.items.length < 2, onclick: skip },
        "Saltar",
        el("kbd", {}, "→")
      )
    );
  };

  const scriptCard = (it) => {
    const ti = el("input", { type: "text", maxlength: 100, value: S.draft.title, class: "rv-title" });
    ti.addEventListener("input", () => {
      S.draft.title = ti.value;
    });
    const ta = el("textarea", { rows: 9, maxlength: 2500 });
    ta.value = S.draft.script;
    const cnt = el("span", { class: "dim" });
    const upd = () => {
      const w = S.draft.script.split(/\s+/).filter(Boolean).length;
      cnt.textContent = `${w} palabras · ≈ ${Math.round(w / 2.8)} s de voz`;
    };
    upd();
    ta.addEventListener("input", () => {
      S.draft.script = ta.value;
      upd();
    });
    return el(
      "div",
      { class: "card rv-card" },
      el(
        "div",
        { class: "row" },
        el("span", { class: "tag" }, S.d.category),
        it.needsReview ? tag("REVISIÓN RECOMENDADA") : null,
        S.d.sourceUrl
          ? el("a", { class: "btn", href: S.d.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, "Ver fuente")
          : null
      ),
      field("Título", ti),
      field("Guion de locución", ta, "puedes editarlo antes de aprobar"),
      cnt,
      // voz de la narración: se elige aquí y viaja con la aprobación al render (TTS)
      field(
        "Voz de la narración",
        el(
          "div",
          { class: "row", role: "radiogroup", "aria-label": "Voz de la narración" },
          ["alvaro", "elvira", "duo"].map((v) =>
            el(
              "label",
              { class: "chip" },
              el("input", {
                type: "radio",
                name: "rv-voice",
                value: v,
                checked: S.draft.voice === v ? "" : null,
                onchange: () => {
                  S.draft.voice = v;
                }
              }),
              v === "elvira"
                ? "Elvira (femenina, secundaria)"
                : v === "duo"
                  ? "Álvaro y Elvira (se intercalan)"
                  : "Álvaro (masculina, predeterminada)"
            )
          )
        ),
        "cómo se narra este guion"
      ),
      S.d.reasons.length
        ? el(
            "div",
            { class: "rv-warn" },
            S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))
          )
        : null,
      S.d.notes.length
        ? el(
            "div",
            { class: "dim" },
            S.d.notes.map((n) => el("div", {}, `ℹ ${n}`))
          )
        : null,
      S.d.reasons.length || S.d.notes.length ? fixBox() : null,
      el(
        "p",
        { class: "dim" },
        "Al aprobar se genera la voz y el vídeo; después aparecerá aquí para su aprobación final."
      )
    );
  };
  /** Corregir los avisos con Ollama: devuelve una propuesta que se acepta o se descarta (nunca se aplica sola). */
  const askFix = async () => {
    S.fix = { busy: true };
    paintBody();
    try {
      S.fix = {
        proposal: await post(`/v1/admin/videos/${S.cur}/fix-warnings`, { script: S.draft.script, hint: S.hint })
      };
    } catch (e) {
      S.fix = null;
      toast(e.message, true);
    }
    paintBody();
  };
  const fixBox = () => {
    const f = S.fix;
    if (f?.proposal) {
      const r = f.proposal,
        left = [...r.after.reasons.map((x) => `⚠ ${x}`), ...r.after.notes.map((x) => `ℹ ${x}`)];
      return el(
        "div",
        { class: "rv-fix" },
        el(
          "div",
          { class: "row" },
          el("strong", {}, "✨ Propuesta de Ollama"),
          el("span", { class: "tag" }, `resuelve ${r.resolved}`),
          el("span", { class: "tag" }, `quedan ${r.remaining}`),
          el("span", { class: "dim" }, `${(r.ms / 1000).toFixed(1)} s`)
        ),
        el("p", { class: "rv-prop" }, r.script),
        left.length
          ? el(
              "div",
              { class: "dim" },
              left.map((x) => el("div", {}, x))
            )
          : el("div", { class: "rv-ok" }, "✔ Sin avisos con esta versión"),
        el(
          "div",
          { class: "row" },
          el(
            "button",
            {
              class: "on",
              onclick: () => {
                S.draft.script = r.script;
                S.d.reasons = r.after.reasons;
                S.d.notes = r.after.notes;
                S.fix = null;
                paintBody();
                toast("Propuesta aplicada al guion (se guarda al aprobar)");
              }
            },
            "Usar propuesta"
          ),
          el(
            "button",
            {
              class: "ghost",
              onclick: () => {
                S.fix = null;
                paintBody();
              }
            },
            "Descartar"
          ),
          el("button", { class: "ghost", onclick: askFix }, "Volver a intentarlo")
        )
      );
    }
    const hi = el("input", {
      type: "text",
      maxlength: 300,
      value: S.hint,
      placeholder: "Indicaciones opcionales (p. ej. «más corto», «cita la fuente»)",
      class: "rv-hint",
      disabled: f?.busy ? "" : null
    });
    hi.addEventListener("input", () => {
      S.hint = hi.value;
    });
    return el(
      "div",
      { class: "rv-fix" },
      el(
        "div",
        { class: "row" },
        el(
          "button",
          { disabled: f?.busy ? "" : null, onclick: askFix },
          f?.busy ? "Ollama está corrigiendo…" : "✨ Corregir con Ollama"
        ),
        f?.busy ? el("span", { class: "vm-spin" }) : null,
        hi
      ),
      el(
        "p",
        { class: "dim" },
        "Ollama (en tu equipo) reescribe el guion para resolver los avisos usando solo lo que dice la fuente. Te enseña una propuesta: tú decides."
      )
    );
  };
  const videoCard = (it) => {
    const des = el("textarea", { rows: 3, maxlength: 500 });
    des.value = S.draft.description;
    des.addEventListener("input", () => {
      S.draft.description = des.value;
    });
    const hs = el("input", { type: "text", value: S.draft.hashtags, placeholder: "noticias valencia carrilbici" });
    hs.addEventListener("input", () => {
      S.draft.hashtags = hs.value;
    });
    const busyJob = (id) =>
      ["PUBLISHED", "PROCESSING", "UNKNOWN"].includes(S.d.targets.find((t) => t.accountId === id)?.status);
    const tg = (S.d.accounts || [])
      .filter((a) => a.enabled && !busyJob(a.id))
      .map((a) => ({ accountId: a.id, platform: a.platform, label: a.label }));
    return el(
      "div",
      { class: "rv-two" },
      el(
        "div",
        { class: "card rv-media" },
        S.d.video
          ? player({ src: S.d.video.url, poster: S.d.thumbnail?.url, label: `Vídeo: ${S.d.title}` })
          : el("p", { class: "dim" }, "Sin vídeo"),
        S.d.backgrounds.length
          ? el(
              "div",
              { class: "vm-bgs rv-bgs" },
              S.d.backgrounds.map((b) =>
                el(
                  "figure",
                  { class: "vm-bgf", title: [b.provider, b.creator].filter(Boolean).join(" · ") || "Fondo usado" },
                  el("img", { src: b.url, alt: `Fondo usado${b.provider ? ` (${b.provider})` : ""}` }),
                  el("figcaption", { class: "dim" }, [b.provider, b.creator].filter(Boolean).join(" · "))
                )
              )
            )
          : null
      ),
      el(
        "div",
        { class: "card rv-card" },
        el("h2", {}, S.d.title),
        el(
          "div",
          { class: "row" },
          el("span", { class: "tag" }, S.d.category),
          S.d.video?.durationSec ? el("span", { class: "dim" }, `${S.d.video.durationSec} s`) : null
        ),
        el("h3", { class: "rv-h3" }, "Publicación"),
        tg.length
          ? el(
              "div",
              { class: "rv-targets" },
              tg.map((t) => {
                const cb = el("input", { type: "checkbox", id: `t-${t.accountId}` });
                cb.checked = S.targets.has(t.accountId);
                cb.addEventListener("change", () => {
                  cb.checked ? S.targets.add(t.accountId) : S.targets.delete(t.accountId);
                  if (cb.checked && t.platform === "tiktok") S.tt.loadCreator(t.accountId);
                  S.tt.refresh();
                  paintBody();
                });
                return el(
                  "label",
                  { class: `rv-t ${cb.checked ? "on" : ""}`, for: `t-${t.accountId}` },
                  cb,
                  el("strong", {}, t.platform),
                  el("span", { class: "dim rv-name", title: t.label }, t.label)
                );
              })
            )
          : el(
              "p",
              { class: "dim" },
              "No hay cuentas activas para publicar (se aprobará sin publicar). Añádelas en «Cuentas»."
            ),
        S.tt.box,
        field("Texto de la publicación", des, "común a todas las redes"),
        field("Etiquetas", hs, "sin #, separadas por espacios"),
        S.d.reasons.length
          ? el(
              "div",
              { class: "rv-warn" },
              S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))
            )
          : null,
        S.d.notes.length
          ? el(
              "div",
              { class: "dim" },
              S.d.notes.map((n) => el("div", {}, `ℹ ${n}`))
            )
          : null
      )
    );
  };

  const paintBody = () => {
    const it = S.q.items.find((x) => x.id === S.cur);
    if (!it && S.focus) {
      const st = S.fs?.status || "RECEIVED",
        ollamaKind = S.fs?.errorKind,
        // la noticia vuelve a «RECEIVED» con el error guardado mientras se reintenta (máx. 3 intentos): no es un fallo final todavía
        retrying = !!ollamaKind && (st === "RECEIVED" || st === "ANALYZING"),
        fail = !retrying && (st === "FAILED" || (S.fs?.error && (st === "APPROVED" || st === "RECEIVED")));
      if (ollamaKind && st === "FAILED") {
        // fallo final de Ollama: se explica qué pasa, cómo arrancarlo y se puede reintentar sin perder la noticia
        if (!S.olp || S.olp.id !== S.focus) {
          S.olp = { id: S.focus, el: el("div", {}, el("span", { class: "vm-spin" }), " Comprobando Ollama…") };
          api("/v1/admin/ollama/status")
            .then((ost) =>
              S.olp.el.replaceChildren(
                ollamaPanel(ost, {
                  retryLabel: "Reintentar el guion",
                  onRetry: async () => {
                    await post(`/v1/admin/articles/${S.focus}/retry`, {});
                    S.olp = null;
                    await loadQueue();
                    paintBody();
                    paintHead();
                  }
                })
              )
            )
            .catch((e) => S.olp.el.replaceChildren(el("p", { class: "rv-warn" }, e.message)));
        }
        body.replaceChildren(S.olp.el);
        return;
      }
      const phase = {
        RECEIVED: "Ollama está escribiendo el guion con los hechos de la noticia…",
        ANALYZING: "Ollama está escribiendo el guion con los hechos de la noticia…",
        APPROVED: "Generando la voz y el vídeo con el motor nativo…",
        RENDERING: "Generando la voz y el vídeo con el motor nativo…"
      }[st];
      if (retrying) {
        S.pgEl = S.progress ? progressBar(S.progress) : null;
        body.replaceChildren(
          el(
            "div",
            { class: "card rv-empty" },
            el("span", { class: "vm-spin big" }),
            el("h2", {}, "Ollama no responde: reintentando…"),
            S.pgEl,
            el("p", { class: "dim" }, `${S.fs.error} · se prueba hasta 3 veces y después te explico cómo arrancarlo.`)
          )
        );
        return;
      }
      body.replaceChildren(
        ...clean([
          S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
          el(
            "div",
            { class: "card rv-empty" },
            phase && !fail
              ? [
                  el("span", { class: "vm-spin big" }),
                  el("h2", {}, phase),
                  (S.pgEl = S.progress ? progressBar(S.progress) : null),
                  el(
                    "p",
                    { class: "dim" },
                    "Esta pantalla se actualiza sola: en cuanto haya algo que decidir aparecerá aquí."
                  )
                ]
              : st === "REJECTED"
                ? [
                    el("div", { class: "rv-big no" }, "✕"),
                    el("h2", {}, "Rechazado"),
                    el("p", { class: "dim" }, "No se publicará.")
                  ]
                : st === "RENDERED"
                  ? [
                      el("div", { class: "rv-big" }, "✔"),
                      el("h2", {}, "Aprobado: en cola de publicación"),
                      el(
                        "p",
                        { class: "dim" },
                        "Los envíos se procesan en segundo plano; el resultado de cada red aparece en «Publicaciones»."
                      )
                    ]
                  : [
                      el("div", { class: "rv-big no" }, "!"),
                      el("h2", {}, "Algo falló"),
                      el("p", { class: "dim" }, S.fs?.error || "Revisa los registros del servidor.")
                    ],
            phase && !fail
              ? null
              : el(
                  "div",
                  { class: "row" },
                  el(
                    "button",
                    {
                      onclick: () => {
                        ui.tab = "publicaciones";
                        render();
                      }
                    },
                    "Ver publicaciones"
                  ),
                  el(
                    "button",
                    {
                      class: "on",
                      onclick: () => {
                        ui.tab = "nueva";
                        render();
                      }
                    },
                    "Nueva publicación"
                  )
                )
          )
        ])
      );
      keys.textContent = "";
      return;
    }
    if (!it) {
      body.replaceChildren(
        ...clean([
          S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
          el(
            "div",
            { class: "card rv-empty" },
            el("div", { class: "rv-big" }, "✔"),
            el("h2", {}, "Todo al día"),
            el(
              "p",
              { class: "dim" },
              S.q.processing.length
                ? `Se están procesando ${S.q.processing.length} noticia(s): aparecerán aquí en cuanto estén listas.`
                : "No hay nada pendiente de aprobar. Las noticias nuevas llegan por n8n, dev.ps1 o la API."
            ),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  onclick: () => {
                    ui.tab = "publicaciones";
                    render();
                  }
                },
                "Ver publicaciones"
              ),
              el(
                "button",
                {
                  onclick: () => {
                    ui.tab = "videos";
                    render();
                  }
                },
                "Todos los vídeos"
              )
            )
          )
        ])
      );
      keys.textContent = "";
      return;
    }
    if (!S.d) {
      body.replaceChildren(
        el(
          "div",
          { class: "fm-skel" },
          [1, 2, 3].map(() => el("div", { class: "skel" }))
        )
      );
      return;
    }
    body.replaceChildren(
      ...clean([
        S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
        el(
          "div",
          { class: "rv-kind" },
          it.kind === "script" ? "Revisa el guion" : "Aprueba el vídeo final",
          el(
            "span",
            { class: "dim" },
            it.kind === "script"
              ? " · lo que apruebes se convierte en voz y vídeo"
              : " · lo que apruebes se publica en las redes que marques"
          )
        ),
        it.kind === "script" ? scriptCard(it) : videoCard(it),
        actions(it)
      ])
    );
    keys.textContent = keysOn()
      ? "Atajos: A aprobar · R rechazar (dos veces) · E editor · → saltar · (pulsa ? para la ayuda)"
      : "Atajos de una tecla desactivados (botón «Atajos» de la cabecera).";
  };

  const onKey = (e) => {
    if (e.metaKey && e.key !== "Enter") return;
    if (document.querySelector("dialog[open]")) return;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      approve();
      return;
    }
    if (typing || e.ctrlKey || e.altKey || !keysOn()) return;
    const k = e.key.toLowerCase();
    if (k === "a") {
      e.preventDefault();
      approve();
    } else if (k === "r") {
      e.preventDefault();
      reject();
    } else if (k === "e") {
      e.preventDefault();
      openEditor();
    } else if (k === "arrowright" || k === "s") {
      e.preventDefault();
      skip();
    } else if (k === "escape" && S.confirmReject) {
      S.confirmReject = false;
      paintBody();
    }
  };
  document.addEventListener("keydown", onKey);
  root.cleanup = () => {
    clearInterval(timer);
    document.removeEventListener("keydown", onKey);
  };

  await loadQueue();
  if (S.q.items.length) await select(order()[0].id);
  else {
    paintBody();
    paintHead();
  }
  // refresco suave: contadores, «en proceso» y nuevos elementos (sin tocar lo que estás editando)
  timer = setInterval(
    async () => {
      try {
        if (document.hidden) return; // con la pestaña oculta no se consulta (se retoma sola al volver)
        tick++;
        if (S.focus && S.progress?.waitingForYou && tick % 3) return; // esperando a una persona: cada ~7 s, no cada 2,5
        const before = S.q.items.length;
        const sigBefore = `${S.fs?.status}|${S.fs?.error}`;
        await loadQueue();
        if (S.pgEl?.isConnected && S.progress) S.pgEl.update(S.progress); // la barra avanza sin repintar la pantalla
        paintHead();
        if (!S.cur && S.q.items.length) await select(order()[0].id);
        else if (S.cur && !S.q.items.some((x) => x.id === S.cur)) {
          await select(order()[0]?.id || null);
        } else if (
          !S.cur &&
          (before !== S.q.items.length || (S.focus && sigBefore !== `${S.fs?.status}|${S.fs?.error}`))
        )
          paintBody(); // también cuando la noticia seguida cambia de estado (p. ej. de «reintentando» a «falló»): antes se quedaba el aviso de «escribiendo el guion» para siempre
      } catch {
        /* reintenta */
      }
    },
    S.focus ? 2500 : 5000
  );
  root.append(head, proc, body, keys);
  return root;
}
