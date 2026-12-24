// Desenfoque de movimiento (shared/borroso.mjs) con ffmpeg. La vista previa hace la media de n posiciones;
// aquí se llega a la misma en log2(n) pasadas, que con 32 posiciones es seis veces más rápido: el clip se pone
// donde está al abrirse el obturador y cada pasada lo mezcla con él mismo corrido media exposición, luego un
// cuarto, un octavo… (dentro de una exposición, el movimiento es prácticamente uniforme). Y si el clip solo
// se desplaza, correrlo son píxeles enteros, que cuesta una octava parte que `perspective`.
import { borrosoDe, instantes, matrizEn, obturadorDe, QUIETO_PX } from '../shared/borroso.mjs';
import { filtro } from './pila.mjs';
import { aplicar, encadenar, invertir, traslacion } from '../shared/transformar.mjs';

/** Parte `u` de un movimiento D (una escala igual en los dos ejes, un giro y un desplazamiento): D⁰ = nada, D¹ = D. */
export function parteDe(D, u) {
  const [a, b, tx, ty] = [D[0] / D[8], D[3] / D[8], D[2] / D[8], D[5] / D[8]];
  const [s, g] = [Math.hypot(a, b) ** u, Math.atan2(b, a) * u];
  const [c, d] = [s * Math.cos(g), s * Math.sin(g)];
  // El desplazamiento, por (Aᵘ − 1) / (A − 1), con A = a + b·i.
  const [x, y] = [a - 1, b];
  const q = x * x + y * y;
  const [r, i] = q < 1e-14 ? [u, 0] : [((c - 1) * x + d * y) / q, (d * x - (c - 1) * y) / q];
  return [c, -d, r * tx - i * ty, d, c, i * tx + r * ty, 0, 0, 1];
}

/**
 * Las posiciones de los fotogramas [desdeF, desdeF + N) del clip: { N, desdeF, Ms: dónde está al abrirse, pasos:
 * por pasada, lo que se corre en cada fotograma, recto: son desplazamientos de píxeles enteros, margen: px de más
 * alrededor, zona: [x0, y0, x1, y1] por donde pasa }, o null si en ese tramo no se
 * mueve. El número de pasadas es el mismo en todo el clip: da igual por dónde se parta la exportación.
 */
export function posicionesBorrosas(p, c, m, { W, H, fps, desdeF, N }) {
  const b = borrosoDe(p, c, m, W, H);
  if (!b) return null;
  const px = Array.from({ length: N }, (_, j) => b.px[Math.min(b.px.length - 1, Math.max(0, desdeF + j))]);
  if (!px.some((x) => x >= QUIETO_PX)) return null;
  const d = instantes(b.n, obturadorDe(c));
  const M = (j, x) => matrizEn(p, c, m, (desdeF + j + x) / fps, W, H);
  const Ms = px.map((_, j) => M(j, d[0]));
  const todo = px.map((_, j) => encadenar(M(j, d[b.n - 1]), invertir(Ms[j]) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  const pasos = [];
  for (let q = b.n / 2; q >= 1; q /= 2) pasos.push(todo.map((D) => (b.recto ? traslacion(Math.round((D[2] / D[8]) * (q / (b.n - 1))), Math.round((D[5] / D[8]) * (q / (b.n - 1)))) : parteDe(D, q / (b.n - 1)))));
  // Lo que se pierde al redondear se le da a la posición de salida: el centro de la exposición queda en su sitio.
  if (b.recto) Ms.forEach((A, j) => (Ms[j] = encadenar(traslacion(...[2, 5].map((i) => todo[j][i] / todo[j][8] / 2 - pasos.reduce((t, l) => t + l[j][i], 0) / 2)), A)));
  const esq = Ms.flatMap((A, j) => [A, encadenar(todo[j], A)]).flatMap((A) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => aplicar(A, x, y)));
  const [xs, ys] = [esq.map((q) => q[0]), esq.map((q) => q[1])];
  return { N, desdeF, Ms, pasos, recto: b.recto, margen: Math.min(800, Math.ceil(Math.max(...b.px) / 2 + 2) * 2), zona: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

/**
 * La media de una exposición a partir de [et] (de W × H, con `margen` px de más por lado y el clip donde está al
 * abrirse). Devuelve la etiqueta nueva.
 */
export function promediar(et, { pasos, recto, zona }, { W, H, fps, margen, serie, filtros, sig, dirTmp }) {
  const nueva = () => `mb${sig()}`;
  // Un clip pequeño: solo el trozo por el que pasa.
  const [x0, y0] = [0, 1].map((i) => Math.max(0, Math.floor((zona[i] + margen - 4) / 2) * 2));
  const [w, h] = [Math.min(W, Math.ceil((zona[2] + margen + 4) / 2) * 2) - x0, Math.min(H, Math.ceil((zona[3] + margen + 4) / 2) * 2) - y0];
  const corta = w >= 8 && h >= 8 && w * h < 0.8 * W * H;
  const [X, Y, A, B] = corta ? [margen - x0, margen - y0, w, h] : [margen, margen, W, H];
  let cur = nueva();
  filtros.push(`[${et}]format=gbrap,premultiply=inplace=1${corta ? `,crop=${w}:${h}:${x0}:${y0}:exact=1` : ''}[${cur}]`);
  for (const Ds of pasos) {
    const [a, b, c, r] = Array.from({ length: 4 }, nueva);
    let correr;
    if (recto) correr = filtro('rgbashift', Ds.map((D) => ({ rh: D[2], rv: D[5], gh: D[2], gv: D[5], bh: D[2], bv: D[5], ah: D[2], av: D[5] })), { fps, dirTmp }, 'edge=smear');
    else {
      const esq = [[0, 0], [A, 0], [0, B], [A, B]].map(([x, y]) => Ds.map((D) => aplicar(encadenar(traslacion(X, Y), D, traslacion(-X, -Y)), x, y)));
      correr = `perspective=${esq.map((l, i) => `x${i}='${serie(l.map((q) => q[0]), '(in-1)')}':y${i}='${serie(l.map((q) => q[1]), '(in-1)')}'`).join(':')}:sense=destination:interpolation=linear:eval=frame`;
    }
    filtros.push(`[${cur}]split[${a}][${b}]`, `[${b}]${correr}[${c}]`, `[${a}][${c}]blend=all_mode=average[${r}]`);
    cur = r;
  }
  const fin = nueva();
  filtros.push(`[${cur}]${corta ? `pad=${W}:${H}:${x0}:${y0}:color=black@0,` : ''}unpremultiply=inplace=1[${fin}]`);
  return fin;
}
