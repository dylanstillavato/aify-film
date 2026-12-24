// Las máscaras (shared/mascaras.mjs) con ffmpeg: el contorno de cada una se pinta aquí, fotograma a
// fotograma, en una tira de PNG grises (casi todo es liso: ocupan muy poco), y ffmpeg pone el borde suave,
// la opacidad y las junta. La vista previa pinta los mismos contornos con SVG (svgMascaras).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { mascarasEn, pendiente } from '../shared/mascaras.mjs';
import { filtro, gauss } from './pila.mjs';

let UNICO = 0;
/** Renglones por píxel al pintar el contorno: 16 tonos en los bordes horizontales; en los verticales, exacto. */
const RENGLONES = 16;

/**
 * Cuánto cubre el contorno cerrado `puntos` (px del lienzo) en cada píxel de la zona { x, y, w, h }, de 0 a
 * 255, con el borde alisado. `trazo` > 0 lo hace crecer esos px (con las puntas redondas); < 0, encoger.
 */
export const rasterizar = (puntos, trazo, zona) => rasterizarMedia([puntos], trazo, zona);
/** Como `rasterizar`, la media de varios contornos (los de una exposición, con desenfoque de movimiento). */
export function rasterizarMedia(copias, trazo, zona) {
  const out = new Uint8Array(zona.w * zona.h);
  // Solo se calcula el recuadro por el que pasa el contorno; el resto se queda a cero.
  const m = Math.max(0, trazo) + 2;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of copias)
    for (const q of c) {
      if (q[0] < x0) x0 = q[0];
      if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[1] > y1) y1 = q[1];
    }
  const X = Math.max(zona.x, Math.floor(x0 - m));
  const Y = Math.max(zona.y, Math.floor(y0 - m));
  const w = Math.min(zona.x + zona.w, Math.ceil(x1 + m)) - X;
  const h = Math.min(zona.y + zona.h, Math.ceil(y1 + m)) - Y;
  if (!(w > 0 && h > 0)) return out;
  let cubre;
  if (Math.abs(trazo) <= 0.05) cubre = cobertura(copias, X, Y, w, h);
  else {
    // (al crecer o encoger, cada uno por su cuenta)
    cubre = new Float32Array(w * h);
    for (const c of copias) {
      if (c.length < 3) continue;
      const una = cobertura([c], X, Y, w, h);
      crecer(una, c, trazo, X, Y, w, h);
      for (let i = 0; i < una.length; i++) cubre[i] += una[i] / copias.length;
    }
  }
  for (let y = 0; y < h; y++) {
    const de = y * w;
    const a = (y + Y - zona.y) * zona.w + X - zona.x;
    for (let x = 0; x < w; x++) out[a + x] = cubre[de + x] * 255 + 0.5;
  }
  return out;
}

/**
 * La media de lo que cubren los contornos (0-1), renglón a renglón (sin arrays ni objetos en los bucles de
 * dentro: se hace para cada fotograma). Lo de en medio de cada tramo se apunta donde empieza y donde acaba, en
 * `salto`, y se suma al final.
 */
