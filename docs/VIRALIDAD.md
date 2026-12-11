# Viralidad con criterio: «Zero to One» aplicado a los vídeos

Ideas de _Zero to One_ (Peter Thiel y Blake Masters, 2014), resumidas con nuestras palabras y llevadas a lo que hace este
proyecto: vídeos cortos verticales a partir de una fuente. No sustituye al libro; es una guía de decisiones.

> Regla que no cambia: todo texto que aparece en el vídeo sale **literalmente** de la fuente. «Viral» aquí significa elegir
> mejor el tema, el gancho y el canal, nunca exagerar ni inventar.

## 1. Empieza pequeño y domina un nicho

El libro recomienda dominar un mercado muy pequeño y luego ampliarlo poco a poco, en vez de pelear por el 1 % de algo enorme.

- **Un canal = un tema estrecho.** «Angular y TypeScript en español para equipos grandes» es mejor nicho que «programación».
- **Series, no sueltos.** Una serie numerada (1/10, 2/10…) crea hábito: quien ve el 3 busca el 4.
- **Amplía a temas cercanos solo cuando el nicho responda:** de Angular a microfrontends, a sistemas de diseño, a rendimiento.

## 2. La pregunta contraria: el gancho

La pregunta central del libro: _¿qué verdad importante defiendes y casi nadie comparte contigo?_

- El mejor gancho es **una afirmación que contradice lo que el público da por hecho**, y que el resto del vídeo demuestra.
  Ejemplos de forma: «`any` no te ahorra tiempo», «el `NgModule` ya no es la base de Angular».
- Tiene que ser **verdad y estar en la fuente**. Si la fuente no la contiene, no va al vídeo.
- Evita la «disrupción» de cartón: ir contra alguien gana atención un día y enemigos para siempre. Gana más mostrar algo nuevo
  que atacar algo viejo.

## 3. Secretos: lo que la gente no dice

Hay secretos de la naturaleza (cómo funciona algo) y secretos de las personas (lo que no se atreven a decir).

- Técnico: «por qué tu app tarda 4 s en cargar aunque uses lazy loading».
- Humano: «nadie lee la documentación de la migración; por eso falla `ng update`».
- Los segundos se comparten más: la gente envía lo que le da la razón frente a su equipo.

## 4. 10× mejor o no merece la pena

Una mejora pequeña pasa desapercibida; el libro pone el listón en un orden de magnitud.

- Un vídeo debe ahorrar **horas**: el antes y el después en código (ventanas «Antes» / «Mejor»), no una opinión.
- Un solo concepto por vídeo, demostrado entero en menos de 60 s.

## 5. Ley de potencia: unos pocos vídeos lo son todo

Los resultados no se reparten como una campana: uno o dos ganan más que todos los demás juntos.

- **Mide y repite al ganador.** El panel (`/admin` → Retención) incluye el análisis «Ley de potencia»: si un vídeo supera a todos
  los demás juntos, lo dice y recomienda hacer más de ese tema y con ese gancho (`packages/renderer/src/powerlaw.ts`).
- No hagas 30 temas distintos «por si acaso»: corta pronto lo que no despega.

## 6. Distribución: un canal funciona, los demás distraen

El libro insiste en que un buen producto no se vende solo y que la distribución también sigue una ley de potencia: normalmente
un solo canal funciona de verdad.

- El mismo análisis dice qué red trae la mayoría de las vistas; si una pasa del 60 %, concéntrate en ella.
- **El bucle viral es compartir:** el panel destaca el vídeo con más compartidos por cada 1000 vistas. Diseña para ese gesto:
  un cierre que invite a enviarlo a «quien siempre usa `any`» funciona mejor que «dale a me gusta».
- El ciclo tiene que ser corto: gancho en los primeros 3 s (el panel mide la audiencia a los 3 s).

## 7. Último en llegar, no primero

Ser el primero en un tema no importa si otro lo explica mejor después. Importa ser **la referencia final** del nicho.

- Contenido perenne (guías de migración, buenas prácticas) por encima de la noticia del día.
- Actualiza la serie cuando cambie la versión, en vez de publicar otra desde cero.

## 8. El cierre: empieza por el final

El libro cita a Capablanca: estudia el final antes que nada. Un vídeo se diseña desde su última escena.

1. **La regla** en una frase (lo que el espectador debe recordar).
2. **El siguiente capítulo** (`viral.next`): sustituye al genérico «Guárdalo · Compártelo» por «Siguiente: …». Crea hábito de serie.
3. **Compartir con alguien concreto** (`viral.ask`): «Envíaselo a quien…». La mejor venta no parece venta: ayuda a quien la recibe.

Ambos textos solo se muestran si están **literalmente en el guion**; si no, se usa el cierre genérico.

## 9. Remarcar una palabra del título

La portada «bold» pinta en el color de acento la palabra que concentra la idea (`highlight`, literal del título; si no se da,
la palabra clave automática). El ojo lee primero esa palabra.

## 10. Las siete preguntas, para cada serie

| Pregunta del libro | Versión para un vídeo |
| ------------------ | --------------------- |
| Ingeniería         | ¿Enseña algo 10× más claro que lo que ya hay? |
| Momento            | ¿Por qué ahora (versión nueva, cambio, error frecuente)? |
| Monopolio          | ¿Es un nicho pequeño en el que puedo ser la referencia? |
| Personas           | ¿Hablo de lo que domino de verdad? |
| Distribución       | ¿En qué red y con qué gesto se va a compartir? |
| Durabilidad        | ¿Seguirá siendo útil dentro de un año? |
| Secreto            | ¿Qué verdad cuenta que casi nadie dice? |

## Lo que no está comprobado

- Que estas reglas aumenten las vistas en nuestras cuentas: el análisis de ley de potencia necesita al menos 5 vídeos publicados
  con métricas reales y todavía no los hay (ver `docs/VERIFIED.md`, V-305).
