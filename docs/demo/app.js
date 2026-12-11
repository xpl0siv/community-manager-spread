"use strict";
// Todo el contenido dinámico se inserta con textContent (nodos de texto); no se genera HTML a partir de datos.
const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const store = {
  get: () => {
    try {
      return sessionStorage.getItem("cms-key") || "";
    } catch {
      return "";
    }
  },
  set: (v) => {
    try {
      v ? sessionStorage.setItem("cms-key", v) : sessionStorage.removeItem("cms-key");
    } catch {
      /* sin almacenamiento */
    }
  }
};
let key = store.get();
let toastTimer;
/** Avisos: los correctos duran 6 s en una región `status`; los errores se quedan hasta cerrarlos, en una región `alert` (WCAG 2.2.1 y 4.1.3). */
const toast = (m, isError = false) => {
  if (isError && !key) return; // sesión caducada: ya se muestra el aviso en la pantalla de acceso
  if (isError) {
    const a = $("#alert");
    a.replaceChildren(
      el("span", {}, m),
      el("button", { class: "ghost", "aria-label": "Cerrar aviso", onclick: () => a.classList.remove("show") }, "✕")
    );
    a.classList.add("show");
    return;
  }
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 6000);
};
/**
 * Conexión: aviso global y control manual. Detecta (1) que el navegador pierde la red o el servidor del panel no responde (microcortes) y (2) que
 * vuelve. Nada se reintenta solo en bucle: la persona decide cuándo «Reintentar». El estado se oculta solo al primer éxito.
 */
const NET_KIND = {
  timeout: "tiempo agotado",
  dns: "no resuelve nombres (DNS)",
  reset: "conexión cortada",
  refused: "conexión rechazada",
  tls: "error TLS",
  other: "fallo de red"
};
const netUi = (() => {
  const bar = el("div", { id: "netbar", class: "netbar", role: "status", "aria-live": "polite", hidden: "" });
  document.body.append(bar);
  let kind = "ok";
  const show = (k, text, ...btns) => {
    kind = k;
    bar.className = `netbar ${k}`;
    bar.replaceChildren(el("span", {}, text), ...btns);
    bar.hidden = false;
  };
  const retryBtn = (cls = "on") =>
    el(
      "button",
      {
        class: cls,
        onclick: () => {
          bar.hidden = true;
          kind = "ok";
          if (typeof render === "function") render();
        }
      },
      "Reintentar"
    );
  const closeBtn = () =>
    el("button", { class: "ghost", "aria-label": "Cerrar aviso de conexión", onclick: () => (bar.hidden = true) }, "✕");
  return {
    offline: () =>
      show(
        "offline",
        "⚠ Sin conexión con el servidor del panel (¿microcorte?). Cuando creas que vuelve, pulsa «Reintentar».",
        retryBtn("ghost"),
        closeBtn()
      ),
    back: () =>
      show(
        "back",
        "La conexión parece haber vuelto. Pulsa «Reintentar» para rehacer lo que falló.",
        retryBtn("on"),
        closeBtn()
      ),
    ok: () => {
      if (kind === "offline") bar.hidden = true;
    }
  };
})();
window.addEventListener("offline", () => netUi.offline());
window.addEventListener("online", () => netUi.back());
/** Comprueba AHORA cada servicio externo (noticias, mercado, referencia) desde el servidor y lo muestra. */
const checkNet = () =>
  dialog("Comprobar conexión", (close) => {
    const out = el("div", { class: "net-probe", role: "status" }, el("p", { class: "dim" }, "Comprobando…"));
    const run = async () => {
      out.replaceChildren(el("p", { class: "dim" }, "Comprobando…"));
      try {
        const r = await api("/v1/admin/net/status?probe=1");
        const st = r.status;
        out.replaceChildren(
          ...r.probe.map((p) =>
            el("div", { class: p.ok ? "dim" : "rv-warn" }, `${p.ok ? "✓" : "✗"} ${p.name} · ${p.ms} ms · ${p.detail}`)
          ),
          el(
            "p",
            { class: "dim" },
            st.state === "flaky"
              ? `En los últimos ${Math.round(st.windowMs / 60000)} min hubo ${st.failed} fallo(s) de red y ${st.ok} petición(es) correctas: microcortes.`
              : st.state === "offline"
                ? "Los últimos intentos fallaron: sin conexión desde el servidor."
                : "Sin fallos de red recientes."
          )
        );
      } catch (e) {
        out.replaceChildren(el("p", { class: "rv-warn" }, `No se pudo preguntar al servidor: ${e.message}`));
      }
    };
    run();
    return el(
      "div",
      {},
      out,
      el(
        "div",
        { class: "row" },
        el("button", { class: "on", onclick: run }, "Volver a comprobar"),
        el("button", { onclick: () => close() }, "Cerrar")
      )
    );
  });
/** Aviso en línea cuando durante una operación fallaron peticiones de red: dice cuántas, deja recrear y comprobar la conexión. */
const netNotice = (net, again, label) =>
  net && net.failed > 0
    ? el(
        "div",
        { class: "rv-warn net-note", role: "status" },
        el("strong", {}, "⚠ Conexión inestable: "),
        `${net.failed} de ${net.ok + net.failed} peticiones a internet fallaron (${Object.entries(net.kinds || {})
          .map(([k, n]) => `${NET_KIND[k] || k}${n > 1 ? ` ×${n}` : ""}`)
          .join(", ")}). Lo encontrado puede estar incompleto. Cuando creas que vuelve la conexión, pulsa «${label}».`,
        el(
          "div",
          { class: "row" },
          again ? el("button", { class: "on", onclick: again }, label) : null,
          el("button", { onclick: checkNet }, "Comprobar conexión")
        )
      )
    : null;
const prefs = (() => {
  const p = { keys: true, theme: "dark" };
  try {
    Object.assign(p, JSON.parse(localStorage.getItem("cms-prefs") || "{}"));
  } catch {
    /* sin almacenamiento */
  }
  return p;
})();
const savePrefs = () => {
  try {
    localStorage.setItem("cms-prefs", JSON.stringify(prefs));
  } catch {
    /* sin almacenamiento */
  }
};
const applyPrefs = () => {
  if (prefs.theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = prefs.theme;
  const k = $("#btn-keys"),
    t = $("#btn-theme");
  k.setAttribute("aria-pressed", String(prefs.keys));
  k.textContent = `Atajos: ${prefs.keys ? "sí" : "no"}`;
  t.textContent = `Tema: ${{ auto: "auto", light: "claro", dark: "oscuro" }[prefs.theme]}`;
};
/** Los atajos de una sola tecla se pueden desactivar (WCAG 2.1.4). */
const keysOn = () => prefs.keys;

/** Diálogo modal nativo: el navegador atrapa el foco y cierra con Esc; al cerrar se devuelve el foco a quien lo abrió. */
function dialog(title, build, { wide = false } = {}) {
  const opener = document.activeElement;
  const d = el("dialog", { class: `dlg${wide ? " dlg-wide" : ""}`, "aria-labelledby": "dlg-t" });
  const close = (v) => {
    d.close();
    d.dispatchEvent(new CustomEvent("result", { detail: v }));
  };
  d.append(el("h2", { id: "dlg-t" }, title), build(close));
  d.addEventListener("close", () => {
    d.remove();
    try {
      opener?.focus?.();
    } catch {
      /* ya no existe */
    }
  });
  document.body.append(d);
  d.showModal();
  return new Promise((res) => d.addEventListener("result", (e) => res(e.detail), { once: true })).then(
    (v) => v,
    () => undefined
  );
}
const confirmDialog = (title, msg, okLabel = "Confirmar") =>
  dialog(title, (close) =>
    el(
      "div",
      {},
      el("p", {}, msg),
      el(
        "div",
        { class: "dlg-actions" },
        el("button", { onclick: () => close(false), autofocus: "" }, "Cancelar"),
        el("button", { class: "on", onclick: () => close(true) }, okLabel)
      )
    )
  ).then((v) => v === true);

/** Plantilla del canal «porquecae»: bolsa + noticias asociadas, con datos reales del día del render. */
const CONTEXT_TEMPLATE_PORQUECAE = `Canal «porquecae»: datos de bolsa junto con las noticias asociadas.
- Cada vídeo contrasta la subida o la bajada de un valor (acción, índice, criptomoneda…) con las noticias que lo explican.
- Abre con el movimiento del valor y lo que lo ha provocado; después da el contexto de la noticia y cierra con lo que viene o lo que está en juego.
- El vídeo lleva un gráfico con datos reales del día del render: el guion NUNCA inventa ni calcula cifras de cotización; solo usa las que figuran en la noticia y remite al gráfico («según los datos de cierre»).
- Tono sobrio e informativo, sin recomendaciones de inversión ni promesas de rentabilidad.`;

/** Contexto predeterminado de una cuenta: instrucción fija para el guion de la IA y duración objetivo. Devuelve true si se guardó algo. */
function contextDialog(a) {
  return api(`/v1/admin/accounts/${a.id}/context`)
    .then((cur) =>
      dialog(
        `Contexto de ${a.platform} · ${a.label}`,
        (close) => {
          const ta = el("textarea", {
            rows: 9,
            maxlength: 1500,
            placeholder: "Describe cómo debe ser cada vídeo de esta cuenta (enfoque, orden, tono)…",
            "aria-label": "Instrucción fija para el guion"
          });
          ta.value = cur.text;
          const sec = el("input", {
            type: "number",
            min: 20,
            max: 90,
            step: 1,
            "aria-label": "Duración objetivo en segundos"
          });
          sec.value = String(cur.seconds);
          const def = el("input", { type: "checkbox" });
          def.checked = cur.default;
          const count = el("span", { class: "dim" });
          const upd = () => {
            count.textContent = `${ta.value.length}/1500 · guion de ≈ ${Math.round(Number(sec.value || 40) * 2.8)} palabras`;
          };
          ta.addEventListener("input", upd);
          sec.addEventListener("input", upd);
          upd();
          const msg = el("p", { class: "dim", role: "status" });
          const save = async () => {
            try {
              await api(`/v1/admin/accounts/${a.id}/context`, {
                method: "PUT",
                body: JSON.stringify({ text: ta.value, seconds: Math.round(Number(sec.value)), default: def.checked })
              });
              toast("Contexto guardado");
              close(true);
            } catch (e) {
              msg.textContent = e.message;
              msg.className = "rv-warn";
            }
          };
          return el(
            "div",
            {},
            el(
              "p",
              { class: "dim" },
              "Instrucción fija para la IA al escribir el guion de los vídeos nuevos. La veracidad siempre manda: no inventa cifras ni hechos que la noticia no diga."
            ),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  onclick: () => {
                    ta.value = CONTEXT_TEMPLATE_PORQUECAE;
                    sec.value = "40";
                    upd();
                  }
                },
                "Usar plantilla «porquecae»"
              )
            ),
            ta,
            count,
            el(
              "label",
              { class: "vm-f" },
              el("span", { class: "vm-l" }, "Duración objetivo del vídeo (segundos, 20-90)"),
              sec
            ),
            el(
              "label",
              { class: "tt-chk" },
              def,
              el("span", {}, "Usar como predeterminado en los vídeos nuevos"),
              el("span", { class: "dim" }, " · solo una cuenta puede serlo")
            ),
            msg,
            el(
              "div",
              { class: "dlg-actions" },
              el("button", { onclick: () => close(false) }, "Cancelar"),
              el(
                "button",
                {
                  class: "no",
                  onclick: async () => {
                    try {
                      await api(`/v1/admin/accounts/${a.id}/context`, { method: "DELETE" });
                      toast("Contexto quitado");
                      close(true);
                    } catch (e) {
                      msg.textContent = e.message;
                    }
                  }
                },
                "Quitar"
              ),
              el("button", { class: "on", onclick: save }, "Guardar")
            )
          );
        },
        { wide: true }
      )
    )
    .catch((e) => {
      toast(e.message, true);
      return false;
    });
}

async function api(path, opts = {}) {
  let r;
  try {
    r = await fetch(path, {
      ...opts,
      headers: { "x-api-key": key, ...(opts.body ? { "content-type": "application/json" } : {}) }
    });
  } catch (e) {
    // sin respuesta del servidor del panel: corte o microcorte de la conexión (no un error de la aplicación)
    netUi.offline();
    throw new Error("Sin conexión con el servidor del panel (¿microcorte?). Pulsa «Reintentar» cuando vuelva.");
  }
  netUi.ok();
  if (r.status === 401) {
    key = "";
    store.set("");
    loginError = "La clave no es correcta o ya no es válida.";
    render();
    throw new Error("Clave incorrecta");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `HTTP ${r.status}`);
  return j;
}
const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body ?? {}) });

/**
 * Pantalla de publicación de TikTok (Content Sharing Guidelines), común a «Vídeos → Publicar en tus cuentas» y a «Revisión → Aprobar y publicar»:
 * ajustes del creador consultados a TikTok, privacidad y permisos elegidos a mano, divulgación comercial, música y consentimiento expreso.
 * `ids()` devuelve las cuentas marcadas; `onChange()` avisa de que hay que recalcular si se puede publicar.
 */
function ttKit({ accs, ids, video, watermark, onChange }) {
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

const when = (s) => new Date(s).toLocaleString();
const STATUS_ES = {
  RECEIVED: "Recibida",
  ANALYZING: "Analizando",
  AWAITING_REVIEW: "Guion por revisar",
  APPROVED: "En cola de render",
  REJECTED: "Rechazada",
  RENDERING: "Renderizando",
  AWAITING_VIDEO_REVIEW: "Vídeo por aprobar",
  RENDERED: "Lista",
  FAILED: "Fallida",
  PENDING: "Pendiente",
  PROCESSING: "Publicando",
  PUBLISHED: "Publicada",
  UNKNOWN: "En duda",
  CANCELLED: "Cancelada"
};
/** Estado con texto en español (el color es un refuerzo, nunca la única señal). */
const tag = (s) => el("span", { class: `tag ${s}`, title: s }, STATUS_ES[s] || s);
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1
    ? "ahora"
    : m < 60
      ? `hace ${m} min`
      : m < 1440
        ? `hace ${Math.round(m / 60)} h`
        : `hace ${Math.round(m / 1440)} d`;
};

// ---- gráficos sin librerías: SVG creado con createElementNS y barras con propiedades CSSOM (compatible con la CSP estricta) ----
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const SPREAD = [
  ["S", "Source", "Recibidas"],
  ["P", "Plan", "Con guion"],
  ["R", "Review", "Aprobadas"],
  ["E", "Encode", "Con vídeo"],
  ["D", "Distribute", "Publicadas"]
];
const FUNNEL_KEYS = ["received", "planned", "approved", "rendered", "published"];

function bar(value, max, cls) {
  const b = el("div", { class: `bar ${cls || ""}` });
  b.style.width = `${Math.max(max ? (value / max) * 100 : 0, value ? 2 : 0)}%`;
  return el("div", { class: "track" }, b);
}
function ring(p, label) {
  const r = 26,
    c = 2 * Math.PI * r;
  return svg(
    "svg",
    { viewBox: "0 0 64 64", width: 64, height: 64, role: "img", "aria-label": `${label}: ${p}%` },
    svg("circle", { cx: 32, cy: 32, r, fill: "none", "stroke-width": 7, class: "ring-bg" }),
    svg("circle", {
      cx: 32,
      cy: 32,
      r,
      fill: "none",
      "stroke-width": 7,
      class: "ring-fg",
      "stroke-linecap": "round",
      "stroke-dasharray": `${(c * p) / 100} ${c}`,
      transform: "rotate(-90 32 32)"
    }),
    svg("text", { x: 32, y: 36, "text-anchor": "middle", class: "ring-t" }, `${p}%`)
  );
}
function sparkbars(daily) {
  const W = 560,
    H = 120,
    n = daily.length,
    bw = W / n,
    max = Math.max(1, ...daily.map((d) => Math.max(d.received, d.published, d.failed)));
  const kids = [svg("line", { x1: 0, y1: H - 18, x2: W, y2: H - 18, class: "axis" })];
  daily.forEach((d, i) => {
    const x = i * bw,
      h = (v) => (v / max) * (H - 36);
    kids.push(
      svg(
        "rect",
        { x: x + 3, y: H - 18 - h(d.received), width: bw * 0.38, height: h(d.received), rx: 2, class: "b-rec" },
        svg("title", {}, `${d.day} · recibidas ${d.received}`)
      )
    );
    kids.push(
      svg(
        "rect",
        {
          x: x + 3 + bw * 0.4,
          y: H - 18 - h(d.published),
          width: bw * 0.38,
          height: h(d.published),
          rx: 2,
          class: "b-pub"
        },
        svg("title", {}, `${d.day} · publicadas ${d.published}`)
      )
    );
    if (d.failed)
      kids.push(
        svg(
          "circle",
          { cx: x + bw * 0.5, cy: H - 8, r: 3, class: "b-bad" },
          svg("title", {}, `${d.day} · fallidas ${d.failed}`)
        )
      );
    if (i % Math.ceil(n / 7) === 0)
      kids.push(svg("text", { x: x + bw / 2, y: H - 2, "text-anchor": "middle", class: "tick" }, d.day.slice(5)));
  });
  return svg(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, class: "spark", role: "img", "aria-label": "Recibidas y publicadas por día" },
    kids
  );
}
const mins = (m) =>
  m == null ? "—" : m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;

const ICONS = {
  revision: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  nueva: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v8M8 12h8",
  videos: "M4 5h16v14H4zM10 9l5 3-5 3z",
  noticias: "M5 4h12v16H7a2 2 0 01-2-2zM17 8h3v10a2 2 0 01-2 2M8 8h6M8 12h6M8 16h4",
  producto: "M4 9h16v10a1 1 0 01-1 1H5a1 1 0 01-1-1zM4 9l2-4 2.7 4M8.7 9l2-4 2.7 4M13.4 9l2-4 2.7 4",
  clips: "M4 6h12a2 2 0 012 2v8a2 2 0 01-2 2H4zM18 10l4-2v8l-4-2",
  publicaciones: "M21 3L3 11l7 3 3 7zM10 14l11-11",
  cuentas:
    "M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM17 11a3 3 0 100-6M21 20v-1a4 4 0 00-3-3.8",
  feeds: "M5 5a14 14 0 0114 14M5 11a8 8 0 018 8M6 19a1 1 0 100-2 1 1 0 000 2z",
  panorama: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  retencion: "M3 5c4 0 5 3 8 6s5 6 10 7M3 20h18",
  auditoria: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"
};
/** Secciones agrupadas por intención: lo que hay que hacer, el contenido, la distribución, las fuentes, el análisis y el sistema. */
const NAV = [
  [
    "Trabajo",
    [
      ["revision", "Revisión"],
      ["nueva", "Nueva publicación"]
    ]
  ],
  [
    "Contenido",
    [
      ["videos", "Vídeos"],
      ["noticias", "Noticias"],
      ["producto", "Guion de producto"],
      ["clips", "Clips de vídeo"]
    ]
  ],
  [
    "Distribución",
    [
      ["publicaciones", "Publicaciones"],
      ["cuentas", "Cuentas"]
    ]
  ],
  ["Fuentes", [["feeds", "Feeds"]]],
  [
    "Análisis",
    [
      ["panorama", "Panorama 360°"],
      ["retencion", "Retención real"]
    ]
  ],
  ["Sistema", [["auditoria", "Auditoría"]]]
];
const LABEL = Object.fromEntries(NAV.flatMap(([, it]) => it));
let tab = "revision";
const deepLink = { video: null, back: null, review: null, noticiasSt: null, pubSt: null };
/** Enrutamiento por hash: #/seccion y #/videos/<id>. El botón Atrás/Adelante y los enlaces directos funcionan; los datos siguen pidiéndose con la clave. */
const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Reacción del mercado en cada hecho con fecha (p. ej. elecciones 2023 y 2026): fecha según la fuente y cifras de la serie. */
const compareList = (cmp) =>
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
const planLine = (plan) =>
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
/** Contraste de cifras: lo que dice la noticia frente al dato real (✓ confirmado, ✗ corregido). */
const contrastList = (checks) =>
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
const routeOf = (h) => {
  const m = String(h).match(new RegExp(`^#/([a-z]+)(?:/(${UUID_RE}))?$`, "i"));
  return m && Object.hasOwn(LABEL, m[1]) ? { t: m[1], id: m[2] || null } : null;
};
let curHash = "";
let loadedBuild;
let staleWarned = false;
function setRoute(t, id, replace = false) {
  const h = `#/${t}${id ? `/${id}` : ""}`;
  if (location.hash === h) {
    curHash = h;
    return;
  }
  curHash = h;
  try {
    history[replace ? "replaceState" : "pushState"](null, "", h);
  } catch {
    /* sin historial */
  }
}
{
  const r = routeOf(location.hash);
  if (r) {
    tab = r.t;
    deepLink.video = r.id;
  }
}
const badges = { revision: 0, publicaciones: 0 };
const setBadge = (id, n) => {
  badges[id] = n;
  const b = document.querySelector(`#side [data-tab="${id}"] .nbadge`);
  if (b) {
    b.textContent = n || "";
    b.hidden = !n;
    b.setAttribute("aria-label", n ? `${n} pendientes` : "");
  }
};
const badge = (n) => setBadge("revision", n);

/**
 * Barra de progreso de una publicación (estimada con lo que tardaron las anteriores): etiqueta, porcentaje, tiempo transcurrido y estimado.
 * Usa <progress> (accesible y sin estilos en línea). `.update(p)` la actualiza en el sitio, sin repintar.
 */
function progressBar(p) {
  const label = el("strong", {}),
    stats = el("span", { class: "dim pg-s" }),
    bar = el("progress", { max: 100, class: "pg-b" });
  // las dos cargas de la generación (voz y vídeo), cada una con su barra; solo aparecen mientras se genera
  const phases = el("div", { class: "pg-ph", role: "list", "aria-label": "Las dos cargas: voz y vídeo" });
  const box = el(
    "div",
    { class: "pg", role: "group", "aria-label": "Progreso de la publicación" },
    el("div", { class: "row pg-h" }, label, stats),
    bar,
    phases
  );
  const STATE_ES = {
    pending: "pendiente",
    waiting: "en cola",
    running: "en curso",
    done: "terminada",
    error: "con error"
  };
  const drawPhases = (list) => {
    phases.hidden = !list || !list.length;
    phases.replaceChildren(
      ...(list || []).map((f) => {
        const b = el("progress", { max: 100, class: `pg-b pg-${f.state}` });
        if (f.percent == null) b.removeAttribute("value");
        else b.value = f.percent;
        b.setAttribute(
          "aria-label",
          `${f.label}: ${STATE_ES[f.state] || f.state}${f.percent != null ? `, ${f.percent} %` : ""}`
        );
        const meta = [
          f.percent != null && f.state !== "done" ? `${f.percent} %` : "",
          f.detail,
          f.etaSec != null && f.state === "running" ? `≈ ${f.etaSec} s` : "",
          f.elapsedSec != null && f.state !== "pending" ? `${f.elapsedSec} s` : ""
        ].filter(Boolean);
        return el(
          "div",
          { class: "pg-ph-row", role: "listitem" },
          el("strong", { class: "pg-ph-l" }, f.label),
          b,
          el("span", { class: "dim pg-ph-s" }, meta.join(" · "))
        );
      })
    );
  };
  box.update = (q) => {
    drawPhases(q.phases);
    label.textContent = q.label;
    const parts = [];
    if (q.percent != null) parts.push(`${q.percent} %`);
    if (q.etaSec != null) parts.push(`≈ ${q.etaSec} s restantes`);
    if (q.elapsedSec != null && !q.waitingForYou) parts.push(`${q.elapsedSec} s`);
    stats.textContent = parts.join(" · ");
    if (q.percent == null) bar.removeAttribute("value");
    else bar.value = q.percent;
    bar.setAttribute("aria-label", `${q.label}${q.percent != null ? `: ${q.percent} %` : ""}`);
  };
  box.update(p);
  return box;
}

