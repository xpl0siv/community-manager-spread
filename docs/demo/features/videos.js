/** Contexto de vídeo: editor, render, portada y aprobación. */
import { api, post } from "../core/api.js";
import { bar, el, player, previewImg, toast } from "../core/dom.js";
import { tag } from "../core/format.js";
import { checkNet } from "../core/net.js";
import { deepLink, go, render, setRoute } from "../core/router.js";
import { ui } from "../core/state.js";
import { contrastList, ttKit } from "./shared.js";

export async function videos() {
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
      headers: { "x-api-key": ui.key, "content-type": file.type },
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
                  ui.tab = "nueva";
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
                      ui.tab = "revision";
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
}
