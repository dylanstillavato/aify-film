// Servidor local de archivos para los <video>/<audio> de la vista previa, con Range
// (para poder saltar a cualquier punto). Solo en 127.0.0.1, con token y solo las
// rutas que el proceso principal ha autorizado. Si una ruta autorizada ya no está (un proxy que se
// ha limpiado o movido en Almacenamiento), se avisa con `alFaltar(ruta)` para que se rehaga; la URL
// lleva la fecha del archivo, así la nueva es otra y la vista previa la vuelve a cargar.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { esRutaLocal } from '../shared/sanear.mjs';

const TIPOS = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg',
  '.flac': 'audio/flac', '.opus': 'audio/ogg', '.aif': 'audio/aiff', '.aiff': 'audio/aiff',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
};

// Lo que la vista previa pide de verdad: vídeo, sonido, fotos, fuentes y las siluetas de la caché (.raw). Aunque algo
// en la interfaz pidiera otra cosa (un .json, un .pem), de aquí no sale.
const SERVIBLES = new Set([
  ...Object.keys(TIPOS),
  ...'.mkv .avi .mts .m2ts .ts .mxf .3gp .wmv .flv .mpg .mpeg .oga .m4b .aifc .caf .wma .amr .ac3 .mka .mp2 .weba .jpe .jfif .apng .heic .heif .avif .tif .tiff .bmp .ico .tga .dng .exr .psd .jp2'.split(' '),
  ...'.ttf .otf .ttc .otc .woff .woff2 .dfont .raw'.split(' '),
]);
export const servible = (ruta) => esRutaLocal(ruta) && SERVIBLES.has(path.extname(ruta).toLowerCase());

/** El tramo que pide «Range»: { ini, fin }, null si no lo pide (o no se entiende: va entero) o 'fuera' si no existe. */
export function tramoPedido(cabecera, tam) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera || '');
  if (!m || (!m[1] && !m[2])) return null;
  const ini = m[1] ? Number(m[1]) : Math.max(0, tam - Number(m[2]));
  const fin = m[1] && m[2] ? Math.min(Number(m[2]), tam - 1) : tam - 1;
  if (m[1] && m[2] && Number(m[2]) < Number(m[1])) return null;
  return ini >= tam || ini > fin ? 'fuera' : { ini, fin };
}

export function arrancarServidor({ alFaltar = null } = {}) {
  const token = crypto.randomBytes(16).toString('hex');
  const permitidas = new Set();
  let puerto = 0;
  const atender = (req, res) => {
    const no = (codigo) => void res.writeHead(codigo).end();
    // Cualquier web abierta en el navegador puede llamar a este puerto. Sin el token no hay nada que ver, y ni
    // siquiera se mira si la petición no es para 127.0.0.1 (un dominio que apunta aquí) o viene de otra web.
    if (req.method !== 'GET' && req.method !== 'HEAD') return no(405);
    if (req.headers.host !== `127.0.0.1:${puerto}`) return no(403);
    const origen = req.headers.origin;
    if (origen && origen !== 'null' && origen !== 'file://' && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origen)) return no(403);
    let u;
    try {
      u = new URL(req.url, 'http://x');
    } catch {
      return no(400);
    }
    const ruta = u.searchParams.get('p');
    if (u.pathname !== '/f' || u.searchParams.get('t') !== token || !ruta || !permitidas.has(ruta)) return no(404);
    let st = null;
    try {
      st = fs.statSync(ruta);
    } catch {}
    if (!st?.isFile()) {
      try {
        alFaltar?.(ruta);
      } catch {}
      return no(404);
    }
    const tam = st.size;
    const cabeceras = {
      'Content-Type': TIPOS[path.extname(ruta).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    };
    const t = tramoPedido(req.headers.range, tam);
    if (t === 'fuera') return void res.writeHead(416, { 'Content-Range': `bytes */${tam}` }).end();
    if (t) res.writeHead(206, { ...cabeceras, 'Content-Length': t.fin - t.ini + 1, 'Content-Range': `bytes ${t.ini}-${t.fin}/${tam}`, 'Cache-Control': 'no-cache' });
    else res.writeHead(200, { ...cabeceras, 'Content-Length': tam });
    if (req.method === 'HEAD' || !tam) return void res.end();
    // Si el archivo desaparece a mitad (se quita el USB), se corta esta respuesta y nada más: sin esto era una
    // excepción en el proceso principal.
    const lee = fs.createReadStream(ruta, t ? { start: t.ini, end: t.fin } : undefined);
    lee.on('error', () => res.destroy());
    res.on('close', () => lee.destroy());
    lee.pipe(res);
  };
  const servidor = http.createServer((req, res) => {
    try {
      atender(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  return new Promise((res) => {
    servidor.listen(0, '127.0.0.1', () => {
      puerto = servidor.address().port;
      res({
        url(ruta) {
          if (!servible(ruta)) throw new Error(`No se puede enseñar ${path.basename(String(ruta))}: no es un vídeo, un sonido, una foto ni una fuente.`);
          permitidas.add(ruta);
          let v = 0;
          try {
            v = Math.round(fs.statSync(ruta).mtimeMs);
          } catch {}
          return `http://127.0.0.1:${puerto}/f?t=${token}&p=${encodeURIComponent(ruta)}&v=${v}`;
        },
        origen: `http://127.0.0.1:${puerto}`,
        cerrar() {
          servidor.closeAllConnections?.();
          servidor.close();
        },
      });
    });
  });
}