/**
 * Imagen de vista previa que no se queda en un icono roto: si falla, reintenta una vez a los 6 s y, si sigue sin cargar, muestra «Sin vista
 * previa» con el motivo que dio el servidor (por ejemplo «miniatura: HTTP 429 · original: HTTP 403»). La tarjeta sigue pudiéndose elegir.
 */
function previewImg(src, props = {}) {
  const img = el("img", { src, loading: "lazy", ...props });
  let retried = false;
  img.addEventListener("error", async () => {
    if (!retried) {
      retried = true;
      await new Promise((r) => setTimeout(r, 6000));
      if (img.isConnected) img.src = `${src}${src.includes("?") ? "&" : "?"}r=1`;
      return;
    }
    let reason = "";
    try {
      const r = await fetch(src);
      if (!r.ok) reason = String((await r.json()).reason || "");
    } catch {
      /* sin motivo */
    }
    img.replaceWith(
      el(
        "div",
        {
          class: "vm-nop",
          role: "img",
          "aria-label": "Sin vista previa",
          title: reason || "No se pudo cargar la vista previa; puedes elegirla igualmente"
        },
        el("span", {}, "Sin vista previa"),
        reason ? el("small", {}, reason.slice(0, 80)) : null
      )
    );
  });
  return img;
}

/**
 * Estado de los modelos (como en dev.ps1): indicador permanente en la cabecera que se comprueba solo cada 20 s (y al volver a la pestaña)
 * y una ventana con el detalle. Consulta ligera: lista los modelos del servidor, no carga nada ni gasta tokens.
 */
const modelsUi = (() => {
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
    if (busy || !key) return st;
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
    b.hidden = !key;
    if (!key) {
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
    if (document.visibilityState === "visible" && key) refresh();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("#btn-models")) open();
  });
  return { start, refresh, open };
})();

/**
 * Ayuda cuando Ollama no responde o falta el modelo: qué pasa, cómo arrancarlo (comandos para copiar), comprobación automática cada 4 s y
 * «Comprobar de nuevo» / «Reintentar». El panel no puede arrancar programas de tu equipo: lo arrancas tú y él detecta que ya responde.
 */
function ollamaPanel(st, { onRetry, retryLabel = "Reintentar" }) {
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

/**
 * Reproductor con «poster»: si hay portada elegida se ve entera (sin recortar) encima del vídeo, con un botón de play en el centro
 * a modo de previsualización. Al pulsar (o reproducir con los controles) el botón desaparece.
 */
const player = ({ src, poster, label }) => {
  const video = el("video", {
    controls: "",
    preload: "metadata",
    src,
    poster: poster || null,
    "aria-label": label
  });
  if (!poster) return video;
  const btn = el(
    "button",
    {
      class: "vplay-btn",
      type: "button",
      "aria-label": "Reproducir el vídeo",
      onclick: () => {
        video.play().catch(() => undefined);
      }
    },
    el("span", { class: "vplay-tri", "aria-hidden": "true" })
  );
  video.addEventListener("play", () => {
    btn.hidden = true;
  });
  return el("div", { class: "vplay" }, video, btn);
};

/**
 * Importar una lista de feeds (OPML o una URL por línea): vista previa sin red → comprobación de calidad en el SERVIDOR (de 20 en 20, con las
 * protecciones SSRF) → guardar solo lo comprobado (por defecto notas A y B). `done()` recarga la tabla.
 */
function importFeeds(done) {
  const ST_ES = { new: "Nuevo", exists: "Ya está", duplicate: "Repetido", unsafe: "No permitida" };
  const GRADE_ES = { A: "A · texto completo", B: "B · resumen", C: "C · flojo", X: "X · no sirve" };
  return dialog(
    "Importar una lista de feeds",
    (close) => {
      const box = el("div", { class: "imp" });
      const S = { items: [], results: new Map(), cancel: false, running: false };

      const stepInput = () => {
        const ta = el("textarea", {
          rows: 9,
          maxlength: 1000000,
          placeholder:
            "https://ejemplo.com/rss\nhttps://otro.com/feed.xml\n…o pega aquí el contenido de un archivo OPML",
          "aria-label": "Lista de feeds (URLs o contenido OPML)"
        });
        const file = el("input", {
          type: "file",
          accept: ".opml,.xml,.txt,text/*",
          class: "sr",
          id: "imp-file",
          "aria-label": "Elegir un archivo OPML o de texto"
        });
        file.addEventListener("change", async () => {
          const f = file.files[0];
          if (!f) return;
          if (f.size > 1000000) return toast("El archivo supera 1 MB", true);
          ta.value = await f.text();
        });
        const go = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              if (!ta.value.trim()) return toast("Pega una lista o elige un archivo", true);
              go.disabled = true;
              try {
                const r = await post("/v1/admin/feeds/import/preview", { text: ta.value });
                S.items = r.items;
                S.meta = r;
                stepPreview();
              } catch (e) {
                toast(e.message, true);
                go.disabled = false;
              }
            }
          },
          "Analizar la lista"
        );
        box.replaceChildren(
          el(
            "p",
            { class: "dim" },
            "Acepta un archivo OPML (el formato estándar de los lectores RSS: Feedly, Inoreader, NetNewsWire…, con extensión .opml) o texto con una URL por línea. Antes de guardar nada se comprueba cada feed."
          ),
          ta,
          el(
            "div",
            { class: "row" },
            el(
              "label",
              {
                class: "btn",
                for: "imp-file",
                tabindex: "0",
                onkeydown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    file.click();
                  }
                }
              },
              "⬆ Elegir archivo OPML"
            ),
            file,
            go
          ),
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cancelar"))
        );
        ta.focus();
      };

      const stepPreview = () => {
        const m = S.meta,
          fresh = S.items.filter((i) => i.status === "new");
        const check = el("input", { type: "checkbox", id: "imp-deep" });
        box.replaceChildren(
          ...[
            el(
              "p",
              {},
              `Formato detectado: ${m.kind === "opml" ? "OPML" : "lista de URLs"}. `,
              el("strong", {}, `${m.counts.new} nuevos`),
              ` · ${m.counts.exists} ya están · ${m.counts.duplicate} repetidos · ${m.counts.unsafe} no permitidos.`
            ),
            m.truncated
              ? el(
                  "p",
                  { class: "rv-warn" },
                  `La lista tenía más de ${m.limit} feeds: solo se analizan los primeros ${m.limit}.`
                )
              : null,
            el(
              "div",
              { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Vista previa de la lista" },
              el(
                "table",
                {},
                el(
                  "thead",
                  {},
                  el(
                    "tr",
                    {},
                    ["Estado", "Feed", "Carpeta"].map((h) => el("th", { scope: "col" }, h))
                  )
                ),
                el(
                  "tbody",
                  {},
                  S.items.map((i) =>
                    el(
                      "tr",
                      { title: i.reason || "" },
                      el(
                        "td",
                        {},
                        el(
                          "span",
                          { class: `tag ${i.status === "new" ? "PUBLISHED" : i.status === "unsafe" ? "FAILED" : ""}` },
                          ST_ES[i.status]
                        )
                      ),
                      el(
                        "td",
                        { class: "imp-url" },
                        i.title ? el("strong", {}, i.title) : null,
                        el("div", { class: "dim" }, i.url)
                      ),
                      el("td", { class: "dim" }, i.folder || "—")
                    )
                  )
                )
              )
            ),
            m.counts.unsafe
              ? el(
                  "p",
                  { class: "dim" },
                  "Las URL no permitidas (red interna, localhost, IP, puertos raros o con usuario y clave) no se piden nunca: es una protección del servidor."
                )
              : null,
            fresh.length
              ? el(
                  "div",
                  { class: "row" },
                  el(
                    "label",
                    { class: "row" },
                    check,
                    el(
                      "span",
                      {},
                      "Lectura profunda (también lee la noticia más reciente para comprobar que su texto es tratable; más lenta)"
                    )
                  )
                )
              : el("p", { class: "dim" }, "No hay feeds nuevos que comprobar."),
            el(
              "div",
              { class: "dlg-actions" },
              el("button", { onclick: () => stepInput() }, "← Cambiar la lista"),
              el(
                "button",
                { class: "on", disabled: fresh.length ? null : "", onclick: () => stepCheck(fresh, check.checked) },
                `Comprobar la calidad de ${fresh.length}`
              )
            )
          ].filter(Boolean)
        );
      };

      const stepCheck = async (fresh, deep) => {
        S.cancel = false;
        S.running = true;
        const status = el("p", { role: "status", "aria-live": "polite" }, "Preparando…");
        const track = el("div", { class: "track" }, el("div", { class: "bar" }));
        track.firstChild.style.width = "0%"; // CSSOM: la CSP del panel no admite el atributo style
        const stop = el(
          "button",
          {
            onclick: () => {
              S.cancel = true;
              stop.disabled = true;
            }
          },
          "Parar"
        );
        box.replaceChildren(
          el(
            "p",
            { class: "dim" },
            "Cada feed se pide desde el servidor, de uno en uno por dominio y con tiempo máximo. Puedes parar cuando quieras: lo ya comprobado se conserva."
          ),
          track,
          status,
          el("div", { class: "dlg-actions" }, stop)
        );
        const bar = track.firstChild;
        let n = 0;
        for (let i = 0; i < fresh.length && !S.cancel; i += 20) {
          const batch = fresh.slice(i, i + 20);
          status.textContent = `Comprobando ${Math.min(i + batch.length, fresh.length)} de ${fresh.length}…`;
          try {
            const r = await post("/v1/admin/feeds/import/check", {
              entries: batch.map((b) => ({ url: b.url, title: b.title, folder: b.folder })),
              deep
            });
            for (const x of r.results) S.results.set(x.url, x);
            n += r.results.length;
          } catch (e) {
            toast(e.message, true);
            break;
          }
          bar.style.width = `${Math.round((n / fresh.length) * 100)}%`;
        }
        S.running = false;
        stepResults(fresh);
      };

      const stepResults = (fresh) => {
        const rows = fresh.map((f) => ({ f, r: S.results.get(f.url) })).filter((x) => x.r);
        const by = (g) => rows.filter((x) => x.r.grade === g).length;
        const pick = new Map(rows.map((x) => [x.f.url, x.r.grade === "A" || x.r.grade === "B"]));
        const sub = el("input", { type: "checkbox", id: "imp-sub" });
        const go = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              const urls = [...pick].filter(([, v]) => v).map(([u]) => u);
              if (!urls.length) return toast("No hay ningún feed marcado", true);
              go.disabled = true;
              try {
                const r = await post("/v1/admin/feeds/import/commit", {
                  urls,
                  includeC: rows.some((x) => pick.get(x.f.url) && x.r.grade === "C"),
                  subscribe: sub.checked
                });
                toast(
                  `Importados ${r.imported}${r.subscribed ? ` · suscritos ${r.subscribed}` : ""}${r.redirected ? ` · ${r.redirected} redirigen a otro sitio (sin suscribir)` : ""}${r.skipped ? ` · descartados ${r.skipped}` : ""}`
                );
                close(true);
                done?.();
              } catch (e) {
                toast(e.message, true);
                go.disabled = false;
              }
            }
          },
          "Importar los marcados"
        );
        const count = () => {
          const n = [...pick.values()].filter(Boolean).length;
          go.textContent = `Importar ${n} marcado${n === 1 ? "" : "s"}`;
        };
        count();
        box.replaceChildren(
          el(
            "p",
            {},
            `Comprobados ${rows.length} de ${fresh.length}: `,
            ["A", "B", "C", "X"].map((g) => el("span", { class: `gb g-${g}`, title: GRADE_ES[g] }, `${g} ${by(g)}`)),
            S.cancel ? " (parado)" : ""
          ),
          el(
            "div",
            { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Resultados de la comprobación" },
            el(
              "table",
              {},
              el(
                "thead",
                {},
                el(
                  "tr",
                  {},
                  ["", "Nota", "Feed", "Entradas", "Texto completo", "Última", "Detalle"].map((h) =>
                    el("th", { scope: "col" }, h)
                  )
                )
              ),
              el(
                "tbody",
                {},
                rows.map(({ f, r }) => {
                  const cb = el("input", {
                    type: "checkbox",
                    disabled: r.grade === "X" ? "" : null,
                    "aria-label": `Importar ${f.title || f.url}`
                  });
                  cb.checked = pick.get(f.url);
                  cb.addEventListener("change", () => {
                    pick.set(f.url, cb.checked);
                    count();
                  });
                  return el(
                    "tr",
                    {},
                    el("td", {}, cb),
                    el("td", {}, el("span", { class: `gb g-${r.grade}`, title: GRADE_ES[r.grade] }, r.grade)),
                    el(
                      "td",
                      { class: "imp-url" },
                      f.title ? el("strong", {}, f.title) : null,
                      el("div", { class: "dim" }, f.url)
                    ),
                    el("td", { class: "num" }, String(r.items)),
                    el("td", { class: "num" }, String(r.fullText)),
                    el("td", {}, r.newestDays == null ? "—" : r.newestDays === 0 ? "hoy" : `${r.newestDays} d`),
                    el(
                      "td",
                      { class: "dim" },
                      [
                        r.error ||
                          (r.text
                            ? {
                                full: "texto en el feed",
                                page: "se lee la web",
                                summary: "solo resumen",
                                none: "sin texto"
                              }[r.text]
                            : ""),
                        r.redirect ? `⚠ redirige a ${r.redirect}: no se suscribe solo` : ""
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    )
                  );
                })
              )
            )
          ),
          el(
            "p",
            { class: "dim" },
            "Por defecto se marcan las notas A y B (utilizables sin problemas). Puedes marcar también las C (flojas); las X no responden o no son un feed y no se pueden importar."
          ),
          el(
            "div",
            { class: "row" },
            el("label", { class: "row" }, sub, el("span", {}, "Suscribir los importados al flujo de n8n"))
          ),
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cerrar sin importar"), go)
        );
      };

      stepInput();
      return box;
    },
    { wide: true }
  );
}

