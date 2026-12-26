// Transformación libre (como Ctrl+T de Photoshop), compartida por la vista previa y la exportación.
//
// Un clip visual se describe en «unidades del contenido»: (u, v) en [0, 1]² sobre la imagen ya
// girada (rot 0/90/180/270) y volteada, y sobre el recuadro medido de un texto o un gráfico. Sobre
// eso se aplica, en este orden:
//   1. el recorte  (solo se ve [izq, 1 - der] × [arriba, 1 - abajo]);
//   2. la perspectiva (las 4 esquinas desplazadas, una homografía del cuadrado unidad);
//   3. el tamaño   (el recuadro del contenido × escala × escalaX / escalaY, alrededor del centro);
//   4. el giro libre (grados, en el sentido de las agujas, alrededor del centro);
//   5. la posición (centro del lienzo + x·W, y·H).
// Todo eso es una sola matriz 3×3 proyectiva M: la vista previa la pone como CSS matrix3d y la
// exportación manda las esquinas a ffmpeg (perspective), así las dos salen iguales.

import { puntoGirado, dimsGiradas } from './modelo.mjs';

// ── Matrices 3×3 (por filas: [a b c d e f g h i]) ─────────────────────
export const IDENTIDAD = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiplicar(A, B) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return r;
}

export const encadenar = (...ms) => ms.reduce((a, b) => multiplicar(a, b));

