/**
 * Miniaturas (1280×720) del curso: una sola idea por nivel, sin personajes.
 * Uso: BG_DIR=<carpeta con bg1.png…bg5.png> OUT=<carpeta> node --import tsx scripts/course/thumbs.mts
 * Cada fondo es un fotograma del propio vídeo del nivel (nuestro gráfico, nuestra paleta).
 */
import { renderCover } from "../../packages/renderer/src/cover.js";

const TITLES: { title: string; highlight: string }[] = [
  { title: "Sube, baja o lateral: solo hay 3 mercados", highlight: "3" },
  { title: "Soporte y resistencia: donde el precio se frena", highlight: "frena" },
  { title: "13 señales de gráfico, explicadas", highlight: "13" },
  { title: "15 señales avanzadas en 8 minutos", highlight: "15" },
  { title: "Cuánto puedes perder antes de comprar", highlight: "perder" }
];
const bgDir = process.env.BG_DIR ?? "tmp/course/thumbs";
const dir = process.env.OUT ?? "tmp/course/thumbs/out";
for (const [k, t] of TITLES.entries()) {
  const out = await renderCover(
    {
      variant: "bold",
      format: "wide",
      title: t.title,
      highlight: t.highlight,
      category: "economy",
      language: "es",
      palette: "terminal",
      bgPath: `${bgDir}/bg${k + 1}.png`
    },
    { dir, basename: `nivel-${k + 1}` }
  );
  console.log(out);
}
