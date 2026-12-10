import path from "node:path";
import { resolveIndicator } from "@cms/indicators";
import { resolveArtist } from "@cms/culture";
import { resolveDocsCode } from "@cms/docs";
import { resolveFact } from "@cms/facts";
import { resolveLocal } from "@cms/local";
import { resolvePerson } from "@cms/politics";
import { resolveHackerNews, resolveTech } from "@cms/tech";
import { resolveEuribor, resolveMarketChart } from "@cms/market";
import { geocodeMapPlace, LAND_PATH, OSM_ATTRIBUTION, pickMapScene, placesMentioned, resolveQuake } from "@cms/quakes";
import type { BuildProjectInput } from "@cms/renderer";
import { resolveInside } from "@cms/storage";
import {
  contrastLeader,
  contrastScore,
  fetchBadge,
  hasStandingsIntent,
  resolveGroup,
  resolveRecap,
  resolvePreview,
  resolveVenue,
  resolveMatch,
  resolveMoves,
  resolveRound,
  resolveStandings,
  withBadges
} from "@cms/sports";
import type { Config } from "@cms/config";

type Log = { warn: (obj: object, msg?: string) => void };

/** Qué escena de datos reales lleva el vídeo (como mucho una) y qué debe saber la persona que revisa. */
export interface DataScenes {
  market?: BuildProjectInput["market"];
  score?: BuildProjectInput["score"];
  indicator?: BuildProjectInput["indicator"];
  quake?: BuildProjectInput["quake"];
  map?: BuildProjectInput["map"];
  local?: BuildProjectInput["local"];
  person?: BuildProjectInput["person"];
  rank?: BuildProjectInput["rank"];
  table?: BuildProjectInput["table"];
  round?: BuildProjectInput["round"];
  moves?: BuildProjectInput["moves"];
  crests?: BuildProjectInput["crests"];
  venue?: BuildProjectInput["venue"];
  recap?: BuildProjectInput["recap"];
  preview?: BuildProjectInput["preview"];
  fact?: BuildProjectInput["fact"];
  /** Código literal de la documentación oficial de la herramienta que nombra el guion. */
  code?: BuildProjectInput["code"];
  /** Contradicciones entre el texto y los datos reales: obligan a revisión humana del vídeo. */
  reasons: string[];
  /** Información útil para la revisión (de dónde salen los datos mostrados). */
  notes: string[];
}

export interface DataSceneInput {
  config: Config;
  log: Log;
  id: string;
  root: string;
  imageDir: string;
  nativeReady: boolean;
  fetch?: typeof fetch;
  category?: string;
  title: string;
  script: string;
  description?: string;
  /** Ciudad de la noticia (el lugar que la IA extrajo del texto), para el tiempo o la calidad del aire. */
  place?: string;
}

const es = (n: number) => String(n).replace(".", ",");

/**
 * Elige y descarga la escena de datos reales del vídeo. Prioridad: bolsa/cripto → marcador → indicador → terremoto.
 * Si el texto CONTRADICE al dato real, no se muestra y se deja un motivo de revisión; si algo falla, el vídeo sale igual sin escena.
 */
