import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT } from "@cms/media-search";

/**
 * Ficha de una persona pública (cargo actual y partido) con datos REALES de Wikidata, para las noticias de política. Se reconoce un nombre propio
 * del titular o del guion y SOLO se acepta si Wikidata lo confirma como persona con cargos públicos: ningún modelo escribe el cargo.
 * Sin foto: el proyecto nunca retrata a personas reales.
 */
export interface PersonCard {
  qid: string;
  name: string;
  description?: string;
  /** Cargo actual (el más reciente sin fecha de fin); si no hay ninguno, el último que tuvo. */
  office?: { label: string; sinceYear?: number; current: boolean };
  party?: string;
  born?: number;
  /** Etiquetas de TODOS los cargos que ha ocupado (para contrastar lo que dice el texto). */
  allOffices: string[];
  source: string;
}
export interface PoliticsOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const CAP = "[A-ZÁÉÍÓÚÑÜ][a-záéíóúñü'’-]+";
const NAME = new RegExp(`\\b${CAP}(?:\\s+(?:(?:de|del|la|las|los|van|von|i|y)\\s+)?${CAP}){1,3}`, "gu");

/** Posibles nombres de persona en el texto (secuencias de 2 a 4 palabras con mayúscula), los del titular primero. Máx. 3. */
export function candidateNames(title: string, body: string, max = 3): string[] {
  const out: string[] = [];
  for (const text of [title, body]) {
    for (const m of text.matchAll(NAME)) {
      const n = m[0].replace(/\s+/g, " ").trim();
      if (!out.some((x) => strip(x) === strip(n))) out.push(n);
      if (out.length >= max * 3) break;
    }
  }
  return out.slice(0, max);
}