export function invertir(M) {
  const [a, b, c, d, e, f, g, h, i] = M;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

/** Punto (x, y) por M, con la división proyectiva. */
export function aplicar(M, x, y) {
  const w = M[6] * x + M[7] * y + M[8];
  return [(M[0] * x + M[1] * y + M[2]) / w, (M[3] * x + M[4] * y + M[5]) / w];
}
/** w del punto (> 0 = delante del horizonte de la perspectiva). */
export const profundidad = (M, x, y) => M[6] * x + M[7] * y + M[8];

export const traslacion = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
export const escalado = (x, y) => [x, 0, 0, 0, y, 0, 0, 0, 1];
export function rotacion(grados) {
  const r = (grados * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

/** Homografía que lleva los 4 puntos `de` a los 4 puntos `a` (sistema 8×8 por Gauss). */
export function homografia(de, a) {
  const F = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = de[k];
    const [X, Y] = a[k];
    F.push([x, y, 1, 0, 0, 0, -X * x, -X * y, X]);
    F.push([0, 0, 0, x, y, 1, -Y * x, -Y * y, Y]);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(F[r][col]) > Math.abs(F[piv][col])) piv = r;
    if (Math.abs(F[piv][col]) < 1e-12) return null;
    [F[col], F[piv]] = [F[piv], F[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = F[r][col] / F[col][col];
      if (f) for (let j = col; j < 9; j++) F[r][j] -= f * F[col][j];
    }
  }
  const h = F.map((fila, i) => fila[8] / fila[i]);
  return [...h, 1];
}

// ── Lo que guarda el clip ─────────────────────────────────────────────
/** Esquinas del cuadrado unidad: arriba izq., arriba dcha., abajo dcha., abajo izq. */
export const UNIDAD = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Desplazamiento de cada esquina (fracción del ancho y del alto del contenido). */
export function esquinasDe(c) {
  const e = c?.esquinas;
  return UNIDAD.map((_, i) => [Number(e?.[i]?.x) || 0, Number(e?.[i]?.y) || 0]);
}
export const hayEsquinas = (c) => esquinasDe(c).some(([x, y]) => Math.abs(x) > 1e-6 || Math.abs(y) > 1e-6);

/** Recorte del clip en fracciones del contenido, siempre dejando al menos un 2 % visible. */
export function recorteDe(c) {
  const r = c?.recorte || {};
  const lim = (v) => Math.max(0, Math.min(0.98, Number(v) || 0));
  let izq = lim(r.izq);
  let der = lim(r.der);
  let arriba = lim(r.arriba);
  let abajo = lim(r.abajo);
  if (izq + der > 0.98) der = 0.98 - izq;
  if (arriba + abajo > 0.98) abajo = 0.98 - arriba;
  return { izq, der, arriba, abajo };
}
export const hayRecorte = (c) => {
  const r = recorteDe(c);
  return r.izq + r.der + r.arriba + r.abajo > 1e-6;
};
/** Rectángulo visible del contenido: { u0, u1, v0, v1 }. */
export function rectVisible(c) {
  const r = recorteDe(c);
  return { u0: r.izq, u1: 1 - r.der, v0: r.arriba, v1: 1 - r.abajo };
}

/** ¿Usa la transformación libre (giro libre, estirado, recorte o perspectiva)? */
export function libre(c) {
  if (!c) return false;
  return (
    Math.abs(c.giro ?? 0) > 1e-6 ||
    !!c.claves?.giro?.length ||
    Math.abs((c.escalaX ?? 1) - 1) > 1e-6 ||
    Math.abs((c.escalaY ?? 1) - 1) > 1e-6 ||
    hayRecorte(c) ||
    hayEsquinas(c) ||
    !!c.claves?.recorte?.length ||
    !!c.claves?.esquinas?.length ||
    radioDe(c) > 0
  );
}

/** Radio de las esquinas de un vídeo o imagen (px del lienzo a 1080 en el lado corto; 0 = rectas). */
export const radioDe = (c) => Math.max(0, Number(c?.radio) || 0);

/**
 * Radios de las esquinas en px del contenido ya colocado, con la escala de referencia del clip
 * (la de su primer fotograma): con un zoom animado, las esquinas crecen con el clip (igual que la
 * máscara fija de la exportación). `p` = parámetros de la matriz con esa escala.
 */
export function radioEnLienzo(c, W, H) {
  return (radioDe(c) * Math.min(W, H)) / 1080;
}

/** Lo que vuelve a dejar el clip sin transformación libre (y sin zoom ni posición). */
export const SIN_TRANSFORMAR = { escala: undefined, x: undefined, y: undefined, giro: undefined, escalaX: undefined, escalaY: undefined, recorte: undefined, esquinas: undefined, cajaTexto: undefined };

/** Homografía de la perspectiva: cuadrado unidad → esquinas desplazadas. */
export function homografiaClip(c) {
  if (!hayEsquinas(c)) return IDENTIDAD;
  const d = esquinasDe(c);
  return homografia(UNIDAD, UNIDAD.map(([x, y], i) => [x + d[i][0], y + d[i][1]])) || IDENTIDAD;
}

/**
 * Matriz de unidades del contenido → píxeles del lienzo.
 * `caja` = { bw, bh } tamaño del contenido sin escalar, `cx, cy` su centro en el lienzo,
 * `sx, sy` la escala de cada eje y `giro` en grados.
 */
export function matrizLibre({ bw, bh, cx, cy, sx, sy, giro = 0, hom = IDENTIDAD }) {
  return encadenar(traslacion(cx, cy), rotacion(giro), escalado(sx * bw, sy * bh), traslacion(-0.5, -0.5), hom);
}

/** Tamaño del recuadro de un vídeo o imagen en el lienzo a escala 1 (lo llena, como object-fit: cover). */
export function cajaMedio(m, c, W, H) {
  const g = dimsGiradas(m, c);
  const k = Math.max(W / g.ancho, H / g.alto);
  return { bw: g.ancho * k, bh: g.alto * k, gw: g.ancho, gh: g.alto };
}

/** Parámetros de la matriz de un vídeo o imagen (`c` ya con su encuadre del instante). */
export function parametrosMedio(m, c, W, H) {
  const { bw, bh } = cajaMedio(m, c, W, H);
  const e = c.escala ?? 1;
  return { bw, bh, cx: W / 2 + (c.x ?? 0) * W, cy: H / 2 + (c.y ?? 0) * H, sx: e * (c.escalaX ?? 1), sy: e * (c.escalaY ?? 1), giro: c.giro ?? 0, hom: homografiaClip(c) };
}
export const matrizMedio = (m, c, W, H) => matrizLibre(parametrosMedio(m, c, W, H));

/**
 * Parámetros de la matriz de un texto o gráfico. `cajaTexto` = recuadro medido del contenido sin
 * transformar (fracciones del lienzo); la escala propia del texto ya va dentro del contenido.
 */
export function parametrosTexto(c, W, H) {
  const k = c.cajaTexto;
  if (!k) return null;
  const bw = Math.max(1, k.w * W);
  const bh = Math.max(1, k.h * H);
  return { bw, bh, cx: (k.x + k.w / 2 + (c.x ?? 0)) * W, cy: (k.y + k.h / 2 + (c.y ?? 0)) * H, sx: c.escalaX ?? 1, sy: c.escalaY ?? 1, giro: c.giro ?? 0, hom: homografiaClip(c) };
}

// ── Vista previa (CSS) ────────────────────────────────────────────────
/** CSS matrix3d de una matriz 3×3 (con transform-origin: 0 0). */
export function cssMatrix3d(M) {
  const v = [M[0], M[3], 0, M[6], M[1], M[4], 0, M[7], 0, 0, 1, 0, M[2], M[5], 0, M[8]];
  return `matrix3d(${v.map((x) => +x.toFixed(9)).join(',')})`;
}

/** Del elemento del medio (fracción del bruto sin girar) a unidades del contenido (girado y volteado). */
export function matrizGiro(c) {
  const p0 = puntoGirado(c, 0, 0);
  const p1 = puntoGirado(c, 1, 0);
  const p2 = puntoGirado(c, 0, 1);
  return [p1[0] - p0[0], p2[0] - p0[0], p0[0], p1[1] - p0[1], p2[1] - p0[1], p0[1], 0, 0, 1];
}

/**
 * Transform y clip-path del <video>/<img> de un clip. El elemento mide `ew × eh` px (el bruto sin
 * girar, a tamaño de cubrir el lienzo) y va arriba a la izquierda del lienzo; `k` = píxeles de la
 * vista previa por píxel del proyecto.
 * @param {number[] | null} [post]
 */
export function cssMedio(m, c, W, H, k, ref = c, post = null) {
  const { M, ew, eh, lado } = matrizElementoMedio(m, c, W, H, k);
  const G = matrizGiro(c);
  let clip = '';
  const radio = radioEnLienzo(c, W, H);
  if (hayRecorte(c) || radio > 0) {
    const Gi = invertir(G);
    const { u0, u1, v0, v1 } = rectVisible(c);
    const a = aplicar(Gi, u0, v0);
    const b = aplicar(Gi, u1, v1);
    const [l, rr, t, bb] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    let redondo = '';
    if (radio > 0) {
      // Radio en px del elemento: el elemento mide el bruto a tamaño de cubrir (× k) y el clip lo
      // escala sx, sy (los de su primer fotograma); girado 90°, los ejes del elemento se cruzan.
      const e = (ref?.escala ?? 1) || 1;
      const sx = Math.abs(e * (ref?.escalaX ?? 1)) || 1;
      const sy = Math.abs(e * (ref?.escalaY ?? 1)) || 1;
      const rx = (radio * k) / (lado ? sy : sx);
      const ry = (radio * k) / (lado ? sx : sy);
      redondo = ` round ${+rx.toFixed(3)}px / ${+ry.toFixed(3)}px`;
    }
    clip = `inset(${pct(t)} ${pct(1 - rr)} ${pct(1 - bb)} ${pct(l)}${redondo})`;
  }
  // `post` = lo que mueve al clip ya colocado (entrada, salida, zoom de la escena), en px del lienzo.
  return { ancho: ew, alto: eh, transform: cssMatrix3d(post ? encadenar(escalado(k, k), post, escalado(1 / k, 1 / k), M) : M), clip };
}

/** Matriz del elemento <video>/<img> (px del elemento → px de la vista previa) y su tamaño. */
export function matrizElementoMedio(m, c, W, H, k) {
  const p = parametrosMedio(m, c, W, H);
  const r = (((c?.rot ?? 0) % 360) + 360) % 360;
  const lado = r === 90 || r === 270;
  const ew = (lado ? p.bh : p.bw) * k;
  const eh = (lado ? p.bw : p.bh) * k;
  const G = matrizGiro(c);
  const M = encadenar(escalado(k, k), matrizLibre(p), G, escalado(1 / ew, 1 / eh));
  return { M, ew, eh, lado };
}
const pct = (x) => `${+(Math.max(0, x) * 100).toFixed(4)}%`;

/** Transform y clip-path de la capa de un texto o gráfico (mide `W·k × H·k` px, arriba izq.). */
export function cssTexto(c, W, H, k) {
  const p = parametrosTexto(c, W, H);
  if (!p) return null;
  const kt = c.cajaTexto;
  const E = encadenar(escalado(1 / p.bw, 1 / p.bh), traslacion(-kt.x * W, -kt.y * H), escalado(1 / k, 1 / k));
  const M = encadenar(escalado(k, k), matrizLibre(p), E);
  let clip = '';
  if (hayRecorte(c)) {
    const { u0, u1, v0, v1 } = rectVisible(c);
    clip = `inset(${pct(kt.y + v0 * kt.h)} ${pct(1 - (kt.x + u1 * kt.w))} ${pct(1 - (kt.y + v1 * kt.h))} ${pct(kt.x + u0 * kt.w)})`;
  }
  return { transform: cssMatrix3d(M), clip, M };
}

// ── Exportación (ffmpeg) ──────────────────────────────────────────────
/**
 * Puntos del lienzo a los que `perspective=…:sense=destination` debe mandar las esquinas de un
 * fotograma W×H que lleva el trozo `rect` del contenido estirado en [pad, W-pad] × [pad, H-pad]
 * (el borde de `pad` px va transparente: perspective repite el borde de la imagen fuera de ella).
 * Orden de ffmpeg: arriba izq., arriba dcha., abajo izq., abajo dcha. null si alguno cae detrás
 * del horizonte de la perspectiva.
 */
export function puntosPerspectiva(M, rect, W, H, pad = 2) {
  return extremosConMargen(rect, W, H, pad).map(([u, v]) => (profundidad(M, u, v) <= 1e-9 ? null : aplicar(M, u, v))).reduce((a, p) => (a && p ? [...a, p] : null), []);
}
/** Las 4 esquinas (orden de ffmpeg) del trozo `rect` ampliado con el margen transparente. */
export function extremosConMargen(rect, W, H, pad = 2) {
  const du = ((rect.u1 - rect.u0) * pad) / (W - 2 * pad);
  const dv = ((rect.v1 - rect.v0) * pad) / (H - 2 * pad);
  const [a, b, c, d] = [rect.u0 - du, rect.u1 + du, rect.v0 - dv, rect.v1 + dv];
  return [[a, c], [b, c], [a, d], [b, d]];
}

/**
 * Parte del contenido que cae dentro del lienzo (con un margen), recortada a `rect`: así se
 * escala solo lo que se ve (un clip con mucho zoom no pierde resolución). null = no se ve nada.
 * Si el lienzo cruza el horizonte de la perspectiva, se devuelve `rect` entero.
 */
export function zonaVisible(M, rect, W, H, margen = 8) {
  const Mi = invertir(M);
  if (!Mi) return null;
  const esq = [[-margen, -margen], [W + margen, -margen], [W + margen, H + margen], [-margen, H + margen]];
  if (esq.some(([x, y]) => profundidad(Mi, x, y) <= 1e-9)) return rect;
  // El horizonte de M dentro del lienzo tampoco vale (el contenido iría al infinito).
  const pts = esq.map(([x, y]) => aplicar(Mi, x, y));
  const u0 = Math.max(rect.u0, Math.min(...pts.map((p) => p[0])));
  const u1 = Math.min(rect.u1, Math.max(...pts.map((p) => p[0])));
  const v0 = Math.max(rect.v0, Math.min(...pts.map((p) => p[1])));
  const v1 = Math.min(rect.v1, Math.max(...pts.map((p) => p[1])));
  if (u1 - u0 <= 1e-6 || v1 - v0 <= 1e-6) return null;
  return { u0, u1, v0, v1 };
}

/**
 * Para la exportación con keyframes: cada esquina (orden de ffmpeg) como desplazamiento desde el
 * centro antes de girar y escalar (px a escala 1): punto = centro + R(giro) · (sx·ax, sy·ay).
 */
export function anclasLocales(p, rect, W, H, pad = 2) {
  return extremosConMargen(rect, W, H, pad).map(([u, v]) => {
    const [a, b] = aplicar(p.hom, u, v);
    return [(a - 0.5) * p.bw, (b - 0.5) * p.bh];
  });
}

// ── Edición en el visor ───────────────────────────────────────────────
/** Las 4 esquinas visibles (con el recorte) en el lienzo: arriba izq., arriba dcha., abajo dcha., abajo izq. */
export function esquinasVisibles(M, rect) {
  const { u0, u1, v0, v1 } = rect;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => aplicar(M, u, v));
}

/** ¿Es convexo (y no se cruza) el cuadrilátero? */
export function convexo(q) {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) return false;
    if (!signo) signo = Math.sign(z);
    else if (Math.sign(z) !== signo) return false;
  }
  return true;
}

