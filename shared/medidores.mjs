// Medidores de color: histograma, forma de onda, RGB en paralelo y vectorscopio. Aquí están las cuentas (de los
// píxeles a las curvas y de las curvas a la imagen); leer el visor es cosa de src/capturaVisor.ts y poner cada
// medidor en su sitio, de src/componentes/Medidores.tsx.
//
// Todo va en niveles de 0 a 255 (0-100 IRE), con la luma y la croma de bt709, las del vídeo que se exporta.

const [KR, KG, KB] = [0.2126, 0.7152, 0.0722];
const A_CB = 2 * (1 - KB); // B − Y = 1,8556 · Cb
const A_CR = 2 * (1 - KR); // R − Y = 1,5748 · Cr
export const luma = (r, g, b) => KR * r + KG * g + KB * b;
/** Croma de un color, de −127,5 a 127,5: lo que enseña el vectorscopio (Cb a la derecha, Cr arriba). */
export const croma = (r, g, b) => {
  const y = luma(r, g, b);
  return [(b - y) / A_CB, (r - y) / A_CR];
};
export const aIre = (v) => (v / 255) * 100;

/** Sitio para `n` muestras. Se reaprovecha de un fotograma a otro (reservarlo en cada uno daba tirones). */
function sitio(m, cols, filas) {
  const n = cols * filas;
  if (m && m.y.length >= n) return Object.assign(m, { cols, filas, n });
  return { cols, filas, n, y: new Uint8ClampedArray(n), r: new Uint8ClampedArray(n), g: new Uint8ClampedArray(n), b: new Uint8ClampedArray(n), cb: new Float32Array(n), cr: new Float32Array(n) };
}

/** Muestras de una imagen RGBA, una de cada `paso` píxeles en cada lado. */
export function muestrasRgba(datos, w, h, paso = 1, antes = null) {
  const m = sitio(antes, Math.ceil(w / paso), Math.ceil(h / paso));
  let k = 0;
  for (let y = 0; y < h; y += paso) {
    for (let x = 0; x < w; x += paso, k++) {
      const o = (y * w + x) * 4;
      const [r, g, b] = [datos[o], datos[o + 1], datos[o + 2]];
      const l = luma(r, g, b);
      m.r[k] = r;
      m.g[k] = g;
      m.b[k] = b;
      m.y[k] = l;
      m.cb[k] = (b - l) / A_CB;
      m.cr[k] = (r - l) / A_CR;
    }
  }
  return m;
}

/**
 * Muestras de un fotograma I420 o NV12 (bt709, rango de vídeo), que es como llega la captura del visor: la luma
 * y la croma salen sin pasar por RGB. `planos` = [{ offset, stride }…] de VideoFrame.copyTo.
 */
export function muestrasYuv(datos, w, h, planos, paso = 1, antes = null) {
  const m = sitio(antes, Math.ceil(w / paso), Math.ceil(h / paso));
  const [py, pu, pv] = planos;
  const junto = planos.length === 2; // NV12: U y V alternados en un solo plano
  const [ku, kv] = junto ? [pu, { offset: pu.offset + 1, stride: pu.stride }] : [pu, pv];
  const s = junto ? 2 : 1;
  const { y: Y, r: R, g: G, b: B, cb: CB, cr: CR } = m;
  let k = 0;
  for (let y = 0; y < h; y += paso) {
    const fy = py.offset + y * py.stride;
    const fu = ku.offset + (y >> 1) * ku.stride;
    const fv = kv.offset + (y >> 1) * kv.stride;
    for (let x = 0; x < w; x += paso, k++) {
      const c = (x >> 1) * s;
      const l = LUMA[datos[fy + x]];
      const cb = CROMA[datos[fu + c]];
      const cr = CROMA[datos[fv + c]];
      Y[k] = l;
      R[k] = l + A_CR * cr;
      G[k] = l - VERDE_CB * cb - VERDE_CR * cr;
      B[k] = l + A_CB * cb;
      CB[k] = cb;
      CR[k] = cr;
    }
  }
  return m;
}
// De los valores del vídeo (16-235 y 16-240) a niveles enteros, ya hechos: son 256 de cada.
const LUMA = Float32Array.from({ length: 256 }, (_, i) => (i - 16) * (255 / 219));
const CROMA = Float32Array.from({ length: 256 }, (_, i) => (i - 128) * (255 / 224));
const VERDE_CB = (KB * A_CB) / KG;
const VERDE_CR = (KR * A_CR) / KG;

