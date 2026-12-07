# Normas de composición de escenas (formato noticias vertical)

Contrato del «director de escenas» (`packages/renderer/src/director.ts`): reglas deterministas, sin IA, que fijan **dónde** va cada cosa y
**cuándo** cambia la escena. La IA solo propone el contenido (guion, cifras con etiqueta); el director ordena el lienzo.

## Zonas del lienzo 1080×1920 (no se pisan)

| Zona | y (px) | Contenido |
|---|---|---|
| TOP | 0–12 | Barra de progreso (se llena a lo largo de todo el vídeo, encima de todo) |
| SUBTOP | 56–152 | Etiqueta de categoría (izquierda) y **narrador** (derecha): un «?» en pixel-art con ojitos que parpadean y boca que habla. **Sin ubicación.** |
| ESCENA | 470–1340 | **Una sola escena activa a la vez** |
| SUBESCENA | 1348–1480 | Subtítulos centrados que siguen la palabra; nunca invaden la escena |
| FOOTER | ≈ 1850 | Fuentes y créditos |

Tras la **portada** (3 s: titular a gran tamaño, con la barra de progreso) no hay zona de titular: el titular vive en la portada.
Con `viral.hook` desactivado no hay portada y el titular se queda arriba como siempre.

## Reglas de escena

1. **Nunca se solapan.** Todo lo que se ve de datos es una escena de la zona ESCENA: no hay paneles, pops ni velos encima. Entre dos
   escenas consecutivas solo hay el fundido de 0,25 s (transición).
2. **La escena cambia con el texto.** Cada porcentaje pronunciado («11,9 %», también «11,9» + «%» en dos palabras) tiene su escena en el
   momento en que se dice (la propia del plan, si ya la trae; si no, una `stat`). Etiqueta: la del dato verificado con ese valor o, si no
   existe, hasta 2 palabras literales del guion tras el «%» (sin artículos ni preposiciones iniciales).
3. **Varios porcentajes → comparativa.** Si dos porcentajes se dicen casi a la vez (< 2,2 s) la comparativa «A frente a B» entra ya con la
   primera cifra; si se dicen separados (≤ 5,5 s) la segunda cifra convierte la escena `stat` en `compare`.
4. **Separación mínima de 1,6 s** entre escenas: entre una escena de relleno y una de dato gana la de dato.
5. **Cierre, siempre en este orden:** RESUMEN (hasta 3 cifras clave) → COMPARACIÓN (`compare` con el máximo y el mínimo; con 3 o más
   cifras del mismo tipo, el gráfico de barras `databars`) → LLAMADA A LA ACCIÓN (pregunta + «guárdalo · compártelo»).
   - Cada pieza dura 1,8–2,4 s y se reparten el tiempo que deja libre el cuerpo: **el cierre nunca se come la escena de una cifra que
     aún se está diciendo**. Si no cabe todo, se descarta de dentro hacia fuera (resumen, comparación); la CTA es lo último que se quita.
   - Si el cuerpo ya acabó con la misma comparativa de dos cifras, la comparación del cierre no se repite.
   - `viral.cta: false` quita la CTA.

Las capas internas (`summary`, `cta`, `databars`) **no** están en el contrato de la IA (`SceneLayout` de `@cms/contracts`): solo las crea
el director.

## Fuera de este contrato
El formato «porquecae» (dossier de bolsa) tiene su propio plan de escenas (`dossier-plan.ts`) y no usa el director. La imagen superpuesta
y el sticker elegidos a mano por la persona se respetan tal cual (son decisión suya, no del director).