/** ¿Está el punto dentro del cuadrilátero convexo? */
export function dentro(q, [x, y]) {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b] = [q[i], q[(i + 1) % 4]];
    const z = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (Math.abs(z) < 1e-9) continue;
    if (!signo) signo = Math.sign(z);
    else if (Math.sign(z) !== signo) return false;
  }
  return true;
}

/**
 * Perspectiva: la esquina visible `i` (0 arriba izq. … 3 abajo izq.) se va al punto `destino` del
 * lienzo y las otras tres se quedan. Devuelve las `esquinas` nuevas del clip, o null si el
 * cuadrilátero se cruzaría. `p` = parámetros de la matriz (sin la homografía: se usa la del clip).
 */
export function esquinasConPunto(c, p, i, destino) {
  const rect = rectVisible(c);
  const hom = homografiaClip(c);
  const afin = matrizLibre({ ...p, hom: IDENTIDAD });
  const Ai = invertir(afin);
  if (!Ai) return null;
  const fuente = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const q = fuente.map(([u, v]) => aplicar(hom, u, v));
  q[i] = aplicar(Ai, destino[0], destino[1]);
  if (!convexo(q)) return null;
  const h = homografia(fuente, q);
  if (!h) return null;
  const nuevas = UNIDAD.map(([x, y]) => aplicar(h, x, y));
  if (!convexo(nuevas) || UNIDAD.some(([x, y]) => profundidad(h, x, y) <= 1e-9)) return null;
  const redondo = (x) => Math.round(x * 1e5) / 1e5;
  return nuevas.map(([x, y], k) => ({ x: redondo(x - UNIDAD[k][0]), y: redondo(y - UNIDAD[k][1]) }));
}

