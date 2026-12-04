// ffmpeg y ffprobe: los que van dentro de la app (ffmpeg-static / ffprobe-static), para que
// @Film funcione en cualquier Mac sin instalar nada. AIFY_FFMPEG / AIFY_FFPROBE los sustituyen.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Dentro del .app los binarios están fuera del asar (asarUnpack).
const fuera = (ruta) => ruta && ruta.replace(`app.asar${'/'}`, `app.asar.unpacked/`);

function buscar(env, paquete, nombre) {
  if (process.env[env]) return process.env[env];
  try {
    const p = paquete === 'ffprobe-static' ? require(paquete).path : require(paquete);
    const r = fuera(p);
    if (r && fs.existsSync(r)) return r;
  } catch {
    /* sin binario empaquetado: el del sistema */
  }
  return nombre;
}

export const FFMPEG = buscar('AIFY_FFMPEG', 'ffmpeg-static', 'ffmpeg');
export const FFPROBE = buscar('AIFY_FFPROBE', 'ffprobe-static', 'ffprobe');

/** Versión principal de ffmpeg: desde la 7 el grafo va con `-/filter_complex archivo`. */
export const VERSION_FFMPEG = (() => {
  try {
    const m = execFileSync(FFMPEG, ['-hide_banner', '-version']).toString().match(/ffmpeg version n?(\d+)/);
    return m ? Number(m[1]) : 6;
  } catch {
    return 6;
  }
})();

export function argsGrafo(archivo) {
  return VERSION_FFMPEG >= 7 ? ['-/filter_complex', archivo] : ['-filter_complex_script', archivo];
}