async function getJson(f: typeof fetch, url: string): Promise<any> {
  const res = await f(url, {
    headers: { accept: "application/json", "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const API = "https://www.wikidata.org/w/api.php";
type Claim = {
  mainsnak?: { datavalue?: { value?: any } };
  qualifiers?: Record<string, { datavalue?: { value?: any } }[]>;
};
const itemId = (c: Claim): string | undefined => c.mainsnak?.datavalue?.value?.id;
const yearOf = (c: Claim, prop: "P580" | "P582"): number | undefined => {
  const t = c.qualifiers?.[prop]?.[0]?.datavalue?.value?.time as string | undefined;
  const y = t ? Number(/^[+-]?(\d{4})/.exec(t)?.[1]) : NaN;
  return Number.isFinite(y) ? y : undefined;
};

interface Entity {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Claim[]>;
  sitelinks?: Record<string, unknown>;
}

/** Busca el nombre en Wikidata y devuelve la persona que lo confirma (humano con cargos públicos; entre varias, la de más páginas en Wikipedia). */
export async function findPerson(name: string, f: typeof fetch, now: Date): Promise<PersonCard | undefined> {
  const search = await getJson(
    f,
    `${API}?action=wbsearchentities&search=${encodeURIComponent(name)}&language=es&uselang=es&type=item&limit=5&format=json`
  );
  const ids: string[] = (search?.search ?? [])
    .map((x: { id: string }) => x.id)
    .filter((id: string) => /^Q\d+$/.test(id));
  if (!ids.length) return undefined;
  const got = await getJson(
    f,
    `${API}?action=wbgetentities&ids=${ids.join("|")}&props=claims|sitelinks|labels|descriptions&languages=es|en&format=json`
  );
  const ents = Object.values(got?.entities ?? {}) as Entity[];
  const wanted = strip(name);
  const people = ents
    .filter((e) => (e.claims?.P31 ?? []).some((c) => itemId(c) === "Q5") && (e.claims?.P39 ?? []).length > 0)
    .filter((e) => Object.values(e.labels ?? {}).some((l) => strip(l.value) === wanted))
    .sort((a, b) => Object.keys(b.sitelinks ?? {}).length - Object.keys(a.sitelinks ?? {}).length);
  const e = people[0];
  if (!e) return undefined;
  const offices: { id: string; from?: number; to?: number }[] = [];
  for (const c of e.claims!.P39!) {
    const id = itemId(c);
    if (id) offices.push({ id, from: yearOf(c, "P580"), to: yearOf(c, "P582") });
  }
  const parties: { id: string; to?: number }[] = [];
  for (const c of e.claims?.P102 ?? []) {
    const id = itemId(c);
    if (id) parties.push({ id, to: yearOf(c, "P582") });
  }
  const labelIds = [...new Set([...offices.map((o) => o.id), ...parties.map((p) => p.id)])].slice(0, 40);
  const lab = await getJson(
    f,
    `${API}?action=wbgetentities&ids=${labelIds.join("|")}&props=labels&languages=es|en&format=json`
  );
  const label = (id: string) =>
    (lab?.entities?.[id]?.labels?.es ?? lab?.entities?.[id]?.labels?.en)?.value as string | undefined;
  const year = now.getUTCFullYear();
  const isCurrent = (o: { to?: number }) => o.to === undefined || o.to >= year;
  const byRecent = [...offices].sort((a, b) => (b.from ?? 0) - (a.from ?? 0));
  const main = byRecent.find(isCurrent) ?? byRecent[0];
  const party = parties.find((p) => p.to === undefined) ?? parties[parties.length - 1];
  const born = Number(
    /^[+-]?(\d{4})/.exec(
      (e.claims?.P569?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined)?.time ?? ""
    )?.[1]
  );
  const name2 = (e.labels?.es ?? e.labels?.en)?.value ?? name;
  const mainLabel = main ? label(main.id) : undefined;
  return {
    qid: e.id,
    name: name2,
    description: (e.descriptions?.es ?? e.descriptions?.en)?.value,
    office: main && mainLabel ? { label: mainLabel, sinceYear: main.from, current: isCurrent(main) } : undefined,
    party: party ? label(party.id) : undefined,
    born: Number.isFinite(born) ? born : undefined,
    allOffices: offices.map((o) => label(o.id)).filter((l): l is string => !!l),
    source: "Wikidata"
  };
}

const OFFICE_WORDS: [RegExp, RegExp][] = [
  [/(?<!ex)(presidente|presidenta)/, /president/],
  [/(?<!ex)(ministro|ministra)/, /ministr/],
  [/(?<!ex)(alcalde|alcaldesa)/, /alcalde|alcaldesa|mayor/],
  [/(?<!ex)(diputado|diputada)/, /diputad|member of|congres/],
  [/(?<!ex)(senador|senadora)/, /senador|senator/],
  [/(?<!ex)(consejero|consejera)/, /conseller|consejer/]
];
/** Contrasta el cargo que el texto atribuye a la persona (cerca de su nombre) con los cargos que ha ocupado según Wikidata. */
export function contrastOffice(text: string, p: PersonCard): { ok: boolean; said: string } | undefined {
  const t = strip(text);
  const at = t.indexOf(strip(p.name));
  if (at < 0) return undefined;
  const window = t.slice(Math.max(0, at - 50), at + p.name.length + 50);
  const labels = p.allOffices.map(strip);
  for (const [said, wiki] of OFFICE_WORDS) {
    const m = said.exec(window);
    if (m) return { ok: labels.some((l) => wiki.test(l)), said: m[1]! };
  }
  return undefined;
}

/** Noticia → persona confirmada por Wikidata. Se prueban hasta 3 nombres; si ninguno se confirma o algo falla, undefined (con aviso). */
export async function resolvePerson(
  title: string,
  body: string,
  o: PoliticsOptions = {}
): Promise<{ card: PersonCard; contrast?: { ok: boolean; said: string } } | undefined> {
  const f = o.fetch ?? fetch;
  const now = (o.now ?? (() => new Date()))();
  const names = candidateNames(title, body);
  for (const name of names) {
    const cacheFile = o.cacheDir
      ? path.join(
          o.cacheDir,
          `${strip(name)
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 60)}-${now.toISOString().slice(0, 10)}.json`
        )
      : undefined;
    try {
      let card: PersonCard | null | undefined;
      if (cacheFile) {
        try {
          const st = await stat(cacheFile);
          if (now.getTime() - st.mtimeMs < 24 * 3_600_000)
            card = JSON.parse(await readFile(cacheFile, "utf8")) as PersonCard | null;
        } catch {
          /* sin caché */
        }
      }
      if (card === undefined) {
        card = (await findPerson(name, f, now)) ?? null;
        if (cacheFile) {
          await mkdir(path.dirname(cacheFile), { recursive: true })
            .then(() => writeFile(cacheFile, JSON.stringify(card)))
            .catch(() => undefined);
        }
      }
      if (card) return { card, contrast: contrastOffice(`${title} ${body}`, card) };
    } catch (e) {
      o.log?.(`ficha de persona omitida (${name}): ${(e as Error).message}`);
      return undefined; // si la API falla, no se insiste con los demás nombres
    }
  }
  return undefined;
}