function cobertura(copias, X, Y, w, h) {
  const cubre = new Float32Array(w * h);
  const salto = new Float64Array(w * h + 1);
  // Con muchos contornos hacen falta menos renglones de cada uno, repartidos: la media ya alisa los bordes.
  const n = Math.max(1, Math.min(RENGLONES / 2, 2 ** Math.floor(Math.log2(copias.length))));
  const cada = RENGLONES / n;
  const peso = 1 / cada / copias.length;
  copias.forEach((puntos, i) => {
    const N = puntos.length;
    if (N < 3) return;
    const corrido = ((i % n) + 0.5) / n / cada;
    // Cruces de cada renglón con los lados, y hacia dónde va cada lado: listas seguidas, ordenadas por renglón.
    const filas = Array.from({ length: h * cada }, () => null);
    for (let j = 0; j < N; j++) {
      const [ax, ay] = puntos[j];
      const [bx, by] = puntos[(j + 1) % N];
      if (ay === by) continue;
      const s = ay < by ? 1 : -1;
      const [y0, y1] = s > 0 ? [ay - Y, by - Y] : [by - Y, ay - Y];
      const m = (bx - ax) / (by - ay);
      const r0 = Math.max(0, Math.ceil((y0 - corrido) * cada));
      const r1 = Math.min(filas.length - 1, Math.ceil((y1 - corrido) * cada) - 1);
      for (let r = r0; r <= r1; r++) (filas[r] ??= []).push(ax - X + (r / cada + corrido + Y - ay) * m, s);
    }
    for (let r = 0; r < filas.length; r++) {
      const l = filas[r];
      if (!l) continue;
      // (por inserción: casi siempre son dos)
      for (let a = 2; a < l.length; a += 2) {
        const x = l[a];
        const s = l[a + 1];
        let b = a - 2;
        for (; b >= 0 && l[b] > x; b -= 2) {
          l[b + 2] = l[b];
          l[b + 3] = l[b + 1];
        }
        l[b + 2] = x;
        l[b + 3] = s;
      }
      const fila = Math.floor(r / cada) * w;
      let vueltas = 0;
      let ini = 0;
      for (let q = 0; q < l.length; q += 2) {
        if (vueltas === 0) ini = l[q];
        vueltas += l[q + 1];
        if (vueltas !== 0) continue;
        const a = ini > 0 ? ini : 0;
        const b = l[q] < w ? l[q] : w;
        if (b <= a) continue;
        const ia = Math.floor(a);
        const ib = Math.min(w - 1, Math.floor(b));
        if (ia === ib) cubre[fila + ia] += (b - a) * peso;
        else {
          cubre[fila + ia] += (ia + 1 - a) * peso;
          salto[fila + ia + 1] += peso;
          salto[fila + ib] -= peso;
          cubre[fila + ib] += (b - ib) * peso;
        }
      }
    }
  });
  let lleva = 0;
  for (let i = 0; i < cubre.length; i++) {
    lleva += salto[i];
    const v = cubre[i] + lleva;
    cubre[i] = v > 1 ? 1 : v < 0 ? 0 : v;
  }
  return cubre;
}

/** El contorno crece o encoge `trazo` px: lo que queda a esa distancia de sus lados. */
function crecer(cubre, puntos, trazo, X, Y, w, h) {
  const E = Math.abs(trazo);
  const R = E + 1;
  const cerca = new Float32Array(w * h).fill(1e9); // distancia al cuadrado
  for (let i = 0; i < puntos.length; i++) {
    const ax = puntos[i][0] - X;
    const ay = puntos[i][1] - Y;
    const dx = puntos[(i + 1) % puntos.length][0] - X - ax;
    const dy = puntos[(i + 1) % puntos.length][1] - Y - ay;
    const L = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - R));
    const i1 = Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + R));
    const j0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - R));
    const j1 = Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + R));
    for (let y = j0; y <= j1; y++) {
      const uy = y + 0.5 - ay;
      for (let x = i0; x <= i1; x++) {
        const ux = x + 0.5 - ax;
        let u = L ? (ux * dx + uy * dy) / L : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = ux - u * dx;
        const py = uy - u * dy;
        const d = px * px + py * py;
        const k = y * w + x;
        if (d < cerca[k]) cerca[k] = d;
      }
    }
  }
  for (let i = 0; i < cubre.length; i++) {
    if (cerca[i] > R * R) continue;
    const d = Math.sqrt(cerca[i]);
    if (trazo > 0) cubre[i] = Math.max(cubre[i], Math.min(1, E + 0.5 - d));
    else cubre[i] = Math.min(cubre[i], Math.max(0, d - E + 0.5));
  }
}

const TABLA = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** Un PNG gris de 8 bits. */
export function pngGris(datos, w, h) {
  const filas = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) filas.set(datos.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const trozo = (tipo, d) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), d]);
    const [n, c] = [Buffer.alloc(4), Buffer.alloc(4)];
    n.writeUInt32BE(d.length);
    c.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([n, cuerpo, c]);
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(w, 0);
  cab.writeUInt32BE(h, 4);
  cab[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(filas, { level: 1 })), trozo('IEND', Buffer.alloc(0))]);
}

/** Lo que dibujan las máscaras del clip (o de su efecto) en `N` fotogramas desde el fotograma `desdeF` del clip; null = ninguna. */
export function mascarasPorFotogramas(p, c, desdeF, N, fps, efecto) {
  const una = (k) => mascarasEn(p, c, k / fps, efecto);
  if (!una(desdeF).length) return null;
  // El borde suave más pequeño de todo el clip: decide a qué tamaño se difumina, igual en todos los trozos.
  const total = Math.max(1, Math.round(c.dur * fps));
  const paso = Math.max(1, Math.floor(total / 60));
  const min = [];
  for (let k = 0; k < total; k += paso) una(k).forEach((x, i) => (min[i] = Math.min(min[i] ?? Infinity, x.sigma)));
  return { cuadros: Array.from({ length: N }, (_, j) => una(desdeF + j)), min };
}

