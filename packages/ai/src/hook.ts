import { splitSentences } from "@cms/icons";

/**
 * Comprobación del GANCHO (primeros segundos): el titular y la portada prometen algo; la primera frase del guion tiene que cumplirlo YA,
 * con las mismas cifras o palabras principales, sin saludos ni rodeos. Es determinista: devuelve avisos que entran en la revisión del guion
 * (el modelo los recibe y reescribe la primera frase) y nunca bloquea.
 */
const GREET =
  /^[¿¡"«\s]*(hola|buenas|bienvenid[oa]s?|en este v[ií]deo|hoy (te|os|vamos)|sab[ií]as que|hello|welcome|today we|in this video)\b/i;
const STOP = new Set(
  "sobre entre desde hasta contra según tras ante bajo para como pero porque cuando donde cada todo toda todos todas este esta estos estas ese esa esos esas aquel muy más menos tiene tienen hace hacen será serán había hubo puede pueden ahora después antes mismo misma otros otras nuevo nueva nuevos nuevas".split(
    " "
  )
);
const stem = (w: string) => w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 5);
const figuresOf = (s: string) =>
  (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => String(parseFloat(x.replace(/\.(?=\d{3}\b)/g, "").replace(",", "."))));
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export const HOOK_MAX_WORDS = 16;

export function hookProblems(title: string, script: string): string[] {
  const first = splitSentences(script)[0]?.trim();
  if (!first || !title.trim()) return [];
  const out: string[] = [];
  const quote = `«${first.length > 110 ? `${first.slice(0, 107)}…` : first}»`;
  const promised = [...new Set(figuresOf(title))];
  if (promised.length) {
    const said = new Set(figuresOf(first));
    if (!promised.some((f) => said.has(f)))
      out.push(
        `Gancho: el titular promete la cifra ${promised.join(" / ")} y la primera frase no la dice (debe cumplir la promesa del titular en los primeros segundos): ${quote}`
      );
  } else {
    // las 2 palabras más largas del titular: al menos una debe aparecer en la primera frase
    const longest = [...new Set((title.match(/[\p{L}]{5,}/gu) ?? []).filter((w) => !STOP.has(w.toLowerCase())))]
      .sort((a, b) => b.length - a.length)
      .slice(0, 2)
      .map(stem);
    const said = new Set((first.match(/[\p{L}]{4,}/gu) ?? []).map(stem));
    if (longest.length && !longest.some((k) => said.has(k)))
      out.push(
        `Gancho: la primera frase no menciona lo que promete el titular («${title.trim().slice(0, 80)}»); debe cumplirlo desde el principio: ${quote}`
      );
  }
  if (words(first) > HOOK_MAX_WORDS)
    out.push(
      `Gancho: la primera frase tiene ${words(first)} palabras (máx. ${HOOK_MAX_WORDS}); hazla más corta y directa: ${quote}`
    );
  if (GREET.test(first))
    out.push(`Gancho: la primera frase empieza con saludo o preámbulo; abre con el dato: ${quote}`);
  return out;
}