export async function resolveDataScenes(i: DataSceneInput): Promise<DataScenes> {
  const out: DataScenes = { reasons: [], notes: [] };
  const { config, log, id } = i;
  if (config.RENDER_ENGINE === "hyperframes" || !i.nativeReady) return out;

  const warn = (m: string) => log.warn({ id }, m);
  const body = `${i.script} ${i.description ?? ""}`;
  const cache = (name: string) => resolveInside(i.root, name);

  // 0) euríbor: serie oficial del BCE (antes que la bolsa: es el dato primario, no un agregador)
  if (config.MARKET_DATA) {
    const e = await resolveEuribor(i.title, body, { cacheDir: cache("euribor"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (e) {
      out.market = e;
      out.notes.push(
        `Gráfico del euríbor (${e.name}) con datos del Banco Central Europeo: ${es(Math.round(e.last * 1000) / 1000)} % en ${e.asOf.slice(0, 7)}.`
      );
      return out;
    }
  }

  // 1) bolsa / cripto
  if (config.MARKET_DATA) {
    out.market = await resolveMarketChart(i.title, body, {
      twelveDataKey: config.TWELVEDATA_API_KEY || undefined,
      cacheDir: cache("market"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (out.market) {
      const m = out.market;
      out.notes.push(
        `Gráfico de ${m.ticker} con datos de ${m.source}: ${es(m.changePct)} % en el periodo (cierre ${m.asOf}).`
      );
      if (m.crossCheck === "unavailable")
        out.notes.push(
          `Los datos de ${m.ticker} vienen de una sola fuente no oficial (${m.source}): sin contrastar con una segunda.`
        );
      else if (m.crossCheck === "ok")
        out.notes.push(`Último cierre de ${m.ticker} contrastado con una segunda fuente (Twelve Data).`);
      return out;
    }
  }

  // 1b) tecnología: descargas reales de un paquete de npm (usa la misma escena de gráfico que la bolsa)
  if (config.TECH_DATA && i.category === "technology") {
    const t = await resolveTech(i.title, body, { cacheDir: cache("tech"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (t) {
      out.market = t;
      out.notes.push(
        `Gráfico de ${t.name} (datos de npm): ${es(t.changePct)} % en el periodo${t.version ? ` (última versión ${t.version})` : ""}.`
      );
      return out;
    }
  }

  // 1c) tecnología: la historia de la noticia en la portada real de Hacker News (puesto, puntos y comentarios)
  if (config.TECH_DATA && i.category === "technology") {
    const h = await resolveHackerNews(i.title, body, { cacheDir: cache("hn"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (h) {
      out.rank = h;
      const m = h.rows.find((r) => r.main)!;
      out.notes.push(
        `Portada de ${h.source} (${h.asOf}): «${m.title}» en el puesto ${m.rank} con ${m.points} puntos y ${m.comments} comentarios.`
      );
      return out;
    }
  }

  // 1a) previa con ESTIMACIÓN PROPIA de probabilidades de los próximos partidos (rotulada como tal; no son cuotas ni dato de la fuente)
  if (config.SPORTS_DATA && i.category === "sports") {
    const pv = await resolvePreview(i.title, body, { cacheDir: cache("previews"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (pv) {
      const featured = [...pv.matches].sort((a, b) => Number(b.main) - Number(a.main)).slice(0, 4);
      const matches = await Promise.all(
        featured.map(async (m) => ({
          ...m,
          homeBadgePath: await fetchBadge(m.homeBadge, m.home, cache("badges"), { fetch: i.fetch, log: warn }),
          awayBadgePath: await fetchBadge(m.awayBadge, m.away, cache("badges"), { fetch: i.fetch, log: warn })
        }))
      );
      out.preview = { league: pv.league, method: pv.method, source: pv.source, matches };
      out.notes.push(
        `Previa de ${pv.league}: ${pv.method} Calculada con datos de ${pv.source}; sin lesiones, alineaciones ni forma reciente.`
      );
      return out;
    }
  }

  // 1b) resumen de la jornada («resumen de los partidos de la jornada»): resultados de todos los partidos y, de los destacados, su cronología real
  if (config.SPORTS_DATA && i.category === "sports") {
    const rc = await resolveRecap(i.title, body, { cacheDir: cache("recaps"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (rc) {
      const dl = async <T extends { home: string; away: string; homeBadge?: string; awayBadge?: string }>(m: T) => ({
        ...m,
        homeBadgePath: await fetchBadge(m.homeBadge, m.home, cache("badges"), { fetch: i.fetch, log: warn }),
        awayBadgePath: await fetchBadge(m.awayBadge, m.away, cache("badges"), { fetch: i.fetch, log: warn })
      });
      const weight = (m: (typeof rc.matches)[number]) =>
        (m.main ? 1000 : 0) + (rc.kind === "football" ? m.events.length * 10 : 0) + m.homeScore + m.awayScore;
      const featured = [...rc.matches].sort((a, b) => weight(b) - weight(a)).slice(0, 3);
      const fmt = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
      // la tarjeta de detalle solo aporta si hay cronología o anotadores (la Euroliga solo trae resultados: basta la vista general)
      if (rc.matches.some((m) => m.events.length || m.leaders))
        out.recap = { league: rc.league, source: rc.source, matches: await Promise.all(featured.map(dl)) };
      if (rc.matches.length >= 4) {
        const all = await Promise.all(rc.matches.slice(0, 10).map(dl));
        out.round = {
          league: rc.league,
          season: rc.from === rc.to ? fmt(rc.from) : `del ${fmt(rc.from)} al ${fmt(rc.to)}`,
          round: 0,
          kind: "results",
          source: rc.source,
          matches: all
        };
      }
      out.notes.push(
        `Resumen de ${rc.league} (${rc.from} a ${rc.to}) según ${rc.source}: ${rc.matches.length} partidos; detalle de ${out.recap ? featured.map((m) => `${m.home}-${m.away}`).join(", ") : "ninguno (la fuente solo da resultados)"}. Sin eventos del VAR ni cuotas: solo se comentan si lo dice el texto.`
      );
      return out;
    }
  }

  // 2) marcador de deportes
  // si el texto habla de la tabla («clasificación», «puntos») y no da ningún marcador, manda la clasificación, no el último partido
  const wantsTable =
    hasStandingsIntent(`${i.title} ${i.script}`) &&
    !/(?<![\d,.:])\d{1,3}\s?[-–]\s?\d{1,3}(?![\d,.:])/.test(`${i.title} ${i.script}`);
  if (config.SPORTS_DATA && i.category === "sports" && !wantsTable) {
    const match = await resolveMatch(i.title, i.script, {
      apiKey: config.SPORTSDB_API_KEY,
      cacheDir: cache("sports"),
      indexDir: cache("badges"), // índice local de clubes (npm run sports:warm): sin él se buscan los equipos en la API
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (match) {
      const said = contrastScore(`${i.title} ${i.script}`, match);
      const real = `${match.home} ${match.homeScore}-${match.awayScore} ${match.away}`;
      if (said && !said.ok) {
        out.reasons.push(
          `Contraste: el texto dice ${said.said} pero ${match.source} indica ${real}; no se muestra marcador.`
        );
        warn(`contraste: el texto dice ${said.said} pero ${match.source} indica ${real}; no se muestra marcador`);
      } else {
        out.score = await withBadges(match, cache("badges"), { fetch: i.fetch, log: warn });
        out.notes.push(`Marcador de ${match.source}: ${real} (${match.date}).`);
        // el escudo es lo más importante de la escena: si no se pudo descargar, se avisa a quien revisa
        for (const [team, path] of [
          [match.home, out.score.homeBadgePath],
          [match.away, out.score.awayBadgePath]
        ] as const) {
          if (!path) out.notes.push(`Sin escudo de ${team}: no se pudo descargar; se dibuja con su color e iniciales.`);
        }
        return out;
      }
    }
  }

  // 2a0) ascensos y descensos: «quién subió y quién bajó», con los escudos de los equipos que entran y salen
  if (config.SPORTS_DATA && i.category === "sports") {
    const mv = await resolveMoves(i.title, body, {
      apiKey: config.SPORTSDB_API_KEY,
      cacheDir: cache("moves"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (mv) {
      const dl = (ts: typeof mv.promoted) =>
        Promise.all(
          ts.map(async (t) => ({
            ...t,
            badgePath: await fetchBadge(t.badge, t.name, cache("badges"), { fetch: i.fetch, log: warn })
          }))
        );
      out.moves = { ...mv, promoted: await dl(mv.promoted), relegated: await dl(mv.relegated) };
      out.notes.push(
        `Ascensos y descensos de ${mv.league} ${mv.season} (frente a ${mv.prevSeason}) según ${mv.source}: suben ${mv.promoted.map((t) => t.name).join(", ") || "ninguno"}; bajan ${mv.relegated.map((t) => t.name).join(", ") || "ninguno"}.`
      );
      return out;
    }
  }

  // 2a) jornada de la liga: «resultados de la jornada», «así queda la jornada»… con los escudos de cada partido
  if (config.SPORTS_DATA && i.category === "sports") {
    const rd = await resolveRound(i.title, body, {
      apiKey: config.SPORTSDB_API_KEY,
      cacheDir: cache("rounds"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (rd) {
      const matches = await Promise.all(
        rd.matches.slice(0, 10).map(async (m) => ({
          ...m,
          homeBadgePath: await fetchBadge(m.homeBadge, m.home, cache("badges"), { fetch: i.fetch, log: warn }),
          awayBadgePath: await fetchBadge(m.awayBadge, m.away, cache("badges"), { fetch: i.fetch, log: warn })
        }))
      );
      out.round = { ...rd, matches };
      out.notes.push(
        `Jornada ${rd.round} de ${rd.league} (${rd.kind === "results" ? "resultados" : "próximos partidos"}) según ${rd.source}: ${matches.length} partidos.`
      );
      if (matches.some((m) => !m.homeBadgePath || !m.awayBadgePath))
        out.notes.push("Algún escudo de la jornada no se pudo descargar; se dibuja con iniciales.");
      return out;
    }
  }

  // 2b) clasificación de la liga: noticias que hablan de la tabla, del liderato o de los puntos
  if (config.SPORTS_DATA && i.category === "sports") {
    const st = await resolveStandings(i.title, body, {
      apiKey: config.SPORTSDB_API_KEY,
      cacheDir: cache("standings"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (st) {
      const said = contrastLeader(`${i.title}. ${i.script}`, st);
      if (said && !said.ok) {
        out.reasons.push(
          `Contraste: el texto da por líder a ${said.club} pero ${st.source} lo sitúa en el puesto ${said.real} de ${st.league}; no se muestra la clasificación.`
        );
        warn(`contraste: el texto da por líder a ${said.club} pero ${st.source} lo sitúa ${said.real}º; no se muestra`);
      } else {
        const rows = await Promise.all(
          st.rows.map(async (r) => ({
            ...r,
            badgePath: await fetchBadge(r.badge, r.team, cache("badges"), { fetch: i.fetch, log: warn })
          }))
        );
        out.table = { ...st, rows };
        const lead = rows[0]!;
        out.notes.push(
          `Clasificación de ${st.league}${st.season ? ` (${st.season})` : ""} según ${st.source}: líder ${lead.team} con ${lead.pts} ${st.heads?.[2] === "V" ? "victorias" : "puntos"}${st.source === "TheSportsDB" && st.rows.length < 6 ? " (la clave gratuita solo da las primeras filas)" : ""}.`
        );
        if (rows.some((r) => r.badge && !r.badgePath))
          out.notes.push("Algún escudo no se pudo descargar; se dibuja con iniciales.");
        return out;
      }
    }
  }

  // 2c) grupo de equipos: la noticia habla de tres o más clubes y no hay marcador, jornada ni tabla: se enseñan sus escudos
  if (config.SPORTS_DATA && i.category === "sports") {
    const g = await resolveGroup(i.title, body, {
      apiKey: config.SPORTSDB_API_KEY,
      indexDir: cache("badges"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (g) {
      const teams = await Promise.all(
        g.teams.map(async (t) => ({
          ...t,
          badgePath: await fetchBadge(t.badge, t.name, cache("badges"), { fetch: i.fetch, log: warn })
        }))
      );
      out.crests = { ...g, teams };
      out.notes.push(`Equipos de la noticia (${g.title}): ${teams.map((t) => t.name).join(", ")}.`);
      if (teams.some((t) => !t.badgePath))
        out.notes.push("Algún escudo no se pudo descargar; se dibuja con iniciales.");
      return out;
    }
  }

  // 2d) recinto: trazado real del circuito de F1 nombrado o esquema de la pista/campo del que habla la noticia
  if (config.SPORTS_DATA && i.category === "sports") {
    const v = await resolveVenue(i.title, body, { cacheDir: cache("venues"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (v) {
      out.venue = v;
      out.notes.push(
        `Recinto (${v.title}): ${v.kind === "circuit" ? "trazado real" : "esquema con medidas reglamentarias"} según ${v.source}.`
      );
      return out;
    }
  }

  // 3) indicador económico / social
  if (config.INDICATORS_DATA && (i.category === "economy" || i.category === "society")) {
    const r = await resolveIndicator(i.title, body, { cacheDir: cache("indicators"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (r) {
      const main = r.data.rows.find((x) => x.main)!;
      const real = `${r.data.label} de ${r.data.country}: ${es(main.value)} % (${r.data.period})`;
      if (r.contrast && !r.contrast.ok) {
        out.reasons.push(
          `Contraste: el texto dice ${es(r.contrast.said)} % pero ${r.data.source} indica ${real}; no se muestra el indicador.`
        );
        warn(
          `contraste: el texto dice ${r.contrast.said} % pero ${r.data.source} indica ${real}; no se muestra el indicador`
        );
      } else {
        out.indicator = r.data;
        out.notes.push(`Indicador de ${r.data.source}: ${real}.`);
        return out;
      }
    }
  }

  // 4) terremoto
  if (config.QUAKES_DATA && (i.category === "world" || i.category === "science")) {
    const r = await resolveQuake(i.title, body, { cacheDir: cache("quakes"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (r) {
      const real = `M${es(r.data.mag)} ${r.data.place}`;
      if (r.contrast && !r.contrast.ok) {
        out.reasons.push(
          `Contraste: el texto dice magnitud ${es(r.contrast.said)} pero USGS indica ${real}; no se muestra el mapa.`
        );
        warn(`contraste: el texto dice magnitud ${r.contrast.said} pero USGS indica ${real}; no se muestra el mapa`);
      } else {
        out.quake = { ...r.data, landPath: LAND_PATH };
        out.notes.push(`Mapa del terremoto con datos de USGS: ${real} (${r.data.time}).`);
      }
    }
  }

  // 5) tiempo o calidad del aire de la ciudad (noticias locales)
  if (config.LOCAL_DATA && i.category === "local" && i.place) {
    const r = await resolveLocal(i.title, body, i.place, { cacheDir: cache("local"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (r) {
      const d = r.data;
      if (r.contrast && !r.contrast.ok) {
        const t = d.weather?.temp;
        out.reasons.push(
          `Contraste: el texto dice ${es(r.contrast.said)} grados pero ${d.source} indica ${t !== undefined ? es(Math.round(t)) : "otra temperatura"} °C ahora en ${d.place}; no se muestra la tarjeta del tiempo.`
        );
        warn(
          `contraste: el texto dice ${r.contrast.said} grados pero ${d.source} indica ${t} °C en ${d.place}; no se muestra la tarjeta`
        );
      } else {
        out.local = d;
        out.notes.push(
          d.kind === "air"
            ? `Calidad del aire de ${d.place} según ${d.source}: índice ${d.air?.aqi} (${d.air?.level.label.toLowerCase()}).`
            : `Tiempo de ${d.place} según ${d.source}: ${d.weather ? es(Math.round(d.weather.temp)) : ""} °C, ${d.weather?.label.toLowerCase()}.`
        );
      }
    }
  }

  // 6) política: ficha de la persona que confirma Wikidata (cargo y partido reales; sin foto)
  if (config.POLITICS_DATA && i.category === "politics") {
    const r = await resolvePerson(i.title, body, { cacheDir: cache("politics"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (r) {
      const c = r.card;
      const real = c.office
        ? `${c.office.label}${c.office.sinceYear ? ` desde ${c.office.sinceYear}` : ""}`
        : "sin cargo registrado";
      if (r.contrast && !r.contrast.ok) {
        out.reasons.push(
          `Contraste: el texto llama «${r.contrast.said}» a ${c.name} pero ${c.source} no recoge ese cargo (consta: ${real}); no se muestra la ficha.`
        );
        warn(`contraste: el texto llama ${r.contrast.said} a ${c.name} pero ${c.source} no recoge ese cargo`);
      } else {
        out.person = {
          qid: c.qid,
          name: c.name,
          description: c.description,
          office: c.office,
          party: c.party,
          source: c.source
        };
        out.notes.push(
          `Ficha de ${c.name} según ${c.source} (${c.qid}): ${real}${c.party ? `; partido: ${c.party}` : ""}.`
        );
      }
    }
  }

  // 7) cultura: ficha del artista que confirma MusicBrainz (país, desde cuándo, último álbum y géneros)
  if (config.CULTURE_DATA && i.category === "culture" && !out.person) {
    const a = await resolveArtist(i.title, body, { cacheDir: cache("culture"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (a) {
      const facts = [a.kind, a.country, a.beginYear ? `desde ${a.beginYear}` : undefined].filter(Boolean).join(" · ");
      out.person = {
        qid: "",
        name: a.name,
        description: facts || undefined,
        office: a.lastAlbum ? { label: a.lastAlbum.title, sinceYear: a.lastAlbum.year, current: false } : undefined,
        kicker: "ÚLTIMO ÁLBUM",
        sinceLabel: "Publicado en",
        icon: "music",
        party: a.tags[0],
        source: a.source
      };
      out.notes.push(
        `Ficha de ${a.name} según ${a.source}${a.lastAlbum ? `: último álbum «${a.lastAlbum.title}» (${a.lastAlbum.year ?? "?"})` : ""}${a.tags.length ? `; géneros: ${a.tags.join(", ")}` : ""}.`
      );
    }
  }

  // 8) otras: dato contrastado de lo que se nombra (resumen literal de Wikipedia con su fuente); nunca de personas
  if (config.FACTS_DATA && (i.category === "other" || !i.category) && !out.person) {
    const fct = await resolveFact(i.title, body, { cacheDir: cache("facts"), fetch: i.fetch, log: warn }).catch(
      () => undefined
    );
    if (fct) {
      out.fact = fct;
      out.notes.push(
        `Dato contrastado de ${fct.source} sobre «${fct.title}» (${fct.url}); comprueba que es de lo que habla la noticia.`
      );
    }
  }

  // 9) mapa de localización de la ciudad/región/país que nombra la noticia (sin red); solo si no hay otra escena de datos
  const taken =
    out.market ??
    out.score ??
    out.indicator ??
    out.quake ??
    out.local ??
    out.person ??
    out.rank ??
    out.table ??
    out.round ??
    out.moves ??
    out.crests ??
    out.venue ??
    out.recap ??
    out.preview ??
    out.fact;
  // 8b) código real de la documentación oficial de la herramienta nombrada (Vue, React, Vite, Node.js, Bun…); con su fuente a la vista
  if (config.CODE_DOCS && i.category === "technology" && !taken) {
    const code = await resolveDocsCode(`${i.title} ${body}`, {
      cacheDir: cache("docs"),
      fetch: i.fetch,
      log: warn
    }).catch(() => undefined);
    if (code) {
      out.code = code;
      out.notes.push(
        `Código literal de la documentación de ${code.source?.name ?? "la herramienta"} (${code.source?.url ?? ""}); comprueba que ilustra lo que dice el guion.`
      );
    }
  }
  if (config.MAP_DATA && !taken && !out.code) {
    let found = pickMapScene(i.title, body);
    let osm = false;
    // fuera del catálogo: OpenStreetMap (opcional; ver MAP_GEOCODE). Solo para el lugar principal; sin chinchetas extra
    if (!found && config.MAP_GEOCODE) {
      const hit = await geocodeMapPlace(i.title, body, {
        cacheDir: path.join(i.root, "cache", "geocode"),
        baseUrl: config.MAP_GEOCODE_URL,
        lang: config.CONTENT_LANGUAGE,
        known: placesMentioned(i.title, body),
        fetch: i.fetch,
        log: (m) => log.warn({ id }, m)
      }).catch(() => undefined);
      if (hit) {
        found = { main: hit, pins: [] }; // un solo lugar: la ventana es la suya (`span`), como en el catálogo
        osm = true;
      }
    }
    if (found) {
      const hit = found.main;
      out.map = {
        label: hit.label,
        lat: hit.place.lat,
        lon: hit.place.lon,
        span: hit.place.span,
        kind: hit.place.kind,
        pins: found.pins.length
          ? found.pins.map((h) => ({ label: h.label, lat: h.place.lat, lon: h.place.lon }))
          : undefined,
        source: osm ? `${OSM_ATTRIBUTION} · Natural Earth` : "Natural Earth",
        landPath: LAND_PATH
      };
      out.notes.push(
        osm
          ? `Mapa de «${hit.label}» localizado con OpenStreetMap (Nominatim): comprueba que es el lugar de la noticia.`
          : `Mapa de localización de «${hit.label}»${found.pins.length ? ` con ${found.pins.map((h) => `«${h.label}»`).join(", ")}` : ""} (contorno de Natural Earth, coordenadas aproximadas).`
      );
    }
  }
  return out;
}