/**
 * Escalar con un asa. `asa` 0-3 = esquinas (como esquinasVisibles), 4-7 = lados (arriba, dcha.,
 * abajo, izq.). `proporcional` = mismo factor en los dos ejes; `centro` = desde el centro (⌥).
 * Devuelve { fx, fy, dx, dy }: factores de cada eje (en los ejes del clip, ya girado) y cuánto se
 * mueve el centro en px del lienzo para que el lado o la esquina contraria no se muevan.
 */
export function escalarConAsa(M, p, rect, asa, puntero, { proporcional, centro }) {
  const q = esquinasVisibles(M, rect);
  const lado = asa >= 4;
  const punto = lado ? medio(q[asa - 4], q[(asa - 3) % 4]) : q[asa];
  const contrario = lado ? medio(q[(asa - 2) % 4], q[(asa - 1) % 4]) : q[(asa + 2) % 4];
  // Ejes del clip girado (sin escala): todo se mide ahí.
  const R = rotacion(-p.giro);
  const loc = ([x, y]) => aplicar(R, x - p.cx, y - p.cy);
  const h0 = loc(punto);
  const a = centro ? [0, 0] : loc(contrario);
  const P = loc(puntero);
  const fac = (eje) => {
    const den = h0[eje] - a[eje];
    if (Math.abs(den) < 1) return 1;
    return Math.max(0.01, (P[eje] - a[eje]) / den);
  };
  let fx = 1;
  let fy = 1;
  if (!lado) {
    if (proporcional) {
      const d = [h0[0] - a[0], h0[1] - a[1]];
      const n2 = d[0] * d[0] + d[1] * d[1];
      const f = n2 < 1 ? 1 : Math.max(0.01, ((P[0] - a[0]) * d[0] + (P[1] - a[1]) * d[1]) / n2);
      fx = fy = f;
    } else {
      fx = fac(0);
      fy = fac(1);
    }
  } else {
    const eje = asa === 5 || asa === 7 ? 0 : 1;
    const f = fac(eje);
    if (proporcional) fx = fy = f;
    else if (eje === 0) fx = f;
    else fy = f;
  }
  // El ancla se queda donde estaba: el centro se mueve a + (a - F·a), girado al lienzo.
  const mov = [a[0] - fx * a[0], a[1] - fy * a[1]];
  const [dx, dy] = aplicar(rotacion(p.giro), mov[0], mov[1]);
  return { fx, fy, dx, dy };
}
const medio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Punto del lienzo → unidades del contenido (para recortar con las asas). */
export function aContenido(M, punto) {
  const Mi = invertir(M);
  return Mi ? aplicar(Mi, punto[0], punto[1]) : null;
}