const views = {
  async nueva() {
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
      W.child = await views.revision({ focus: id });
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
            W.tut.sel = on
              ? [...sel.filter((x) => x !== id), id].slice(0, cat.maxExtended)
              : sel.filter((x) => x !== id);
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
                    : el(
                        "p",
                        { class: "rv-warn" },
                        "No se encontraron valores con hechos verificables en las noticias."
                      ),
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
          ? el(
              "div",
              { class: "rv-fix" },
              `Traducción: ${a.language || "?"} → ${a.target} (${a.targetName}) con Ollama.`
            )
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
  },
  async revision(opts = {}) {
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
      tab = "videos";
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
                          tab = "publicaciones";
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
                          tab = "nueva";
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
                      tab = "publicaciones";
                      render();
                    }
                  },
                  "Ver publicaciones"
                ),
                el(
                  "button",
                  {
                    onclick: () => {
                      tab = "videos";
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
  },
  async feeds() {
    const S = {
      q: "",
      grade: "usable",
      group: "",
      lang: "",
      category: "",
      subscribed: "",
      sort: "grade",
      dir: "asc",
      page: 1,
      size: 25,
      selected: new Set(),
      data: null,
      open: null
    };
    const root = el("div", { class: "fm" });
    const kpis = el("div", { class: "kpis" }),
      bar = el("div", { class: "fm-bar card" }),
      sel = el("div", { class: "fm-sel", hidden: "" }),
      holder = el("div", { class: "fm-table card" }),
      pager = el("div", { class: "fm-pager" });
    const drawer = el("aside", {
      class: "fm-drawer",
      "aria-hidden": "true",
      role: "dialog",
      "aria-label": "Detalle del feed"
    });
    let timer;
    const qs = () => {
      const u = new URLSearchParams({ grade: S.grade, sort: S.sort, dir: S.dir, page: S.page, size: S.size });
      for (const k of ["q", "group", "lang", "category", "subscribed"]) if (S[k]) u.set(k, S[k]);
      return u.toString();
    };
    const GR = { A: "Texto completo", B: "Con resumen", C: "Flojo", X: "No responde" };
    const gradeBadge = (g) => el("span", { class: `gb g-${g || "none"}`, title: g ? GR[g] : "Sin validar" }, g || "—");
    const days = (d) =>
      d == null
        ? "—"
        : d === 0
          ? "hoy"
          : d < 60
            ? `${d} d`
            : d < 700
              ? `${Math.round(d / 30)} m`
              : `${(d / 365).toFixed(1)} a`;
    const input = el("input", {
      type: "search",
      class: "fm-search",
      placeholder: "Buscar por título, URL, país, tema…   ( / )",
      "aria-label": "Buscar feeds",
      autocomplete: "off"
    });
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        S.q = input.value.trim();
        S.page = 1;
        load();
      }, 250);
    });
    const onKey = (e) => {
      if (
        e.key === "/" &&
        keysOn() &&
        !document.querySelector("dialog[open]") &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)
      ) {
        e.preventDefault();
        input.focus();
      }
      if (e.key === "Escape") closeDrawer();
    };
    document.addEventListener("keydown", onKey);
    const select = (key, label, opts) => {
      const sl = el(
        "select",
        { "aria-label": label },
        el("option", { value: "" }, label),
        opts.map(([v, t]) => el("option", { value: v }, t))
      );
      sl.value = S[key];
      sl.addEventListener("change", () => {
        S[key] = sl.value;
        S.page = 1;
        load();
      });
      return sl;
    };
    const act = async (fn, ok) => {
      try {
        const r = await fn();
        if (ok) toast(ok);
        await load();
        return r;
      } catch (e) {
        toast(e.message, true);
      }
    };
    const subscribe = (ids, action, max) =>
      act(
        () => post("/v1/admin/feeds/subscribe", { ids, action, ...(max ? { maxItems: max } : {}) }),
        action === "add" ? "Suscrito" : action === "remove" ? "Suscripción quitada" : "Guardado"
      );
    const validate = (ids) => {
      toast(`Validando ${ids.length} feed(s)…`);
      return act(() => post("/v1/admin/feeds/check", { ids, deep: true }), "Validación terminada");
    };
    let drawerOpener = null;
    const closeDrawer = () => {
      const was = S.open;
      S.open = null;
      drawer.classList.remove("on");
      drawer.setAttribute("aria-hidden", "true");
      if (was) {
        try {
          drawerOpener?.focus?.();
        } catch {
          /* ya no existe */
        }
      }
    };
    const openDrawer = (r) => {
      const first = !S.open;
      if (first) drawerOpener = document.activeElement;
      S.open = r.id;
      drawer.setAttribute("aria-hidden", "false");
      drawer.classList.add("on");
      const kv = (k, v) => el("div", { class: "kv" }, el("span", { class: "dim" }, k), el("span", {}, v));
      drawer.replaceChildren(
        el(
          "div",
          { class: "row" },
          el("h2", {}, r.title),
          el("button", { class: "ghost", "aria-label": "Cerrar", onclick: closeDrawer }, "✕")
        ),
        el(
          "div",
          { class: "row" },
          gradeBadge(r.grade),
          el("span", { class: "dim" }, r.grade ? GR[r.grade] : "Sin validar")
        ),
        el("code", { class: "fm-url" }, r.url),
        el(
          "div",
          { class: "row" },
          el(
            "button",
            {
              onclick: () => {
                try {
                  navigator.clipboard.writeText(r.url);
                  toast("URL copiada");
                } catch {
                  toast("No se pudo copiar");
                }
              }
            },
            "Copiar URL"
          ),
          el("a", { class: "btn", href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir")
        ),
        el(
          "div",
          { class: "fm-kvs" },
          kv("Idioma", r.lang || "?"),
          kv("País", r.country || "—"),
          kv("Categoría", r.category),
          kv("Origen", r.source),
          kv("Entradas", r.items ?? "—"),
          kv("Con texto completo", r.fullText ?? "—"),
          kv("Última entrada", days(r.newestDays)),
          kv("Texto", r.text || "—")
        ),
        el("div", { class: "dim" }, "Grupos"),
        el(
          "div",
          { class: "row" },
          r.groups.map((g) => el("span", { class: "tag" }, g))
        ),
        el(
          "div",
          { class: "row fm-actions" },
          el(
            "button",
            { class: r.subscribed ? "no" : "ok", onclick: () => subscribe([r.id], r.subscribed ? "remove" : "add") },
            r.subscribed ? "Quitar de n8n" : "Suscribir a n8n"
          ),
          el("button", { onclick: () => validate([r.id]) }, "Validar ahora")
        )
      );
      if (first) drawer.querySelector("button")?.focus();
    };
    const th = (key, label, cls) => {
      const on = S.sort === key;
      return el(
        "th",
        { class: cls || "", scope: "col", "aria-sort": on ? (S.dir === "asc" ? "ascending" : "descending") : "none" },
        el(
          "button",
          {
            class: "ghost thb",
            onclick: () => {
              if (S.sort === key) S.dir = S.dir === "asc" ? "desc" : "asc";
              else {
                S.sort = key;
                S.dir = "asc";
              }
              S.page = 1;
              load();
            }
          },
          label,
          el("span", { class: "arrow" }, on ? (S.dir === "asc" ? "▲" : "▼") : "↕")
        )
      );
    };
    const paint = () => {
      const d = S.data,
        f = d.facets;
      kpis.replaceChildren(
        el(
          "div",
          { class: "kpi" },
          el("span", { class: "kpi-l" }, "Catálogo"),
          el("span", { class: "kpi-v" }, f.all),
          el("span", { class: "kpi-s dim" }, "feeds en total")
        ),
        el(
          "div",
          { class: "kpi good" },
          el("span", { class: "kpi-l" }, "Utilizables"),
          el("span", { class: "kpi-v" }, f.usable),
          el("span", { class: "kpi-s dim" }, `A ${f.A} · B ${f.B}`)
        ),
        el(
          "div",
          { class: `kpi ${d.facets.subscribed >= d.limit ? "warn" : ""}` },
          el("span", { class: "kpi-l" }, "Suscritos a n8n"),
          el("span", { class: "kpi-v" }, `${f.subscribed}`),
          el("span", { class: "kpi-s dim" }, `de ${d.limit} · ${d.maxItems} noticia(s) por feed y ejecución`)
        ),
        el(
          "div",
          { class: "kpi" },
          el("span", { class: "kpi-l" }, "Última validación"),
          el("span", { class: "kpi-v small" }, d.checkedAt ? new Date(d.checkedAt).toLocaleDateString() : "—"),
          el("span", { class: "kpi-s dim" }, `${f.none} sin validar · ${f.C} flojos · ${f.X} caídos`)
        )
      );
      const chip = (g, label, n) =>
        el(
          "button",
          {
            class: `chip ${S.grade === g ? "on" : ""}`,
            "aria-pressed": String(S.grade === g),
            onclick: () => {
              S.grade = g;
              S.page = 1;
              load();
            }
          },
          label,
          el("span", { class: "chip-n" }, n)
        );
      const max = el("input", {
        type: "number",
        min: 1,
        max: 20,
        value: d.maxItems,
        class: "fm-num",
        "aria-label": "Noticias por feed y ejecución"
      });
      max.addEventListener("change", () => subscribe([], "set_max", Number(max.value)));
      bar.replaceChildren(
        el(
          "div",
          { class: "fm-row" },
          el(
            "div",
            { class: "fm-searchbox" },
            svg(
              "svg",
              { viewBox: "0 0 24 24", width: 16, height: 16, class: "fm-ico", "aria-hidden": "true" },
              svg("circle", { cx: 11, cy: 11, r: 7, fill: "none", "stroke-width": 2, stroke: "currentColor" }),
              svg("path", {
                d: "M20 20l-4-4",
                fill: "none",
                "stroke-width": 2,
                stroke: "currentColor",
                "stroke-linecap": "round"
              })
            ),
            input
          ),
          select(
            "group",
            "País / tema",
            d.groups.map((g) => [g.name, `${g.kind === "country" ? "🌍" : "#"} ${g.name} (${g.count})`])
          ),
          select(
            "lang",
            "Idioma",
            d.langs.map((l) => [l, l])
          ),
          select(
            "category",
            "Categoría",
            d.categories.map((c) => [c, c])
          ),
          select("subscribed", "Suscripción", [
            ["1", "★ Suscritos"],
            ["0", "No suscritos"]
          ]),
          el("label", { class: "dim fm-max" }, "Noticias/feed", max),
          el("button", { onclick: () => importFeeds(() => load()) }, "⬆ Importar lista"),
          el(
            "button",
            {
              class: "ghost",
              onclick: () => {
                Object.assign(S, {
                  q: "",
                  grade: "usable",
                  group: "",
                  lang: "",
                  category: "",
                  subscribed: "",
                  page: 1
                });
                input.value = "";
                load();
              }
            },
            "Limpiar"
          )
        ),
        el(
          "div",
          { class: "fm-chips" },
          chip("usable", "Utilizables", f.usable),
          chip("A", "A · texto completo", f.A),
          chip("B", "B · resumen", f.B),
          chip("C", "C · flojo", f.C),
          chip("X", "X · caído", f.X),
          chip("none", "Sin validar", f.none),
          chip("all", "Todos", f.all)
        )
      );
      // tabla
      const pageIds = d.items.map((r) => r.id),
        allSel = pageIds.length && pageIds.every((i) => S.selected.has(i));
      const master = el("input", { type: "checkbox", "aria-label": "Seleccionar la página" });
      master.checked = !!allSel;
      master.addEventListener("change", () => {
        for (const i of pageIds) master.checked ? S.selected.add(i) : S.selected.delete(i);
        paint();
      });
      const rows = d.items.map((r) => {
        const cb = el("input", { type: "checkbox", "aria-label": `Seleccionar ${r.title}` });
        cb.checked = S.selected.has(r.id);
        cb.addEventListener("click", (e) => e.stopPropagation());
        cb.addEventListener("change", () => {
          cb.checked ? S.selected.add(r.id) : S.selected.delete(r.id);
          paintSel();
        });
        const star = el(
          "button",
          {
            class: `star ${r.subscribed ? "on" : ""}`,
            title: r.subscribed ? "Quitar de n8n" : "Suscribir a n8n",
            "aria-pressed": String(r.subscribed),
            onclick: (e) => {
              e.stopPropagation();
              subscribe([r.id], r.subscribed ? "remove" : "add");
            }
          },
          r.subscribed ? "★" : "☆"
        );
        const pct = r.items ? Math.round(((r.fullText || 0) / r.items) * 100) : 0,
          meter = el("span", { class: "meter" }, el("span", { class: "meter-b" }));
        meter.firstChild.style.width = `${pct}%`;
        const tr = el(
          "tr",
          {
            class: r.id === S.open ? "sel" : "",
            tabindex: "0",
            "aria-label": `${r.title}: abrir detalle`,
            onclick: () => openDrawer(r),
            onkeydown: (e) => {
              if (e.key === "Enter") openDrawer(r);
            }
          },
          el("td", { class: "c-chk" }, cb),
          el("td", { class: "c-star" }, star),
          el(
            "td",
            { class: "c-feed" },
            el("div", { class: "ft" }, r.title),
            el("div", { class: "fu dim" }, r.url.replace(/^https?:\/\//, ""))
          ),
          el("td", {}, gradeBadge(r.grade)),
          el("td", {}, r.lang || "?"),
          el("td", {}, r.country || r.groups[0] || "—"),
          el("td", {}, el("span", { class: "tag" }, r.category)),
          el("td", { class: "num" }, r.items ?? "—"),
          el("td", { class: "c-text" }, r.items ? [meter, el("span", { class: "dim" }, ` ${pct}%`)] : "—"),
          el("td", { class: "num" }, days(r.newestDays))
        );
        return tr;
      });
      holder.replaceChildren(
        rows.length
          ? el(
              "div",
              { class: "fm-scroll" },
              el(
                "table",
                { class: "fm-t", "aria-label": "Catálogo de feeds" },
                el(
                  "thead",
                  {},
                  el(
                    "tr",
                    {},
                    el("th", { class: "c-chk", scope: "col" }, master),
                    th("subscribed", "★", "c-star"),
                    th("title", "Feed"),
                    th("grade", "Nota"),
                    th("lang", "Idioma"),
                    th("country", "País / tema"),
                    th("category", "Categoría"),
                    th("items", "Entradas", "num"),
                    th("fullText", "Texto completo"),
                    th("newestDays", "Última", "num")
                  )
                ),
                el("tbody", {}, rows)
              )
            )
          : el(
              "div",
              { class: "fm-empty" },
              el("strong", {}, "Ningún feed coincide"),
              el("p", { class: "dim" }, "Prueba con otra búsqueda o quita filtros.")
            )
      );
      const from = d.total ? (d.page - 1) * d.size + 1 : 0,
        to = Math.min(d.total, d.page * d.size);
      const pg = (n, label, dis) =>
        el(
          "button",
          {
            class: n === d.page ? "on" : "",
            disabled: dis ? "" : null,
            onclick: () => {
              S.page = n;
              load();
            }
          },
          label ?? n
        );
      const nums = [];
      for (let n = Math.max(1, d.page - 2); n <= Math.min(d.pages, d.page + 2); n++) nums.push(pg(n));
      const sz = el(
        "select",
        { "aria-label": "Filas por página" },
        [10, 25, 50, 100].map((n) => el("option", { value: n }, `${n} por página`))
      );
      sz.value = String(S.size);
      sz.addEventListener("change", () => {
        S.size = Number(sz.value);
        S.page = 1;
        load();
      });
      pager.replaceChildren(
        el("span", { class: "dim" }, `${from}–${to} de ${d.total}`),
        el(
          "div",
          { class: "row" },
          pg(Math.max(1, d.page - 1), "‹", d.page === 1),
          nums,
          pg(Math.min(d.pages, d.page + 1), "›", d.page === d.pages),
          sz
        )
      );
      paintSel();
    };
    const paintSel = () => {
      const n = S.selected.size;
      sel.hidden = !n;
      if (!n) return;
      const ids = [...S.selected];
      sel.replaceChildren(
        el("strong", {}, `${n} seleccionado(s)`),
        el(
          "button",
          { class: "ok", onclick: () => subscribe(ids, "add").then(() => S.selected.clear()) },
          "★ Suscribir"
        ),
        el("button", { class: "no", onclick: () => subscribe(ids, "remove").then(() => S.selected.clear()) }, "Quitar"),
        el(
          "button",
          {
            disabled: n > 25 ? "" : null,
            title: n > 25 ? "Máximo 25 por validación" : "Comprueba que respondan y que su texto se pueda tratar",
            onclick: () => validate(ids)
          },
          "Validar" + (n > 25 ? " (máx. 25)" : "")
        ),
        el(
          "button",
          {
            class: "ghost",
            onclick: () => {
              S.selected.clear();
              paint();
            }
          },
          "Limpiar selección"
        )
      );
    };
    async function load() {
      holder.classList.add("busy");
      try {
        S.data = await api(`/v1/admin/feeds?${qs()}`);
        S.page = S.data.page;
        paint();
        if (S.open) {
          const r = S.data.items.find((x) => x.id === S.open);
          if (r) openDrawer(r);
        }
      } catch (e) {
        holder.replaceChildren(el("p", { class: "FAILED" }, e.message));
      } finally {
        holder.classList.remove("busy");
      }
    }
    root.append(kpis, bar, sel, holder, pager, drawer);
    holder.replaceChildren(
      el(
        "div",
        { class: "fm-skel" },
        [1, 2, 3, 4, 5, 6].map(() => el("div", { class: "skel" }))
      )
    );
    load();
    root.cleanup = () => document.removeEventListener("keydown", onKey);
    return root;
  },
  async panorama() {
    const a = await api("/v1/admin/analytics?days=14");
    const f = a.funnel,
      att = a.attention;
    const kpi = (label, value, sub, cls) =>
      el(
        "div",
        { class: `kpi ${cls || ""}` },
        el("span", { class: "kpi-l" }, label),
        el("span", { class: "kpi-v" }, value),
        el("span", { class: "kpi-s dim" }, sub || "")
      );
    const totalPub = a.platforms.reduce((n, p) => n + p.published, 0),
      totalFail = a.platforms.reduce((n, p) => n + p.failed + p.unknown, 0);
    // [texto, cuántos, sección, filtro que se aplica al abrirla, qué se puede «marcar como visto»]
    const todo = [
      ["Guiones por revisar", att.scriptsWaiting, "revision"],
      ["Vídeos por aprobar", att.videosWaiting, "revision"],
      ["Publicaciones en duda (UNKNOWN)", att.unknown, "publicaciones", { pubSt: "UNKNOWN" }],
      ["Publicaciones atascadas > 1 h", att.stuck, "publicaciones"],
      ["Publicaciones fallidas", att.failedPublications, "publicaciones", { pubSt: "FAILED" }, "publications"],
      [
        "Noticias fallidas (no se pudo generar el guion o el vídeo)",
        att.failedArticles,
        "noticias",
        { noticiasSt: "FAILED" },
        "articles"
      ]
    ].filter((x) => x[1] > 0);
    return el(
      "div",
      { class: "pan" },
      el(
        "div",
        { class: "kpis" },
        kpi("Noticias", f.received, "recibidas"),
        kpi("Publicadas", f.published, `${pct(f.published, f.received)}% del total`, "good"),
        kpi(
          "Éxito de publicación",
          `${pct(totalPub, totalPub + totalFail)}%`,
          `${totalPub} ok · ${totalFail} con problemas`,
          totalFail ? "warn" : "good"
        ),
        kpi(
          "Render medio",
          a.render.n ? `${(a.render.avg_ms / 1000).toFixed(1)} s` : "—",
          `${a.render.n} vídeos${a.render.failed ? ` · ${a.render.failed} fallos` : ""}`
        ),
        kpi(
          "IA: revisión pedida",
          a.quality.reviewed ? `${pct(a.quality.flagged, a.quality.reviewed)}%` : "—",
          `${a.quality.flagged} de ${a.quality.reviewed} guiones`
        )
      ),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Embudo SPREAD"),
        el("p", { class: "dim" }, "Dónde se queda cada noticia: de la fuente a la red social."),
        ...SPREAD.map(([k, name, label], i) => {
          const v = f[FUNNEL_KEYS[i]];
          return el(
            "div",
            { class: "frow" },
            el("span", { class: "fk" }, k),
            el("span", { class: "fn" }, `${name} · ${label}`),
            bar(v, f.received, i === 4 ? "pub" : ""),
            el("span", { class: "fv" }, `${v}`),
            el("span", { class: "dim fp" }, i ? `${pct(v, f[FUNNEL_KEYS[i - 1]])}%` : "")
          );
        })
      ),
      todo.length
        ? el(
            "div",
            { class: "card attn" },
            el("h2", {}, "Requiere tu atención"),
            ...todo.map(([t, n, go, deep, ackKind]) =>
              el(
                "div",
                { class: "row" },
                el("span", { class: "tag UNKNOWN" }, n),
                el("span", {}, t),
                el(
                  "button",
                  {
                    class: "ghost",
                    onclick: () => {
                      Object.assign(deepLink, deep || {});
                      tab = go;
                      render({ focus: true });
                    }
                  },
                  deep ? "Ver (filtradas)" : "Ver"
                ),
                ackKind
                  ? el(
                      "button",
                      {
                        class: "ghost",
                        "aria-label": `Marcar como vistas: ${t}`,
                        title:
                          "Ya las has revisado: dejan de aparecer aquí (siguen en su lista y reaparecen si cambian de estado)",
                        onclick: async () => {
                          try {
                            const r = await post("/v1/admin/acknowledge", { kind: ackKind, all: true });
                            toast(`Marcadas como vistas: ${r.changed}`);
                            render();
                          } catch (e) {
                            toast(e.message, true);
                          }
                        }
                      },
                      "Marcar como vistas"
                    )
                  : null
              )
            ),
            att.acknowledged
              ? el(
                  "p",
                  { class: "dim" },
                  `${att.acknowledged} fallo${att.acknowledged === 1 ? "" : "s"} ya visto${att.acknowledged === 1 ? "" : "s"}: no se cuentan aquí, pero siguen en Noticias y Publicaciones.`
                )
              : null
          )
        : el("div", { class: "card ok-card" }, "✔ Nada pendiente: todo al día."),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Rendimiento por plataforma"),
        a.platforms.length
          ? el(
              "div",
              { class: "plats" },
              a.platforms.map((p) => {
                const done = p.published + p.failed + p.unknown;
                return el(
                  "div",
                  { class: "plat" },
                  el(
                    "div",
                    { class: "row" },
                    ring(pct(p.published, done), p.platform),
                    el("div", {}, el("strong", {}, p.platform), el("div", { class: "dim" }, `${p.accounts} cuenta(s)`))
                  ),
                  el(
                    "div",
                    { class: "pstats" },
                    el("span", {}, tag("PUBLISHED"), ` ${p.published}`),
                    el("span", {}, tag("FAILED"), ` ${p.failed}`),
                    el("span", {}, tag("UNKNOWN"), ` ${p.unknown}`),
                    el("span", {}, tag("PENDING"), ` ${p.pending}`)
                  ),
                  el("div", { class: "dim" }, `Tiempo noticia → publicación: ${mins(p.avg_minutes)}`),
                  el("div", { class: "dim" }, p.last_at ? `Última: ${when(p.last_at)}` : "Sin publicaciones todavía")
                );
              })
            )
          : el(
              "div",
              { class: "row" },
              el("span", { class: "dim" }, "Aún no hay cuentas conectadas."),
              el(
                "button",
                {
                  onclick: () => {
                    tab = "cuentas";
                    render();
                  }
                },
                "Conectar una cuenta"
              )
            )
      ),
      el(
        "div",
        { class: "card" },
        el("h2", {}, `Actividad · últimos ${a.days} días`),
        el(
          "div",
          { class: "legend dim" },
          el("span", { class: "k-rec" }, "■ recibidas"),
          el("span", { class: "k-pub" }, "■ publicadas"),
          el("span", { class: "k-bad" }, "● fallidas")
        ),
        sparkbars(a.daily)
      ),
      el(
        "div",
        { class: "grid2" },
        el(
          "div",
          { class: "card" },
          el("h2", {}, "Fuentes"),
          a.sources.length
            ? table(
                ["Fuente", "Noticias", "Publicadas"],
                a.sources.map((s) => [s.name, s.articles, s.published]),
                "Noticias por fuente"
              )
            : el("p", { class: "dim" }, "Sin datos.")
        ),
        el(
          "div",
          { class: "card" },
          el("h2", {}, "Contenido"),
          el("div", { class: "dim" }, "Categorías"),
          ...a.categories.map((c) =>
            el(
              "div",
              { class: "frow s" },
              el("span", { class: "fn" }, c.category),
              bar(c.n, Math.max(1, ...a.categories.map((x) => x.n))),
              el("span", { class: "fv" }, c.n)
            )
          ),
          el("div", { class: "dim top" }, "Idiomas de origen"),
          el(
            "div",
            { class: "row" },
            a.languages.map((l) => el("span", { class: "tag" }, `${l.language} · ${l.n}`))
          )
        )
      ),
      a.errors.length
        ? el(
            "div",
            { class: "card" },
            el("h2", {}, "Errores más frecuentes"),
            table(
              ["Veces", "Error"],
              a.errors.map((e) => [e.n, e.error]),
              "Errores más frecuentes"
            )
          )
        : null,
      el(
        "p",
        { class: "dim" },
        "Métricas de TU pipeline. Las vistas y los me gusta de cada red social no se consultan aún (requieren su API de analítica)."
      )
    );
  },
  async videos() {
    const root = el("div", { class: "vm" });
    const from = deepLink.back; // si vienes de la Revisión, el editor ofrece volver a ese mismo vídeo
    deepLink.back = null;
    let timer;
    root.cleanup = () => clearInterval(timer);
    const STATUS = {
      AWAITING_VIDEO_REVIEW: "Pendiente de aprobar",
      RENDERED: "Listo",
      REJECTED: "Rechazado",
      RENDERING: "Renderizando…",
      APPROVED: "En cola",
      FAILED: "Fallido"
    };
    const svgIcon = (str) => {
      try {
        const doc = new DOMParser().parseFromString(str, "image/svg+xml");
        if (doc.querySelector("parsererror")) return el("span");
        const n = document.importNode(doc.documentElement, true);
        n.setAttribute("class", "ico");
        n.setAttribute("aria-hidden", "true");
        return n;
      } catch {
        return el("span");
      }
    };

    /** Reordenar arrastrando (ratón/táctil) y con botones ‹ › (teclado y lectores de pantalla). */
    const dnd = { src: null };
    const sortable = (node, arr, i, repaint, label) => {
      node.setAttribute("draggable", "true");
      node.addEventListener("dragstart", (e) => {
        dnd.src = { arr, i };
        e.dataTransfer.effectAllowed = "move";
        try {
          e.dataTransfer.setData("text/plain", String(i));
        } catch {
          /* sin datos */
        }
        node.classList.add("drag");
      });
      node.addEventListener("dragend", () => node.classList.remove("drag"));
      node.addEventListener("dragover", (e) => {
        if (dnd.src?.arr === arr) {
          e.preventDefault();
          node.classList.add("over");
        }
      });
      node.addEventListener("dragleave", () => node.classList.remove("over"));
      node.addEventListener("drop", (e) => {
        e.preventDefault();
        node.classList.remove("over");
        const from = dnd.src?.arr === arr ? dnd.src.i : -1;
        dnd.src = null;
        if (from < 0 || from === i) return;
        arr.splice(i, 0, arr.splice(from, 1)[0]);
        toast(`${label}: ahora en la posición ${i + 1} de ${arr.length}`);
        repaint();
      });
      return node;
    };
    const moveBtns = (arr, i, repaint, name) =>
      ["‹", "›"].map((g, k) =>
        el(
          "button",
          {
            class: "ghost mv",
            disabled: (k === 0 ? i === 0 : i === arr.length - 1) ? "" : null,
            "aria-label": `Mover ${name} ${k === 0 ? "antes" : "después"} (posición ${i + 1} de ${arr.length})`,
            onclick: () => {
              const j = i + (k === 0 ? -1 : 1);
              arr.splice(j, 0, arr.splice(i, 1)[0]);
              toast(`${name}: ahora en la posición ${j + 1} de ${arr.length}`);
              repaint();
            }
          },
          g
        )
      );
    /** Sube una imagen propia (cuerpo binario): el servidor comprueba el tipo real y el tamaño. */
    const uploadImage = async (id, file) => {
      if (!file) return null;
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Solo JPEG, PNG o WebP.");
      if (file.size > 8 * 1024 * 1024) throw new Error("La imagen pesa más de 8 MB.");
      const r = await fetch(`/v1/admin/videos/${id}/uploads`, {
        method: "POST",
        headers: { "x-api-key": key, "content-type": file.type },
        body: file
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || j.error || `HTTP ${r.status}`);
      return j;
    };

    async function showList() {
      clearInterval(timer);
      const { items } = await api("/v1/admin/videos");
      root.replaceChildren(
        el(
          "div",
          { class: "row vm-head vm-head-list" },
          el(
            "span",
            { class: "dim" },
            "Pulsa uno para ver y cambiar su título, texto, categoría, iconos y fondos, y mandarlo a regenerar."
          )
        ),
        items.length
          ? el(
              "div",
              { class: "vm-grid" },
              items.map((v) =>
                el(
                  "button",
                  {
                    class: `vm-card ${v.status === "AWAITING_VIDEO_REVIEW" ? "attn" : ""}`,
                    onclick: () => showEditor(v.id)
                  },
                  v.thumb
                    ? el("img", { src: v.thumb, alt: "", loading: "lazy", class: "vm-thumb" })
                    : el("div", { class: "vm-thumb ph" }, "Sin imagen"),
                  el(
                    "div",
                    { class: "vm-card-b" },
                    el("strong", { class: "vm-t" }, v.title),
                    el(
                      "div",
                      { class: "row" },
                      tag(v.status),
                      el("span", { class: "tag" }, v.category),
                      v.durationMs ? el("span", { class: "dim" }, `${Math.round(v.durationMs / 1000)} s`) : null
                    ),
                    el("span", { class: "dim" }, STATUS[v.status] || v.status)
                  )
                )
              )
            )
          : el(
              "div",
              { class: "row" },
              el("span", { class: "dim" }, "Aún no hay vídeos."),
              el(
                "button",
                {
                  onclick: () => {
                    tab = "nueva";
                    render();
                  }
                },
                "Crear el primero"
              )
            )
      );
    }

    async function showEditor(id) {
      clearInterval(timer);
      setRoute("videos", id);
      let d = await api(`/v1/admin/videos/${id}`);
      let D; // borrador editable
      const fresh = () => {
        D = {
          title: d.title,
          script: d.script,
          category: d.category,
          scenes: d.scenes.map((s) => s.icons.map((i) => i.key)),
          imageQueries: [...d.imageQueries],
          mode: d.imagesMode,
          parallax: d.parallax,
          pinned: d.pinned.map((p) => ({
            keep: p.index,
            own: p.own,
            thumb: p.thumb,
            src: p.src,
            provider: p.provider,
            creator: p.creator,
            license: p.license
          })),
          overlay: d.overlay
            ? {
                file: d.overlay.file,
                position: d.overlay.position,
                size: d.overlay.size,
                opacity: d.overlay.opacity,
                preview: d.overlay.preview
              }
            : null
        };
      };
      fresh();
      const iconSvgs = new Map(d.scenes.flatMap((s) => s.icons.map((i) => [i.key, i.svg])));
      const S = { openPicker: -1, results: null, warn: [], q: "", busy: false, iconRes: [], replace: -1 };
      /** Añade un fondo (máx. 3) o, si hay uno marcado con «Cambiar», lo SUSTITUYE (así se cambia solo una foto concreta). */
      /** Índice del fondo que ya usa esa misma imagen (por foto del render, token, archivo o misma URL de origen), o -1. */
      const findBg = (e) =>
        D.pinned.findIndex(
          (p) =>
            (e.visual !== undefined && p.visual === e.visual) ||
            (e.token && p.token === e.token) ||
            (e.src && p.src && p.src === e.src)
        );
      const addBg = (entry) => {
        const dup = findBg(entry);
        if (dup >= 0 && dup !== S.replace) {
          // misma imagen ya elegida por otra vía: un segundo clic la quita (no es un error)
          D.pinned.splice(dup, 1);
          if (S.replace > dup) S.replace--;
          paint();
          return toast("Foto quitada de los fondos");
        }
        if (S.replace >= 0 && S.replace < D.pinned.length) {
          D.pinned[S.replace] = entry;
          S.replace = -1;
          toast("Fondo sustituido (se guarda con «Guardar»)");
        } else if (D.pinned.length < 3) D.pinned.push(entry);
        else return toast("Máximo 3 fondos: usa «Cambiar» en uno para sustituirlo", true);
        D.mode = "pinned";
        paint();
      };
      const changes = () => {
        const c = {};
        if (D.title !== d.title) c.title = D.title;
        if (D.script !== d.script) c.script = D.script;
        if (D.category !== d.category) c.category = D.category;
        const sc = d.scenes.flatMap((s, i) =>
          s.editable && JSON.stringify(D.scenes[i]) !== JSON.stringify(s.icons.map((x) => x.key))
            ? [{ index: i, icons: D.scenes[i] }]
            : []
        );
        if (sc.length) c.scenes = sc;
        if (JSON.stringify(D.imageQueries) !== JSON.stringify(d.imageQueries)) c.imageQueries = D.imageQueries;
        if (D.parallax !== d.parallax) c.parallax = D.parallax;
        const pk = (p) =>
          p.token ? `t${p.token}` : p.file ? `f${p.file}` : p.visual !== undefined ? `v${p.visual}` : `k${p.keep}`;
        const pinSame = JSON.stringify(D.pinned.map(pk)) === JSON.stringify(d.pinned.map((p) => `k${p.index}`));
        if (D.mode !== d.imagesMode || (D.mode === "pinned" && !pinSame))
          c.images = {
            mode: D.mode,
            ...(D.mode === "pinned"
              ? {
                  pinned: D.pinned.map((p) =>
                    p.token
                      ? { token: p.token }
                      : p.file
                        ? { file: p.file }
                        : p.visual !== undefined
                          ? { visual: p.visual }
                          : { keep: p.keep }
                  )
                }
              : {})
          };
        const ov = (o) => (o ? JSON.stringify([o.file, o.position, o.size, o.opacity ?? null]) : "");
        if (ov(D.overlay) !== ov(d.overlay))
          c.overlay = D.overlay
            ? { file: D.overlay.file, position: D.overlay.position, size: D.overlay.size, opacity: D.overlay.opacity }
            : null;
        return c;
      };
      const dirty = () => Object.keys(changes()).length > 0;
      const save = async (regen) => {
        const c = changes();
        if (!Object.keys(c).length && !regen) return toast("No hay cambios");
        S.busy = true;
        paint();
        try {
          if (Object.keys(c).length) await api(`/v1/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify(c) });
          if (regen) {
            await post(`/v1/admin/videos/${id}/regenerate`);
            toast("Regenerando el vídeo…");
          } else toast("Cambios guardados");
          d = await api(`/v1/admin/videos/${id}`);
          fresh();
          S.results = null;
          S.openPicker = -1;
          if (d.busy) poll();
        } catch (e) {
          toast(e.message, true);
        } finally {
          S.busy = false;
          paint();
        }
      };
      let polling = false; // una consulta lenta no se solapa con la siguiente (evita el aviso «Vídeo regenerado» duplicado)
      const poll = () => {
        clearInterval(timer);
        timer = setInterval(async () => {
          if (polling) return;
          polling = true;
          try {
            const n = await api(`/v1/admin/videos/${id}`);
            if (!n.busy) {
              clearInterval(timer);
              d = n;
              fresh();
              toast(n.error ? "El render falló: " + n.error : "Vídeo regenerado");
              paint();
            } else if (!d.busy) {
              d = n;
              paint();
            }
          } catch {
            /* reintenta */
          } finally {
            polling = false;
          }
        }, 2500);
      };
      const decide = async (decision) => {
        try {
          await post(`/v1/articles/${id}/video-decision`, { decision, decidedBy: "admin-panel" });
          d = await api(`/v1/admin/videos/${id}`);
          fresh();
          toast(decision === "approve" ? "Vídeo aprobado" : "Vídeo rechazado");
        } catch (e) {
          toast(e.message, true);
        }
        paint();
      };

      const field = (label, node, hint) =>
        el(
          "label",
          { class: "vm-f" },
          el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
          node
        );
      const input = (key, max) => {
        const i = el("input", { type: "text", maxlength: max, value: D[key] });
        i.addEventListener("input", () => {
          D[key] = i.value;
          paintBar();
        });
        return i;
      };
      const words = () => D.script.split(/\s+/).filter(Boolean).length;

      const iconPicker = (si) => {
        const q = el("input", {
          type: "search",
          placeholder: "Buscar icono (bici, ciudad, dinero…)",
          class: "vm-iq",
          autocomplete: "off"
        });
        const grid = el("div", { class: "vm-icons" });
        const show = (items) => {
          for (const i of items) iconSvgs.set(i.key, i.svg);
          grid.replaceChildren(
            ...(items.length
              ? items.map((i) =>
                  el(
                    "button",
                    {
                      class: "vm-ib",
                      title: i.key,
                      onclick: () => {
                        if (!D.scenes[si].includes(i.key) && D.scenes[si].length < 5) D.scenes[si].push(i.key);
                        paint();
                      }
                    },
                    svgIcon(i.svg),
                    el("span", {}, i.key.replace("emoji:", ""))
                  )
                )
              : [el("span", { class: "dim" }, "Sin resultados")])
          );
        };
        let t;
        const run = async () => {
          try {
            show((await api(`/v1/admin/icons?q=${encodeURIComponent(q.value)}`)).items);
          } catch (e) {
            toast(e.message, true);
          }
        };
        q.addEventListener("input", () => {
          clearTimeout(t);
          t = setTimeout(run, 200);
        });
        run();
        return el("div", { class: "vm-picker" }, q, grid);
      };

      const searchBox = () => {
        const q = el("input", {
          type: "search",
          placeholder: "Buscar fondos (p. ej. city street, parlamento…)",
          value: S.q || D.imageQueries[0] || "",
          class: "vm-iq",
          autocomplete: "off"
        });
        const go = async () => {
          S.q = q.value.trim();
          if (S.q.length < 2) return;
          S.results = "loading";
          paint();
          try {
            const r = await post("/v1/admin/images/search", { q: S.q });
            S.results = r.items;
            S.warn = r.warnings;
          } catch (e) {
            S.results = [];
            S.warn = [e.message];
          }
          paint();
        };
        q.addEventListener("keydown", (e) => {
          if (e.key === "Enter") go();
        });
        const res =
          S.results === "loading"
            ? el(
                "div",
                { class: "fm-skel vm-skel" },
                [1, 2, 3, 4].map(() => el("div", { class: "skel" }))
              )
            : Array.isArray(S.results)
              ? el(
                  "div",
                  { class: "vm-res" },
                  S.results.length
                    ? S.results.map((r) => {
                        const on = D.pinned.some((p) => p.token === r.token || (r.src && p.src === r.src));
                        return el(
                          "button",
                          {
                            class: `vm-r ${on ? "on" : ""}`,
                            title: `${r.title || "Sin título"} — ${r.creator || "autor desconocido"} (${r.license})`,
                            onclick: () => {
                              if (on) {
                                D.pinned = D.pinned.filter((p) => p.token !== r.token && !(r.src && p.src === r.src));
                                paint();
                              } else
                                addBg({
                                  src: r.src,
                                  token: r.token,
                                  thumb: r.thumb,
                                  provider: r.provider,
                                  creator: r.creator,
                                  license: r.license
                                });
                            }
                          },
                          previewImg(r.thumb, { alt: "" }),
                          el("span", { class: "vm-badge" }, r.provider),
                          on ? el("span", { class: "vm-check" }, "✓") : null
                        );
                      })
                    : el("p", { class: "dim" }, "Sin resultados.")
                )
              : null;
        return el(
          "div",
          { class: "vm-search" },
          el(
            "span",
            { class: "vm-l" },
            "Buscar otros fondos",
            el("span", { class: "dim" }, " · Openverse y Pixabay (Enter)")
          ),
          el("div", { class: "row" }, q, el("button", { onclick: go }, "Buscar")),
          S.warn.length ? el("p", { class: "dim" }, S.warn.join(" · ")) : null,
          res
        );
      };

      /** Publicar un vídeo ya aprobado en las cuentas que elijas (también las conectadas después). */
      const PUB_ES = {
        PUBLISHED: "Publicado",
        PROCESSING: "Publicando…",
        UNKNOWN: "Por comprobar",
        FAILED: "Falló",
        PENDING: "Pendiente",
        CANCELLED: "No enviado"
      };
      const publishCard = () => {
        if (!d.video || !["RENDERED", "AWAITING_VIDEO_REVIEW"].includes(d.status)) return null;
        const accs = d.accounts || [];
        const stOf = (id) => d.targets.find((t) => t.accountId === id)?.status;
        const pick = new Set();
        const go = el("button", { class: "ok", disabled: "" }, "Publicar ahora");
        const tt = ttKit({
          accs,
          ids: () => pick,
          video: d.video,
          watermark: d.watermark,
          onChange: () => {
            const bad = tt.problem(pick);
            go.disabled = !pick.size || !!bad;
            go.title = bad || "";
            go.textContent = pick.size ? `Publicar ahora en ${pick.size} cuenta(s)` : "Publicar ahora";
          }
        });
        const rows = accs.map((a) => {
          const st = stOf(a.id),
            done = ["PUBLISHED", "PROCESSING", "UNKNOWN"].includes(st),
            can = a.enabled && !done && d.canPublish;
          const cb = el("input", { type: "checkbox", id: `pub-${a.id}`, disabled: can ? null : "" });
          // todavía sin aprobar: se muestran marcadas (y atenuadas) las cuentas que se publicarán al aprobar
          if (!can && a.enabled && st === "PENDING") cb.checked = true;
          cb.addEventListener("change", () => {
            cb.checked ? pick.add(a.id) : pick.delete(a.id);
            if (cb.checked && a.platform === "tiktok") tt.loadCreator(a.id);
            tt.refresh();
          });
          return el(
            "label",
            { class: "rv-t", for: `pub-${a.id}` },
            cb,
            el("strong", {}, a.platform),
            el("span", { class: "dim rv-name", title: a.label }, a.label),
            st ? el("span", { class: `tag ${st}` }, PUB_ES[st] || st) : null,
            !a.enabled ? el("span", { class: "dim" }, "desactivada: actívala en «Cuentas»") : null
          );
        });
        go.addEventListener("click", async () => {
          go.disabled = true;
          try {
            const r = await post(`/v1/admin/videos/${id}/publish`, {
              accountIds: [...pick],
              ...tt.payload(pick)
            });
            d = await api(`/v1/admin/videos/${id}`);
            fresh();
            toast(
              r.queued.length
                ? `Enviado a ${r.queued.length} cuenta(s). El estado se actualiza en «Publicaciones».`
                : "No se envió nada (ya estaba publicado o en curso)."
            );
          } catch (e) {
            toast(e.message, true);
          }
          paint();
        });
        return el(
          "div",
          { class: "card" },
          el("h2", {}, "Publicar en tus cuentas"),
          !d.canPublish
            ? el(
                "p",
                { class: "dim" },
                "Las cuentas marcadas son las que se publicarán al aprobar; se cambian en «Revisión» o, ya aprobado, aquí (botón «Aprobar para publicar»)."
              )
            : null,
          accs.length
            ? el("div", { class: "rv-targets" }, rows)
            : el("p", { class: "dim" }, "No hay cuentas conectadas. Conéctalas en «Cuentas»."),
          tt.box,
          d.canPublish && accs.length ? go : null
        );
      };

      /** Portada (miniatura) con el título superpuesto: se generan candidatas, se elige una y se sube a YouTube al publicar. */
      const CV = { data: null, title: d.title, format: "wide", bg: "auto", bgImg: null, busy: false };
      const loadCovers = async () => {
        try {
          CV.data = await api(`/v1/admin/videos/${id}/covers`);
        } catch {
          CV.data = { items: [], selected: null, backgrounds: [], engineReady: false };
        }
        paint();
      };
      const VARIANT_ES = {
        bold: "Impacto",
        split: "Dividida",
        neon: "Neón",
        market: "Bolsa",
        score: "Marcador",
        quake: "Terremoto"
      };
      const coverCard = () => {
        const c = CV.data;
        if (!d.video) return null;
        if (!c) return el("div", { class: "card dim" }, "Cargando portadas…");
        const ti = el("input", {
          type: "text",
          maxlength: 80,
          value: CV.title,
          "aria-label": "Título que se dibuja sobre la portada"
        });
        ti.addEventListener("input", () => {
          CV.title = ti.value;
        });
        const fmt = el(
          "select",
          { "aria-label": "Formato de la portada" },
          el("option", { value: "wide" }, "Horizontal 16:9 (YouTube)"),
          el("option", { value: "tall" }, "Vertical 9:16")
        );
        fmt.value = CV.format;
        fmt.addEventListener("change", () => {
          CV.format = fmt.value;
        });
        const bg = el(
          "select",
          { "aria-label": "Fondo de la portada" },
          el("option", { value: "auto" }, "Fondo: automático"),
          ...c.backgrounds.map((n) => el("option", { value: String(n) }, `Fondo: foto ${n + 1}`)),
          el("option", { value: "none" }, "Fondo: solo color"),
          CV.bgImg ? el("option", { value: "img" }, "Fondo: imagen elegida") : null
        );
        bg.value = CV.bg;
        bg.addEventListener("change", () => {
          CV.bg = bg.value;
        });
        const gen = el(
          "button",
          {
            class: "on",
            disabled: CV.busy || !c.engineReady ? "" : null,
            onclick: async () => {
              CV.busy = true;
              paint();
              try {
                const body = {
                  title: CV.title.trim() || undefined,
                  format: CV.format,
                  ...(CV.bg === "img" && CV.bgImg
                    ? { bgImage: CV.bgImg.body }
                    : CV.bg === "none"
                      ? { bg: "none" }
                      : CV.bg !== "auto" && CV.bg !== "img"
                        ? { bg: Number(CV.bg) }
                        : {})
                };
                CV.data = { ...(await post(`/v1/admin/videos/${id}/covers`, body)), engineReady: true };
                toast("Portadas generadas: elige la que más te guste");
              } catch (e) {
                toast(e.message, true);
              }
              CV.busy = false;
              paint();
            }
          },
          CV.busy ? "Generando…" : c.items.length ? "Generar de nuevo" : "Generar portadas"
        );
        const pick = async (it) => {
          try {
            CV.data = {
              ...(await post(`/v1/admin/videos/${id}/covers/select`, {
                variant: it.variant,
                format: it.format,
                title: CV.title
              })),
              engineReady: true
            };
            toast("Miniatura elegida");
          } catch (e) {
            toast(e.message, true);
          }
          paint();
        };
        const shown = c.items.filter((it) => it.format === CV.format);
        // imágenes que se pueden usar de fondo aunque el vídeo no lleve fotos: las elegidas a mano, las propias y las de la búsqueda abierta
        const seenBg = new Set();
        const bgChoices = [
          ...D.pinned.flatMap((p) =>
            p.token
              ? [{ k: `t${p.token}`, body: { token: p.token }, thumb: p.thumb }]
              : p.file
                ? [{ k: `f${p.file}`, body: { file: p.file }, thumb: p.thumb }]
                : p.keep !== undefined && p.keep < 3
                  ? [{ k: `k${p.keep}`, body: { pinned: p.keep }, thumb: p.thumb }]
                  : []
          ),
          ...(Array.isArray(S.results) ? S.results : []).map((r) => ({
            k: `t${r.token}`,
            body: { token: r.token },
            thumb: r.thumb
          }))
        ].filter((x) => !seenBg.has(x.k) && seenBg.add(x.k));
        const bgStrip =
          bgChoices.length || d.backgrounds.length
            ? el(
                "div",
                { class: "vm-last" },
                el(
                  "span",
                  { class: "vm-l" },
                  "Imagen de la portada",
                  el("span", { class: "dim" }, " · clic para elegir (collage)")
                ),
                el(
                  "div",
                  { class: "vm-lastrow" },
                  ...d.backgrounds.map((b) =>
                    el(
                      "button",
                      {
                        class: `vm-lb ${CV.bg === String(b.n) ? "on" : ""}`,
                        "aria-label": `Usar la foto ${b.n + 1} del render como fondo de la portada`,
                        onclick: () => {
                          CV.bg = String(b.n);
                          paint();
                        }
                      },
                      el("img", { src: b.url, alt: `Foto ${b.n + 1} del render`, loading: "lazy" })
                    )
                  ),
                  ...bgChoices.map((x) =>
                    el(
                      "button",
                      {
                        class: `vm-lb ${CV.bg === "img" && CV.bgImg && CV.bgImg.k === x.k ? "on" : ""}`,
                        "aria-label": "Usar esta imagen como fondo de la portada",
                        onclick: () => {
                          CV.bg = "img";
                          CV.bgImg = x;
                          paint();
                        }
                      },
                      previewImg(x.thumb, { alt: "" })
                    )
                  )
                )
              )
            : el(
                "p",
                { class: "dim" },
                "Sin imágenes todavía: busca o sube una en «Fondos» y aparecerá aquí para elegirla."
              );
        return el(
          "div",
          { class: "card vm-cover" },
          el("h2", {}, "Portada (miniatura)"),
          el(
            "p",
            { class: "dim" },
            "Elige una portada con el título encima. Se sube como miniatura a YouTube al publicar (el canal debe estar verificado). Las demás redes usan un fotograma del vídeo."
          ),
          !c.engineReady
            ? el(
                "p",
                { class: "rv-warn" },
                "Falta el motor nativo (cms-render): no se pueden componer portadas en este equipo."
              )
            : null,
          field("Título sobre la portada", ti, "máx. 80 caracteres"),
          el("div", { class: "row" }, fmt, bg, gen),
          bgStrip,
          c.selected && c.thumbUrl
            ? el(
                "figure",
                { class: `cv-preview ${c.selected.format}` },
                el(
                  "div",
                  { class: "vplay vplay-static" },
                  el("img", { src: c.thumbUrl, alt: `Previsualización de la miniatura: ${CV.title}` }),
                  el("span", { class: "vplay-btn", "aria-hidden": "true" }, el("span", { class: "vplay-tri" })),
                  d.video?.durationSec
                    ? el(
                        "span",
                        { class: "vplay-dur" },
                        `${Math.floor(d.video.durationSec / 60)}:${String(Math.round(d.video.durationSec % 60)).padStart(2, "0")}`
                      )
                    : null
                ),
                el(
                  "figcaption",
                  { class: "dim" },
                  "Previsualización: así se ve la miniatura (el texto entero) con el botón de reproducir encima."
                )
              )
            : null,
          c.selected
            ? el(
                "p",
                { class: "rv-ok" },
                `✔ Miniatura elegida: ${VARIANT_ES[c.selected.variant] || c.selected.variant} (${c.selected.format === "tall" ? "vertical" : "horizontal"})`
              )
            : null,
          shown.length
            ? el(
                "div",
                { class: `cv-grid ${CV.format}`, role: "list", "aria-label": "Portadas candidatas" },
                shown.map((it) => {
                  const on = c.selected && c.selected.variant === it.variant && c.selected.format === it.format;
                  return el(
                    "button",
                    {
                      class: `cv-item ${on ? "on" : ""}`,
                      role: "listitem",
                      "aria-pressed": on ? "true" : "false",
                      title: `Elegir «${VARIANT_ES[it.variant] || it.variant}»`,
                      onclick: () => pick(it)
                    },
                    el("img", { src: it.url, alt: `Portada ${VARIANT_ES[it.variant] || it.variant}`, loading: "lazy" }),
                    el("span", { class: "cv-name" }, (on ? "✔ " : "") + (VARIANT_ES[it.variant] || it.variant))
                  );
                })
              )
            : el(
                "p",
                { class: "dim" },
                c.items.length ? "No hay portadas de este formato: pulsa «Generar»." : "Aún no hay portadas."
              ),
          c.selected
            ? el(
                "div",
                { class: "row" },
                el(
                  "button",
                  {
                    class: "no",
                    onclick: async () => {
                      try {
                        CV.data = {
                          ...(await api(`/v1/admin/videos/${id}/covers/selected`, { method: "DELETE" })),
                          engineReady: true
                        };
                        toast("Miniatura quitada");
                      } catch (e) {
                        toast(e.message, true);
                      }
                      paint();
                    }
                  },
                  "Quitar miniatura"
                )
              )
            : null
        );
      };

      const bar = el("div", { class: "vm-bar card" });
      const paintBar = () => {
        const dis = !d.editable || S.busy || d.busy;
        bar.replaceChildren(
          el("span", { class: dirty() ? "vm-dirty" : "dim" }, dirty() ? "● Cambios sin guardar" : "Sin cambios"),
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                disabled: !dirty() || dis,
                onclick: () => {
                  fresh();
                  S.results = null;
                  paint();
                }
              },
              "Descartar"
            ),
            el("button", { disabled: !dirty() || dis, onclick: () => save(false) }, "Guardar"),
            el(
              "button",
              {
                class: "on",
                disabled: dis || !d.canRegenerate,
                title: d.canRegenerate ? "Guarda los cambios y vuelve a generar la voz y el vídeo" : d.regenerateReason,
                onclick: () => save(true)
              },
              "Guardar y regenerar"
            )
          )
        );
      };

      /** Imagen propia «quemada» sobre el vídeo (logotipo, marca de agua…): posición, tamaño y transparencia. */
      const overlayCard = () => {
        const o = D.overlay,
          sel = (label, key, opts) => {
            const sl = el(
              "select",
              { "aria-label": label, disabled: d.editable ? null : "" },
              opts.map(([v, t]) => el("option", { value: String(v) }, t))
            );
            sl.value = String(o[key] ?? (key === "opacity" ? (o.position === "center" ? 0.4 : 1) : ""));
            sl.addEventListener("change", () => {
              o[key] = key === "opacity" ? Number(sl.value) : sl.value;
              if (key === "position" && o.opacity === undefined) o.opacity = undefined;
              paint();
            });
            return field(label, sl);
          };
        const f = el("input", {
          type: "file",
          accept: "image/jpeg,image/png,image/webp",
          class: "sr",
          id: "up-ov",
          "aria-label": "Subir imagen para superponer"
        });
        f.addEventListener("change", async () => {
          try {
            const r = await uploadImage(id, f.files[0]);
            if (!r) return;
            D.overlay = { file: r.file, position: "tr", size: "m", opacity: undefined, preview: r.preview };
            toast("Imagen lista: ajusta posición y tamaño; se guarda con «Guardar»");
            paint();
          } catch (e) {
            toast(e.message, true);
          }
        });
        const pickBtn = d.editable
          ? el(
              "label",
              {
                class: "btn",
                for: "up-ov",
                tabindex: "0",
                onkeydown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    f.click();
                  }
                }
              },
              o ? "Cambiar imagen" : "⬆ Subir logotipo o imagen"
            )
          : null;
        return el(
          "div",
          { class: "card" },
          el("h2", {}, "Imagen propia superpuesta"),
          el(
            "p",
            { class: "dim" },
            "Un logotipo o marca que se queman sobre el vídeo (PNG con transparencia recomendado). En las esquinas desplaza la etiqueta de categoría o de lugar; en el centro queda semitransparente. Solo con el motor de render nativo."
          ),
          f,
          o
            ? el(
                "div",
                { class: "vm-ov" },
                el("img", { src: o.preview, alt: "Imagen superpuesta", class: "vm-ovp" }),
                el(
                  "div",
                  {},
                  sel("Posición", "position", [
                    ["tl", "Arriba a la izquierda"],
                    ["tr", "Arriba a la derecha"],
                    ["center", "Centro (semitransparente)"]
                  ]),
                  sel("Tamaño", "size", [
                    ["s", "Pequeño"],
                    ["m", "Mediano"],
                    ["l", "Grande"]
                  ]),
                  sel("Transparencia", "opacity", [
                    [1, "Sin transparencia"],
                    [0.7, "Ligera (70 %)"],
                    [0.4, "Media (40 %)"]
                  ]),
                  el(
                    "div",
                    { class: "row" },
                    pickBtn,
                    d.editable
                      ? el(
                          "button",
                          {
                            class: "no",
                            onclick: () => {
                              D.overlay = null;
                              paint();
                            }
                          },
                          "Quitar"
                        )
                      : null
                  )
                )
              )
            : el("div", { class: "row" }, pickBtn)
        );
      };

      function paint() {
        // la portada elegida es el «poster» del reproductor de la izquierda
        if (CV.data) {
          d.thumbnail = CV.data.thumbUrl
            ? {
                url: CV.data.thumbUrl,
                format: CV.data.selected?.format ?? "wide",
                variant: CV.data.selected?.variant ?? ""
              }
            : null;
        }
        const sceneCards = d.scenes.map((s, i) =>
          el(
            "div",
            { class: "vm-scene" },
            el(
              "div",
              { class: "row" },
              el("strong", {}, `Escena ${i + 1}`),
              el("span", { class: "tag" }, s.layout),
              s.keyword ? el("span", { class: "dim" }, `«${s.keyword}»`) : null
            ),
            s.editable
              ? el(
                  "div",
                  { class: "row vm-chips" },
                  D.scenes[i].map((k, ki) =>
                    sortable(
                      el(
                        "span",
                        { class: "vm-ic", title: "Arrastra para cambiar el orden" },
                        ...(d.editable && D.scenes[i].length > 1
                          ? moveBtns(D.scenes[i], ki, paint, k.replace("emoji:", "")).slice(0, 1)
                          : []),
                        iconSvgs.has(k) ? svgIcon(iconSvgs.get(k)) : null,
                        el("span", {}, k.replace("emoji:", "")),
                        ...(d.editable && D.scenes[i].length > 1
                          ? moveBtns(D.scenes[i], ki, paint, k.replace("emoji:", "")).slice(1)
                          : []),
                        el(
                          "button",
                          {
                            class: "ghost",
                            "aria-label": `Quitar ${k}`,
                            disabled: D.scenes[i].length <= 1 || !d.editable,
                            onclick: () => {
                              D.scenes[i] = D.scenes[i].filter((x) => x !== k);
                              paint();
                            }
                          },
                          "✕"
                        )
                      ),
                      D.scenes[i],
                      ki,
                      paint,
                      k.replace("emoji:", "")
                    )
                  ),
                  el(
                    "button",
                    {
                      class: "ghost",
                      disabled: D.scenes[i].length >= 5 || !d.editable,
                      onclick: () => {
                        S.openPicker = S.openPicker === i ? -1 : i;
                        paint();
                      }
                    },
                    S.openPicker === i ? "Cerrar" : "＋ Icono"
                  )
                )
              : el("span", { class: "dim" }, "Esta escena muestra una cifra, cita o comparación: no lleva iconos."),
            S.openPicker === i ? iconPicker(i) : null
          )
        );
        /** Fotos del último render junto al vídeo (ahorra espacio): un clic las añade a «Fondos» o, con «Cambiar» activo, sustituyen a una. */
        const lastPhotos = () =>
          d.backgrounds.length
            ? el(
                "div",
                { class: "vm-last" },
                el(
                  "span",
                  { class: "vm-l" },
                  "Fotos del último render",
                  el("span", { class: "dim" }, " · clic para usarla en Fondos")
                ),
                el(
                  "div",
                  { class: "vm-lastrow" },
                  d.backgrounds.map((b) =>
                    el(
                      "button",
                      {
                        class: `vm-lb ${D.pinned.some((p) => p.visual === b.n || (b.src && p.src === b.src)) ? "on" : ""}`,
                        disabled: !d.editable || !d.imagesEnabled ? "" : null,
                        title: [b.provider, b.creator].filter(Boolean).join(" · ") || "Foto usada",
                        "aria-label": `Usar la foto ${b.n + 1} del último render (${[b.provider, b.creator].filter(Boolean).join(", ") || "sin autor"}) como fondo`,
                        onclick: () => {
                          addBg({
                            src: b.src,
                            visual: b.n,
                            thumb: b.url,
                            provider: b.provider,
                            creator: b.creator,
                            license: b.license
                          });
                        }
                      },
                      el("img", { src: b.url, alt: `Foto ${b.n + 1} del último render`, loading: "lazy" })
                    )
                  )
                )
              )
            : d.imagesMode === "none"
              ? el("p", { class: "dim" }, "Sin fotos (solo fondo animado).")
              : null;
        const modeBtn = (m, label) =>
          el(
            "button",
            {
              class: `chip ${D.mode === m ? "on" : ""}`,
              disabled: !d.editable || (m === "pinned" && !D.pinned.length),
              title: m === "pinned" && !D.pinned.length ? "Elige al menos un fondo en la búsqueda" : "",
              onclick: () => {
                D.mode = m;
                paint();
              }
            },
            label
          );
        const q = el("input", {
          type: "text",
          value: D.imageQueries.join(", "),
          placeholder: "city street, parlamento",
          disabled: !d.editable
        });
        q.addEventListener("change", () => {
          D.imageQueries = q.value
            .split(",")
            .map((x) => x.trim())
            .filter((x) => x.length >= 2)
            .slice(0, 3);
          paintBar();
        });
        const ta = el("textarea", { rows: 8, maxlength: 2500, disabled: !d.editable });
        ta.value = D.script;
        ta.addEventListener("input", () => {
          D.script = ta.value;
          counter.textContent = `${words()} palabras · ≈ ${Math.round(words() / 2.8)} s de voz`;
          paintBar();
        });
        const counter = el("span", { class: "dim" }, `${words()} palabras · ≈ ${Math.round(words() / 2.8)} s de voz`);
        const sel = el(
          "select",
          { disabled: !d.editable },
          d.categories.map((c) => el("option", { value: c }, c))
        );
        sel.value = D.category;
        sel.addEventListener("change", () => {
          D.category = sel.value;
          paintBar();
        });
        // paleta del vídeo (según la categoría) en pequeño junto al selector
        const sw = el("span", { class: "vm-pal", role: "img" });
        const paintSw = () => {
          const p = d.palettes?.[D.category];
          sw.hidden = !p;
          if (!p) return;
          sw.style.background = `linear-gradient(135deg, ${p.bg0}, ${p.bg1})`;
          sw.title = `Paleta «${p.name}»: cambia con la categoría`;
          sw.setAttribute("aria-label", `Paleta ${p.name}`);
          const dots = [el("i"), el("i")];
          dots[0].style.background = p.a;
          dots[1].style.background = p.b;
          sw.replaceChildren(...dots);
        };
        paintSw();
        sel.addEventListener("change", paintSw);
        // texto completo de la noticia, a mano para añadir datos al guion mientras se edita
        const newsCard = () => {
          const paras = (d.sourceText || "")
            .split(/\r?\n+/)
            .map((x) => x.trim())
            .filter(Boolean);
          if (!paras.length) return null;
          const list = el("div", { class: "vm-news-list", role: "list" });
          const q2 = el("input", {
            type: "search",
            placeholder: "Buscar en la noticia…",
            "aria-label": "Buscar en el texto de la noticia"
          });
          const draw = () => {
            const t = q2.value.trim().toLowerCase();
            list.replaceChildren(
              ...paras.flatMap((p, i) =>
                !t || p.toLowerCase().includes(t)
                  ? [
                      el(
                        "div",
                        { class: "vm-np", role: "listitem" },
                        el("p", {}, p),
                        d.editable
                          ? el(
                              "button",
                              {
                                class: "ghost",
                                "aria-label": `Añadir el párrafo ${i + 1} al final del texto del vídeo`,
                                title: "Añadir al final del texto del vídeo",
                                onclick: () => {
                                  const next = `${D.script.trim()} ${p}`.trim();
                                  if (next.length > 2500)
                                    return toast("El texto del vídeo no puede pasar de 2500 caracteres", true);
                                  D.script = next;
                                  ta.value = next;
                                  counter.textContent = `${words()} palabras · ≈ ${Math.round(words() / 2.8)} s de voz`;
                                  paintBar();
                                  toast("Párrafo añadido al final del texto");
                                }
                              },
                              "＋ al texto"
                            )
                          : null
                      )
                    ]
                  : []
              )
            );
          };
          q2.addEventListener("input", draw);
          draw();
          return el(
            "details",
            { class: "card vm-news" },
            el("summary", {}, `Noticia original · ${(d.sourceText || "").length} caracteres`),
            d.sourceUrl
              ? el(
                  "p",
                  {},
                  el("a", { href: d.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, "Abrir la fuente ↗")
                )
              : null,
            q2,
            el("section", { "aria-label": "Texto completo de la noticia", class: "vm-news-body" }, list)
          );
        };
        const ti = input("title", 100);
        ti.disabled = !d.editable;
        root.replaceChildren(
          ...[
            el(
              "div",
              { class: "row vm-head" },
              el(
                "button",
                {
                  class: "ghost",
                  onclick: () => {
                    setRoute("videos", null);
                    showList();
                  }
                },
                "← Vídeos"
              ),
              from && from.id === id
                ? el(
                    "button",
                    {
                      class: "on",
                      onclick: () => {
                        deepLink.review = id;
                        tab = "revision";
                        render({ focus: true });
                      }
                    },
                    "← Volver a la revisión"
                  )
                : null,
              el("h2", {}, d.title),
              tag(d.status),
              d.context
                ? el(
                    "span",
                    { class: "tag PUBLISHED", title: `Contexto de canal aplicado al guion (${d.context.origin})` },
                    `Contexto: ${d.context.label} · ${d.context.seconds} s`
                  )
                : el(
                    "span",
                    { class: "dim", title: "El guion se escribió sin contexto de canal" },
                    "Sin contexto de canal"
                  )
            ),
            d.busy
              ? el(
                  "div",
                  { class: "card vm-busy" },
                  el("span", { class: "vm-spin" }),
                  from && from.id === id
                    ? " Regenerando el vídeo… (voz + render). Puedes volver a la revisión: te lo mostrará al terminar."
                    : " Regenerando el vídeo… (voz + render). Esta pantalla se actualiza sola."
                )
              : null,
            d.error
              ? el(
                  "div",
                  { class: "card attn" },
                  el("strong", {}, "Último error: "),
                  d.error,
                  /(fetch failed|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|UND_ERR|timeout|tiempo agotado|network|sin conexión)/i.test(
                    d.error
                  )
                    ? el(
                        "div",
                        { class: "rv-warn net-note", role: "status" },
                        "Parece un fallo de conexión (microcorte). Cuando creas que ha vuelto, pulsa «Recrear ahora»: vuelve a generar la voz y el vídeo con el texto actual.",
                        el(
                          "div",
                          { class: "row" },
                          el(
                            "button",
                            { class: "on", disabled: !d.canRegenerate, onclick: () => save(true) },
                            "Recrear ahora"
                          ),
                          el("button", { onclick: checkNet }, "Comprobar conexión")
                        )
                      )
                    : null
                )
              : null,
            d.reasons.length ||
            d.notes.length ||
            (d.visualNotes && d.visualNotes.length) ||
            (d.contrast && d.contrast.length)
              ? el(
                  "details",
                  { class: `card vm-warns ${d.reasons.length ? "has" : ""}` },
                  el(
                    "summary",
                    {},
                    "Avisos y datos",
                    d.reasons.length
                      ? el("span", { class: "vm-wbadge", role: "status" }, `⚠ ${d.reasons.length}`)
                      : el("span", { class: "dim" }, ` · ${d.notes.length} notas`),
                    d.visualNotes && d.visualNotes.length
                      ? el("span", { class: "dim" }, ` · 🎬 ${d.visualNotes.length} del montaje`)
                      : null,
                    d.contrast && d.contrast.some((c) => c.verdict === "wrong")
                      ? el(
                          "span",
                          { class: "vm-wbadge", role: "status" },
                          `✗ ${d.contrast.filter((c) => c.verdict === "wrong").length} cifras corregidas`
                        )
                      : null
                  ),
                  d.contrast && d.contrast.length ? contrastList(d.contrast) : null,
                  d.reasons.map((r) => el("div", { class: "rv-warn" }, `⚠ ${r}`)),
                  d.notes.map((n) => el("div", { class: "dim" }, `ℹ ${n}`)),
                  (d.visualNotes ?? []).map((n) => el("div", { class: "dim" }, `🎬 Montaje: ${n}`))
                )
              : null,
            el(
              "div",
              { class: "vm-cols" },
              el(
                "div",
                { class: "vm-left" },
                d.video
                  ? el(
                      "div",
                      { class: "card" },
                      player({ src: d.video.url, poster: d.thumbnail?.url, label: `Vídeo: ${d.title}` }),
                      el("p", { class: "dim" }, d.video.durationSec ? `${d.video.durationSec} s` : ""),
                      lastPhotos()
                    )
                  : el("div", { class: "card dim" }, "Todavía no hay vídeo."),
                d.status === "AWAITING_VIDEO_REVIEW"
                  ? el(
                      "div",
                      { class: "row" },
                      el("button", { class: "ok", onclick: () => decide("approve") }, "Aprobar para publicar"),
                      el("button", { class: "no", onclick: () => decide("reject") }, "Rechazar")
                    )
                  : null,
                publishCard()
              ),
              el(
                "div",
                { class: "vm-right" },
                el(
                  "div",
                  { class: "card" },
                  el("h2", {}, "Contenido"),
                  field("Título", ti, "hasta 100 caracteres"),
                  field("Texto del vídeo", ta, ""),
                  counter,
                  field("Categoría", el("div", { class: "row" }, sel, sw), "paleta y gráficos")
                ),
                newsCard(),
                el(
                  "div",
                  { class: "vm-pair" },
                  coverCard(),
                  el(
                    "div",
                    { class: "card" },
                    el("h2", {}, "Iconos de las escenas"),
                    d.scenes.length
                      ? sceneCards
                      : el(
                          "p",
                          { class: "dim" },
                          "Este vídeo no tiene escenas propuestas: se infieren del texto al renderizar."
                        )
                  )
                ),
                el(
                  "div",
                  { class: "card" },
                  el("h2", {}, "Fondos"),
                  d.imagesEnabled
                    ? [
                        el(
                          "div",
                          { class: "row vm-chips" },
                          modeBtn("auto", "Automático"),
                          modeBtn("pinned", `Elegidos a mano (${D.pinned.length})`),
                          modeBtn("none", "Sin fotos")
                        ),
                        D.mode === "auto" ? field("Búsqueda automática", q, "separa con comas, hasta 3") : null,
                        D.mode !== "none"
                          ? el(
                              "div",
                              { class: "vm-par" },
                              (() => {
                                const c = el("input", { type: "checkbox", disabled: !d.editable });
                                c.checked = D.parallax;
                                c.addEventListener("change", () => {
                                  D.parallax = c.checked;
                                  paint();
                                });
                                return el(
                                  "label",
                                  { class: "tt-chk" },
                                  c,
                                  el("span", {}, "Parallax"),
                                  el("span", { class: "dim" }, " · profundidad y luz en movimiento sobre las fotos")
                                );
                              })(),
                              D.parallax
                                ? el(
                                    "p",
                                    { class: d.parallaxReady ? "dim" : "rv-warn", role: "status" },
                                    d.parallaxReady
                                      ? "Solo con el motor nativo (cms-render). Cada foto tarda ≈ 1 s más en prepararse y el render algo más. Se aplica al regenerar el vídeo."
                                      : "Falta el modelo de profundidad: ejecuta «npm run parallax:setup» en el equipo (con Docker: PARALLAX=true en docker.env y reconstruye la imagen con --build). Mientras tanto las fotos irán planas."
                                  )
                                : null
                            )
                          : null,
                        S.replace >= 0
                          ? el(
                              "p",
                              { class: "rv-warn", role: "status" },
                              `Elige la foto que sustituirá al fondo ${S.replace + 1}: en la búsqueda de abajo o entre las del último render (junto al vídeo).`
                            )
                          : null,
                        D.pinned.length
                          ? el(
                              "div",
                              { class: "vm-bgs", role: "list", "aria-label": "Fondos elegidos, en orden de aparición" },
                              D.pinned.map((p, i) =>
                                sortable(
                                  el(
                                    "figure",
                                    { class: "vm-bgf", role: "listitem", title: "Arrastra para cambiar el orden" },
                                    previewImg(p.thumb, { alt: `Fondo ${i + 1}${p.own ? " (imagen propia)" : ""}` }),
                                    el(
                                      "figcaption",
                                      { class: "vm-cap" },
                                      el(
                                        "span",
                                        {
                                          class: "dim vm-src",
                                          title: [p.provider, p.creator].filter(Boolean).join(" · ")
                                        },
                                        p.own ? "Imagen propia" : [p.provider, p.creator].filter(Boolean).join(" · ")
                                      ),
                                      el(
                                        "div",
                                        { class: "vm-ctl" },
                                        ...(d.editable ? moveBtns(D.pinned, i, paint, `fondo ${i + 1}`) : []),
                                        d.editable
                                          ? el(
                                              "button",
                                              {
                                                class: S.replace === i ? "on" : "ghost",
                                                "aria-pressed": String(S.replace === i),
                                                "aria-label": `Cambiar el fondo ${i + 1} por otra foto`,
                                                title:
                                                  "Cambiar solo este fondo: después elige la nueva foto en la búsqueda o en las del último render",
                                                onclick: () => {
                                                  S.replace = S.replace === i ? -1 : i;
                                                  paint();
                                                }
                                              },
                                              "↻"
                                            )
                                          : null,
                                        el(
                                          "button",
                                          {
                                            class: "ghost",
                                            "aria-label": `Quitar el fondo ${i + 1}`,
                                            onclick: () => {
                                              D.pinned.splice(i, 1);
                                              if (S.replace === i) S.replace = -1;
                                              if (!D.pinned.length && D.mode === "pinned") D.mode = "auto";
                                              paint();
                                            }
                                          },
                                          "✕"
                                        )
                                      )
                                    )
                                  ),
                                  D.pinned,
                                  i,
                                  paint,
                                  `Fondo ${i + 1}`
                                )
                              )
                            )
                          : null,
                        d.editable
                          ? el(
                              "div",
                              { class: "row" },
                              D.mode === "auto" && d.backgrounds.length
                                ? el(
                                    "button",
                                    {
                                      onclick: () => {
                                        D.mode = "pinned";
                                        D.pinned = d.backgrounds.map((b, n) => ({
                                          visual: n,
                                          thumb: b.url,
                                          provider: b.provider,
                                          creator: b.creator,
                                          license: b.license
                                        }));
                                        paint();
                                        toast("Fondos fijados: ya puedes reordenarlos o quitarlos");
                                      }
                                    },
                                    "📌 Fijar los fondos actuales para reordenarlos"
                                  )
                                : null,
                              (() => {
                                const f = el("input", {
                                  type: "file",
                                  accept: "image/jpeg,image/png,image/webp",
                                  class: "sr",
                                  id: "up-bg",
                                  "aria-label": "Subir mi imagen como fondo"
                                });
                                f.addEventListener("change", async () => {
                                  try {
                                    const r = await uploadImage(id, f.files[0]);
                                    if (!r) return;
                                    if (D.pinned.length >= 3) throw new Error("Máximo 3 fondos: quita alguno.");
                                    D.pinned.push({
                                      file: r.file,
                                      own: true,
                                      thumb: r.preview,
                                      provider: "own",
                                      creator: "Imagen propia",
                                      license: "propia"
                                    });
                                    D.mode = "pinned";
                                    toast("Imagen añadida como fondo (se guarda con «Guardar»)");
                                    paint();
                                  } catch (e) {
                                    toast(e.message, true);
                                  }
                                });
                                return el(
                                  "span",
                                  {},
                                  f,
                                  el(
                                    "label",
                                    {
                                      class: "btn",
                                      for: "up-bg",
                                      tabindex: "0",
                                      onkeydown: (e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault();
                                          f.click();
                                        }
                                      }
                                    },
                                    "⬆ Subir mi imagen como fondo"
                                  )
                                );
                              })()
                            )
                          : null,
                        d.editable ? searchBox() : null,
                        el(
                          "p",
                          { class: "dim" },
                          "Las imágenes vienen de los servicios activos (Openverse, y Pixabay si está activo). Se descargan al regenerar y el vídeo cita su autor y licencia."
                        )
                      ]
                    : el("p", { class: "dim" }, "Las fotos están desactivadas (IMAGES_ENABLED=false).")
                ),
                overlayCard(),
                !d.editable ? el("p", { class: "dim" }, `El estado ${d.status} no permite editar ahora.`) : null
              )
            ),
            bar
          ].filter((x) => x != null)
        );
        paintBar();
      }
      paint();
      loadCovers();
      if (d.busy) poll();
    }
    await showList();
    if (deepLink.video) {
      const vid = deepLink.video;
      deepLink.video = null;
      await showEditor(vid);
    }
    return root;
  },
  async noticias() {
    const { items } = await api("/v1/admin/articles?limit=200");
    const S = { q: "", st: deepLink.noticiasSt || "" },
      root = el("div", {}),
      holder = el("div", { class: "card", "aria-live": "polite" });
    deepLink.noticiasSt = null;
    const ack = async (ids, undo) => {
      try {
        const r = await post("/v1/admin/acknowledge", {
          kind: "articles",
          ...(ids ? { ids } : { all: true }),
          undo: !!undo
        });
        toast(undo ? `Vuelven a contar como pendientes: ${r.changed}` : `Marcadas como vistas: ${r.changed}`);
        deepLink.noticiasSt = S.st;
        render();
      } catch (e) {
        toast(e.message, true);
      }
    };
    const groups = [
      ["", "Todas"],
      ["AWAITING_REVIEW", "Guion por revisar"],
      ["AWAITING_VIDEO_REVIEW", "Vídeo por aprobar"],
      ["APPROVED", "En cola"],
      ["RENDERED", "Listas"],
      ["FAILED", "Fallidas"],
      ["REJECTED", "Rechazadas"]
    ];
    const open = (a) => {
      if (a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW") {
        tab = "revision";
        render({ focus: true });
      } else if (a.has_video) {
        deepLink.video = a.id;
        tab = "videos";
        render({ focus: true });
      }
    };
    const paint = () => {
      paintBulk();
      const q = S.q.toLowerCase(),
        list = items.filter((a) => (!S.st || a.status === S.st) && (!q || a.title.toLowerCase().includes(q)));
      root.querySelector(".chips").replaceChildren(
        ...groups.map(([v, l]) => {
          const n = v ? items.filter((a) => a.status === v).length : items.length;
          return el(
            "button",
            {
              class: `chip ${S.st === v ? "on" : ""}`,
              "aria-pressed": String(S.st === v),
              onclick: () => {
                S.st = v;
                paint();
              }
            },
            l,
            el("span", { class: "chip-n" }, n)
          );
        })
      );
      holder.replaceChildren(
        list.length
          ? table(
              ["Estado", "Título", "Recibida", "Detalle", "Acción"],
              list.map((a) => [
                el(
                  "span",
                  {},
                  tag(a.status),
                  a.status === "FAILED" && a.acked
                    ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
                    : null
                ),
                a.title,
                el("span", { title: when(a.received_at) }, ago(a.received_at)),
                a.error || "",
                a.status === "FAILED"
                  ? el(
                      "button",
                      {
                        onclick: () => ack([a.id], a.acked),
                        "aria-label": `${a.acked ? "Quitar «visto» de" : "Marcar como visto"}: ${a.title}`
                      },
                      a.acked ? "Quitar «visto»" : "Marcar como visto"
                    )
                  : a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW" || a.has_video
                    ? el(
                        "button",
                        {
                          onclick: () => open(a),
                          "aria-label": `${a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW" ? "Revisar" : "Abrir"}: ${a.title}`
                        },
                        a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW"
                          ? "Revisar"
                          : "Abrir vídeo"
                      )
                    : ""
              ]),
              "Noticias del pipeline"
            )
          : el("p", { class: "dim" }, "Ninguna noticia coincide con el filtro.")
      );
    };
    const qin = el("input", {
      type: "search",
      "aria-label": "Buscar noticias por título",
      placeholder: "Buscar por título…"
    });
    qin.addEventListener("input", () => {
      S.q = qin.value.trim();
      paint();
    });
    const bulk = el("span", {});
    const paintBulk = () => {
      const pending = items.filter((a) => a.status === "FAILED" && !a.acked).length;
      bulk.replaceChildren(
        S.st === "FAILED" && pending
          ? el("button", { class: "on", onclick: () => ack(null, false) }, `Marcar las ${pending} fallidas como vistas`)
          : ""
      );
    };
    root.append(
      el(
        "div",
        { class: "card fm-bar-static" },
        el("div", { class: "row" }, qin, bulk),
        el("div", { class: "chips fm-chips", role: "group", "aria-label": "Filtrar por estado" })
      ),
      holder
    );
    paint();
    return root;
  },
  async publicaciones() {
    const [{ items }, cal, fails] = await Promise.all([
      api("/v1/publications"),
      api("/v1/admin/calendar?days=120"),
      api("/v1/admin/failures").catch(() => ({ items: [], byDay: [] }))
    ]);
    const S = { mode: "list", st: deepLink.pubSt || "", platform: "", month: null, day: null },
      root = el("div", {}),
      body = el("div", { "aria-live": "polite" }),
      bar = el("div", { class: "card" });
    deepLink.pubSt = null;
    const ackPub = async (kind, ids, undo) => {
      try {
        const r = await post("/v1/admin/acknowledge", { kind, ...(ids ? { ids } : { all: true }), undo: !!undo });
        toast(undo ? `Vuelven a contar como pendientes: ${r.changed}` : `Marcadas como vistas: ${r.changed}`);
        deepLink.pubSt = S.st;
        render();
      } catch (e) {
        toast(e.message, true);
      }
    };
    const platforms = [...new Set(items.map((p) => p.platform))].sort();
    // Publicada pero sin enlace: TikTok no devuelve enlace a las publicaciones privadas (una app sin auditar solo publica en privado)
    const publishedNote = (p) =>
      p.platform === "tiktok"
        ? "Publicada solo para ti (privada). Ábrela en TikTok: Perfil → pestaña del candado 🔒. TikTok no da enlace a los vídeos privados."
        : "Publicada (esta red no devolvió un enlace).";
    const link = (u) => {
      try {
        const x = new URL(u);
        return x.protocol === "https:"
          ? el("a", { href: x.href, target: "_blank", rel: "noopener noreferrer" }, "Ver publicación")
          : u;
      } catch {
        return u;
      }
    };
    // ---- Calendario: mes navegable + gráfico de aportación por red (estilo «contribuciones», últimos 120 días) ----
    const MES = [
      "enero",
      "febrero",
      "marzo",
      "abril",
      "mayo",
      "junio",
      "julio",
      "agosto",
      "septiembre",
      "octubre",
      "noviembre",
      "diciembre"
    ];
    const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
    const ABBR = {
      youtube: "YT",
      facebook: "FB",
      instagram: "IG",
      linkedin: "LI",
      x: "X",
      twitter: "X",
      tiktok: "TT",
      telegram: "TG"
    };
    const ab = (p) => ABBR[String(p).toLowerCase()] || String(p).slice(0, 2).toUpperCase();
    const key = (d) => d.toISOString().slice(0, 10);
    // day → platform → {ok, fail, other}; las fechas son las del servidor (UTC)
    const data = new Map();
    for (const r of cal.items) {
      const m = data.get(r.day) || new Map();
      const c = m.get(r.platform) || { ok: 0, fail: 0, other: 0 };
      if (r.status === "PUBLISHED") c.ok += r.n;
      else if (r.status === "FAILED") c.fail += r.n;
      else c.other += r.n;
      m.set(r.platform, c);
      data.set(r.day, m);
    }
    const genFail = new Map(fails.byDay.map((x) => [x.day, x.n]));
    const total = (day) => {
      const t = { ok: 0, fail: genFail.get(day) || 0, other: 0 };
      for (const c of (data.get(day) || new Map()).values()) {
        t.ok += c.ok;
        t.fail += c.fail;
        t.other += c.other;
      }
      return t;
    };
    const lvl = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
    const contribution = () => {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const mondayOffset = (today.getUTCDay() + 6) % 7;
      const weeks = 17;
      const start = new Date(today.getTime() - (mondayOffset + (weeks - 1) * 7) * 86400000);
      const rows = [
        ["Todas las redes", null],
        ...[...new Set(cal.items.map((r) => r.platform))].sort().map((p) => [p, p])
      ];
      const graph = ([label, plat]) => {
        let ok = 0,
          bad = 0;
        const cells = [];
        for (let k = 0; k < weeks * 7; k++) {
          const d = new Date(start.getTime() + k * 86400000);
          if (d > today) {
            cells.push(el("span", { class: "cg none", "aria-hidden": "true" }));
            continue;
          }
          const dk = key(d);
          let o = 0,
            f = 0;
          if (plat) {
            const c = (data.get(dk) || new Map()).get(plat);
            o = c?.ok || 0;
            f = c?.fail || 0;
          } else {
            const t = total(dk);
            o = t.ok;
            f = t.fail;
          }
          ok += o;
          bad += f;
          cells.push(
            el("span", {
              class: `cg l${lvl(o)} ${f ? "fail" : ""}`,
              "aria-hidden": "true",
              title: `${dk}: ${o} publicada${o === 1 ? "" : "s"}${f ? `, ${f} fallida${f === 1 ? "" : "s"}` : ""}`
            })
          );
        }
        return el(
          "div",
          { class: "cg-row" },
          el("strong", { class: `cg-l ${plat ? "cap" : ""}` }, label),
          el(
            "div",
            {
              class: "cg-grid",
              role: "img",
              "aria-label": `${label}: ${ok} publicadas y ${bad} fallidas en los últimos ${weeks * 7} días`
            },
            cells
          ),
          el("span", { class: "dim cg-n" }, `${ok} publicadas${bad ? ` · ${bad} fallidas` : ""}`)
        );
      };
      return el(
        "div",
        { class: "card" },
        el("h2", {}, "Aportación por red"),
        el(
          "p",
          { class: "dim" },
          `Publicaciones por día en los últimos ${weeks} semanas (de lunes a domingo, de arriba abajo). Cuanto más verde, más publicaciones; contorno rojo = hubo fallos ese día.`
        ),
        ...rows.map(graph),
        el(
          "div",
          { class: "row cg-leg", "aria-hidden": "true" },
          el("span", { class: "dim" }, "Menos"),
          [0, 1, 2, 3, 4].map((n) => el("span", { class: `cg l${n}` })),
          el("span", { class: "dim" }, "Más"),
          el("span", { class: "cg l1 fail" }),
          el("span", { class: "dim" }, "con fallos")
        )
      );
    };
    const calendar = () => {
      const now = new Date();
      if (!S.month) S.month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const y = S.month.getUTCFullYear(),
        m = S.month.getUTCMonth();
      const first = new Date(Date.UTC(y, m, 1)),
        lead = (first.getUTCDay() + 6) % 7,
        dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
        todayKey = key(now);
      const oldest = new Date(now.getTime() - cal.days * 86400000);
      const canPrev = new Date(Date.UTC(y, m, 0)) >= oldest,
        canNext = new Date(Date.UTC(y, m + 1, 1)) <= now;
      const cells = [];
      for (let k = 0; k < lead; k++) cells.push(el("td", { class: "cal-e" }));
      for (let d = 1; d <= dim; d++) {
        const dk = key(new Date(Date.UTC(y, m, d)));
        const t = total(dk),
          has = t.ok + t.fail + t.other > 0,
          per = [...(data.get(dk) || new Map()).entries()];
        const chips = per.slice(0, 3).map(([p, c]) =>
          el(
            "span",
            {
              class: `cal-c ${c.fail ? "fail" : c.ok ? "ok" : ""}`,
              title: `${p}: ${c.ok} publicadas, ${c.fail} fallidas, ${c.other} en curso`
            },
            `${ab(p)} ${c.ok + c.fail + c.other}`
          )
        );
        cells.push(
          el(
            "td",
            { class: `cal-d ${dk === todayKey ? "today" : ""} ${S.day === dk ? "sel" : ""}` },
            el(
              "button",
              {
                class: "cal-b",
                disabled: has ? null : "",
                "aria-pressed": String(S.day === dk),
                "aria-label": `${d} de ${MES[m]}: ${t.ok} publicadas, ${t.fail} fallidas${t.other ? `, ${t.other} en curso` : ""}`,
                onclick: () => {
                  S.day = S.day === dk ? null : dk;
                  paint();
                }
              },
              el("span", { class: "cal-n" }, d),
              ...chips,
              per.length > 3 ? el("span", { class: "dim" }, `+${per.length - 3}`) : null,
              genFail.get(dk)
                ? el(
                    "span",
                    { class: "cal-c fail", title: "Noticias que no se pudieron generar" },
                    `✕ ${genFail.get(dk)}`
                  )
                : null
            )
          )
        );
      }
      const trs = [];
      for (let k = 0; k < cells.length; k += 7)
        trs.push(
          el(
            "tr",
            {},
            ...cells.slice(k, k + 7),
            ...Array.from({ length: Math.max(0, k + 7 - cells.length) }, () => el("td", { class: "cal-e" }))
          )
        );
      const detail = () => {
        if (!S.day) return null;
        const per = [...(data.get(S.day) || new Map()).entries()];
        const gf = genFail.get(S.day) || 0;
        return el(
          "div",
          { class: "card" },
          el("h3", {}, `Actividad del ${S.day}`),
          per.length || gf
            ? el(
                "ul",
                { class: "cal" },
                ...per.map(([p, c]) =>
                  el(
                    "li",
                    {},
                    el("strong", {}, p),
                    ` · `,
                    c.ok ? tag("PUBLISHED") : null,
                    c.ok ? ` ×${c.ok} ` : "",
                    c.fail ? tag("FAILED") : null,
                    c.fail ? ` ×${c.fail} ` : "",
                    c.other ? `en curso ×${c.other}` : ""
                  )
                ),
                gf
                  ? el(
                      "li",
                      {},
                      el("strong", {}, "Sin generar"),
                      " · ",
                      tag("FAILED"),
                      ` ×${gf} (noticias cuyo guion o vídeo no se pudo crear)`
                    )
                  : null
              )
            : el("p", { class: "dim" }, "Sin actividad.")
        );
      };
      return el(
        "div",
        {},
        el(
          "div",
          { class: "card" },
          el(
            "div",
            { class: "row cal-nav" },
            el(
              "button",
              {
                class: "ghost",
                disabled: canPrev ? null : "",
                "aria-label": "Mes anterior",
                onclick: () => {
                  S.month = new Date(Date.UTC(y, m - 1, 1));
                  S.day = null;
                  paint();
                }
              },
              "‹"
            ),
            el("h2", { class: "cal-h", "aria-live": "polite" }, `${MES[m]} ${y}`),
            el(
              "button",
              {
                class: "ghost",
                disabled: canNext ? null : "",
                "aria-label": "Mes siguiente",
                onclick: () => {
                  S.month = new Date(Date.UTC(y, m + 1, 1));
                  S.day = null;
                  paint();
                }
              },
              "›"
            ),
            el(
              "span",
              { class: "dim" },
              `Datos de los últimos ${cal.days} días · fechas en UTC · todavía no hay programación a futuro`
            )
          ),
          el(
            "div",
            { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Calendario del mes" },
            el(
              "table",
              { class: "cal-t" },
              el("caption", { class: "sr" }, `Publicaciones de ${MES[m]} ${y}`),
              el(
                "thead",
                {},
                el(
                  "tr",
                  {},
                  DOW.map((x) => el("th", { scope: "col" }, x))
                )
              ),
              el("tbody", {}, trs)
            )
          )
        ),
        detail(),
        contribution()
      );
    };
    // Noticias que fallaron ANTES de publicar (guion o vídeo sin generar): también son «Fallidas»
    const genRows = () =>
      S.platform || (S.st && S.st !== "FAILED")
        ? []
        : fails.items.map((f) => [
            el(
              "span",
              {},
              tag("FAILED"),
              f.acked
                ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
                : null
            ),
            f.title || "—",
            "— (generación del vídeo)",
            "—",
            f.errorKind ? `${f.error} · Ollama no respondió` : f.error || "Sin detalle",
            f.at ? el("span", { title: when(f.at) }, ago(f.at)) : "",
            el(
              "span",
              { class: "row" },
              el(
                "button",
                {
                  class: "ghost",
                  onclick: () => ackPub("articles", [f.id], f.acked),
                  "aria-label": `${f.acked ? "Quitar «visto» de" : "Marcar como visto"}: ${f.title}`
                },
                f.acked ? "Quitar «visto»" : "Marcar como visto"
              ),
              f.errorKind
                ? el(
                    "button",
                    {
                      "aria-label": `Reintentar el guion de ${f.title}`,
                      onclick: async () => {
                        try {
                          await post(`/v1/admin/articles/${f.id}/retry`, {});
                          toast("Reencolado: el guion se vuelve a generar");
                          render();
                        } catch (e) {
                          toast(
                            e.message === "ollama_unavailable"
                              ? "Ollama sigue sin responder: arráncalo (ollama serve) y vuelve a intentarlo."
                              : e.message,
                            true
                          );
                        }
                      }
                    },
                    "Reintentar"
                  )
                : null
            )
          ]);
    const list = () => {
      const rows = items.filter((p) => (!S.st || p.status === S.st) && (!S.platform || p.platform === S.platform));
      const extra = genRows();
      return el(
        "div",
        { class: "card" },
        rows.length || extra.length
          ? table(
              ["Estado", "Noticia", "Red", "Intentos", "Resultado", "Actualizada", "Acciones"],
              [
                ...rows.map((p) => [
                  el(
                    "span",
                    {},
                    tag(p.status),
                    p.status === "FAILED" && p.acked
                      ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
                      : null
                  ),
                  p.article_title || "—",
                  `${p.platform} · ${p.label}`,
                  p.attempts,
                  p.remote_url
                    ? link(p.remote_url)
                    : p.last_error || (p.status === "PUBLISHED" ? publishedNote(p) : ""),
                  p.updated_at ? el("span", { title: when(p.updated_at) }, ago(p.updated_at)) : "",
                  p.status === "FAILED"
                    ? el(
                        "span",
                        { class: "row" },
                        el(
                          "button",
                          {
                            onclick: () => act(() => post(`/v1/publications/${p.id}/retry`), "Reencolado"),
                            "aria-label": `Reintentar publicación en ${p.platform}`
                          },
                          "Reintentar"
                        ),
                        el(
                          "button",
                          {
                            class: "ghost",
                            onclick: () => ackPub("publications", [p.id], p.acked),
                            "aria-label": `${p.acked ? "Quitar «visto» de" : "Marcar como visto"}: publicación en ${p.platform}`
                          },
                          p.acked ? "Quitar «visto»" : "Marcar como visto"
                        )
                      )
                    : p.status === "UNKNOWN"
                      ? el(
                          "span",
                          { class: "row" },
                          el(
                            "button",
                            {
                              onclick: () =>
                                act(() => post(`/v1/publications/${p.id}/reconcile`), "Reconciliación pedida"),
                              "aria-label": `Reconciliar publicación en ${p.platform}`
                            },
                            "Reconciliar"
                          ),
                          el(
                            "button",
                            {
                              onclick: () => resolveManual(p.id),
                              "aria-label": `Resolver a mano la publicación en ${p.platform}`
                            },
                            "Resolver a mano"
                          )
                        )
                      : ""
                ]),
                ...extra
              ],
              "Publicaciones por red"
            )
          : el(
              "div",
              { class: "row" },
              el("span", { class: "dim" }, "Ninguna publicación coincide con este filtro."),
              el(
                "button",
                {
                  onclick: () => {
                    tab = "videos";
                    render();
                  }
                },
                "Ver vídeos listos"
              )
            )
      );
    };
    const paint = () => {
      const counts = (v) =>
        (v ? items.filter((p) => p.status === v).length : items.length) +
        (!v || v === "FAILED" ? fails.items.length : 0);
      bar.replaceChildren(
        el(
          "div",
          { class: "row" },
          ...[
            ["list", "Lista"],
            ["cal", "Calendario"]
          ].map(([m, l]) =>
            el(
              "button",
              {
                class: `chip ${S.mode === m ? "on" : ""}`,
                "aria-pressed": String(S.mode === m),
                onclick: () => {
                  S.mode = m;
                  paint();
                }
              },
              l
            )
          ),
          S.mode === "list"
            ? [
                el("span", { class: "dim" }, "·"),
                ...[
                  ["", "Todas"],
                  ["PENDING", "Pendientes"],
                  ["PUBLISHED", "Publicadas"],
                  ["FAILED", "Fallidas"],
                  ["UNKNOWN", "En duda"]
                ].map(([v, l]) =>
                  el(
                    "button",
                    {
                      class: `chip ${S.st === v ? "on" : ""}`,
                      "aria-pressed": String(S.st === v),
                      onclick: () => {
                        S.st = v;
                        paint();
                      }
                    },
                    l,
                    el("span", { class: "chip-n" }, counts(v))
                  )
                ),
                S.st === "FAILED" &&
                items.filter((p) => p.status === "FAILED" && !p.acked).length +
                  fails.items.filter((f) => !f.acked).length >
                  0
                  ? el(
                      "button",
                      {
                        class: "on",
                        onclick: async () => {
                          try {
                            const [a, b] = await Promise.all([
                              post("/v1/admin/acknowledge", { kind: "publications", all: true }),
                              post("/v1/admin/acknowledge", { kind: "articles", all: true })
                            ]);
                            toast(`Marcadas como vistas: ${a.changed + b.changed}`);
                            deepLink.pubSt = S.st;
                            render();
                          } catch (e) {
                            toast(e.message, true);
                          }
                        }
                      },
                      "Marcar todas como vistas"
                    )
                  : null,
                platforms.length > 1
                  ? (() => {
                      const sl = el(
                        "select",
                        { "aria-label": "Filtrar por red" },
                        el("option", { value: "" }, "Todas las redes"),
                        platforms.map((x) => el("option", { value: x }, x))
                      );
                      sl.value = S.platform;
                      sl.addEventListener("change", () => {
                        S.platform = sl.value;
                        paint();
                      });
                      return sl;
                    })()
                  : null
              ]
            : null
        )
      );
      body.replaceChildren(S.mode === "list" ? list() : calendar());
    };
    root.append(bar, body);
    paint();
    setBadge(
      "publicaciones",
      items.filter((p) => p.status === "UNKNOWN" || (p.status === "FAILED" && !p.acked)).length +
        fails.items.filter((f) => !f.acked).length
    );
    return root;
  },
  async cuentas() {
    const [{ providers, keyReady }, { items }] = await Promise.all([
      api("/v1/admin/oauth/providers"),
      api("/v1/admin/accounts")
    ]);
    const root = el("div", {});
    const byPlatform = {
      youtube: "youtube",
      facebook: "meta",
      instagram: "meta",
      linkedin: "linkedin",
      x: "x",
      tiktok: "tiktok",
      telegram: "telegram"
    };
    const provOf = (platform) => providers.find((p) => p.id === byPlatform[platform]);
    const soon = (iso) => {
      if (!iso) return null;
      const d = Math.round((new Date(iso).getTime() - Date.now()) / 86400000);
      return d;
    };

    root.append(
      !keyReady
        ? el(
            "div",
            { class: "rv-warn", role: "alert" },
            el("strong", {}, "Falta la clave de cifrado de cuentas. "),
            "Define CREDENTIALS_ENCRYPTION_KEY (base64 de 32 bytes: openssl rand -base64 32) en .env o docker.env y reinicia; sin ella no se pueden guardar cuentas."
          )
        : "",
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Conectar una cuenta"),
        el(
          "p",
          { class: "dim" },
          "Elige la red y sigue los pasos: en cada una verás los enlaces exactos y qué copiar. Las cuentas nuevas nacen desactivadas. Las integraciones se han probado con un servidor simulado, todavía no con las redes reales."
        ),
        el(
          "div",
          { class: "cn-grid" },
          providers.map((p) =>
            el(
              "div",
              { class: "cn-card" },
              el("h3", {}, p.name),
              el("p", { class: "dim" }, p.guide.summary),
              el(
                "div",
                { class: "row" },
                p.kind === "oauth"
                  ? el(
                      "span",
                      { class: `tag ${p.configured ? "PUBLISHED" : ""}` },
                      p.configured ? "App configurada" : "App sin configurar"
                    )
                  : null,
                el("span", { class: "tag" }, `${p.accounts.length} cuenta(s)`),
                el("span", { class: "dim" }, `≈ ${p.guide.minutes} min`)
              ),
              el(
                "button",
                { class: "on", disabled: keyReady ? null : "", onclick: () => connectWizard(p).then(() => render()) },
                p.accounts.length ? "Añadir o reconectar" : "Conectar"
              )
            )
          )
        )
      ),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Cuentas conectadas"),
        items.length
          ? table(
              ["Red", "Cuenta", "Estado", "Caduca", "Acciones"],
              items.map((a) => {
                const prov = provOf(a.platform),
                  exp = soon(a.config?.expiresAt);
                return [
                  a.platform,
                  el(
                    "span",
                    {},
                    a.label,
                    a.context
                      ? el(
                          "span",
                          {
                            class: `tag ${a.context.default ? "PUBLISHED" : ""}`,
                            title: a.context.default
                              ? "Su contexto se aplica a los vídeos nuevos"
                              : "Tiene contexto guardado (no es el predeterminado)"
                          },
                          a.context.default ? `Contexto · ${a.context.seconds} s` : "Contexto guardado"
                        )
                      : null
                  ),
                  el("span", { class: `tag ${a.enabled ? "PUBLISHED" : ""}` }, a.enabled ? "Activa" : "Desactivada"),
                  exp === null
                    ? "—"
                    : el("span", { class: exp < 14 ? "FAILED" : "" }, exp < 0 ? "caducada" : `en ${exp} días`),
                  el(
                    "span",
                    { class: "row" },
                    el(
                      "button",
                      {
                        "aria-label": `${a.enabled ? "Desactivar" : "Activar"} la cuenta ${a.platform} ${a.label}`,
                        onclick: async () => {
                          if (
                            a.enabled &&
                            !(await confirmDialog(
                              "¿Desactivar la cuenta?",
                              `Dejarás de publicar en ${a.platform} · ${a.label} y se cancelarán sus envíos pendientes.`,
                              "Desactivar"
                            ))
                          )
                            return;
                          act(
                            () => post(`/v1/admin/accounts/${a.id}/enabled`, { enabled: !a.enabled }),
                            a.enabled ? "Cuenta desactivada" : "Cuenta activada"
                          );
                        }
                      },
                      a.enabled ? "Desactivar" : "Activar"
                    ),
                    prov
                      ? el(
                          "button",
                          {
                            "aria-label": `Reconectar ${a.platform} ${a.label}`,
                            onclick: () => connectWizard(prov, a.label).then(() => render())
                          },
                          "Reconectar"
                        )
                      : null,
                    el(
                      "button",
                      {
                        "aria-label": `Contexto predeterminado de ${a.platform} ${a.label}`,
                        onclick: () => contextDialog(a).then((saved) => saved && render())
                      },
                      "Contexto"
                    ),
                    el(
                      "button",
                      {
                        class: "no",
                        "aria-label": `Desconectar ${a.platform} ${a.label}`,
                        onclick: async () => {
                          if (
                            await confirmDialog(
                              "¿Desconectar la cuenta?",
                              `Se desactivará ${a.platform} · ${a.label} y se BORRARÁN sus credenciales guardadas. Para revocar el acceso del todo, hazlo también en la configuración de la propia red.`,
                              "Desconectar"
                            )
                          )
                            act(() => post(`/v1/admin/accounts/${a.id}/disconnect`), "Cuenta desconectada");
                        }
                      },
                      "Desconectar"
                    )
                  )
                ];
              }),
              "Cuentas de redes sociales"
            )
          : el("p", { class: "dim" }, "Todavía no hay cuentas conectadas. Elige una red arriba.")
      )
    );
    return root;
  },
  async clips() {
    const root = el("div", { class: "card" });
    const paintList = async () => {
      const r = await api("/v1/admin/clips");
      const file = el("input", { type: "file", accept: "video/mp4,video/quicktime,video/webm", "aria-label": "Vídeo" });
      const origin = el("input", {
        type: "text",
        class: "fm-search",
        maxlength: 80,
        placeholder: "Origen: autor o fuente (p. ej. Mi canal)",
        "aria-label": "Origen del clip"
      });
      const lic = el(
        "select",
        { "aria-label": "Licencia" },
        el("option", { value: "" }, "Licencia…"),
        r.licenses.map((l) => el("option", { value: l }, l))
      );
      const cat = el(
        "select",
        { "aria-label": "Categoría" },
        r.categories.map((c) => el("option", { value: c }, c === "any" ? "cualquier tema" : c))
      );
      cat.value = "any";
      const msg = el("p", { class: "dim", role: "status" });
      const send = el(
        "button",
        {
          class: "on",
          onclick: async () => {
            const f = file.files && file.files[0];
            msg.textContent = "";
            if (!f) return (msg.textContent = "Elige un vídeo (MP4, MOV o WebM, hasta 40 MB).");
            if (!lic.value || origin.value.trim().length < 3)
              return (msg.textContent = "Indica el origen y la licencia: solo se admiten clips con permiso.");
            if (f.size > 40 * 1024 * 1024) return (msg.textContent = "El vídeo pesa más de 40 MB.");
            send.disabled = true;
            msg.textContent = "Subiendo y preparando el clip…";
            try {
              const q = new URLSearchParams({ origin: origin.value.trim(), license: lic.value, category: cat.value });
              const res = await fetch(`/v1/admin/clips?${q}`, {
                method: "POST",
                headers: { "x-api-key": key, "content-type": f.type || "video/mp4" },
                body: f
              });
              const j = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(j.message || j.error || `HTTP ${res.status}`);
              toast("Clip guardado");
              await paintList();
            } catch (e) {
              msg.textContent = e.message;
              send.disabled = false;
            }
          }
        },
        "Subir clip"
      );
      root.replaceChildren(
        el("h2", {}, "Clips de vídeo autorizados"),
        el(
          "p",
          { class: "dim" },
          "Sube solo clips propios o con permiso/licencia libre. Entran en las escenas de solo icono (hasta ≈ 60 % del vídeo) y el pie cita el origen. El sistema nunca descarga vídeos de redes sociales. Para usar también stock (Pixabay/NASA) activa CLIPS_ENABLED."
        ),
        el("div", { class: "row" }, file, origin, lic, cat, send),
        msg,
        r.clips.length
          ? table(
              ["Origen", "Licencia", "Categoría", "Vía", "Alta", ""],
              r.clips.map((c) => [
                c.origin,
                c.license,
                c.category === "any" ? "cualquiera" : c.category,
                c.via,
                el("span", { title: when(c.addedAt) }, ago(c.addedAt)),
                el(
                  "button",
                  {
                    onclick: async () => {
                      await api(`/v1/admin/clips/${c.id}`, { method: "DELETE" });
                      toast("Clip borrado");
                      await paintList();
                    }
                  },
                  "Borrar"
                )
              ])
            )
          : el("p", { class: "dim" }, "Aún no hay clips en la biblioteca.")
      );
    };
    await paintList();
    return root;
  },
  async retencion() {
    const r = await api("/v1/admin/retention?days=30");
    const ins = r.insights;
    const P = (x) => (x == null ? "—" : `${Math.round(x * 100)} %`);
    const S = (x) => (x == null ? "—" : `${Number(x).toFixed(1)} s`);
    const N = (x) => (x == null ? "—" : Number(x).toLocaleString("es-ES"));
    // curva (línea) sobre las escenas del vídeo (franjas; magenta = con clip) y los 3 peores segundos (puntos rojos)
    const chart = (it) => {
      if (!it.curve || !it.durationSec) return el("span", { class: "dim" }, "sin curva");
      const W = 420,
        H = 110,
        top = 8,
        band = 10,
        ch = H - top - band - 14;
      const max = Math.max(1, ...it.curve.map((p) => p.ratio));
      const X = (at) => (at * W).toFixed(1),
        Y = (ratio) => (top + ch - (Math.min(max, ratio) / max) * ch).toFixed(1);
      const kids = [
        svg("line", { x1: 0, x2: W, y1: Y(1), y2: Y(1), class: "ret-grid" }),
        svg("line", { x1: 0, x2: W, y1: Y(0.5), y2: Y(0.5), class: "ret-grid" }),
        svg("polyline", { points: it.curve.map((p) => `${X(p.at)},${Y(p.ratio)}`).join(" "), class: "ret-line" }),
        svg("text", { x: 2, y: Number(Y(1)) - 2, class: "ret-axis" }, "100 %"),
        svg("text", { x: 2, y: Number(Y(0.5)) - 2, class: "ret-axis" }, "50 %")
      ];
      for (const sc of it.report?.scenes ?? []) {
        const x0 = (sc.start / it.durationSec) * W,
          x1 = (sc.end / it.durationSec) * W;
        kids.push(
          svg(
            "rect",
            {
              x: x0.toFixed(1),
              y: H - band - 12,
              width: Math.max(1, x1 - x0 - 1).toFixed(1),
              height: band,
              class: `ret-scene${sc.clip ? " clip" : ""}`
            },
            svg(
              "title",
              {},
              `${sc.layout}${sc.clip ? " + clip" : ""} · ${S(sc.start)}–${S(sc.end)} · pierde ${P(sc.from - sc.to)}`
            )
          )
        );
      }
      for (const l of it.report?.leaks ?? [])
        kids.push(
          svg(
            "circle",
            { cx: X((l.t + 0.5) / it.durationSec), cy: H - 4, r: 3.5, class: "ret-leak" },
            svg("title", {}, `${S(l.t)}: «${l.text}»`)
          )
        );
      return svg(
        "svg",
        { viewBox: `0 0 ${W} ${H}`, class: "ret-svg", role: "img", "aria-label": `Curva de retención de ${it.title}` },
        ...kids
      );
    };
    return el(
      "div",
      { class: "card" },
      el(
        "p",
        { class: "dim" },
        "Datos que dan las propias redes (nada estimado). YouTube y Facebook dan curva de retención; Instagram solo tiempo medio; TikTok solo contadores. El worker mide cada publicación como mucho cada 6 h durante 30 días (METRICS_INTERVAL_MIN). Hace falta conectar las cuentas con permisos de estadísticas."
      ),
      el(
        "div",
        { class: "row" },
        el("div", {}, el("strong", {}, String(r.items.length)), " publicaciones medidas"),
        el("div", {}, el("strong", {}, String(ins.videos)), " con curva"),
        el("div", {}, "Gancho medio (3 s): ", el("strong", {}, P(ins.hook3s)))
      ),
      el("h3", {}, "Conclusiones"),
      el(
        "ul",
        { class: "ret-notes" },
        ...(ins.notes.length ? ins.notes : ["Sin conclusiones todavía."]).map((n) => el("li", {}, n))
      ),
      el("h3", {}, "Ley de potencia (qué tema y qué canal traen las vistas)"),
      el("ul", { class: "ret-notes" }, ...(r.powerLaw?.notes ?? []).map((n) => el("li", {}, n))),
      ins.byLayout.length
        ? table(
            ["Escena", "Fuga relativa (1 = media)", "Escenas"],
            ins.byLayout.map((g) => [g.layout, g.rel.toFixed(2), String(g.n)]),
            "Pérdida de audiencia por tipo de escena (sin portada ni cierre)"
          )
        : null,
      el("h3", {}, "Por publicación"),
      r.items.length
        ? table(
            ["Red", "Vídeo", "Vistas", "Tiempo medio", "Gancho 3 s", "Al 95 %", "Curva", "Peor momento"],
            r.items.map((it) => [
              it.platform,
              it.url ? el("a", { href: it.url, target: "_blank", rel: "noopener noreferrer" }, it.title) : it.title,
              N(it.views),
              it.avgViewSec != null && it.durationSec
                ? `${S(it.avgViewSec)} de ${S(it.durationSec)}`
                : S(it.avgViewSec),
              P(it.report?.hook3s),
              P(it.report?.end),
              it.error ? el("span", { class: "bad" }, it.error) : chart(it),
              it.report?.leaks[0]
                ? `${S(it.report.leaks[0].t)} · «${it.report.leaks[0].text}»`
                : it.unavailable?.includes("retention")
                  ? "la red no da curva"
                  : "—"
            ])
          )
        : el("p", { class: "dim" }, "Aún no hay mediciones.")
    );
  },
  async auditoria() {
    const { items } = await api("/v1/admin/audit?limit=200");
    const S = { q: "" },
      holder = el("div", { class: "card", "aria-live": "polite" }),
      qin = el("input", {
        type: "search",
        "aria-label": "Filtrar la auditoría por actor, acción u objetivo",
        placeholder: "Filtrar por actor, acción u objetivo…"
      });
    const paint = () => {
      const q = S.q.toLowerCase(),
        l = items.filter((a) => !q || `${a.actor} ${a.action} ${a.target || ""}`.toLowerCase().includes(q));
      holder.replaceChildren(
        l.length
          ? table(
              ["Fecha", "Actor", "Acción", "Objetivo"],
              l.map((a) => [el("span", { title: when(a.at) }, ago(a.at)), a.actor, a.action, a.target || ""]),
              "Registro de auditoría"
            )
          : el("p", { class: "dim" }, "Sin resultados.")
      );
    };
    qin.addEventListener("input", () => {
      S.q = qin.value.trim();
      paint();
    });
    paint();
    return el("div", {}, el("div", { class: "card" }, qin), holder);
  },

  /** «Guion de producto» (skill «Vídeo de producto viral»): formulario → documento de rodaje escena por escena
   * para grabar a mano. No pasa por el pipeline de noticias: solo genera texto, no crea vídeos ni publica nada. */
  async producto() {
    const S = { busy: false };
    const field = (label, node) => el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, label), node);
    const f = {
      product: el("textarea", { rows: 3, maxlength: 2000, placeholder: "Nombre y qué es (y precio si aporta)" }),
      audience: el("input", { type: "text", maxlength: 500, placeholder: "A quién va dirigido" }),
      transformation: el("textarea", {
        rows: 2,
        maxlength: 1000,
        placeholder: "Antes → después que aporta el producto"
      }),
      goal: el(
        "select",
        {},
        [
          ["Reels orgánico", "Reels orgánico (Instagram)"],
          ["TikTok orgánico", "TikTok orgánico"],
          ["Anuncio UGC (Meta Ads)", "Anuncio UGC (Meta Ads)"],
          ["Demostración de producto", "Demostración de producto"],
          ["Testimonio", "Testimonio"]
        ].map(([v, l]) => el("option", { value: v }, l))
      ),
      seconds: el(
        "select",
        {},
        [15, 30, 60].map((n) => el("option", { value: n }, `${n} segundos`))
      ),
      cast: el("input", {
        type: "text",
        maxlength: 300,
        placeholder: "Quién sale en el vídeo",
        value: "La persona que graba (estilo UGC)"
      }),
      tone: el(
        "select",
        {},
        [
          ["Natural, cercano", "Natural, cercano"],
          ["Enérgico", "Enérgico"],
          ["Con humor", "Con humor"],
          ["Emocional", "Emocional"],
          ["Premium, aspiracional", "Premium, aspiracional"]
        ].map(([v, l]) => el("option", { value: v }, l))
      )
    };
    const out = el("div", { class: "ps-out", "aria-live": "polite" });
    const btn = el("button", { class: "ok" }, "Generar guion");
    btn.addEventListener("click", async () => {
      if (S.busy) return;
      const missing = [
        ["Producto", f.product],
        ["Público objetivo", f.audience],
        ["Transformación", f.transformation],
        ["Quién aparece", f.cast]
      ].find(([, n]) => !n.value.trim());
      if (missing) return toast(`Falta «${missing[0]}»`, true);
      S.busy = true;
      btn.disabled = true;
      out.replaceChildren(el("p", { class: "dim" }, "Generando… el modelo puede tardar hasta un minuto."));
      try {
        const r = await post("/v1/admin/product-script", {
          product: f.product.value,
          audience: f.audience.value,
          transformation: f.transformation.value,
          goal: f.goal.value,
          seconds: Number(f.seconds.value),
          cast: f.cast.value,
          tone: f.tone.value
        });
        const copy = el("button", { class: "ghost" }, "Copiar");
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(r.script);
            toast("Copiado");
          } catch {
            toast("No se pudo copiar: selecciónalo a mano", true);
          }
        });
        out.replaceChildren(
          el(
            "div",
            { class: "ps-head" },
            el("h2", {}, "Documento de rodaje"),
            copy,
            el(
              "span",
              { class: "dim" },
              r.stats ? `${r.stats.outputTokens} tokens · ${Math.round(r.stats.totalMs / 1000)} s` : ""
            )
          ),
          el("pre", {}, r.script)
        );
        toast("Guion generado");
      } catch (e) {
        out.replaceChildren(el("p", { class: "FAILED", role: "alert" }, e.message));
        toast(e.message, true);
      } finally {
        S.busy = false;
        btn.disabled = false;
      }
    });
    return el(
      "div",
      { class: "ps" },
      el(
        "div",
        { class: "card" },
        el(
          "p",
          { class: "dim" },
          "Skill «Vídeo de producto viral»: genera un documento de rodaje (guion escena por escena, dos ganchos, CTA, lista de tomas y consejos) para grabar a mano. No crea vídeos ni publica nada."
        ),
        el(
          "div",
          { class: "ps-grid" },
          field("Producto", f.product),
          field("Público objetivo", f.audience),
          field("Transformación (antes → después)", f.transformation),
          field("Objetivo del vídeo", f.goal),
          field("Duración", f.seconds),
          field("Quién aparece", f.cast),
          field("Tono", f.tone)
        ),
        el("div", { class: "row" }, btn)
      ),
      out
    );
  }
};

