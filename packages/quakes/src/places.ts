/**
 * Lugares con mapa de localización: ciudades, comunidades/regiones y países que una noticia nombra. Las coordenadas son nuestras
 * (aproximadas, centro del lugar) y el contorno es Natural Earth 1:110m; no se descarga nada. El rótulo que se dibuja es SIEMPRE
 * la palabra literal del texto (regla del proyecto: todo texto del vídeo debe figurar en la fuente).
 */
export interface GeoPlace {
  /** Nombre canónico (solo para registro/avisos; en pantalla va el literal del texto). */
  name: string;
  lat: number;
  lon: number;
  /** Anchura de la ventana del mapa en grados de longitud (cuanto mayor, más contexto). */
  span: number;
  kind: "city" | "region" | "country";
}

type Row = [aliases: string, lat: number, lon: number, span: number, kind: GeoPlace["kind"]];
// alias separados por «|», sin tildes y en minúsculas; la primera es el nombre canónico
const ROWS: Row[] = [
  // ciudades de España
  ["madrid", 40.42, -3.7, 14, "city"],
  ["barcelona", 41.39, 2.17, 14, "city"],
  ["valencia", 39.47, -0.38, 14, "city"],
  ["sevilla", 37.39, -5.99, 14, "city"],
  ["zaragoza", 41.65, -0.88, 14, "city"],
  ["malaga", 36.72, -4.42, 14, "city"],
  ["bilbao", 43.26, -2.93, 14, "city"],
  ["alicante", 38.35, -0.48, 14, "city"],
  ["palma de mallorca|palma", 39.57, 2.65, 14, "city"],
  ["las palmas de gran canaria|las palmas", 28.12, -15.43, 9, "city"],
  ["santa cruz de tenerife", 28.47, -16.25, 9, "city"],
  ["vigo", 42.24, -8.72, 14, "city"],
  ["a coruna|la coruna", 43.37, -8.4, 14, "city"],
  ["granada", 37.18, -3.6, 14, "city"],
  ["valladolid", 41.65, -4.72, 14, "city"],
  ["pamplona", 42.82, -1.64, 14, "city"],
  ["san sebastian|donostia", 43.32, -1.98, 14, "city"],
  ["santander", 43.46, -3.81, 14, "city"],
  ["murcia", 37.99, -1.13, 14, "city"],
  ["cordoba", 37.89, -4.78, 14, "city"],
  ["toledo", 39.86, -4.02, 14, "city"],
  ["ceuta", 35.89, -5.32, 9, "city"],
  ["melilla", 35.29, -2.94, 9, "city"],
  // comunidades y regiones
  ["catalunya|cataluna", 41.8, 1.5, 14, "region"],
  ["andalucia", 37.4, -4.6, 14, "region"],
  ["pais vasco|euskadi", 43.0, -2.6, 12, "region"],
  ["galicia", 42.8, -8.0, 12, "region"],
  ["asturias", 43.3, -5.9, 12, "region"],
  ["cantabria", 43.2, -4.0, 12, "region"],
  ["navarra", 42.7, -1.65, 12, "region"],
  ["aragon", 41.5, -0.9, 14, "region"],
  ["castilla y leon", 41.6, -4.2, 16, "region"],
  ["castilla-la mancha|castilla la mancha", 39.5, -3.0, 16, "region"],
  ["extremadura", 39.2, -6.2, 14, "region"],
  ["comunidad valenciana", 39.4, -0.8, 14, "region"],
  ["region de murcia", 38.0, -1.5, 12, "region"],
  ["la rioja", 42.3, -2.5, 12, "region"],
  ["islas baleares|baleares", 39.6, 2.9, 10, "region"],
  ["islas canarias|canarias", 28.3, -15.8, 10, "region"],
  ["comunidad de madrid", 40.5, -3.7, 12, "region"],
  // europa
  ["espana", 40.2, -3.7, 22, "country"],
  ["portugal", 39.6, -8.0, 16, "country"],
  ["francia", 46.6, 2.5, 22, "country"],
  ["alemania", 51.1, 10.3, 20, "country"],
  ["italia", 42.8, 12.6, 20, "country"],
  ["reino unido", 54.0, -2.5, 22, "country"],
  ["irlanda", 53.3, -8.0, 14, "country"],
  ["paises bajos|holanda", 52.2, 5.3, 12, "country"],
  ["belgica", 50.6, 4.6, 10, "country"],
  ["suiza", 46.8, 8.2, 10, "country"],
  ["austria", 47.6, 14.1, 12, "country"],
  ["polonia", 52.1, 19.4, 18, "country"],
  ["grecia", 39.0, 22.9, 16, "country"],
  ["suecia", 62.0, 15.0, 30, "country"],
  ["noruega", 64.5, 12.0, 34, "country"],
  ["finlandia", 64.0, 26.0, 28, "country"],
  ["ucrania", 49.0, 31.4, 24, "country"],
  ["rumania", 45.9, 25.0, 14, "country"],
  ["turquia", 39.0, 35.2, 26, "country"],
  ["paris", 48.86, 2.35, 14, "city"],
  ["londres", 51.5, -0.12, 14, "city"],
  ["berlin", 52.52, 13.4, 14, "city"],
  ["roma", 41.9, 12.5, 14, "city"],
  ["bruselas", 50.85, 4.35, 12, "city"],
  ["lisboa", 38.72, -9.14, 12, "city"],
  ["amsterdam", 52.37, 4.9, 12, "city"],
  ["kiev|kyiv", 50.45, 30.52, 16, "city"],
  ["moscu", 55.75, 37.62, 20, "city"],
  ["atenas", 37.98, 23.73, 12, "city"],
  ["estambul", 41.0, 28.98, 14, "city"],
  // américa
  ["estados unidos|eeuu|ee uu", 39.5, -98.0, 60, "country"],
  ["mexico", 23.6, -102.5, 40, "country"],
  ["canada", 56.0, -96.0, 80, "country"],
  ["brasil", -10.0, -52.0, 55, "country"],
  ["argentina", -36.0, -64.0, 40, "country"],
  ["chile", -35.0, -71.0, 30, "country"],
  ["colombia", 4.6, -74.0, 26, "country"],
  ["peru", -9.2, -75.0, 28, "country"],
  ["venezuela", 7.0, -66.0, 24, "country"],
  ["cuba", 21.6, -79.0, 16, "country"],
  ["nueva york", 40.71, -74.0, 16, "city"],
  ["washington", 38.9, -77.04, 16, "city"],
  ["los angeles", 34.05, -118.24, 16, "city"],
  ["miami", 25.76, -80.19, 16, "city"],
  ["ciudad de mexico", 19.43, -99.13, 14, "city"],
  ["buenos aires", -34.6, -58.4, 16, "city"],
  ["sao paulo", -23.55, -46.63, 16, "city"],
  ["bogota", 4.71, -74.07, 14, "city"],
  ["lima", -12.05, -77.04, 14, "city"],
  ["caracas", 10.5, -66.9, 14, "city"],
  ["la habana", 23.11, -82.37, 12, "city"],
  // áfrica, asia y oceanía
  ["marruecos", 31.8, -7.1, 20, "country"],
  ["argelia", 28.0, 2.6, 40, "country"],
  ["egipto", 26.8, 30.0, 22, "country"],
  ["sudafrica", -29.0, 24.0, 30, "country"],
  ["nigeria", 9.1, 8.7, 20, "country"],
  ["israel", 31.5, 34.9, 8, "country"],
  ["gaza", 31.4, 34.35, 4, "region"],
  ["iran", 32.4, 53.7, 30, "country"],
  ["irak", 33.2, 43.7, 20, "country"],
  ["arabia saudi|arabia saudita", 24.0, 45.0, 36, "country"],
  ["india", 22.5, 79.0, 46, "country"],
  ["china", 35.0, 103.0, 70, "country"],
  ["japon", 36.2, 138.3, 30, "country"],
  ["corea del sur", 36.5, 127.9, 12, "country"],
  ["rusia", 58.0, 60.0, 120, "country"],
  ["australia", -25.5, 134.0, 60, "country"],
  ["tokio", 35.68, 139.69, 14, "city"],
  ["pekin", 39.9, 116.4, 16, "city"],
  ["shanghai", 31.23, 121.47, 14, "city"],
  ["nueva delhi", 28.61, 77.21, 16, "city"],
  ["dubai", 25.2, 55.27, 12, "city"],
  ["el cairo", 30.04, 31.24, 14, "city"],
  ["jerusalen", 31.77, 35.21, 6, "city"],
  ["sidney", -33.87, 151.21, 16, "city"]
];