/** Giro (grados) del centro al puntero, para rotar con el ratón. */
export const anguloDesde = (cx, cy, [x, y]) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;

/** Normaliza grados a (-180, 180]. */
export function normalizarGrados(g) {
  let r = ((g % 360) + 360) % 360;
  if (r > 180) r -= 360;
  return Math.round(r * 1000) / 1000;
}

// ── Varios a la vez (⌘T con varios clips seleccionados) ──────────────
/** Recuadro (alineado con el lienzo) que abraza los cuadriláteros de todos: [[x0, y0], …] en px. */
export function cajaGrupo(cuadros) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const q of cuadros)
    for (const [x, y] of q) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  if (!Number.isFinite(x0)) return null;
  return { bw: Math.max(1, x1 - x0), bh: Math.max(1, y1 - y0), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, sx: 1, sy: 1, giro: 0, hom: IDENTIDAD };
}

/**
 * Lo que le pasa a un clip del grupo cuando el grupo se escala `fx, fy` y gira `giro` grados
 * alrededor de `pivote` y luego se mueve `dx, dy` (px del lienzo). `cx, cy` = centro del clip en
 * px y `giroClip` su giro. Devuelve cuánto se mueve su centro (px), el factor de cada eje del
 * clip (en sus ejes: con el clip girado, el estirado del grupo se reparte entre los dos) y el giro
 * que se le suma. Así todos guardan su sitio unos respecto a otros.
 * @param {{ cx: number, cy: number, giroClip?: number }} clip
 * @param {{ fx?: number, fy?: number, giro?: number, dx?: number, dy?: number, pivote: [number, number] }} op
 */
