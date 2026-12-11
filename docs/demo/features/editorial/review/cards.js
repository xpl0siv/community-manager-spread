import { toggleIn } from "../../../core/state.js";
import { post } from "../../../core/api.js";
import { el, player, toast } from "../../../core/dom.js";
import { tag } from "../../../core/format.js";

export const field = (RV, label, node, hint) =>
  el(
    "label",
    { class: "vm-f" },
    el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
    node
  );

export const scriptCard = (RV, it) => {
  const ti = el("input", { type: "text", maxlength: 100, value: RV.S.draft.title, class: "rv-title" });
  ti.addEventListener("input", () => {
    RV.S.draft.title = ti.value;
  });
  const ta = el("textarea", { rows: 9, maxlength: 2500 });
  ta.value = RV.S.draft.script;
  const cnt = el("span", { class: "dim" });
  const upd = () => {
    const w = RV.S.draft.script.split(/\s+/).filter(Boolean).length;
    cnt.textContent = `${w} palabras · ≈ ${Math.round(w / 2.8)} s de voz`;
  };
  upd();
  ta.addEventListener("input", () => {
    RV.S.draft.script = ta.value;
    upd();
  });
  return el(
    "div",
    { class: "card rv-card" },
    el(
      "div",
      { class: "row" },
      el("span", { class: "tag" }, RV.S.d.category),
      it.needsReview ? tag("REVISIÓN RECOMENDADA") : null,
      RV.S.d.sourceUrl
        ? el("a", { class: "btn", href: RV.S.d.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, "Ver fuente")
        : null
    ),
    RV.field("Título", ti),
    RV.field("Guion de locución", ta, "puedes editarlo antes de aprobar"),
    cnt,
    // voz de la narración: se elige aquí y viaja con la aprobación al render (TTS)
    RV.field(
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
              checked: RV.S.draft.voice === v ? "" : null,
              onchange: () => {
                RV.S.draft.voice = v;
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
    RV.S.d.reasons.length
      ? el(
          "div",
          { class: "rv-warn" },
          RV.S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))
        )
      : null,
    RV.S.d.notes.length
      ? el(
          "div",
          { class: "dim" },
          RV.S.d.notes.map((n) => el("div", {}, `ℹ ${n}`))
        )
      : null,
    RV.S.d.reasons.length || RV.S.d.notes.length ? RV.fixBox() : null,
    el(
      "p",
      { class: "dim" },
      "Al aprobar se genera la voz y el vídeo; después aparecerá aquí para su aprobación final."
    )
  );
};

/** Corregir los avisos con Ollama: devuelve una propuesta que se acepta o se descarta (nunca se aplica sola). */
export const askFix = async (RV) => {
  RV.S.fix = { busy: true };
  RV.paintBody();
  try {
    RV.S.fix = {
      proposal: await post(`/v1/admin/videos/${RV.S.cur}/fix-warnings`, { script: RV.S.draft.script, hint: RV.S.hint })
    };
  } catch (e) {
    RV.S.fix = null;
    toast(e.message, true);
  }
  RV.paintBody();
};

export const fixBox = (RV) => {
  const f = RV.S.fix;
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
              RV.S.draft.script = r.script;
              RV.S.d.reasons = r.after.reasons;
              RV.S.d.notes = r.after.notes;
              RV.S.fix = null;
              RV.paintBody();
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
              RV.S.fix = null;
              RV.paintBody();
            }
          },
          "Descartar"
        ),
        el("button", { class: "ghost", onclick: RV.askFix }, "Volver a intentarlo")
      )
    );
  }
  const hi = el("input", {
    type: "text",
    maxlength: 300,
    value: RV.S.hint,
    placeholder: "Indicaciones opcionales (p. ej. «más corto», «cita la fuente»)",
    class: "rv-hint",
    disabled: f?.busy ? "" : null
  });
  hi.addEventListener("input", () => {
    RV.S.hint = hi.value;
  });
  return el(
    "div",
    { class: "rv-fix" },
    el(
      "div",
      { class: "row" },
      el(
        "button",
        { disabled: f?.busy ? "" : null, onclick: RV.askFix },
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

export const videoCard = (RV, _it) => {
  const des = el("textarea", { rows: 3, maxlength: 500 });
  des.value = RV.S.draft.description;
  des.addEventListener("input", () => {
    RV.S.draft.description = des.value;
  });
  const hs = el("input", { type: "text", value: RV.S.draft.hashtags, placeholder: "noticias valencia carrilbici" });
  hs.addEventListener("input", () => {
    RV.S.draft.hashtags = hs.value;
  });
  const busyJob = (id) =>
    ["PUBLISHED", "PROCESSING", "UNKNOWN"].includes(RV.S.d.targets.find((t) => t.accountId === id)?.status);
  const tg = (RV.S.d.accounts || [])
    .filter((a) => a.enabled && !busyJob(a.id))
    .map((a) => ({ accountId: a.id, platform: a.platform, label: a.label }));
  return el(
    "div",
    { class: "rv-two" },
    el(
      "div",
      { class: "card rv-media" },
      RV.S.d.video
        ? player({ src: RV.S.d.video.url, poster: RV.S.d.thumbnail?.url, label: `Vídeo: ${RV.S.d.title}` })
        : el("p", { class: "dim" }, "Sin vídeo"),
      RV.S.d.backgrounds.length
        ? el(
            "div",
            { class: "vm-bgs rv-bgs" },
            RV.S.d.backgrounds.map((b) =>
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
      el("h2", {}, RV.S.d.title),
      el(
        "div",
        { class: "row" },
        el("span", { class: "tag" }, RV.S.d.category),
        RV.S.d.video?.durationSec ? el("span", { class: "dim" }, `${RV.S.d.video.durationSec} s`) : null
      ),
      el("h3", { class: "rv-h3" }, "Publicación"),
      tg.length
        ? el(
            "div",
            { class: "rv-targets" },
            tg.map((t) => {
              const cb = el("input", { type: "checkbox", id: `t-${t.accountId}` });
              cb.checked = RV.S.targets.has(t.accountId);
              cb.addEventListener("change", () => {
                toggleIn(RV.S.targets, t.accountId, cb.checked);
                if (cb.checked && t.platform === "tiktok") RV.S.tt.loadCreator(t.accountId);
                RV.S.tt.refresh();
                RV.paintBody();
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
      RV.S.tt.box,
      RV.field("Texto de la publicación", des, "común a todas las redes"),
      RV.field("Etiquetas", hs, "sin #, separadas por espacios"),
      RV.S.d.reasons.length
        ? el(
            "div",
            { class: "rv-warn" },
            RV.S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))
          )
        : null,
      RV.S.d.notes.length
        ? el(
            "div",
            { class: "dim" },
            RV.S.d.notes.map((n) => el("div", {}, `ℹ ${n}`))
          )
        : null
    )
  );
};
