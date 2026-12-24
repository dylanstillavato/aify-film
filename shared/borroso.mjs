// Desenfoque de movimiento: cada fotograma es la media de unas cuantas posiciones del clip mientras el
// obturador está abierto. Solo cuenta lo que mueve al clip (keyframes de posición, escala y giro, entrada,
// salida y zoom de la escena), no lo que se mueve dentro del vídeo.
//
// En el clip, `obturador` = grados (180 = medio fotograma abierto, como una cámara; sin poner, nada). El tiempo
// abierto va centrado en el fotograma. La vista previa (src/borrosoVisor.ts y CapaTextos) y la exportación
// (electron/borroso.mjs) hacen la media de las mismas posiciones.
import { encuadreEn } from './modelo.mjs';
import { movimientoMedio, seMueve } from './movimiento.mjs';
import { aplicar, encadenar, hayEsquinas, invertir, matrizMedio } from './transformar.mjs';

export const OBTURADOR_MAX = 720;
/** Parte de un fotograma que está abierto el obturador (0 = apagado). Con perspectiva o con el fondo del clip no se hace. */
export const obturadorDe = (c) => (c?.obturador > 0 && !c.fondo && !hayEsquinas(c) && !c.claves?.esquinas?.length ? Math.min(OBTURADOR_MAX, c.obturador) / 360 : 0);

/** Los instantes de una exposición, en fotogramas desde el suyo: `n` repartidos por igual y centrados. */
export const instantes = (n, abierto) => Array.from({ length: n }, (_, j) => ((j + 0.5) / n - 0.5) * abierto);

/** Matriz (unidades del contenido → px del lienzo) de un vídeo o una foto en el segundo `local`, con su entrada, salida y zoom de la escena. */
export function matrizEn(p, c, m, local, W, H) {
  const M = matrizMedio(m, encuadreEn(c, local), W, H);
  return seMueve(p, c) ? encadenar(movimientoMedio(p, c, m, Math.max(0, Math.min(c.dur, local)), W, H).M, M) : M;
}

/** Cuánto se mueve (px del lienzo) lo que se ve entre dos matrices que van de `cuadro` ([ancho, alto]) al lienzo. */
export function recorridoPx(A, B, [w, h], W, H) {
  const Ai = invertir(A);
  if (!Ai) return 0;
  const D = encadenar(B, Ai);
  const max = (pts) => Math.max(...pts.map(([x, y]) => Math.hypot(...aplicar(D, x, y).map((v, i) => v - [x, y][i]))));
  // En las esquinas del clip o, si se sale, en las del lienzo: lo que queda fuera no se ve.
  return Math.min(max([[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => aplicar(A, x, y))), max([[0, 0], [W, 0], [0, H], [W, H]]));
}
/** Menos que esto no se nota: ese fotograma va sin desenfocar. */
export const QUIETO_PX = 0.5;
/** Cuántas posiciones hacen falta para que no se vean copias sueltas (potencia de 2). */
export const cuantas = (px, max = 32) => Math.min(max, Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(1, px / 4)))));

const guardadas = new WeakMap(); // clip → { clave, r }
/**
 * De un clip de vídeo o una foto: { n (posiciones por fotograma, las mismas en todo el clip), px: lo que se
 * mueve en cada fotograma, recto: solo se desplaza, sin crecer ni girar }, o null si no se desenfoca nada.
 */
export function borrosoDe(p, c, m, W, H) {
  const abierto = obturadorDe(c);
  if (!abierto || c.congelado || !m?.ancho || !(seMueve(p, c) || ['escala', 'x', 'y', 'giro'].some((k) => c.claves?.[k]?.length))) return null;
  const clave = c.seguirEscena ? p.clips : `${W}x${H}|${p.fps}`;
  const ya = guardadas.get(c);
  if (ya?.clave === clave) return ya.r;
  const N = Math.max(1, Math.round(c.dur * p.fps));
  let recto = true;
  const px = Array.from({ length: N }, (_, k) => {
    const [A, B] = [-1, 1].map((s) => matrizEn(p, c, m, (k + (s * abierto) / 2) / p.fps, W, H));
    recto &&= [0, 1, 3, 4].every((i) => Math.abs(A[i] / A[8] - B[i] / B[8]) < 1e-3);
    return recorridoPx(A, B, [1, 1], W, H);
  });
  const max = Math.max(...px);
  // (correr píxeles enteros llega a 255 por pasada)
  const r = max < QUIETO_PX ? null : { n: cuantas(max), px, recto: recto && max < 480 };
  guardadas.set(c, { clave, r });
  return r;
}

/** Los tramos [a, b) de fotogramas del clip que se desenfocan y los que no, sin tramos quietos de menos de `min`. */
export function tramosBorrosos({ px }, a, b, min = 12) {
  const si = Array.from({ length: b - a }, (_, j) => (px[Math.min(px.length - 1, Math.max(0, a + j))] ?? 0) >= QUIETO_PX);
  const out = [];
  si.forEach((v, j) => {
    const u = out[out.length - 1];
    if (u && u.si === v) u.b = a + j + 1;
    else out.push({ a: a + j, b: a + j + 1, si: v });
  });
  return out
    .map((t) => (t.si || t.b - t.a >= min ? t : { ...t, si: true }))
    .reduce((l, t) => {
      const u = l[l.length - 1];
      if (u && u.si === t.si) u.b = t.b;
      else l.push({ ...t });
      return l;
    }, []);
}
