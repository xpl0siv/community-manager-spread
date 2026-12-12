import { el } from "../../core/dom.js";

export const qs = (FM) => {
  const u = new URLSearchParams({
    grade: FM.S.grade,
    sort: FM.S.sort,
    dir: FM.S.dir,
    page: FM.S.page,
    size: FM.S.size
  });
  for (const k of ["q", "group", "lang", "category", "subscribed"]) if (FM.S[k]) u.set(k, FM.S[k]);
  return u.toString();
};

export const gradeBadge = (FM, g) =>
  el("span", { class: `gb g-${g || "none"}`, title: g ? FM.GR[g] : "Sin validar" }, g || "—");

export const days = (FM, d) =>
  d == null
    ? "—"
    : d === 0
      ? "hoy"
      : d < 60
        ? `${d} d`
        : d < 700
          ? `${Math.round(d / 30)} m`
          : `${(d / 365).toFixed(1)} a`;

export const select = (FM, key, label, opts) => {
  const sl = el(
    "select",
    { "aria-label": label },
    el("option", { value: "" }, label),
    opts.map(([v, t]) => el("option", { value: v }, t))
  );
  sl.value = FM.S[key];
  sl.addEventListener("change", () => {
    FM.S[key] = sl.value;
    FM.S.page = 1;
    FM.load();
  });
  return sl;
};

export const th = (FM, key, label, cls) => {
  const on = FM.S.sort === key;
  return el(
    "th",
    { class: cls || "", scope: "col", "aria-sort": on ? (FM.S.dir === "asc" ? "ascending" : "descending") : "none" },
    el(
      "button",
      {
        class: "ghost thb",
        onclick: () => {
          if (FM.S.sort === key) FM.S.dir = FM.S.dir === "asc" ? "desc" : "asc";
          else {
            FM.S.sort = key;
            FM.S.dir = "asc";
          }
          FM.S.page = 1;
          FM.load();
        }
      },
      label,
      el("span", { class: "arrow" }, on ? (FM.S.dir === "asc" ? "▲" : "▼") : "↕")
    )
  );
};