/** Asistente «Conectar con…»: guía con enlaces → credenciales de la app → permiso en la red → cuenta creada. */
function connectWizard(p, reconnectLabel) {
  let poll = null;
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiado");
    } catch {
      toast("No se pudo copiar: selecciónalo a mano", true);
    }
  };
  const g = p.guide;
  const result = dialog(
    `Conectar ${p.name}`,
    (close) => {
      const status = el("div", { "aria-live": "polite", class: "cn-status" });
      const say = (node, bad) => {
        status.replaceChildren(
          ...(node ? [el("div", { class: bad ? "rv-warn" : "rv-fix", role: bad ? "alert" : "status" }, node)] : [])
        );
      };
      const stepsList = el(
        "ol",
        { class: "cn-steps" },
        g.steps.map((st) =>
          el(
            "li",
            {},
            st.text,
            st.link
              ? [
                  " ",
                  el("a", { href: st.link.url, target: "_blank", rel: "noopener noreferrer" }, `${st.link.label} ↗`)
                ]
              : null
          )
        )
      );
      const check = el(
        "details",
        { class: "cn-det" },
        el("summary", {}, "Qué está comprobado y qué no"),
        g.verified.length
          ? el(
              "div",
              {},
              el("strong", {}, "Comprobado en la documentación oficial"),
              el(
                "ul",
                {},
                g.verified.map((x) => el("li", {}, `✔ ${x}`))
              )
            )
          : null,
        g.unverified.length
          ? el(
              "div",
              {},
              el("strong", {}, "No comprobado (puede requerir ajustes)"),
              el(
                "ul",
                {},
                g.unverified.map((x) => el("li", {}, `⚠ ${x}`))
              )
            )
          : null,
        el("p", { class: "dim" }, "Nada de esto se ha probado todavía contra la red real.")
      );
      const head = el(
        "div",
        {},
        el("p", {}, g.summary),
        el(
          "p",
          { class: "dim" },
          `Tiempo estimado: ≈ ${g.minutes} min · `,
          el("a", { href: g.docs.url, target: "_blank", rel: "noopener noreferrer" }, `${g.docs.label} ↗`)
        ),
        g.warnings.map((w) =>
          w.title
            ? el(
                "details",
                { class: w.level === "warn" ? "rv-warn rv-fold" : "rv-fold dim" },
                el("summary", {}, `${w.level === "warn" ? "⚠" : "ℹ"} ${w.title}`),
                el("p", {}, w.text)
              )
            : el(
                "div",
                { class: w.level === "warn" ? "rv-warn" : "dim" },
                `${w.level === "warn" ? "⚠" : "ℹ"} ${w.text}`
              )
        ),
        el("h3", {}, "Pasos"),
        stepsList,
        check
      );

      // ---- Telegram: token de bot, no OAuth ----
      if (p.kind === "bot") {
        const tok = el("input", { id: "tg-t", type: "password", autocomplete: "off", placeholder: "123456789:AAH…" }),
          chat = el("input", { id: "tg-c", type: "text", placeholder: "-1001234567890 o @micanal" }),
          list = el("div", { role: "radiogroup", "aria-label": "Chats encontrados" });
        const find = el(
          "button",
          {
            onclick: async () => {
              say("Buscando…");
              try {
                const r = await post("/v1/admin/oauth/telegram/check", { botToken: tok.value.trim() });
                say(
                  `Bot @${r.bot} correcto.${r.chats.length ? " Elige el chat:" : " No hay chats recientes: escribe un mensaje en el canal y vuelve a buscar, o pon el id a mano."}`
                );
                list.replaceChildren(
                  ...r.chats.map((c) =>
                    el(
                      "label",
                      { class: "rv-t" },
                      el("input", {
                        type: "radio",
                        name: "tgc",
                        onchange: () => {
                          chat.value = String(c.id);
                        }
                      }),
                      el("strong", {}, c.name),
                      el("span", { class: "dim" }, `${c.type} · ${c.id}`)
                    )
                  )
                );
              } catch (e) {
                say(e.message, true);
              }
            }
          },
          "Buscar chats"
        );
        const save = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              try {
                const r = await post("/v1/admin/oauth/telegram", {
                  botToken: tok.value.trim(),
                  chatId: chat.value.trim()
                });
                say(`✔ Conectado: ${r.accounts[0].label}. Esta cuenta ya está activa.`);
              } catch (e) {
                say(e.message, true);
              }
            }
          },
          "Guardar cuenta"
        );
        return el(
          "div",
          {},
          head,
          el("div", { class: "vm-f" }, el("label", { for: "tg-t", class: "vm-l" }, "Token del bot"), tok),
          el("div", { class: "row" }, find),
          list,
          el(
            "div",
            { class: "vm-f" },
            el("label", { for: "tg-c", class: "vm-l" }, "Chat (id numérico o @canal)"),
            chat
          ),
          status,
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), save)
        );
      }

      // ---- OAuth ----
      const f = p.fields,
        idIn = el("input", {
          id: "cn-id",
          type: "text",
          autocomplete: "off",
          value: p.clientId || "",
          spellcheck: "false"
        });
      const secIn = el("input", {
        id: "cn-sec",
        type: "password",
        autocomplete: "new-password",
        placeholder: p.hasSecret ? "•••••••• (guardado; escribe uno nuevo para cambiarlo)" : ""
      });
      const pub = f.secret === "optional" ? el("input", { id: "cn-pub", type: "checkbox" }) : null;
      const label = el("input", {
        id: "cn-label",
        type: "text",
        maxlength: 60,
        value: reconnectLabel || "",
        placeholder: "(opcional) nombre de la cuenta"
      });
      const connectBtn = el(
        "button",
        { class: "on", disabled: p.configured ? null : "", onclick: () => start() },
        `Conectar con ${p.name}`
      );
      const saveBtn = el(
        "button",
        {
          onclick: async () => {
            try {
              const r = await api(`/v1/admin/oauth/apps/${p.id}`, {
                method: "PUT",
                body: JSON.stringify({
                  clientId: idIn.value.trim(),
                  ...(secIn.value.trim() ? { clientSecret: secIn.value.trim() } : {}),
                  ...(pub?.checked ? { clearSecret: true } : {})
                })
              });
              secIn.value = "";
              p.configured = true;
              p.hasSecret = r.hasSecret;
              connectBtn.disabled = false;
              say("✔ Credenciales guardadas (cifradas). Ya puedes pulsar «Conectar».");
            } catch (e) {
              say(e.message, true);
            }
          }
        },
        "Guardar credenciales"
      );

      const start = async () => {
        say("Abriendo la ventana de la red…");
        try {
          const r = await post("/v1/admin/oauth/start", {
            platform: p.id,
            ...(label.value.trim() ? { label: label.value.trim() } : {})
          });
          if (r.insecureRedirect) {
            // no se abre TikTok a ciegas: con una app Web (https obligatorio) acabaría en «client_key» sin explicación
            const goOn = await confirmDialog(
              r.redirectProblem === "https_loopback"
                ? "https hacia tu equipo no puede funcionar"
                : "La Redirect URI no es https",
              r.redirectProblem === "https_loopback"
                ? `Se enviaría «${r.redirectUri}», pero el panel solo habla http (no tiene certificado): aunque TikTok la aceptara, el navegador no podría abrirla. Quita OAUTH_REDIRECT_BASE de docker.env o .env, pon OAUTH_RELAY_URL (la dirección de docs/oauth.html en GitHub Pages), reinicia y registra esa dirección en TikTok (plataforma Web).`
                : `Se enviaría «${r.redirectUri}». Si tu app de TikTok es Web (su Login Kit te pide direcciones https), TikTok la rechazará con un error «client_key». Configura OAUTH_RELAY_URL en docker.env o .env (la dirección de docs/oauth.html en GitHub Pages), reinicia y registra esa misma dirección en TikTok. Continúa solo si tu app es de tipo Desktop.`,
              "Continuar igualmente"
            );
            if (!goOn) {
              say("Conexión cancelada: configura el relé https (OAUTH_RELAY_URL) y vuelve a pulsar «Conectar».", true);
              return;
            }
          }
          window.open(r.url, "_blank", "noopener,noreferrer,width=520,height=760");
          say(
            el(
              "span",
              {},
              el("span", { class: "vm-spin" }),
              " Esperando a que aceptes los permisos en la otra ventana… (si no se abrió, ",
              el("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, "ábrela aquí ↗"),
              ")",
              r.clientKeyHint
                ? el(
                    "div",
                    { class: "dim" },
                    `Se envió ${p.fields?.idLabel || "la clave"}: ${r.clientKeyHint}. Si la red dice que no reconoce la clave, comprueba que es esa.`
                  )
                : null,
              r.redirectUri
                ? el(
                    "div",
                    { class: "dim" },
                    `Redirect URI enviada: ${r.redirectUri} (debe estar registrada tal cual en la red).`
                  )
                : null,
              r.scopes ? el("div", { class: "dim" }, `Permisos pedidos: ${r.scopes.join(", ")}.`) : null,
              ...(r.warnings || []).map((w) => el("div", { class: "rv-warn" }, `⚠ ${w}`))
            )
          );
          const t0 = Date.now();
          clearInterval(poll);
          let asking = false; // sin solapes si una consulta tarda más que el intervalo
          poll = setInterval(async () => {
            if (asking) return;
            if (Date.now() - t0 > 600000) {
              clearInterval(poll);
              say("Se agotó el tiempo: vuelve a pulsar «Conectar».", true);
              return;
            }
            asking = true;
            try {
              const s = await api(`/v1/admin/oauth/status/${r.state}`);
              if (s.status === "done") {
                clearInterval(poll);
                say(
                  `✔ Conectado: ${s.accounts.map((a) => a.label).join(", ")}. Nace desactivada: actívala en la lista cuando quieras publicar.`
                );
                connectBtn.disabled = true;
              } else if (s.status === "error") {
                clearInterval(poll);
                say(s.error, true);
              } else if (s.status === "choose") {
                clearInterval(poll);
                choose(r.state, s.choices);
              }
            } catch (e) {
              clearInterval(poll);
              say(e.message, true);
            } finally {
              asking = false;
            }
          }, 1500);
        } catch (e) {
          say(e.message, true);
        }
      };
      const choose = (state, choices) => {
        const rows = choices.map((c) => {
          const fb = el("input", { type: "checkbox", id: `fb-${c.pageId}`, checked: "" }),
            ig = c.instagram ? el("input", { type: "checkbox", id: `ig-${c.pageId}`, checked: "" }) : null;
          return {
            c,
            fb,
            ig,
            node: el(
              "div",
              { class: "rv-t on" },
              el("strong", {}, c.name),
              el("label", { for: `fb-${c.pageId}` }, fb, " Facebook"),
              c.instagram
                ? el("label", { for: `ig-${c.pageId}` }, ig, ` Instagram @${c.instagram.username}`)
                : el("span", { class: "dim" }, "sin Instagram profesional vinculado")
            )
          };
        });
        say(
          el(
            "div",
            {},
            el("strong", {}, "Elige qué vincular"),
            rows.map((r) => r.node),
            el(
              "button",
              {
                class: "on",
                onclick: async () => {
                  try {
                    const r = await post(`/v1/admin/oauth/${state}/select`, {
                      selection: rows
                        .filter((x) => x.fb.checked || x.ig?.checked)
                        .map((x) => ({ pageId: x.c.pageId, facebook: x.fb.checked, instagram: !!x.ig?.checked }))
                    });
                    say(
                      `✔ Conectado: ${r.accounts.map((a) => a.label).join(", ")}. Nacen desactivadas: actívalas en la lista.`
                    );
                  } catch (e) {
                    say(e.message, true);
                  }
                }
              },
              "Vincular lo marcado"
            )
          )
        );
      };
      return el(
        "div",
        {},
        head,
        el("h3", {}, "URL de redirección"),
        el("p", { class: "dim" }, "Regístrala tal cual (debe coincidir exactamente) en la consola de la red:"),
        el(
          "div",
          { class: "row" },
          el("code", { class: "fm-url" }, p.redirectUri),
          el("button", { onclick: () => copy(p.redirectUri) }, "Copiar")
        ),
        el("h3", {}, "Credenciales de tu app"),
        el("div", { class: "vm-f" }, el("label", { for: "cn-id", class: "vm-l" }, f.idLabel), idIn),
        el(
          "div",
          { class: "vm-f" },
          el(
            "label",
            { for: "cn-sec", class: "vm-l" },
            f.secretLabel,
            f.secret === "optional" ? el("span", { class: "dim" }, " · opcional") : null
          ),
          secIn
        ),
        pub
          ? el(
              "label",
              { class: "row", for: "cn-pub" },
              pub,
              "Mi app es pública (no tiene secreto): borrar el guardado"
            )
          : null,
        el("div", { class: "row" }, saveBtn),
        el("h3", {}, "Conectar"),
        el("div", { class: "vm-f" }, el("label", { for: "cn-label", class: "vm-l" }, "Nombre de la cuenta"), label),
        status,
        el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), connectBtn)
      );
    },
    { wide: true }
  );
  return result.then((v) => {
    clearInterval(poll);
    return v;
  });
}

