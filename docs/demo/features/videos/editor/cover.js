import { api, post } from "../../../core/api.js";
import { el, previewImg, toast } from "../../../core/dom.js";

/** Forma completa de la respuesta de portadas: se normaliza al recibirla, así el resto del editor no comprueba cada campo. */
const NO_COVERS = Object.freeze({ items: [], selected: null, backgrounds: [], engineReady: false });

export const loadCovers = async (ED, id) => {
  try {
    ED.CV.data = { ...NO_COVERS, ...(await api(`/v1/admin/videos/${id}/covers`)) };
  } catch {
    ED.CV.data = { ...NO_COVERS };
  }
  ED.paint();
};

export const VARIANT_ES = () => ({
  bold: "Impacto",
  split: "Dividida",
  neon: "Neón",
  market: "Bolsa",
  score: "Marcador",
  quake: "Terremoto"
});

export const coverCard = (ED, id) => {
  const c = ED.CV.data;
  if (!ED.d.video) return null;
  if (!c) return el("div", { class: "card dim" }, "Cargando portadas…");
  const ti = el("input", {
    type: "text",
    maxlength: 80,
    value: ED.CV.title,
    "aria-label": "Título que se dibuja sobre la portada"
  });
  ti.addEventListener("input", () => {
    ED.CV.title = ti.value;
  });
  const fmt = el(
    "select",
    { "aria-label": "Formato de la portada" },
    el("option", { value: "wide" }, "Horizontal 16:9 (YouTube)"),
    el("option", { value: "tall" }, "Vertical 9:16")
  );
  fmt.value = ED.CV.format;
  fmt.addEventListener("change", () => {
    ED.CV.format = fmt.value;
  });
  const bg = el(
    "select",
    { "aria-label": "Fondo de la portada" },
    el("option", { value: "auto" }, "Fondo: automático"),
    ...c.backgrounds.map((n) => el("option", { value: String(n) }, `Fondo: foto ${n + 1}`)),
    el("option", { value: "none" }, "Fondo: solo color"),
    ED.CV.bgImg ? el("option", { value: "img" }, "Fondo: imagen elegida") : null
  );
  bg.value = ED.CV.bg;
  bg.addEventListener("change", () => {
    ED.CV.bg = bg.value;
  });
  const gen = el(
    "button",
    {
      class: "on",
      disabled: ED.CV.busy || !c.engineReady ? "" : null,
      onclick: async () => {
        ED.CV.busy = true;
        ED.paint();
        try {
          const body = {
            title: ED.CV.title.trim() || undefined,
            format: ED.CV.format,
            ...(ED.CV.bg === "img" && ED.CV.bgImg
              ? { bgImage: ED.CV.bgImg.body }
              : ED.CV.bg === "none"
                ? { bg: "none" }
                : ED.CV.bg !== "auto" && ED.CV.bg !== "img"
                  ? { bg: Number(ED.CV.bg) }
                  : {})
          };
          ED.CV.data = { ...(await post(`/v1/admin/videos/${id}/covers`, body)), engineReady: true };
          toast("Portadas generadas: elige la que más te guste");
        } catch (e) {
          toast(e.message, true);
        }
        ED.CV.busy = false;
        ED.paint();
      }
    },
    ED.CV.busy ? "Generando…" : c.items.length ? "Generar de nuevo" : "Generar portadas"
  );
  const pick = async (it) => {
    try {
      ED.CV.data = {
        ...(await post(`/v1/admin/videos/${id}/covers/select`, {
          variant: it.variant,
          format: it.format,
          title: ED.CV.title
        })),
        engineReady: true
      };
      toast("Miniatura elegida");
    } catch (e) {
      toast(e.message, true);
    }
    ED.paint();
  };
  const shown = c.items.filter((it) => it.format === ED.CV.format);
  // imágenes que se pueden usar de fondo aunque el vídeo no lleve fotos: las elegidas a mano, las propias y las de la búsqueda abierta
  const seenBg = new Set();
  const bgChoices = [
    ...ED.D.pinned.flatMap((p) =>
      p.token
        ? [{ k: `t${p.token}`, body: { token: p.token }, thumb: p.thumb }]
        : p.file
          ? [{ k: `f${p.file}`, body: { file: p.file }, thumb: p.thumb }]
          : p.keep !== undefined && p.keep < 3
            ? [{ k: `k${p.keep}`, body: { pinned: p.keep }, thumb: p.thumb }]
            : []
    ),
    ...(Array.isArray(ED.S.results) ? ED.S.results : []).map((r) => ({
      k: `t${r.token}`,
      body: { token: r.token },
      thumb: r.thumb
    }))
  ].filter((x) => !seenBg.has(x.k) && seenBg.add(x.k));
  const bgStrip =
    bgChoices.length || ED.d.backgrounds.length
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
            ...ED.d.backgrounds.map((b) =>
              el(
                "button",
                {
                  class: `vm-lb ${ED.CV.bg === String(b.n) ? "on" : ""}`,
                  "aria-label": `Usar la foto ${b.n + 1} del render como fondo de la portada`,
                  onclick: () => {
                    ED.CV.bg = String(b.n);
                    ED.paint();
                  }
                },
                el("img", { src: b.url, alt: `Foto ${b.n + 1} del render`, loading: "lazy" })
              )
            ),
            ...bgChoices.map((x) =>
              el(
                "button",
                {
                  class: `vm-lb ${ED.CV.bg === "img" && ED.CV.bgImg && ED.CV.bgImg.k === x.k ? "on" : ""}`,
                  "aria-label": "Usar esta imagen como fondo de la portada",
                  onclick: () => {
                    ED.CV.bg = "img";
                    ED.CV.bgImg = x;
                    ED.paint();
                  }
                },
                previewImg(x.thumb, { alt: "" })
              )
            )
          )
        )
      : el("p", { class: "dim" }, "Sin imágenes todavía: busca o sube una en «Fondos» y aparecerá aquí para elegirla.");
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
    ED.field("Título sobre la portada", ti, "máx. 80 caracteres"),
    el("div", { class: "row" }, fmt, bg, gen),
    bgStrip,
    c.selected && c.thumbUrl
      ? el(
          "figure",
          { class: `cv-preview ${c.selected.format}` },
          el(
            "div",
            { class: "vplay vplay-static" },
            el("img", { src: c.thumbUrl, alt: `Previsualización de la miniatura: ${ED.CV.title}` }),
            el("span", { class: "vplay-btn", "aria-hidden": "true" }, el("span", { class: "vplay-tri" })),
            ED.d.video?.durationSec
              ? el(
                  "span",
                  { class: "vplay-dur" },
                  `${Math.floor(ED.d.video.durationSec / 60)}:${String(Math.round(ED.d.video.durationSec % 60)).padStart(2, "0")}`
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
          `✔ Miniatura elegida: ${ED.VARIANT_ES[c.selected.variant] || c.selected.variant} (${c.selected.format === "tall" ? "vertical" : "horizontal"})`
        )
      : null,
    shown.length
      ? el(
          "div",
          { class: `cv-grid ${ED.CV.format}`, role: "list", "aria-label": "Portadas candidatas" },
          shown.map((it) => {
            const on = c.selected && c.selected.variant === it.variant && c.selected.format === it.format;
            return el(
              "button",
              {
                class: `cv-item ${on ? "on" : ""}`,
                role: "listitem",
                "aria-pressed": on ? "true" : "false",
                title: `Elegir «${ED.VARIANT_ES[it.variant] || it.variant}»`,
                onclick: () => pick(it)
              },
              el("img", { src: it.url, alt: `Portada ${ED.VARIANT_ES[it.variant] || it.variant}`, loading: "lazy" }),
              el("span", { class: "cv-name" }, (on ? "✔ " : "") + (ED.VARIANT_ES[it.variant] || it.variant))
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
                  ED.CV.data = {
                    ...(await api(`/v1/admin/videos/${id}/covers/selected`, { method: "DELETE" })),
                    engineReady: true
                  };
                  toast("Miniatura quitada");
                } catch (e) {
                  toast(e.message, true);
                }
                ED.paint();
              }
            },
            "Quitar miniatura"
          )
        )
      : null
  );
};