const strip = (s: string) => s.normalize("NFC").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");

const RX = ROWS.flatMap(([al, lat, lon, span, kind]) => {
  const names = al.split("|");
  return names.map((n) => ({
    place: { name: names[0]!, lat, lon, span, kind } as GeoPlace,
    rx: new RegExp(`(?<![a-z0-9])${n.replace(/[-.]/g, "\\$&").replace(/ /g, "\\s+")}(?![a-z0-9])`, "g")
  }));
});

export interface PlaceHit {
  place: GeoPlace;
  /** Texto literal tal como aparece en la fuente (con su tilde y mayúsculas). */
  label: string;
  count: number;
}

/** Lugares nombrados en el texto, el más relevante primero (más menciones, el titular pesa doble, y antes en el texto). Exige mayúscula inicial. */
export function placesMentioned(title: string, body: string): PlaceHit[] {
  const t = title.normalize("NFC"),
    b = body.normalize("NFC");
  const out = new Map<string, PlaceHit & { first: number; score: number }>();
  const used = new Map<string, [number, number][]>();
  const scan = (text: string, weight: number, offset: number) => {
    const s = strip(text);
    if (s.length !== text.length) return; // una normalización cambió la longitud: no se arriesga un rótulo mal recortado
    for (const { place, rx } of RX) {
      rx.lastIndex = 0;
      for (let m = rx.exec(s); m; m = rx.exec(s)) {
        const end = m.index + m[0].length,
          seen = used.get(place.name + "|" + offset) ?? [];
        if (seen.some(([a, z]) => m!.index < z && end > a)) continue; // «Palma» dentro de «Palma de Mallorca»: una sola mención
        seen.push([m.index, end]);
        used.set(place.name + "|" + offset, seen);
        const lit = text.slice(m.index, end);
        if (lit[0] !== lit[0]!.toUpperCase() || lit[0] === lit[0]!.toLowerCase()) continue;
        const prev = out.get(place.name);
        if (prev) {
          prev.count++;
          prev.score += weight;
        } else out.set(place.name, { place, label: lit, count: 1, first: offset + m.index, score: weight });
      }
    }
  };
  scan(t, 2, 0);
  scan(b, 1, t.length + 1);
  return [...out.values()]
    .sort((a, c) => c.score - a.score || a.first - c.first)
    .map(({ place, label, count }) => ({ place, label, count }));
}