function table(head, rows, caption) {
  // región con desplazamiento horizontal y foco: en pantallas estrechas la tabla se desliza sin romper la página (WCAG 1.4.10)
  return el(
    "div",
    { class: "tbl-scroll", role: "region", "aria-label": caption || "Tabla", tabindex: "0" },
    el(
      "table",
      {},
      caption ? el("caption", { class: "sr" }, caption) : null,
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          head.map((h) => el("th", { scope: "col" }, h))
        )
      ),
      el(
        "tbody",
        {},
        rows.map((r) =>
          el(
            "tr",
            {},
            r.map((c) => el("td", {}, c))
          )
        )
      )
    )
  );
}
function decideRow(id, kind) {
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
/** Resolver a mano una publicación en duda: se indica si SE PUBLICÓ (con su ID remoto) o no, tras comprobarlo en la red. */
async function resolveManual(id) {
  const r = await dialog("Resolver publicación en duda", (close) => {
    const sel = el(
      "select",
      { id: "rs-o", "aria-label": "Resultado" },
      el("option", { value: "published" }, "Sí, se publicó"),
      el("option", { value: "failed" }, "No, no se publicó")
    );
    const rid = el("input", { id: "rs-id", type: "text", maxlength: 200, autocomplete: "off" });
    const idRow = el(
      "div",
      { class: "vm-f" },
      el("label", { for: "rs-id", class: "vm-l" }, "ID remoto de la publicación"),
      rid
    );
    sel.addEventListener("change", () => {
      idRow.hidden = sel.value !== "published";
    });
    return el(
      "form",
      {
        onsubmit: (e) => {
          e.preventDefault();
          if (sel.value === "published" && !rid.value.trim()) {
            rid.setAttribute("aria-invalid", "true");
            rid.focus();
            return;
          }
          close({ outcome: sel.value, remoteId: rid.value.trim() });
        }
      },
      el(
        "p",
        { class: "dim" },
        "Comprueba en la red social si el vídeo está publicado. Nunca se reintenta a ciegas para no duplicar."
      ),
      el("div", { class: "vm-f" }, el("label", { for: "rs-o", class: "vm-l" }, "¿Se publicó?"), sel),
      idRow,
      el(
        "div",
        { class: "dlg-actions" },
        el("button", { type: "button", onclick: () => close(null) }, "Cancelar"),
        el("button", { type: "submit", class: "on" }, "Guardar")
      )
    );
  });
  if (!r) return;
  await act(
    () =>
      post(
        `/v1/publications/${id}/resolve`,
        r.outcome === "published" ? { outcome: "published", remoteId: r.remoteId } : { outcome: "failed" }
      ),
    "Resuelto"
  );
}
async function act(fn, ok) {
  try {
    await fn();
    toast(ok);
    await render();
  } catch (e) {
    toast(e.message, true);
  }
}

function buildNav() {
  const nav = $("#side");
  nav.replaceChildren();
  for (const [group, items] of NAV) {
    const id = `g-${group}`;
    nav.append(
      el(
        "div",
        { role: "group", "aria-labelledby": id },
        el("p", { class: "side-h", id }, group),
        el(
          "ul",
          { class: "side-g" },
          items.map(([t, label]) =>
            el(
              "li",
              {},
              el(
                "button",
                {
                  "data-tab": t,
                  "aria-current": t === tab ? "page" : null,
                  onclick: () => {
                    tab = t;
                    render({ focus: true });
                  }
                },
                svg(
                  "svg",
                  {
                    viewBox: "0 0 24 24",
                    class: "ni",
                    fill: "none",
                    stroke: "currentColor",
                    "stroke-width": 2,
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round",
                    "aria-hidden": "true",
                    focusable: "false"
                  },
                  svg("path", { d: ICONS[t] })
                ),
                el("span", {}, label),
                t === "revision" || t === "publicaciones"
                  ? el("span", { class: "nbadge", hidden: badges[t] ? null : "" }, badges[t] || "")
                  : null
              )
            )
          )
        )
      )
    );
  }
  // en móvil el menú es una tira con scroll: la sección activa queda a la vista
  queueMicrotask(() =>
    document.querySelector('#side [aria-current="page"]')?.scrollIntoView?.({ inline: "center", block: "nearest" })
  );
}
const go = (t) => {
  tab = t;
  render({ focus: true });
};

/** Paleta «Ir a…» (Ctrl+K): salta a cualquier sección o acción escribiendo unas letras. */
function openPalette() {
  const cmds = [
    ...NAV.flatMap(([g, it]) => it.map(([t, l]) => ({ label: l, hint: g, run: () => go(t) }))),
    { label: "Ayuda y atajos", hint: "Ayuda", run: () => openHelp() },
    { label: `Cambiar tema (ahora: ${prefs.theme})`, hint: "Preferencias", run: cycleTheme },
    { label: `${prefs.keys ? "Desactivar" : "Activar"} atajos de una tecla`, hint: "Preferencias", run: toggleKeys }
  ];
  return dialog("Ir a…", (close) => {
    const q = el("input", {
        type: "search",
        "aria-label": "Buscar sección o acción",
        placeholder: "Escribe para filtrar…",
        autocomplete: "off",
        autofocus: ""
      }),
      list = el("div", { class: "pal-list", role: "list" });
    const paint = () => {
      const n = q.value.toLowerCase();
      list.replaceChildren(
        ...cmds
          .filter((c) => !n || `${c.label} ${c.hint}`.toLowerCase().includes(n))
          .map((c) =>
            el(
              "div",
              { role: "listitem" },
              el(
                "button",
                {
                  onclick: () => {
                    close(true);
                    setTimeout(c.run, 0);
                  }
                },
                el("span", {}, c.label),
                el("span", { class: "dim" }, c.hint)
              )
            )
          )
      );
    };
    q.addEventListener("input", paint);
    paint();
    q.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        list.querySelector("button")?.focus();
      }
      if (e.key === "Enter") {
        list.querySelector("button")?.click();
      }
    });
    list.addEventListener("keydown", (e) => {
      const bs = [...list.querySelectorAll("button")],
        i = bs.indexOf(document.activeElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        bs[Math.min(bs.length - 1, i + 1)]?.focus();
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        (i <= 0 ? q : bs[i - 1]).focus();
      }
    });
    return el(
      "div",
      {},
      q,
      list,
      el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cerrar"))
    );
  });
}
function openHelp() {
  return dialog("Ayuda y atajos", (close) =>
    el(
      "div",
      {},
      el(
        "p",
        {},
        "Los atajos de una sola tecla solo funcionan cuando el foco no está en un campo de texto. Puedes desactivarlos con el botón «Atajos» de la cabecera."
      ),
      el(
        "dl",
        { class: "help-k" },
        ...[
          ["Ctrl K", "Ir a cualquier sección o acción"],
          ["?", "Esta ayuda"],
          ["/", "Buscar (en Feeds)"],
          ["A", "Aprobar (en Revisión)"],
          ["R", "Rechazar; hay que pulsarlo dos veces (en Revisión)"],
          ["E", "Abrir el editor completo (en Revisión)"],
          ["→", "Saltar al siguiente (en Revisión)"],
          ["Esc", "Cerrar diálogos y paneles"]
        ].flatMap(([k, d]) => [el("dt", {}, el("kbd", {}, k)), el("dd", {}, d)])
      ),
      el(
        "p",
        { class: "dim" },
        "Todo el panel se puede usar solo con teclado: Tab avanza, Mayús+Tab retrocede, Enter y Espacio activan. «Saltar al contenido» aparece con el primer Tab."
      ),
      el("div", { class: "dlg-actions" }, el("button", { class: "on", onclick: () => close(true) }, "Entendido"))
    )
  );
}
const cycleTheme = () => {
  prefs.theme = { auto: "light", light: "dark", dark: "auto" }[prefs.theme];
  savePrefs();
  applyPrefs();
  toast(`Tema: ${{ auto: "automático (el del sistema)", light: "claro", dark: "oscuro" }[prefs.theme]}`);
};
const toggleKeys = () => {
  prefs.keys = !prefs.keys;
  savePrefs();
  applyPrefs();
  toast(prefs.keys ? "Atajos de una tecla activados" : "Atajos de una tecla desactivados");
};

