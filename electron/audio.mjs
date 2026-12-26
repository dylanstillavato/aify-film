// Audio de la voz: medir lo fuerte que suena cada clip (para igualarlos) y limpiar la voz con IA.
// La voz limpia es un WAV aparte del bruto (el bruto no se toca): la vista previa y la exportación
// lo usan en las pistas de audio; la transcripción, la onda y el vídeo siguen saliendo del bruto.
import { execFile } from 'node:child_process';
import { archivoLocal } from './rutas.mjs';
import { claveSana } from '../shared/sanear.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from './binarios.mjs';
import { CACHE } from './medios.mjs';

/** DeepFilterNet 3 (binario `deep-filter`): quita ruido, viento y eco dejando la voz natural. */
export function deepFilter() {
  const casa = os.homedir();
  const c = [process.env.AIFY_DEEP_FILTER, path.join(casa, '.config/aify-tools/bin/deep-filter'), path.join(casa, '.local/bin/deep-filter'), '/usr/local/bin/deep-filter', '/opt/homebrew/bin/deep-filter'];
  return c.find((b) => b && fs.existsSync(b)) || null;
}

function correr(bin, args) {
  return new Promise((res, rej) => {
    const h = execFile(bin, args, { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) rej(new Error(String(stderr || err.message).slice(-600)));
      else res(String(stdout) + String(stderr));
    });
    try {
      if (h.pid) os.setPriority(h.pid, 15);
    } catch {}
  });
}

/** Sonoridad integrada (LUFS) de un tramo del archivo; null si no hay audio o es silencio. */
export async function sonoridad(ruta, desde, dur) {
  const out = await correr(FFMPEG, ['-nostdin', '-hide_banner', '-ss', String(Math.max(0, desde)), '-t', String(Math.max(0.4, dur)), '-i', archivoLocal(ruta), '-map', '0:a:0', '-af', 'loudnorm=print_format=json', '-f', 'null', '-']);
  const json = out.slice(out.lastIndexOf('{'), out.lastIndexOf('}') + 1);
  const i = Number(JSON.parse(json).input_i);
  return Number.isFinite(i) && i > -60 ? i : null;
}

/**
 * Voz limpia del medio: WAV estéreo 48 kHz junto al proyecto (carpeta voz/) o en la caché.
 * Con DeepFilterNet si está en el Mac; si no, un filtro de ruido de ffmpeg (peor, pero algo hace).
 */
export async function limpiarVoz(medio, rutaProyecto) {
  const dir = rutaProyecto ? path.join(path.dirname(rutaProyecto), 'voz') : path.join(CACHE, 'voz');
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(medio.nombre || medio.ruta).replace(/\.[^.]+$/, '');
  const salida = path.join(dir, `${base}-${claveSana(medio.clave).slice(0, 6)}-limpia.wav`);
  const df = deepFilter();
  if (fs.existsSync(salida)) return { ruta: salida, ia: !!df };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'film-voz-'));
  try {
    const bruto = path.join(tmp, 'voz.wav');
    await correr(FFMPEG, ['-nostdin', '-v', 'error', '-y', '-i', archivoLocal(medio.ruta), '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '48000', bruto]);
    let limpia;
    if (df) {
      // -a 35: como mucho 35 dB menos de ruido, para que la voz no suene a robot.
      await correr(df, ['-D', '-a', '35', '-o', path.join(tmp, 'df'), bruto]);
      limpia = path.join(tmp, 'df', 'voz.wav');
    } else {
      limpia = path.join(tmp, 'filtro.wav');
      await correr(FFMPEG, ['-nostdin', '-v', 'error', '-y', '-i', bruto, '-af', 'highpass=f=80,afftdn=nf=-25,lowpass=f=12000', limpia]);
    }
    const parcial = `${salida}.${process.pid}.tmp.wav`;
    await correr(FFMPEG, ['-nostdin', '-v', 'error', '-y', '-i', limpia, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', parcial]);
    fs.renameSync(parcial, salida);
    return { ruta: salida, ia: !!df };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