// ── Las curvas ──
/** Cuántas muestras hay de cada nivel (0-255), por canal y en luma. */
export function histograma(m) {
  const h = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), y: new Uint32Array(256) };
  for (const c of ['r', 'g', 'b', 'y']) {
    const [de, a] = [m[c], h[c]];
    for (let i = 0; i < m.n; i++) a[de[i]]++;
  }
  return h;
}
/**
 * La curva del histograma para pintarla: media de cinco niveles. La luma del vídeo tiene 220 niveles y no 256, y
 * sin esto saldría un peine de huecos que no está en la imagen.
 */
export function suavizar(h) {
  const out = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let [s, p] = [0, 0];
    for (let d = -2; d <= 2; d++) {
      if (i + d < 0 || i + d > 255) continue;
      s += h[i + d] * (3 - Math.abs(d));
      p += 3 - Math.abs(d);
    }
    out[i] = s / p;
  }
  return out;
}

/** Forma de onda de un canal ('y', 'r', 'g' o 'b'): por cada columna de la imagen, cuántas muestras hay de cada nivel. */
export function onda(m, canal, ancho) {
  const o = new Uint32Array(ancho * 256);
  const v = m[canal];
  const col = Int32Array.from({ length: m.cols }, (_, x) => Math.floor((x * ancho) / m.cols));
  let k = 0;
  for (let y = 0; y < m.filas; y++) for (let x = 0; x < m.cols; x++, k++) o[v[k] * ancho + col[x]]++;
  return o;
}

/** Vectorscopio: cuántas muestras hay de cada color en un cuadrado de `lado` (Cb hacia la derecha, Cr hacia arriba). */
export function vectorscopio(m, lado) {
  const o = new Uint32Array(lado * lado);
  const k = lado / 256;
  const c = lado / 2 + 0.5; // el medio, para redondear quitando decimales
  const { cb, cr, n } = m;
  for (let i = 0; i < n; i++) {
    const x = Math.min(lado - 1, (c + cb[i] * k) | 0);
    const y = Math.min(lado - 1, (c - cr[i] * k) | 0);
    o[y * lado + x]++;
  }
  return o;
}

/**
 * Lo que se ha quedado sin detalle: `negros` = parte de la imagen en negro del todo (los tres canales en 0) y
 * `blancos` = parte clara con algún canal en el tope. Un rojo puro de un título no cuenta como quemado.
 */
export function recorte(m) {
  const { r, g, b, y, n } = m;
  let negros = 0;
  let blancos = 0;
  for (let i = 0; i < n; i++) {
    if (y[i] <= 1 && r[i] <= 1 && g[i] <= 1 && b[i] <= 1) negros++;
    else if (y[i] >= 180 && (r[i] >= 254 || g[i] >= 254 || b[i] >= 254)) blancos++;
  }
  return { negros: negros / m.n, blancos: blancos / m.n };
}
/** Desde qué parte de la imagen se avisa. */
export const AVISO_RECORTE = 0.001;

// ── El vectorscopio: objetivos y piel ──
/** Los seis colores de las barras al 75 %. */
export const OBJETIVOS = [['R', 1, 0, 0], ['Mg', 1, 0, 1], ['Az', 0, 0, 1], ['Cy', 0, 1, 1], ['V', 0, 1, 0], ['Am', 1, 1, 0]].map(([nombre, r, g, b]) => ({ nombre, c: croma(r * 191.25, g * 191.25, b * 191.25) }));
/** La línea de la piel, la de los vectorscopios de siempre: a 123° del eje de Cb. */
export const ANGULO_PIEL = (123 * Math.PI) / 180;

// ── De la curva a la imagen ──
/**
 * Pinta una rejilla de cuentas como la traza de un tubo: cada punto brilla según cuántas muestras caen en él,
 * con tope. `ref` = las cuentas de un brillo medio. Suma sobre lo que ya haya en `rgba`. Con `abajo`, la fila 0
 * de la rejilla (el negro) va abajo.
 */
export function trazar(rejilla, ancho, alto, [r, g, b], ref, rgba, { abajo = false, x0 = 0, total = ancho } = {}) {
  const brillo = TABLA_BRILLO;
  for (let y = 0; y < alto; y++) {
    const fila = (abajo ? alto - 1 - y : y) * ancho;
    let o = (y * total + x0) * 4;
    for (let x = 0; x < ancho; x++, o += 4) {
      const n = rejilla[fila + x];
      if (!n) continue;
      const a = brillo[Math.min(1023, Math.max(1, Math.round((n / ref) * 128)))];
      rgba[o] += r * a;
      rgba[o + 1] += g * a;
      rgba[o + 2] += b * a;
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}
// Un punto suelto se ve (un cuarto del brillo) y mil no queman: 1 − e^(−x).
const TABLA_BRILLO = Float32Array.from({ length: 1024 }, (_, i) => 0.12 + 0.88 * (1 - Math.exp((-i / 128) * 1.1)));