let loginError = "",
  lastShown = "",
  firstRender = true;
async function render({ focus = false } = {}) {
  const view = $("#view"),
    h1 = $("#h1"),
    side = $("#side");
  applyPrefs();
  for (const id of ["logout", "btn-palette", "btn-keys", "btn-theme", "btn-help"])
    $(`#${id}`).hidden = !key && id !== "btn-theme";
  modelsUi.start();
  $("#app").classList.toggle("nokey", !key);
  side.hidden = !key;
  $("#btn-theme").hidden = false;
  if (!key) {
    document.title = "Acceso · Community Manager Spread";
    h1.textContent = "Acceso";
    const input = el("input", {
      id: "key-in",
      type: "password",
      autocomplete: "current-password",
      "aria-describedby": "key-help",
      "aria-invalid": loginError ? "true" : null,
      required: ""
    });
    const submit = () => {
      key = input.value.trim();
      store.set(key);
      loginError = "";
      render({ focus: true });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
    const form = el(
      "form",
      {
        class: "login",
        onsubmit: (e) => {
          e.preventDefault();
          submit();
        }
      },
      loginError ? el("p", { role: "alert", class: "FAILED login-err" }, loginError) : null,
      el(
        "label",
        { for: "key-in", class: "login-l" },
        "API KEY ",
        el("span", { class: "dim" }, "(clave de .env o docker.env)")
      ),
      input,
      el("p", { class: "dim login-hint", id: "key-help" }, "Solo se guarda en esta pestaña."),
      el("button", { class: "on", type: "submit" }, "Entrar")
    );
    view.replaceChildren(
      el("img", { src: "/admin/logo.png", alt: "Community Manager Spread", class: "login-logo", width: "300" }),
      form
    );
    if (focus || loginError) input.focus();
    return;
  }
  buildNav();
  setRoute(tab, tab === "videos" ? deepLink.video : null, firstRender);
  firstRender = false;
  if (lastShown !== tab) {
    view.classList.remove("enter");
    void view.offsetWidth;
    view.classList.add("enter");
    lastShown = tab;
  } // animación de entrada solo al cambiar de página
  document.title = `${LABEL[tab]} · Community Manager Spread`;
  h1.textContent = LABEL[tab];
  api("/v1/admin/queue")
    .then((q) => {
      badge(q.items.length);
      setBadge(
        "publicaciones",
        q.publications ? q.publications.failed + q.publications.unknown + (q.publications.articlesFailed || 0) : 0
      );
    })
    .catch(() => undefined);
  api("/v1/admin/overview")
    .then((o) => {
      const b = $("#build");
      if (b) b.textContent = `panel ${o.panel?.build ?? "?"}`;
      // si el servidor se actualizó mientras esta pestaña seguía abierta, el panel que ves es el antiguo: se avisa una sola vez
      const nb = o.panel?.build;
      if (nb) {
        if (loadedBuild === undefined) loadedBuild = nb;
        else if (nb !== loadedBuild && !staleWarned) {
          staleWarned = true;
          toast("Hay una versión nueva del panel: recarga la página (Ctrl+F5) para usarla.", true);
        }
      }
    })
    .catch(() => undefined);
  view.firstChild?.cleanup?.();
  $("#main").classList.toggle("wide", tab === "feeds");
  view.setAttribute("aria-busy", "true");
  try {
    const review = tab === "revision" ? deepLink.review : null;
    deepLink.review = null;
    view.replaceChildren(await views[tab](review ? { focus: review } : undefined));
  } catch (e) {
    if (!key) return;
    view.replaceChildren(el("p", { class: "FAILED", role: "alert" }, e.message));
  }
  view.removeAttribute("aria-busy");
  if (focus) h1.focus(); // al cambiar de sección el foco va al título: el lector de pantalla anuncia dónde estás
}
window.addEventListener("hashchange", () => {
  // Atrás/Adelante o enlace pegado
  if (location.hash === curHash || !key) return;
  const r = routeOf(location.hash);
  if (!r) return;
  tab = r.t;
  deepLink.video = r.id;
  curHash = location.hash;
  render({ focus: true });
});
$("#logout").addEventListener("click", () => {
  key = "";
  store.set("");
  loginError = "";
  render({ focus: true });
});
$("#btn-theme").addEventListener("click", cycleTheme);
$("#btn-keys").addEventListener("click", toggleKeys);
$("#btn-help").addEventListener("click", openHelp);
$("#btn-palette").addEventListener("click", openPalette);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && key) {
    e.preventDefault();
    openPalette();
    return;
  }
  const typing =
    ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.querySelector("dialog[open]");
  if (e.key === "?" && !typing && key) {
    e.preventDefault();
    openHelp();
  }
});
render();
