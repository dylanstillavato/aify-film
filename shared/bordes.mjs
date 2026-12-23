// Entrada y salida de un clip (`clip.movimiento`, shared/entradas.mjs) al cortarlo o encadenarlo: la
// entrada se queda en el trozo de la izquierda y la salida en el de la derecha. Va aparte porque lo
// usa shared/modelo.mjs (sin importar nada, para no hacer un círculo).

/** El clip sin su `entra` o su `sale` (el mismo objeto si no lo llevaba). */
export function sinBorde(c, lado) {
  if (!c?.movimiento?.[lado]) return c;
  const { [lado]: _q, ...resto } = c.movimiento;
  const { movimiento: _m, ...otro } = c;
  return Object.keys(resto).length ? { ...otro, movimiento: resto } : otro;
}

/** Une los bordes de dos trozos seguidos: la entrada del primero y la salida del último. */
export function unirBordes(clip, primero, ultimo) {
  const { movimiento: _m, ...otro } = clip;
  const m = { ...primero.movimiento, sale: ultimo.movimiento?.sale };
  if (!m.sale) delete m.sale;
  return Object.keys(m).length ? { ...otro, movimiento: m } : otro;
}
