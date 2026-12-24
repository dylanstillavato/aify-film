// Palabras de un subtítulo en bloque colocadas a mano (`clip.desplazaPalabras`): por índice de
// palabra, { x, y (fracciones del lienzo), escala?, giro? (grados) }. Los proyectos de antes solo
// llevan x e y. Cada palabra se escala y gira alrededor de su propio centro y las demás no se
// mueven. Lo pinta Bloques.tsx, que es la misma capa en el visor y en la exportación.
import { aplicar, rotacion } from './transformar.mjs';

export const ESCALA_MIN = 0.05;
export const ESCALA_MAX = 20;
const r = (x, n) => Math.round(x * 10 ** n) / 10 ** n + 0;
const giroNormal = (g) => ((((g + 180) % 360) + 360) % 360) - 180;
const enLimites = (e) => Math.max(ESCALA_MIN, Math.min(ESCALA_MAX, e));

/** Lo puesto a mano en la palabra `i`, completo. */
export function palabraDe(c, i) {
  const d = c?.desplazaPalabras?.[i];
  return { x: d?.x ?? 0, y: d?.y ?? 0, escala: d?.escala ?? 1, giro: d?.giro ?? 0 };
}

/** CSS del tamaño y el giro de una palabra (con un espacio detrás); '' si solo está movida. */
export function cssPalabra(d) {
  if (!d) return '';
  return `${d.giro ? `rotate(${d.giro}deg) ` : ''}${d.escala !== undefined && d.escala !== 1 ? `scale(${d.escala}) ` : ''}`;
}

/** Sin lo que no cambia nada (una palabra solo movida se guarda como siempre: { x, y }). */
function limpia(d) {
  const out = { x: r(d.x, 6), y: r(d.y, 6) };
  const e = r(enLimites(d.escala ?? 1), 5);
  const g = r(giroNormal(d.giro ?? 0), 2);
  if (Math.abs(e - 1) > 1e-6) out.escala = e;
  if (Math.abs(g) > 1e-6) out.giro = g;
  return out;
}
const enSuSitio = (d) => !d.x && !d.y && d.escala === undefined && d.giro === undefined;

/**
 * Pone los valores de unas palabras (`nuevas` = { i: { x, y, escala, giro } parcial }). Las colgadas
 * en la calle (shared/profundidad.mjs) llevan también a su sitio nuevo el punto por el que cuelgan.
 */
export function ponerPalabras(c, nuevas) {
  const out = { ...c.desplazaPalabras };
  const camino = c.profundidad?.camino;
  const centros = camino?.centros ? { ...camino.centros } : null;
  for (const [i, v] of Object.entries(nuevas)) {
    const antes = palabraDe(c, i);
    const d = limpia({ ...antes, ...v });
    if (centros?.[i]) {
      const k = camino.k || 1;
      centros[i] = [r(centros[i][0] + (d.x - antes.x) * k, 6), r(centros[i][1] + (d.y - antes.y) * k, 6)];
    }
    if (enSuSitio(d)) delete out[i];
    else out[i] = d;
  }
  const { desplazaPalabras: _d, ...resto } = c;
  if (centros) resto.profundidad = { ...c.profundidad, camino: { ...camino, centros } };
  return Object.keys(out).length ? { ...resto, desplazaPalabras: out } : resto;
}

/** Devuelve esas palabras (o todas) a su sitio, a su tamaño y sin giro. */
export const devolverPalabras = (c, idx = Object.keys(c.desplazaPalabras || {})) => ponerPalabras(c, Object.fromEntries(idx.map((i) => [i, { x: 0, y: 0, escala: 1, giro: 0 }])));

/**
 * Mover, escalar o girar varias palabras a la vez.
 * `centros` = { i: [x, y] } en px del lienzo: dónde se ve el centro de cada una, sin lo que le hace
 * al subtítulo entero su capa (zoom, giro). `op` = { pivote, f = 1, giro = 0, dx = 0, dy = 0 } (px y
 * grados); sin `pivote`, cada una alrededor de su propio centro. `sigue[i]` = cuánto se mueve en
 * pantalla la palabra por cada px que se la desplaza (las colgadas en la calle, su escala de ahora).
 * @param {{ pivote?: number[] | null, f?: number, giro?: number, dx?: number, dy?: number }} op
 * @param {Record<string, number>} [sigue]
 */
export function transformarPalabras(c, centros, op, W, H, sigue = {}) {
  const { pivote = null, f = 1, giro = 0, dx = 0, dy = 0 } = op;
  const R = rotacion(giro);
  const nuevas = {};
  for (const [i, [cx, cy]] of Object.entries(centros)) {
    const d = palabraDe(c, i);
    const [px, py] = pivote ?? [cx, cy];
    const [ax, ay] = aplicar(R, (cx - px) * f, (cy - py) * f);
    const s = sigue[i] || 1;
    nuevas[i] = { x: d.x + (px + dx + ax - cx) / s / W, y: d.y + (py + dy + ay - cy) / s / H, escala: enLimites(d.escala * f), giro: d.giro + giro };
  }
  return ponerPalabras(c, nuevas);
}

/**
 * Al cambiar las palabras del texto, lo puesto a mano sigue a la suya: las de antes y las de después
 * de lo cambiado conservan lo suyo; si se cambia una por otra, la nueva se queda en su sitio.
 */
export function remapearPalabras(por, antes, despues) {
  if (!por) return por;
  const n = Math.min(antes.length, despues.length);
  let pre = 0;
  while (pre < n && antes[pre] === despues[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && antes[antes.length - 1 - suf] === despues[despues.length - 1 - suf]) suf++;
  const out = {};
  for (const [k, v] of Object.entries(por)) {
    const i = Number(k);
    const j = i < pre ? i : i >= antes.length - suf ? i + despues.length - antes.length : i < despues.length - suf ? i : -1;
    if (j >= 0 && j < despues.length) out[j] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** El clip `nuevo` (con el texto ya cambiado) con lo puesto a mano en cada palabra de `c` en la que le toca ahora. */
export function conPalabrasDe(c, nuevo, antes, despues) {
  const camino = c.profundidad?.camino;
  if (!c.desplazaPalabras && !camino?.centros) return nuevo;
  const { desplazaPalabras: _d, ...resto } = nuevo;
  const puestas = remapearPalabras(c.desplazaPalabras, antes, despues);
  if (camino?.centros) resto.profundidad = { ...c.profundidad, camino: { ...camino, centros: remapearPalabras(camino.centros, antes, despues) ?? {} } };
  return puestas ? { ...resto, desplazaPalabras: puestas } : resto;
}
