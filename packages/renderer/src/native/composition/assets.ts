/** Recursos estáticos del render (capas de tierra del mapa). */


/**
 * Capas SVG de tierra firme para una ventana de mapa que puede cruzar la línea de fecha: dibuja el contorno una vez más desplazado
 * ±360° cuando la ventana [x0, x0 + span] se sale de [0, 360], así el Pacífico no se corta.
 */
export function landLayers(landPath: string, x0: number, span: number, style: string): string {
  const copies = [0, ...(x0 < 0 ? [-360] : []), ...(x0 + span > 360 ? [360] : [])];
  return copies.map((dx) => `<path transform="translate(${dx} 0)" d="${landPath}" ${style}/>`).join("");
}