export function transformarEnGrupo({ cx, cy, giroClip = 0 }, { fx = 1, fy = 1, giro = 0, dx = 0, dy = 0, pivote }) {
  const [px, py] = pivote;
  const [rx, ry] = aplicar(rotacion(giro), (cx - px) * fx, (cy - py) * fy);
  const nx = px + rx + dx;
  const ny = py + ry + dy;
  let kx = fx;
  let ky = fy;
  if (Math.abs(fx - fy) > 1e-9) {
    const a = (giroClip * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    kx = Math.hypot(fx * c, fy * s);
    ky = Math.hypot(fx * s, fy * c);
  }
  return { mx: nx - cx, my: ny - cy, kx, ky, giro };
}

/**
 * Valores nuevos de un clip del grupo: `v0` = sus valores en el cabezal (escala, x, y, giro,
 * escalaX, escalaY), `p` = los parámetros de su matriz, `medio` = vídeo o imagen (los textos se
 * escalan con escalaX / escalaY: su escala es el tamaño de la letra). Devuelve solo lo que cambia.
 */
export function valoresEnGrupo(v0, p, medio, op, W, H) {
  const r = transformarEnGrupo({ cx: p.cx, cy: p.cy, giroClip: p.giro }, op);
  const out = {};
  if (Math.abs(r.kx - 1) > 1e-9 || Math.abs(r.ky - 1) > 1e-9) {
    if (medio && Math.abs(r.kx - r.ky) < 1e-9) out.escala = Math.max(0.01, (v0.escala ?? 1) * r.kx);
    else {
      out.escalaX = +((v0.escalaX ?? 1) * r.kx).toFixed(5);
      out.escalaY = +((v0.escalaY ?? 1) * r.ky).toFixed(5);
    }
  }
  if (Math.abs(r.giro) > 1e-9) out.giro = (v0.giro ?? 0) + r.giro;
  out.x = Math.round(((v0.x ?? 0) + r.mx / W) * W * 100) / (W * 100);
  out.y = Math.round(((v0.y ?? 0) + r.my / H) * H * 100) / (H * 100);
  return out;
}
