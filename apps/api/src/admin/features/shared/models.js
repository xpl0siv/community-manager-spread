/** Estado de los modelos: indicador de la cabecera y ventana de detalle. */
import { api } from "../../core/api.js";
import { $, dialog, el } from "../../core/dom.js";
import { ui } from "../../core/state.js";

/**
 * Estado de los modelos (como en dev.ps1): indicador permanente en la cabecera que se comprueba solo cada 20 s (y al volver a la pestaña)
 * y una ventana con el detalle. Consulta ligera: lista los modelos del servidor, no carga nada ni gasta tokens.
 */
export const modelsUi = (() => {
  const btn = () => $("#btn-models");
  let st = null,
    timer = 0,
    busy = false;
  const llmState = (m) =>
    !m ? "unk" : m.reachable && m.modelInstalled && !m.problem ? "ok" : m.problem === "not_configured" ? "warn" : "bad";
  const engine = (m) =>
    m.api === "openai" ? "Servidor de modelo (OpenAI-compatible: Strata, llama-server, LM Studio)" : "Ollama";
  const paint = () => {
    const b = btn();
    if (!b) return;
    const s = llmState(st?.llm);
    b.className = `ghost mchip ${s}`;
    const t = $("#mchip-t");
    if (t)
      t.textContent =
        s === "ok"
          ? "Modelo conectado"
          : s === "warn"
            ? "Modelo sin configurar"
            : s === "bad"
              ? st.llm.problem === "auth"
                ? "Modelo: clave rechazada"
                : "Modelo desconectado"
              : "Modelo…";
    b.title = st?.llm
      ? `${engine(st.llm)} en ${st.llm.host}${st.llm.model ? ` · ${st.llm.model}` : ""}. Pulsa para ver el detalle.`
      : "Estado de los modelos";
  };
  const refresh = async () => {
    if (busy || !ui.key) return st;
    busy = true;
    try {
      st = await api("/v1/admin/models/status");
    } catch {
      // el propio servidor del panel no responde: lo cuenta el aviso de conexión; aquí solo se marca desconocido
      st = null;
    }
    busy = false;
    paint();
    return st;
  };
  const row = (label, state, text, ...more) =>
    el(
      "div",
      { class: `mrow ${state}` },
      el("span", { class: "mdot", "aria-hidden": "true" }),
      el("div", {}, el("strong", {}, label), el("div", {}, text), ...more.filter(Boolean))
    );
  const open = () =>
    dialog("Estado de los modelos", (close) => {
      const box = el("div", { class: "mbox" });
      const draw = () => {
        const m = st?.llm;
        const s = llmState(m);
        const rows = [];
        if (!m)
          rows.push(
            row("Modelo de lenguaje", "unk", "Sin datos: el servidor del panel no respondió. Pulsa «Comprobar ahora».")
          );
        else {
          const text =
            s === "ok"
              ? `✓ Conectado · ${m.model || "modelo cargado"}`
              : "✗ " +
                ({
                  auth: "El servidor rechazó la clave de API",
                  down: "No responde",
                  model_missing: `Responde, pero falta el modelo «${m.model}»`,
                  not_configured: "Responde, pero OLLAMA_MODEL no está definido",
                  not_allowed: "Dirección no permitida"
                }[m.problem] || "Sin conexión");
          rows.push(
            row(
              "Modelo de lenguaje",
              s,
              text,
              el(
                "div",
                { class: "dim" },
                `${engine(m)} · ${m.host}${m.latencyMs != null ? ` · ${m.latencyMs} ms` : ""}${m.api === "openai" ? (m.hasKey ? " · con clave de API" : " · sin clave de API") : ""}`
              ),
              m.detail && s !== "ok" ? el("div", { class: "dim" }, m.detail) : null,
              m.models?.length && s !== "ok"
                ? el("div", { class: "dim" }, `Modelos que ofrece: ${m.models.join(", ")}`)
                : null
            )
          );
        }
        const d = st?.depth;
        rows.push(
          d
            ? row(
                "Modelo de profundidad (parallax)",
                d.installed ? "ok" : d.enabled ? "warn" : "unk",
                d.installed
                  ? `✓ Instalado · ${d.file}`
                  : d.enabled
                    ? "Falta: las fotos irán planas"
                    : "No instalado (opcional)",
                !d.installed
                  ? el(
                      "div",
                      { class: "dim" },
                      "Instálalo con «npm run parallax:setup» (en Docker: PARALLAX=true y reconstruir)."
                    )
                  : null
              )
            : row("Modelo de profundidad (parallax)", "unk", "Sin datos")
        );
        box.replaceChildren(
          ...rows,
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                type: "button",
                class: "on",
                disabled: busy,
                onclick: async () => {
                  await refresh();
                  draw();
                }
              },
              busy ? "Comprobando…" : "Comprobar ahora"
            ),
            el("button", { type: "button", class: "ghost", onclick: close }, "Cerrar"),
            el(
              "span",
              { class: "dim", role: "status" },
              st?.checkedAt ? `Última comprobación: ${new Date(st.checkedAt).toLocaleTimeString()}` : ""
            )
          )
        );
      };
      draw();
      refresh().then(draw);
      return box;
    });
  const start = () => {
    const b = btn();
    if (!b) return;
    b.hidden = !ui.key;
    if (!ui.key) {
      clearInterval(timer);
      timer = 0;
      return;
    }
    if (!timer) {
      refresh();
      timer = setInterval(() => {
        if (document.visibilityState === "visible") refresh();
      }, 20000);
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ui.key) refresh();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("#btn-models")) open();
  });
  return { start, refresh, open };
})();
