/**
 * FICHA DIDÁCTICA de cada concepto (el «spec» que amplía lo que se pide): analogía, cómo se ve, cómo se lee, cuándo falla y regla práctica.
 * Es nuestra, redactada con palabras propias y verificada contra la forma que dibuja el concepto; el guionista la recibe como base para no
 * improvisar (ni quedarse vago) y la verbaliza con su estilo. Sin cifras de mercado.
 */
export interface ConceptSpec {
  analogy: string;
  see: string;
  read: string;
  fail: string;
  tip: string;
}
const S = (analogy: string, see: string, read: string, fail: string, tip: string): ConceptSpec => ({
  analogy,
  see,
  read,
  fail,
  tip
});

export const CONCEPT_SPECS: Record<string, ConceptSpec> = {
  uptrend: S(
    "Como subir una escalera: cada escalón queda más alto que el anterior.",
    "Máximos y mínimos cada vez más altos; se traza una recta por debajo de los mínimos.",
    "Mientras el precio respete esa recta, los compradores llevan la iniciativa.",
    "Una recta con solo dos puntos no confirma nada: cuantos más toques y más tiempo, más fiable.",
    "Dibuja la recta con al menos tres mínimos y no la fuerces."
  ),
  downtrend: S(
    "Como bajar una escalera: cada escalón queda más bajo que el anterior.",
    "Máximos y mínimos cada vez más bajos; se traza una recta por encima de los máximos.",
    "Mientras el precio no supere esa recta, los vendedores llevan la iniciativa.",
    "Una recta con solo dos puntos no confirma nada: hacen falta varios toques.",
    "Dibuja la recta con al menos tres máximos y no la fuerces."
  ),
  sideways: S(
    "Como una pelota que bota entre el suelo y el techo de una habitación.",
    "El precio oscila entre dos niveles horizontales sin avanzar.",
    "Ni compradores ni vendedores mandan: falta tendencia.",
    "Los indicadores de tendencia, como los cruces de medias o el MACD, dan muchas falsas alarmas aquí.",
    "Espera a que el precio salga del rango antes de dar por nacida una tendencia."
  ),
  channel: S(
    "Como un carril de carretera por el que circula el precio.",
    "Dos rectas paralelas: una bajo los mínimos y otra sobre los máximos.",
    "Los bordes marcan zonas donde el precio suele frenar; una salida del canal avisa de un cambio.",
    "Si las rectas no son paralelas o hay pocos toques, el canal está forzado.",
    "Traza primero la recta principal y la paralela por el extremo opuesto."
  ),
  support: S(
    "Como el suelo de una habitación: el precio puede botar en él.",
    "Una línea horizontal que los mínimos tocan varias veces.",
    "Mientras aguante, las compras frenan las caídas; si se pierde, suele indicar debilidad.",
    "Con un solo toque no es un soporte, y ningún nivel aguanta para siempre.",
    "Cuantas más veces aguanta, más peso tiene."
  ),
  resistance: S(
    "Como el techo de una habitación: el precio choca y baja.",
    "Una línea horizontal que los máximos tocan varias veces.",
    "Mientras aguante, las ventas frenan las subidas; si se supera con fuerza, el techo cede.",
    "Con un solo toque no es una resistencia, y hay rupturas falsas.",
    "Espera un cierre por encima del nivel, no solo un pico."
  ),
  breakout: S(
    "Como una presa que cede cuando la presión se acumula.",
    "El precio cierra fuera de un soporte o una resistencia, con una vela larga y mucho volumen.",
    "El movimiento suele continuar en esa dirección y el nivel roto cambia de papel.",
    "Hay rupturas falsas en las que el precio vuelve dentro del rango; sin volumen son poco fiables.",
    "Pide confirmación: cierre fuera del nivel y volumen alto."
  ),
  role_reversal: S(
    "Como el techo de un piso que pasa a ser el suelo del de arriba.",
    "Tras romper una resistencia, el precio vuelve a tocarla desde arriba y rebota.",
    "El nivel roto ahora actúa de soporte (y al revés si era un soporte).",
    "Si el precio vuelve a caer por debajo, la ruptura era falsa.",
    "El regreso al nivel es una segunda oportunidad de confirmar la ruptura."
  ),
  retracement: S(
    "Como tomar aire después de una carrera antes de seguir.",
    "Tras un impulso fuerte, una zona entre un tercio y dos tercios del recorrido donde el precio suele pausar.",
    "Si rebota en esa zona, la tendencia puede continuar; si pierde los dos tercios, se debilita.",
    "No son leyes, son zonas, y se pierden con frecuencia.",
    "Combínalo con un soporte o una media para darle peso."
  ),
  gap: S(
    "Como una puerta que se abre de golpe entre el cierre de ayer y la apertura de hoy.",
    "Un hueco entre velas consecutivas donde no se ha negociado nada.",
    "Señala un cambio brusco de interés, normalmente por una noticia; si trae volumen alto, pesa más.",
    "Muchos huecos se terminan rellenando con el tiempo.",
    "Observa si el precio tiende a cubrirlo antes de fiarte."
  ),
  head_shoulders: S(
    "Como una persona vista de frente: dos hombros y una cabeza más alta.",
    "Tres máximos, el central más alto, y una línea del cuello que une los mínimos intermedios.",
    "Si el precio rompe el cuello hacia abajo, anticipa una caída de tamaño parecido a la altura de la cabeza.",
    "Sin rotura del cuello no hay señal.",
    "Espera la rotura del cuello con volumen."
  ),
  inv_head_shoulders: S(
    "Como una persona boca abajo: dos hombros y una cabeza más baja.",
    "Tres mínimos, el central más bajo, y una línea del cuello que une los máximos intermedios.",
    "Si el precio rompe el cuello hacia arriba, anticipa una subida de tamaño parecido a la altura de la cabeza.",
    "Sin rotura del cuello no hay señal.",
    "Espera la rotura del cuello con volumen."
  ),
  double_top: S(
    "Como darse dos veces contra el mismo techo.",
    "Dos máximos a casi la misma altura separados por un valle.",
    "Si el precio pierde el valle intermedio, anticipa una caída.",
    "Sin pérdida del valle puede ser solo un rango lateral.",
    "Mide la altura de la figura para estimar hasta dónde puede llegar el movimiento."
  ),
  double_bottom: S(
    "Como tocar dos veces el mismo suelo y rebotar.",
    "Dos mínimos a casi la misma altura separados por un pico.",
    "Si el precio supera el pico intermedio, anticipa una subida.",
    "Sin superar el pico puede ser solo un rango lateral.",
    "Mide la altura de la figura para estimar hasta dónde puede llegar el movimiento."
  ),
  triangle_asc: S(
    "Como una escalera que sube hasta chocar con un techo plano.",
    "Un techo horizontal y mínimos cada vez más altos.",
    "La presión compradora crece y suele romper al alza.",
    "A veces rompe a la baja, por eso conviene esperar la confirmación.",
    "Vigila el volumen en la ruptura."
  ),
  triangle_desc: S(
    "Como un suelo plano con un techo que baja y aprieta.",
    "Un suelo horizontal y máximos cada vez más bajos.",
    "La presión vendedora crece y suele romper a la baja.",
    "A veces rompe al alza, por eso conviene esperar la confirmación.",
    "Vigila el volumen en la ruptura."
  ),
  triangle_sym: S(
    "Como un embudo que se va estrechando.",
    "Máximos cada vez más bajos y mínimos cada vez más altos que convergen.",
    "Se acerca una decisión: la salida del triángulo marca la dirección.",
    "La dirección no se conoce de antemano y cerca del vértice hay falsas salidas.",
    "No anticipes: espera a que salga."
  ),
  flag: S(
    "Como una pausa para recuperar el aliento en mitad de una subida.",
    "Un impulso fuerte, el mástil, seguido de una pausa inclinada en contra de la tendencia.",
    "Al romper la pausa, el movimiento suele continuar y el mástil da una idea del recorrido.",
    "Si la pausa dura demasiado, pierde fuerza.",
    "Cuanto más corta y ordenada sea la pausa, mejor."
  ),
  hanging: S(
    "Como alguien que cuelga del borde: aguanta, pero está a punto de caer.",
    "Una vela de cuerpo pequeño arriba y sombra inferior larga tras una subida.",
    "Avisa de que los vendedores han tanteado el precio y puede haber un cambio.",
    "Sola no es una señal: necesita una vela siguiente bajista.",
    "Espera la confirmación antes de darla por buena."
  ),
  hammer: S(
    "Como un martillo que golpea el suelo y rebota.",
    "Una vela de cuerpo pequeño arriba y sombra inferior larga tras una bajada.",
    "Los compradores recuperan el control después de tantear los mínimos.",
    "Necesita una vela siguiente alcista que la confirme.",
    "Es más fiable si aparece sobre un soporte."
  ),
  shooting: S(
    "Como un cohete que sube y no se sostiene.",
    "Una vela de cuerpo pequeño abajo y sombra superior larga tras una subida.",
    "El precio rechaza los máximos: los compradores pierden fuerza.",
    "Necesita una vela siguiente bajista que la confirme.",
    "Es más fiable si coincide con una resistencia."
  ),
  doji: S(
    "Como un pulso en tablas en el que no gana ninguno.",
    "Una vela con apertura y cierre casi iguales y sombras a ambos lados.",
    "Indica indecisión; tras una tendencia larga puede anunciar una pausa o un giro.",
    "Por sí sola no dice la dirección.",
    "Mira siempre la vela que viene después."
  ),
  engulfing_bull: S(
    "Como una ola grande que tapa a una pequeña.",
    "Una vela alcista grande que cubre por completo el cuerpo de la vela bajista anterior, tras una caída.",
    "Los compradores toman el mando de golpe.",
    "En un mercado lateral aparece sin significado.",
    "Es más fiable con volumen alto y sobre un soporte."
  ),
  engulfing_bear: S(
    "Como una ola grande que tapa a una pequeña, pero hacia abajo.",
    "Una vela bajista grande que cubre por completo el cuerpo de la vela alcista anterior, tras una subida.",
    "Los vendedores toman el mando de golpe.",
    "En un mercado lateral aparece sin significado.",
    "Es más fiable con volumen alto y bajo una resistencia."
  ),
  morning_star: S(
    "Como el amanecer después de una noche larga.",
    "Tres velas: una bajista grande, una pequeña con hueco a la baja y una alcista grande.",
    "El pesimismo se agota y vuelve la compra: posible suelo.",
    "Sin la tercera vela no hay señal.",
    "Valídala con el volumen."
  ),
  evening_star: S(
    "Como el atardecer después de un día largo.",
    "Tres velas: una alcista grande, una pequeña con hueco al alza y una bajista grande.",
    "El optimismo se agota y vuelve la venta: posible techo.",
    "Sin la tercera vela no hay señal.",
    "Valídala con el volumen."
  ),
  harami: S(
    "Como una vela grande que lleva dentro a una pequeña.",
    "Una vela pequeña que queda dentro del cuerpo de la grande anterior.",
    "El impulso se frena y puede venir una pausa o un giro.",
    "Es una señal débil sin confirmación.",
    "Espera una vela que confirme la dirección."
  ),
  three_soldiers: S(
    "Como tres pasos firmes seguidos.",
    "Tres velas alcistas consecutivas, cada una cerrando más alto y con sombras cortas.",
    "Indica una compra sostenida tras una bajada.",
    "Si llegan muy extendidas, el movimiento puede estar agotado.",
    "Mira si nacen sobre un soporte."
  ),
  ma: S(
    "Como la nota media de un curso: suaviza los días buenos y los malos.",
    "Una línea que sigue al precio con algo de retraso.",
    "Con el precio por encima suele indicar tendencia alcista y por debajo, bajista; su inclinación muestra la fuerza.",
    "Siempre llega tarde y en mercados laterales da falsas señales.",
    "Elige un periodo y mantenlo."
  ),
  ema: S(
    "Como una media que presta más atención a lo que acaba de pasar.",
    "Una línea que pega más al precio que la media simple.",
    "Reacciona antes, útil para detectar giros rápidos.",
    "Al ser más reactiva da más señales falsas.",
    "Úsala para el corto plazo y la simple para el largo."
  ),
  ma_cross: S(
    "Como dos corredores: el rápido adelanta al lento.",
    "Una media corta que cruza a una media larga.",
    "Un cruce hacia arriba sugiere impulso al alza, la llamada cruz dorada, y hacia abajo, a la baja, la cruz de la muerte.",
    "Llega tarde y en mercados laterales cruza una y otra vez.",
    "Confírmalo con el volumen y con la tendencia mayor."
  ),
  bollinger: S(
    "Como un acordeón que se abre y se cierra.",
    "Una media móvil con una banda por encima y otra por debajo.",
    "Bandas estrechas indican calma y a veces precede una explosión; bandas anchas, volatilidad alta.",
    "Tocar una banda no es por sí solo una señal de giro: en una tendencia fuerte el precio puede avanzar pegado a ella.",
    "Fíjate en el ancho de las bandas, no solo en el toque."
  ),
  macd: S(
    "Como dos corredores y la distancia que los separa.",
    "Dos líneas, la del MACD y la de señal, y un histograma que mide la distancia entre ellas.",
    "Un cruce de la línea hacia arriba de la señal sugiere impulso al alza y hacia abajo, a la baja; el histograma crece cuando el impulso se acelera.",
    "En mercados laterales cruza sin parar y da señales falsas.",
    "Confírmalo con la tendencia y con un soporte o una resistencia."
  ),
  rsi: S(
    "Como un termómetro de la fuerza de las subidas frente a las bajadas.",
    "Una línea entre 0 y 100 con dos referencias, en 70 y en 30.",
    "Por encima de 70 se habla de sobrecompra posible y por debajo de 30, de sobreventa posible.",
    "En una tendencia fuerte puede quedarse mucho tiempo por encima de 70 o por debajo de 30.",
    "Úsalo para vigilar, no para entrar solo por el número."
  ),
  stochastic: S(
    "Como la altura del agua en un vaso: dónde está el cierre dentro del rango reciente.",
    "Dos líneas entre 0 y 100 con referencias en 80 y en 20.",
    "Por encima de 80 los cierres están cerca de máximos y por debajo de 20, cerca de mínimos; los cruces entre sus líneas avisan.",
    "Se satura en tendencias fuertes.",
    "Funciona mejor en mercados laterales."
  ),
  stop_loss: S(
    "Como el cinturón de seguridad: no evita el golpe, pero limita el daño.",
    "Un nivel de salida por debajo de la entrada, en una compra, fijado de antemano.",
    "Si el precio lo toca, la operación se cierra con la pérdida prevista.",
    "Un stop demasiado cerca salta por el ruido y demasiado lejos pierde sentido.",
    "Colócalo en un nivel con sentido técnico, por ejemplo bajo un soporte."
  ),
  risk_reward: S(
    "Como una balanza: cuánto arriesgas frente a cuánto puedes ganar.",
    "Una zona de pérdida hasta el stop y una zona de ganancia hasta el objetivo.",
    "Si la ganancia posible es mayor que el riesgo, la operación compensa a largo plazo; dos a uno es una referencia habitual.",
    "Una buena relación no garantiza acertar.",
    "Decide el riesgo y el objetivo antes de entrar."
  ),
  volume: S(
    "Como el ruido de una multitud: cuanta más gente, más peso tiene la decisión.",
    "Barras bajo las velas con los títulos negociados.",
    "Un movimiento con volumen alto es más fiable y una ruptura sin volumen despierta dudas.",
    "El volumen confirma, no predice.",
    "Compáralo con el volumen medio, no lo mires aislado."
  ),
  volatility: S(
    "Como el oleaje del mar: calma o tormenta.",
    "Velas largas y saltos grandes frente a velas pequeñas y tranquilas.",
    "Volatilidad alta significa más riesgo y más oportunidad; la baja suele ser una calma que precede a un movimiento.",
    "La volatilidad no dice la dirección.",
    "Ajusta el tamaño de la posición a la volatilidad."
  )
};
