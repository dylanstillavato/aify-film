// El PNG de los medios incluidos (shared/incluidos.mjs): colores, degradados y texturas sin archivo
// propio. Se pinta cuando hace falta y se puede borrar siempre: el del visor va en la caché
// (incluidos/) y el de la exportación, en su carpeta temporal. Es el mismo dibujo en los dos.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pintarIncluido } from '../shared/incluidos.mjs';
import { claveSana } from '../shared/sanear.mjs';

/** PNG RGBA de 8 bits. */
export function aPng(rgba, w, h) {
  const filas = Buffer.alloc((w * 4 + 1) * h);
  const b = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  for (let y = 0; y < h; y++) b.copy(filas, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const trozo = (tipo, datos) => {
    const t = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
    const [largo, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    largo.writeUInt32BE(datos.length);
    crc.writeUInt32BE(zlib.crc32(t) >>> 0);
    return Buffer.concat([largo, t, crc]);
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(w, 0);
  cab.writeUInt32BE(h, 4);
  cab.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(filas, { level: 1 })), trozo('IEND', Buffer.alloc(0))]);
}

/** Ruta del PNG de un medio incluido en `dir` (lo pinta si no está). */
export function archivoIncluido(m, dir = os.tmpdir()) {
  const ruta = path.join(dir, `${claveSana(m.clave)}.png`);
  if (fs.existsSync(ruta)) return ruta;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, aPng(pintarIncluido(m.incluido, m.ancho, m.alto), m.ancho, m.alto));
  fs.renameSync(tmp, ruta);
  return ruta;
}

/**
 * Lo primero de su cadena en ffmpeg: de RGB a los colores del vídeo que se exporta (bt709). Sin
 * decirlo, ffmpeg usa los de definición estándar y un naranja sale 7 niveles más amarillo.
 */
export const A_BT709 = 'scale=out_color_matrix=bt709:out_range=tv,format=yuva444p';

const ultimos = new Map(); // carpeta|id → ruta del último
/** ¿Sigue siendo ese el dibujo del medio `id`? (el de antes de cambiar un ajuste ya no se rehace). */
export const esElUltimo = (id, ruta) => ultimos.get(`${path.dirname(ruta)}|${id}`) === ruta;
const repasadas = new Set();
/** Una vez por sesión, fuera los que quedaron de hace días (se rehacen si hacen falta). */
function repasar(dir) {
  if (repasadas.has(dir)) return;
  repasadas.add(dir);
  const antes = Date.now() - 7 * 24 * 3600 * 1000;
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const r = path.join(dir, f);
    if (f.startsWith('incluido-') && fs.statSync(r).mtimeMs < antes) fs.rmSync(r, { force: true });
  }
}
/**
 * El medio con su PNG en la caché, listo para lo que lee archivos; los demás medios, tal cual. Con
 * `id`, el de antes del mismo medio se borra: al arrastrar un ajuste no se queda uno por cada paso.
 */
export function conArchivo(m, cache, id = null) {
  if (!m?.incluido) return m;
  const dir = path.join(cache, 'incluidos');
  repasar(dir);
  const ruta = archivoIncluido(m, dir);
  if (id) {
    const k = `${dir}|${id}`;
    const antes = ultimos.get(k);
    ultimos.set(k, ruta);
    if (antes && antes !== ruta && ![...ultimos.values()].includes(antes)) fs.rmSync(antes, { force: true });
  }
  return { ...m, ruta };
}