/** El lugar que merece su mapa: nombrado en el titular o al menos dos veces en el texto. */
export function pickMapPlace(title: string, body: string): PlaceHit | undefined {
  const hits = placesMentioned(title, body);
  const inTitle = (h: PlaceHit) => strip(title).includes(strip(h.label));
  return hits.find((h) => inTitle(h) || h.count >= 2);
}

/**
 * El lugar principal del mapa y los demás lugares (ciudades/regiones) que el MISMO texto nombra cerca de él: si la noticia dice «Ceuta lideró…,
 * seguida de Asturias y Melilla», el mapa de España muestra también esas tres chinchetas con su rótulo literal (máx. 4). Si el principal
 * es una ciudad o región, también lleva su chincheta; un país sin lugares dentro no lleva chincheta de sus subzonas.
 */
export function pickMapScene(title: string, body: string): { main: PlaceHit; pins: PlaceHit[] } | undefined {
  const main = pickMapPlace(title, body);
  if (!main) return undefined;
  const near = placesMentioned(title, body).filter(
    (h) =>
      h.place.name !== main.place.name &&
      h.place.kind !== "country" &&
      Math.abs(h.place.lat - main.place.lat) <= Math.max(main.place.span * 0.6, 6) &&
      Math.abs(h.place.lon - main.place.lon) <= Math.max(main.place.span, 10)
  );
  const pins = main.place.kind === "country" ? near : near.length ? [main, ...near] : [];
  return { main, pins: pins.slice(0, 4) };
}
