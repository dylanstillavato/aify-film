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
export function rasterizar(puntos, trazo, zona) {
  return aBytes(cobertura([puntos], trazo, zona));
}
/** Como `rasterizar`, la media de varios contornos (los de una exposición, con desenfoque de movimiento). */
export function rasterizarMedia(copias, trazo, zona) {
  if (Math.abs(trazo) <= 0.05) return aBytes(cobertura(copias, 0, zona));
  // (al crecer o encoger, cada uno por su cuenta)
  const suma = new Float32Array(zona.w * zona.h);
  for (const c of copias) cobertura([c], trazo, zona).forEach((v, i) => (suma[i] += v / copias.length));
  return aBytes(suma);
}
const aBytes = (cubre) => Uint8Array.from(cubre, (v) => Math.round(v * 255));
function cobertura(copias, trazo, { x: x0, y: y0, w, h }) {
  const cubre = new Float32Array(w * h);
  // Lo de en medio de cada renglón se apunta solo donde empieza y donde acaba, y se suma al final.
  const salto = new Float64Array(w * h + 1);
  // Con muchos contornos hacen falta menos renglones de cada uno, repartidos: la media ya alisa los bordes.
  const n = Math.max(1, Math.min(RENGLONES / 2, 2 ** Math.floor(Math.log2(copias.length))));
  const cada = RENGLONES / n;
  copias.forEach((puntos, i) => {
    if (puntos.length < 3) return;
    const corrido = (((i % n) + 0.5) / n) * (1 / cada);
    const lados = [];
    puntos.forEach(([ax, ay], j) => {
      const [bx, by] = puntos[(j + 1) % puntos.length];
      if (ay !== by) lados.push(ay < by ? { a: ay - y0, b: by - y0, x: ax - x0, m: (bx - ax) / (by - ay), s: 1 } : { a: by - y0, b: ay - y0, x: bx - x0, m: (bx - ax) / (by - ay), s: -1 });
    });
    lados.sort((p, q) => p.a - q.a);
    let vivos = [];
    let sig = 0;
    const desde = Math.max(0, Math.floor((lados[0]?.a ?? 0) * cada) - 1);
    const hasta = Math.min(h * cada, Math.ceil(Math.max(0, ...lados.map((l) => l.b)) * cada) + 1);
    const peso = 1 / cada / copias.length;
    for (let r = desde; r < hasta; r++) {
      const y = r / cada + corrido;
      while (sig < lados.length && lados[sig].a <= y) vivos.push(lados[sig++]);
      vivos = vivos.filter((l) => l.b > y);
      if (!vivos.length) continue;
      const cruces = vivos.map((l) => [l.x + (y - l.a) * l.m, l.s]).sort((p, q) => p[0] - q[0]);
      const fila = Math.floor(r / cada) * w;
      let vueltas = 0;
      let ini = 0;
      for (const [x, s] of cruces) {
        if (vueltas === 0) ini = x;
        vueltas += s;
        if (vueltas !== 0) continue;
        const [a, b] = [Math.max(0, ini), Math.min(w, x)];
        if (b <= a) continue;
        const [i, j] = [Math.floor(a), Math.min(w - 1, Math.floor(b))];
        if (i === j) cubre[fila + i] += (b - a) * peso;
        else {
          cubre[fila + i] += (i + 1 - a) * peso;
          salto[fila + i + 1] += peso;
          salto[fila + j] -= peso;
          cubre[fila + j] += (b - j) * peso;
        }
      }
    }
  });
  let lleva = 0;
  for (let i = 0; i < cubre.length; i++) {
    lleva += salto[i];
    cubre[i] = Math.min(1, Math.max(0, cubre[i] + lleva));
  }
  if (Math.abs(trazo) > 0.05 && copias[0].length > 2) crecer(cubre, copias[0], trazo, { x: x0, y: y0, w, h });
  return cubre;
}

/** El contorno crece o encoge `trazo` px: lo que queda a esa distancia de sus lados. */
function crecer(cubre, puntos, trazo, { x: x0, y: y0, w, h }) {
  const E = Math.abs(trazo);
  const R = E + 1;
  const cerca = new Float32Array(w * h).fill(Infinity); // distancia al cuadrado
  puntos.forEach(([px, py], i) => {
    const [qx, qy] = puntos[(i + 1) % puntos.length];
    const [ax, ay, dx, dy] = [px - x0, py - y0, qx - px, qy - py];
    const L = dx * dx + dy * dy;
    const [i0, i1] = [Math.max(0, Math.floor(Math.min(ax, ax + dx) - R)), Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + R))];
    const [j0, j1] = [Math.max(0, Math.floor(Math.min(ay, ay + dy) - R)), Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + R))];
    for (let y = j0; y <= j1; y++)
      for (let x = i0; x <= i1; x++) {
        const [ux, uy] = [x + 0.5 - ax, y + 0.5 - ay];
        const u = L ? Math.min(1, Math.max(0, (ux * dx + uy * dy) / L)) : 0;
        const d = (ux - u * dx) ** 2 + (uy - u * dy) ** 2;
        if (d < cerca[y * w + x]) cerca[y * w + x] = d;
      }
  });
  for (let i = 0; i < cubre.length; i++) {
    if (cerca[i] > R * R) continue;
    const d = Math.sqrt(cerca[i]);
    cubre[i] = trazo > 0 ? Math.max(cubre[i], Math.min(1, E + 0.5 - d)) : Math.min(cubre[i], Math.max(0, d - E + 0.5));
  }
}

const TABLA = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(b) {
  let c = 0xffffffff;
  for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8);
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
      if (!antes || claves[j] !== claves[j - 1]) antes = pngGris(x.copias ? rasterizarMedia(x.copias, x.trazo, zona) : rasterizar(x.puntos, x.trazo, zona), zona.w, zona.h);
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
