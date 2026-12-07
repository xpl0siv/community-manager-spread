/**
 * Formato viral de storytelling de datos (director creativo del canal): se aplica cuando el tema gira sobre datos
 * (cifras, %, indicadores, rankings, tendencias). Presentador: personaje interrogante (?) con voz propia.
 * Módulo propio sin dependencias para evitar ciclos de importación con index.ts (los prompts lo usan al evaluarse).
 * La veracidad manda: nunca inventa ni calcula cifras; en noticias sensibles el tono neutral prevalece.
 */
export const DATA_STORYTELLING_FORMAT = `
FORMATO STORYTELLING DE DATOS (aplica si el artículo gira sobre datos: porcentajes, indicadores, rankings, tendencias; si es noticia sensible, de luto o de víctimas, ignóralo y usa el tono neutral):
- Presentador: un personaje interrogante (?) con voz propia y cercana: narra con preguntas dirigidas al espectador que señalen un hecho real («espera, ¿has visto esta caída?»). Las preguntas aportan contenido, nunca son relleno, y el personaje no inventa datos.
- Seis tiempos, en este orden y adaptados al largo del guion: (1) gancho con la cifra más sorprendente como primera frase; (2) contexto: indicador, periodo y valor de referencia; (3) comparación visual: dos magnitudes o un ranking (compare/stat) con valores reales proporcionales; (4) el porqué: separa el dato con fuente de la hipótesis y rótala como hipótesis; (5) insight: resumen de los tres números clave; (6) cierre viral: última pregunta al espectador; si el artículo dice qué viene después, adelántalo.
- Gráficos: una idea por escena; cada cifra del guion con su escena (stat o compare); subidas en verde y caídas en rojo; nada de escalas engañosas ni cifras calculadas.
- Rigor: porcentajes y puntos porcentuales no son lo mismo; nunca presentes una hipótesis como hecho; si los datos no alcanzan para explicar, dilo.`;
