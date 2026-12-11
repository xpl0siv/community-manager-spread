/** Piezas de interfaz que usan varias secciones. */
import { act, api, post } from "../core/api.js";
import { $, dialog, el } from "../core/dom.js";
import { ui } from "../core/state.js";

/**
 * Pantalla de publicación de TikTok (Content Sharing Guidelines), común a «Vídeos → Publicar en tus cuentas» y a «Revisión → Aprobar y publicar»:
 * ajustes del creador consultados a TikTok, privacidad y permisos elegidos a mano, divulgación comercial, música y consentimiento expreso.
 * `ids()` devuelve las cuentas marcadas; `onChange()` avisa de que hay que recalcular si se puede publicar.
 */
export function ttKit({ accs, ids, video, watermark, onChange }) {
  // ---- TikTok: pantalla de publicación según las Content Sharing Guidelines (nickname, privacidad y permisos elegidos a mano, divulgación
  // comercial, confirmación de uso de música y consentimiento expreso antes de enviar nada) ----
  const PRIV_ES = {
    PUBLIC_TO_EVERYONE: "Todos",
    MUTUAL_FOLLOW_FRIENDS: "Amigos (seguimiento mutuo)",
    FOLLOWER_OF_CREATOR: "Seguidores",
    SELF_ONLY: "Solo yo"
  };
  const MUSIC = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
  const BRANDED = "https://www.tiktok.com/legal/page/global/bc-policy/en";
  const TT = new Map(); // accountId -> estado de su pantalla
  const ttState = (id) => {
    if (!TT.has(id))
      TT.set(id, {
        info: null,
        err: "",
        privacy: "", // sin valor por defecto
        comment: false, // nada viene marcado
        duet: false,
        stitch: false,
        disclose: false,
        yourBrand: false,
        branded: false,
        consent: false
      });
    return TT.get(id);
  };
  const ttProblem = (s) => {
    if (!s.info) return s.err || "Consultando los ajustes de tu cuenta de TikTok…";
    const max = s.info.maxDurationSec;
    if (max && video?.durationSec && video.durationSec > max)
      return `El vídeo dura ${video.durationSec} s y TikTok permite como máximo ${max} s a esta cuenta.`;
    if (!s.privacy) return "Elige quién puede ver el vídeo (no hay valor por defecto).";
    if (s.disclose && !s.yourBrand && !s.branded)
      return "You need to indicate if your content promotes yourself, a third party, or both.";
    if (s.disclose && s.branded && s.privacy === "SELF_ONLY")
      return "Branded content visibility cannot be set to private.";
    if (!s.consent) return "Marca tu consentimiento para enviar el vídeo a TikTok.";
    return "";
  };
  const ttBox = el("div", { class: "tt-boxes" });
  const upd = () => {
    paintTT();
    onChange();
  };
  const loadCreator = async (accId) => {
    const s = ttState(accId);
    if (s.info || s.loading) return;
    s.loading = true;
    try {
      s.info = await api(`/v1/admin/accounts/${accId}/tiktok/creator`);
      s.err = "";
    } catch (e) {
      s.err = `No se pudieron consultar los ajustes de TikTok: ${e.message}`;
    }
    s.loading = false;
    upd();
  };
  const chk = (label, checked, onchange, { disabled = false, note = "" } = {}) => {
    const c = el("input", { type: "checkbox", disabled: disabled ? "" : null });
    c.checked = checked;
    c.addEventListener("change", () => onchange(c.checked));
    return el(
      "label",
      { class: `tt-chk ${disabled ? "off" : ""}` },
      c,
      el("span", {}, label),
      note ? el("span", { class: "dim" }, ` · ${note}`) : null
    );
  };
  const paintTT = () => {
    const tts = [...ids()].filter((x) => accs.find((a) => a.id === x)?.platform === "tiktok");
    ttBox.replaceChildren(
      ...tts.map((accId) => {
        const acc = accs.find((a) => a.id === accId),
          s = ttState(accId),
          i = s.info;
        if (!i)
          return el(
            "div",
            { class: "card tt-panel" },
            el("h3", { class: "tt-nick" }, `TikTok · ${acc.label}`),
            el("p", { class: s.err ? "rv-warn" : "dim" }, s.err || "Consultando los ajustes de tu cuenta de TikTok…")
          );
        const sel = el(
          "select",
          { "aria-label": "Quién puede ver este vídeo" },
          el("option", { value: "" }, "Elige quién puede ver el vídeo…"),
          i.privacyOptions.map((o) => el("option", { value: o }, PRIV_ES[o] || o))
        );
        sel.value = s.privacy;
        const privHint =
          s.privacy && s.privacy !== "SELF_ONLY" && i.privacyOptions.includes("SELF_ONLY")
            ? "Si tu app de TikTok aún no está auditada, TikTok rechazará esta opción: elige «Solo yo»."
            : "";
        sel.addEventListener("change", () => {
          s.privacy = sel.value;
          upd();
        });
        const both = s.yourBrand && s.branded;
        const music = el(
          "p",
          { class: "tt-legal" },
          s.disclose && s.branded
            ? [
                "By posting, you agree to TikTok's ",
                el("a", { href: BRANDED, target: "_blank", rel: "noopener noreferrer" }, "Branded Content Policy"),
                " and ",
                el("a", { href: MUSIC, target: "_blank", rel: "noopener noreferrer" }, "Music Usage Confirmation"),
                both ? "" : "."
              ]
            : [
                "By posting, you agree to TikTok's ",
                el("a", { href: MUSIC, target: "_blank", rel: "noopener noreferrer" }, "Music Usage Confirmation")
              ]
        );
        const friendly = el(
          "p",
          { class: "dim tt-plain" },
          s.disclose && s.branded
            ? "En palabras simples: usa solo música que tengas derecho a usar, y las colaboraciones pagadas deben ir marcadas como tales (TikTok no las permite en privado)."
            : "En palabras simples: usa solo música que tengas derecho a usar. Al publicar aceptas las normas de TikTok sobre música y contenido."
        );
        const problem = ttProblem(s);
        return el(
          "div",
          { class: "card tt-panel" },
          el("h3", {}, "Publicar en TikTok"),
          el(
            "p",
            {},
            "Cuenta: ",
            el("strong", { class: "tt-nick" }, i.nickname || acc.label),
            i.username ? el("span", { class: "dim tt-nick" }, ` @${i.username}`) : null
          ),
          el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, "¿Quién puede ver este vídeo?"), sel),
          privHint ? el("p", { class: "rv-warn", role: "status" }, privHint) : null,
          el(
            "fieldset",
            { class: "tt-set" },
            el("legend", {}, "Permitir a otros usuarios"),
            chk("Comentarios", s.comment, (v) => ((s.comment = v), upd()), {
              disabled: i.commentDisabled,
              note: i.commentDisabled ? "desactivado en tu cuenta de TikTok" : ""
            }),
            chk("Dúo", s.duet, (v) => ((s.duet = v), upd()), {
              disabled: i.duetDisabled,
              note: i.duetDisabled ? "desactivado en tu cuenta de TikTok" : ""
            }),
            chk("Stitch", s.stitch, (v) => ((s.stitch = v), upd()), {
              disabled: i.stitchDisabled,
              note: i.stitchDisabled ? "desactivado en tu cuenta de TikTok" : ""
            })
          ),
          el(
            "fieldset",
            { class: "tt-set" },
            el("legend", {}, "Divulgación de contenido comercial"),
            chk("Este vídeo promociona un negocio, producto o marca", s.disclose, (v) => ((s.disclose = v), upd())),
            s.disclose
              ? [
                  chk("Your brand", s.yourBrand, (v) => ((s.yourBrand = v), upd()), {
                    note: "promociono mi propio negocio"
                  }),
                  chk("Branded content", s.branded, (v) => ((s.branded = v), upd()), {
                    note: "colaboración pagada con un tercero"
                  }),
                  s.yourBrand || s.branded
                    ? el(
                        "p",
                        { class: "dim" },
                        s.branded
                          ? "Your photo/video will be labeled as 'Paid partnership'"
                          : "Your photo/video will be labeled as 'Promotional content'"
                      )
                    : el(
                        "p",
                        { class: "rv-warn" },
                        "You need to indicate if your content promotes yourself, a third party, or both."
                      )
                ]
              : null
          ),
          watermark
            ? el(
                "p",
                { class: "rv-warn" },
                "TikTok pide no superponer marcas de agua ni logotipos. Este panel pone el logotipo del proyecto en los vídeos (WATERMARK=true): desactívalo en docker.env (WATERMARK=false), regenera el vídeo y vuelve a publicar."
              )
            : null,
          music,
          friendly,
          chk(
            "Autorizo que Community Manager Spread envíe este vídeo a mi cuenta de TikTok",
            s.consent,
            (v) => ((s.consent = v), upd())
          ),
          el(
            "p",
            { class: "dim" },
            "Después de publicar, TikTok puede tardar unos minutos en procesar el vídeo y mostrarlo en tu perfil. Con una app sin auditar, solo tú lo verás."
          ),
          problem ? el("p", { class: "dim", role: "status" }, `Pendiente: ${problem}`) : null
        );
      })
    );
  };
  const problem = (set) =>
    [...set]
      .filter((x) => accs.find((a) => a.id === x)?.platform === "tiktok")
      .map((x) => ttProblem(ttState(x)))
      .find(Boolean) || "";
  const payload = (set) => {
    const options = {};
    let consent;
    for (const x of set) {
      if (accs.find((a) => a.id === x)?.platform !== "tiktok") continue;
      const s = ttState(x);
      consent = s.consent;
      options[x] = {
        privacy: s.privacy,
        allowComment: s.comment,
        allowDuet: s.duet,
        allowStitch: s.stitch,
        yourBrand: s.disclose && s.yourBrand,
        brandedContent: s.disclose && s.branded
      };
    }
    return Object.keys(options).length ? { options, consent } : {};
  };
  return { box: ttBox, refresh: upd, loadCreator, problem, payload };
}

/** Contraste de cifras: lo que dice la noticia frente al dato real (✓ confirmado, ✗ corregido). */
export const contrastList = (checks) =>
  el(
    "div",
    { class: "vm-checks" },
    el("h4", {}, "Contraste de datos"),
    checks.map((c) =>
      el(
        "div",
        { class: c.verdict === "ok" ? "dim" : "rv-warn" },
        `${c.verdict === "ok" ? "✓ Confirmado" : "✗ Corregido"} · ${c.ticker}: la noticia${c.source ? ` (${c.source})` : ""} dice ${c.said} → datos reales: ${c.real}`
      )
    )
  );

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

export function decideRow(id, kind) {
  const send = (decision) =>
    act(
      () => post(`/v1/articles/${id}/${kind}`, { decision, decidedBy: "admin-panel" }),
      decision === "approve" ? "Aprobado" : "Rechazado"
    );
  return el(
    "div",
    { class: "row" },
    el("button", { class: "ok", onclick: () => send("approve") }, "Aprobar"),
    el("button", { class: "no", onclick: () => send("reject") }, "Rechazar")
  );
}
