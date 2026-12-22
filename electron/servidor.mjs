// Servidor local de archivos para los <video>/<audio> de la vista previa, con Range
// (para poder saltar a cualquier punto). Solo en 127.0.0.1, con token y solo las
// rutas que el proceso principal ha autorizado. Si una ruta autorizada ya no está (un proxy que se
// ha limpiado o movido en Almacenamiento), se avisa con `alFaltar(ruta)` para que se rehaga; la URL
// lleva la fecha del archivo, así la nueva es otra y la vista previa la vuelve a cargar.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TIPOS = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg',
  '.flac': 'audio/flac', '.opus': 'audio/ogg', '.aif': 'audio/aiff', '.aiff': 'audio/aiff',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
};

export function arrancarServidor({ alFaltar = null } = {}) {
  const token = crypto.randomBytes(16).toString('hex');
  const permitidas = new Set();
  const servidor = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const ruta = u.searchParams.get('p');
    if (u.searchParams.get('t') !== token || !ruta || !permitidas.has(ruta) || !fs.existsSync(ruta)) {
      if (alFaltar && ruta && permitidas.has(ruta) && u.searchParams.get('t') === token) {
        try {
          alFaltar(ruta);
        } catch {}
      }
      res.writeHead(404).end();
      return;
    }
    const tam = fs.statSync(ruta).size;
    const tipo = TIPOS[path.extname(ruta).toLowerCase()] || 'application/octet-stream';
    const rango = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (rango) {
      const ini = rango[1] ? Number(rango[1]) : Math.max(0, tam - Number(rango[2]));
      const fin = rango[1] && rango[2] ? Math.min(Number(rango[2]), tam - 1) : tam - 1;
      if (ini >= tam) {
        res.writeHead(416, { 'Content-Range': `bytes */${tam}` }).end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': tipo,
        'Content-Length': fin - ini + 1,
        'Content-Range': `bytes ${ini}-${fin}/${tam}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(ruta, { start: ini, end: fin }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': tam, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' });
      fs.createReadStream(ruta).pipe(res);
    }
  });
  return new Promise((res) => {
    servidor.listen(0, '127.0.0.1', () => {
      const puerto = servidor.address().port;
      res({
        url(ruta) {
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
