import { api } from "../../core/api.js";
import { el, toast } from "../../core/dom.js";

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
