// Entrada y salida de un clip (`clip.movimiento`, shared/entradas.mjs) al cortarlo o encadenarlo: la
// entrada se queda en el trozo de la izquierda y la salida en el de la derecha. Va aparte porque lo
// usa shared/modelo.mjs (sin importar nada, para no hacer un círculo).

/** El clip sin su `entra` o su `sale` (el mismo objeto si no lo llevaba). */
export function sinBorde(c0, lado) {
  const c = laminaSinBorde(c0, lado);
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
  if (primero.grafico?.lamina && ultimo.grafico?.lamina) otro.grafico = laminaUnida(primero, ultimo).grafico;
  return Object.keys(m).length ? { ...otro, movimiento: m } : otro;
}

// ── Los diseños (shared/lamina.mjs): cada nodo lleva sus entradas y salidas ──
const conNodos = (c, fn) => {
  const andar = (nodos) => {
    let igual = true;
    const out = nodos.map((n) => {
      const hijos = Array.isArray(n?.hijos) ? andar(n.hijos) : n?.hijos;
      let q = hijos === n?.hijos ? n : { ...n, hijos };
      q = fn(q);
      if (q !== n) igual = false;
      return q;
    });
    return igual ? nodos : out;
  };
  const l = c?.grafico?.lamina;
  if (!Array.isArray(l?.nodos)) return c;
  const nodos = andar(l.nodos);
  return nodos === l.nodos ? c : { ...c, grafico: { ...c.grafico, lamina: { ...l, nodos } } };
};
function laminaSinBorde(c, lado) {
  return conNodos(c, (n) => {
    for (const k of ['anima', 'escalona']) {
      if (!n?.[k]?.[lado]) continue;
      const { [lado]: _q, ...resto } = n[k];
      const { [k]: _a, ...otro } = n;
      n = resto.entra || resto.sale ? { ...otro, [k]: resto } : otro;
    }
    return n;
  });
}
/** El diseño del primer trozo con las salidas que se quedaron en el último. */
function laminaUnida(primero, ultimo) {
  const sale = new Map();
  conNodos(ultimo, (n) => (sale.set(n?.id, n), n));
  return conNodos(primero, (n) => {
    for (const k of ['anima', 'escalona']) {
      const s = sale.get(n?.id)?.[k];
      if (s?.sale && !n[k]?.sale) n = { ...n, [k]: { ...s, entra: undefined, ...n[k], sale: s.sale } };
    }
    return n;
  });
}