/**
 * Pone en el grafo las máscaras de mascarasPorFotogramas ya juntas y devuelve su etiqueta: grises de 10 bits
 * del tamaño del lienzo, un fotograma por fotograma.
 */
export function ponerMascaras({ cuadros, min }, { W, H, fps, N, filtros, entradas, sig, dirTmp }) {
  const nueva = () => `mk${sig()}`;
  const junta = (ets, cadena) => {
    const r = nueva();
    filtros.push(`${ets.map((x) => `[${x}]`).join('')}${cadena}[${r}]`);
    return r;
  };
  const una = (i) => {
    const vs = cuadros.map((l) => l[i]);
    // Margen: lo que alcanza el borde suave desde fuera del lienzo.
    const G = Math.ceil((Math.max(...vs.map((x) => x.sigma)) * 3 + 2) / 8) * 8;
    // Solo se pinta la parte del lienzo por la que pasa la máscara.
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { puntos, copias = [puntos], trazo } of vs)
      for (const [x, y] of copias.flat()) {
        const t = Math.max(0, trazo) + 1;
        [x0, y0, x1, y1] = [Math.min(x0, x - t), Math.min(y0, y - t), Math.max(x1, x + t), Math.max(y1, y + t)];
      }
    const dentro = (v, lado) => Math.min(lado + G, Math.max(-G, v));
    const zona = { x: Math.floor(dentro(x0, W)), y: Math.floor(dentro(y0, H)) };
    zona.w = Math.ceil(dentro(x1, W)) - zona.x;
    zona.h = Math.ceil(dentro(y1, H)) - zona.y;
    const [k, o] = [vs.map((x) => pendiente(x)[0]), vs.map((x) => pendiente(x)[1])];
    if (!(zona.w > 0 && zona.h > 0)) Object.assign(zona, { x: 0, y: 0, w: 2, h: 2 });
    const claves = vs.map((x) => JSON.stringify([x.copias ?? x.puntos, x.trazo]));
    const quieta = claves.every((x) => x === claves[0]);
    const ruta = path.join(dirTmp || os.tmpdir(), `mascara-${process.pid}-${++UNICO}.png`);
    const fd = fs.openSync(ruta, 'w');
    let antes = null;
    (quieta ? vs.slice(0, 1) : vs).forEach((x, j) => {
      if (!antes || claves[j] !== claves[j - 1]) antes = pngGris(rasterizarMedia(x.copias ?? [x.puntos], x.trazo, zona), zona.w, zona.h);
      fs.writeSync(fd, antes);
    });
    fs.closeSync(fd);
    const n = entradas.length;
    entradas.push(['-f', 'png_pipe', '-framerate', String(fps), '-i', ruta]);
    const op = { fps, dirTmp, W: W + 2 * G, H: H + 2 * G };
    const sigmas = vs.map((x) => x.sigma);
    const cadena = [
      quieta ? `loop=loop=${N + 8}:size=1` : null,
      // (el relleno, en RGB: en gris, el negro de `pad` es el del vídeo, 16)
      `settb=1/${fps},setpts=N,format=gbrp,pad=${op.W}:${op.H}:${zona.x + G}:${zona.y + G}:color=black,extractplanes=g,format=gray10le`,
      sigmas.some((s) => s > 0.05) ? gauss(sigmas, min[i] ?? sigmas[0], op) : null,
      `crop=${W}:${H}:${G}:${G}`,
      k.some((x) => x !== 1) || o.some((x) => x !== 0) ? filtro('lut', k.map((x, j) => ({ c0: `val*${x.toFixed(5)}+${(o[j] * 1023 + 0.5).toFixed(3)}` })), op) : null,
    ].filter(Boolean).join(',');
    return junta([`${n}:v`], cadena);
  };
  let ya = null;
  cuadros[0].forEach(({ modo }, i) => {
    const m = una(i);
    // (si la primera no suma, se parte del clip entero: lo que queda es ella misma)
    ya = ya === null ? m : junta([ya, m], `blend=all_mode=${modo === 'sumar' ? 'screen' : 'multiply'}`);
  });
  return ya;
}
