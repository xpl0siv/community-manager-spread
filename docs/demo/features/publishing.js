/** Contexto de distribución: publicaciones, reintentos, reconciliación y TikTok. */
import { act, api, post } from "../core/api.js";
import { bar, dialog, el, table, toast } from "../core/dom.js";
import { ago, tag, when } from "../core/format.js";
import { deepLink, render, setBadge } from "../core/router.js";
import { ui } from "../core/state.js";

/** Resolver a mano una publicación en duda: se indica si SE PUBLICÓ (con su ID remoto) o no, tras comprobarlo en la red. */
export async function resolveManual(id) {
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

export async function publicaciones() {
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
                p.remote_url ? link(p.remote_url) : p.last_error || (p.status === "PUBLISHED" ? publishedNote(p) : ""),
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
                  ui.tab = "videos";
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
      (v ? items.filter((p) => p.status === v).length : items.length) + (!v || v === "FAILED" ? fails.items.length : 0);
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
}
