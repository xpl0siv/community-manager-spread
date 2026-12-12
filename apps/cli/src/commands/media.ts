import {
  creditLine,
  defaultBudget,
  downloadGif,
  fetchIllustrations,
  reactionQuery,
  searchGiphy
} from "@cms/media-search";
import type { ConfigContext } from "./types.js";

/** Comprueba GIPHY_API_KEY con una llamada (límite 100/hora) y descarga un sticker de prueba. */
export async function giphyTest({ pos, config }: ConfigContext): Promise<void> {
  if (!config.GIPHY_API_KEY) throw new Error("GIPHY_API_KEY está vacía en .env");
  const q = pos.join(" ").trim() || reactionQuery("local", 0.1, 0);
  console.log(
    `GIPHY_ENABLED=${config.GIPHY_ENABLED} · tipo ${config.GIPHY_KIND} · clasificación ${config.GIPHY_RATING} · búsqueda «${q}»`
  );
  const found = await searchGiphy(q, {
    apiKey: config.GIPHY_API_KEY,
    kind: config.GIPHY_KIND,
    rating: config.GIPHY_RATING
  });
  if (!found.length) {
    console.log("Sin resultados.");
    process.exitCode = 1;
    return;
  }
  const g = found[0]!;
  const data = await downloadGif(g);
  console.log(
    `OK  ${found.length} resultados. Primero: ${g.width}x${g.height}, ${(data.length / 1024).toFixed(0)} KB${g.username ? `, autor ${g.username}` : ""}\n    página: ${g.pageUrl}\n    llamadas restantes esta hora (este proceso): ${defaultBudget.left}\n    Recuerda: atribución «GIF vía GIPHY» y revisa sus condiciones de uso antes de publicar.`
  );
}

/** Comprueba la búsqueda de fotos libres según las licencias de IMAGE_LICENSES. */
export async function imagesTest({ pos, config }: ConfigContext): Promise<void> {
  const q = pos.join(" ").trim();
  if (!q) throw new Error('Uso: images:test "city street"');
  console.log(`Licencias: ${config.IMAGE_LICENSES.join(", ")}  (IMAGES_ENABLED=${config.IMAGES_ENABLED})`);
  const found = await fetchIllustrations([q], {
    licenses: config.IMAGE_LICENSES,
    maxImages: 1,
    onWarn: (m) => console.log(`aviso: ${m}`)
  });
  if (!found.length) {
    console.log("Sin resultados utilizables (revisa la conexión, la búsqueda o las licencias).");
    process.exitCode = 1;
    return;
  }
  const f = found[0]!;
  console.log(
    `OK  ${(f.data.length / 1024).toFixed(0)} KB ${f.contentType}  ${f.candidate.width ?? "?"}x${f.candidate.height ?? "?"}\n    crédito: ${creditLine(f.candidate)}\n    origen:  ${f.candidate.landingUrl ?? f.candidate.url}`
  );
}
