import { api, post } from "../../../core/api.js";

export const MODES = () => [
  ["catalog", "Catálogo de feeds"],
  ["mine", "Mis feeds"],
  ["url", "URL"],
  ["topic", "Tema"],
  ["sports", "Deportes"],
  ["text", "Mi propio texto"]
];

export const SORTS = () => [
  ["grade", "Nota (mejores primero)"],
  ["category", "Categoría"],
  ["title", "Nombre (A–Z)"],
  ["country", "País o tema"]
];

export const CAT_ES = () => ({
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
});

export const catName = (NV, c) => NV.CAT_ES[c] || c;

export const loadFeeds = async (NV) => {
  const u = new URLSearchParams({ grade: "usable", size: "30", sort: NV.W.sort });
  if (NV.W.q) u.set("q", NV.W.q);
  if (NV.W.category) u.set("category", NV.W.category);
  if (NV.W.mode === "mine") {
    u.set("subscribed", "1");
    u.set("grade", "all");
  }
  const r = await api(`/v1/admin/feeds?${u}`);
  NV.W.feeds = r.items;
  NV.W.cats = r.categories;
};

export const openFeed = (NV, body) =>
  NV.go(async () => {
    NV.W.items = (await post("/v1/admin/sources/feed", body)).items;
    NV.W.step = "pick";
    if (!NV.W.items.length) throw new Error("El feed no tiene entradas.");
  });

export const openArticle = (NV, token) =>
  NV.go(async () => {
    NV.W.art = await post("/v1/admin/sources/resolve", { token });
    NV.W.step = "confirm";
  });
