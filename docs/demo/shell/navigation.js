/** Interfaz de navegación: menú, paleta de comandos, ayuda y pintado de la sección (registra `render` en core/router). */
import { api } from "../core/api.js";
import { $, ICONS, dialog, el, svg, toast } from "../core/dom.js";
import { applyPrefs, cycleTheme, prefs, toggleKeys } from "../core/prefs.js";
import { LABEL, NAV, badge, badges, deepLink, go, onRender, setBadge, setRoute } from "../core/router.js";
import { store, ui } from "../core/state.js";
import { modelsUi } from "../features/shared/index.js";
import { views } from "./views.js";

export function buildNav() {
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
                  "aria-current": t === ui.tab ? "page" : null,
                  onclick: () => {
                    ui.tab = t;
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

/** Paleta «Ir a…» (Ctrl+K): salta a cualquier sección o acción escribiendo unas letras. */
export function openPalette() {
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

export function openHelp() {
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

export async function render({ focus = false } = {}) {
  const view = $("#view"),
    h1 = $("#h1"),
    side = $("#side");
  applyPrefs();
  for (const id of ["logout", "btn-palette", "btn-keys", "btn-theme", "btn-help"])
    $(`#${id}`).hidden = !ui.key && id !== "btn-theme";
  modelsUi.start();
  $("#app").classList.toggle("nokey", !ui.key);
  side.hidden = !ui.key;
  $("#btn-theme").hidden = false;
  if (!ui.key) {
    document.title = "Acceso · Community Manager Spread";
    h1.textContent = "Acceso";
    const input = el("input", {
      id: "key-in",
      type: "password",
      autocomplete: "current-password",
      "aria-describedby": "key-help",
      "aria-invalid": ui.loginError ? "true" : null,
      required: ""
    });
    const submit = () => {
      ui.key = input.value.trim();
      store.set(ui.key);
      ui.loginError = "";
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
      ui.loginError ? el("p", { role: "alert", class: "FAILED login-err" }, ui.loginError) : null,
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
    if (focus || ui.loginError) input.focus();
    return;
  }
  buildNav();
  setRoute(ui.tab, ui.tab === "videos" ? deepLink.video : null, ui.firstRender);
  ui.firstRender = false;
  if (ui.lastShown !== ui.tab) {
    view.classList.remove("enter");
    void view.offsetWidth;
    view.classList.add("enter");
    ui.lastShown = ui.tab;
  } // animación de entrada solo al cambiar de página
  document.title = `${LABEL[ui.tab]} · Community Manager Spread`;
  h1.textContent = LABEL[ui.tab];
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
        if (ui.loadedBuild === undefined) ui.loadedBuild = nb;
        else if (nb !== ui.loadedBuild && !ui.staleWarned) {
          ui.staleWarned = true;
          toast("Hay una versión nueva del panel: recarga la página (Ctrl+F5) para usarla.", true);
        }
      }
    })
    .catch(() => undefined);
  view.firstChild?.cleanup?.();
  $("#main").classList.toggle("wide", ui.tab === "feeds");
  view.setAttribute("aria-busy", "true");
  try {
    const review = ui.tab === "revision" ? deepLink.review : null;
    deepLink.review = null;
    view.replaceChildren(await views[ui.tab](review ? { focus: review } : undefined));
  } catch (e) {
    if (!ui.key) return;
    view.replaceChildren(el("p", { class: "FAILED", role: "alert" }, e.message));
  }
  view.removeAttribute("aria-busy");
  if (focus) h1.focus(); // al cambiar de sección el foco va al título: el lector de pantalla anuncia dónde estás
}

// core/router delega aquí el pintado de la sección
onRender(render);
