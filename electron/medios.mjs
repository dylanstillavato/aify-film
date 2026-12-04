// Medios: ffprobe, proxies ligeros para la vista previa, forma de onda y tira de miniaturas.
// Todo va a la caché (~/Library/Caches/aify-film) con una clave de ruta + tamaño + fecha,
// así que reabrir un proyecto no rehace nada.

import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG, FFPROBE } from './binarios.mjs';

export const CACHE = path.join(os.homedir(), 'Library/Caches/aify-film');
for (const d of ['proxies', 'ondas', 'tiras']) fs.mkdirSync(path.join(CACHE, d), { recursive: true });

const EXT_IMAGEN = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.gif', '.tif', '.tiff']);
const EXT_AUDIO = new Set(['.mp3', '.wav', '.aac', '.m4a', '.flac', '.ogg', '.aif', '.aiff', '.opus']);

export function clave(ruta) {
  const st = fs.statSync(ruta);
  return crypto.createHash('sha1').update(`${ruta}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 16);
}

function ejecutar(bin, args) {
  return new Promise((res, rej) => {
    const h = execFile(bin, args, { maxBuffer: 256 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) rej(new Error(`${bin}: ${String(stderr).slice(-800) || err.message}`));
      else res(stdout);
    });
    bajarPrioridad(h);
  });
}

/** ffmpeg en segundo plano a prioridad baja: la app y el resto del Mac siguen fluidos. */
function bajarPrioridad(h) {
  try {
    if (h.pid) os.setPriority(h.pid, 15);
  } catch {}
}

// ── Cola de trabajos pesados ─────────────────────────────────────
// Antes cada bruto lanzaba su ffmpeg a la vez (64 brutos = decenas de ffmpeg y el Mac
// sin aire). Ahora hay como mucho TURNOS trabajos a la vez y van por prioridad:
// 0 = miniaturas y ondas (se ven enseguida), 1 = proxies en el orden del montaje,
// 2 = proxies con color. `priorizar(clave)` adelanta lo que está bajo el cabezal.
const TURNOS = Math.max(1, Math.min(2, Math.floor(os.cpus().length / 4)));
const cola = [];
let activos = 0;
let orden = 0;
export function enCola(prioridad, claveMedio, fn) {
  return new Promise((res, rej) => {
    cola.push({ prioridad, clave: claveMedio, n: orden++, fn, res, rej });
    siguiente();
  });
}
function siguiente() {
  while (activos < TURNOS && cola.length) {
    cola.sort((a, b) => a.prioridad - b.prioridad || a.n - b.n);
    const t = cola.shift();
    activos++;
    Promise.resolve()
      .then(t.fn)
      .then(t.res, t.rej)
      .finally(() => {
        activos--;
        siguiente();
      });
  }
}
/** Pasa delante los trabajos de un medio (el que está bajo el cabezal). */
export function priorizar(claveMedio) {
  for (const t of cola) if (t.clave === claveMedio) t.prioridad = -1;
}

/** Analiza un archivo y devuelve el medio (sin id). */
export async function analizar(ruta) {
  const ext = path.extname(ruta).toLowerCase();
  const out = JSON.parse(await ejecutar(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', ruta]));
  const v = out.streams.find((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
  const a = out.streams.find((s) => s.codec_type === 'audio');
  let tipo = 'video';
  if (EXT_IMAGEN.has(ext) || (v && !a && (!out.format.duration || Number(out.format.duration) < 0.05))) tipo = 'imagen';
  else if (!v || EXT_AUDIO.has(ext)) tipo = 'audio';
  let ancho = v ? v.width : 0;
  let alto = v ? v.height : 0;
  // Vídeo de móvil girado: intercambiar.
  const rot = v && (v.side_data_list || []).find((d) => d.rotation !== undefined);
  if (rot && Math.abs(rot.rotation) % 180 === 90) [ancho, alto] = [alto, ancho];
  let fps = 30;
  if (v && v.avg_frame_rate && v.avg_frame_rate !== '0/0') {
    const [a1, b1] = v.avg_frame_rate.split('/').map(Number);
    if (b1) fps = a1 / b1;
  }
  return {
    ruta,
    nombre: path.basename(ruta),
    tipo,
    duracion: tipo === 'imagen' ? 5 : Number(out.format.duration || 0),
    ancho,
    alto,
    fps: Math.round(fps * 1000) / 1000,
    audio: !!a,
    codec: v ? v.codec_name : a ? a.codec_name : '',
    log: v ? /hlg|log|arib|smpte2084/i.test(`${v.color_transfer || ''}`) : false,
    clave: clave(ruta),
  };
}

function ffmpegConProgreso(args, duracion, onProgreso) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', ...args]);
    bajarPrioridad(p);
    let err = '';
    p.stdout.on('data', (b) => {
      const m = String(b).match(/out_time_us=(\d+)/g);
      if (m && duracion > 0 && onProgreso) onProgreso(Math.min(1, Number(m[m.length - 1].split('=')[1]) / 1e6 / duracion));
    });
    p.stderr.on('data', (b) => (err = (err + b).slice(-3000)));
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(err.slice(-1200)))));
  });
}

/**
 * Proxy para la vista previa: H.264 a 720 en el lado corto, GOP de medio segundo
 * (para que los cortes y el arrastre del cabezal vayan rápidos), AAC 48 kHz.
 * Usa el codificador por hardware del Mac y, si falla, libx264.
 */
export async function proxy(medio, onProgreso) {
  const salida = path.join(CACHE, 'proxies', `${medio.clave}.mp4`);
  if (fs.existsSync(salida)) return salida;
  return enCola(1, medio.clave, () => hacerProxy(medio, salida, onProgreso));
}
async function hacerProxy(medio, salida, onProgreso) {
  if (fs.existsSync(salida)) return salida;
  const tmp = `${salida}.tmp.mp4`;
  const escala = medio.ancho >= medio.alto ? 'scale=-2:720' : 'scale=720:-2';
  const g = String(Math.max(1, Math.round(medio.fps / 2)));
  const comun = ['-i', medio.ruta, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${escala},format=yuv420p`, '-g', g];
  const audio = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', tmp];
  try {
    // Descodifica y codifica con el hardware del Mac: casi sin CPU.
    await ffmpegConProgreso(['-hwaccel', 'videotoolbox', ...comun, '-c:v', 'h264_videotoolbox', '-b:v', '5M', ...audio], medio.duracion, onProgreso);
  } catch {
    await ffmpegConProgreso([...comun, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-threads', '2', ...audio], medio.duracion, onProgreso);
  }
  fs.renameSync(tmp, salida);
  return salida;
}

/** Picos de audio: 100 valores por segundo (0-255) en un JSON de la caché. */
export async function onda(medio) {
  const salida = path.join(CACHE, 'ondas', `${medio.clave}.json`);
  if (fs.existsSync(salida)) return JSON.parse(fs.readFileSync(salida, 'utf8'));
  return enCola(0, medio.clave, () => hacerOnda(medio, salida));
}
async function hacerOnda(medio, salida) {
  const crudo = await new Promise((res, rej) => {
    // -vn: no descodificar la imagen, solo el sonido.
    const p = spawn(FFMPEG, ['-hide_banner', '-nostdin', '-vn', '-i', medio.ruta, '-map', '0:a:0', '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1']);
    bajarPrioridad(p);
    const trozos = [];
    p.stdout.on('data', (b) => trozos.push(b));
    p.stderr.on('data', () => {});
    p.on('close', (c) => (c === 0 ? res(Buffer.concat(trozos)) : rej(new Error('Sin audio'))));
  });
  const muestras = new Int16Array(crudo.buffer, crudo.byteOffset, Math.floor(crudo.length / 2));
  const porPico = 40; // 4000 Hz / 100
  const picos = new Array(Math.ceil(muestras.length / porPico));
  for (let i = 0; i < picos.length; i++) {
    let max = 0;
    const fin = Math.min(muestras.length, (i + 1) * porPico);
    for (let j = i * porPico; j < fin; j++) {
      const v = Math.abs(muestras[j]);
      if (v > max) max = v;
    }
    picos[i] = Math.min(255, Math.round(Math.sqrt(max / 32768) * 255));
  }
  fs.writeFileSync(salida, JSON.stringify(picos));
  return picos;
}

/**
 * Tira de miniaturas: hasta 120 fotogramas de 128 px de ancho, uno tras otro en un JPG.
 * Devuelve { ruta, n, intervalo, ancho, alto } para pintarla como fondo de los clips.
 */
export async function tira(medio) {
  const ruta = path.join(CACHE, 'tiras', `${medio.clave}.jpg`);
  const meta = `${ruta}.json`;
  if (fs.existsSync(meta)) return JSON.parse(fs.readFileSync(meta, 'utf8'));
  return enCola(0, medio.clave, () => hacerTira(medio, ruta, meta));
}
async function hacerTira(medio, ruta, meta) {
  const anchoT = 128;
  const altoT = Math.max(2, Math.round((anchoT * medio.alto) / medio.ancho / 2) * 2);
  let info;
  if (medio.tipo === 'imagen') {
    await ejecutar(FFMPEG, ['-hide_banner', '-y', '-i', medio.ruta, '-frames:v', '1', '-vf', `scale=${anchoT}:${altoT}`, ruta]);
    info = { ruta, n: 1, intervalo: 1e9, ancho: anchoT, alto: altoT };
  } else {
    const nT = Math.max(1, Math.min(120, Math.ceil(medio.duracion)));
    const intervalo = medio.duracion / nT;
    await ejecutar(FFMPEG, [
      '-hide_banner', '-y', '-skip_frame', 'nokey', '-i', medio.ruta,
      '-vf', `fps=1/${intervalo.toFixed(4)},scale=${anchoT}:${altoT},tile=${nT}x1`,
      '-frames:v', '1', '-q:v', '5', ruta,
    ]);
    info = { ruta, n: nT, intervalo, ancho: anchoT, alto: altoT };
  }
  fs.writeFileSync(meta, JSON.stringify(info));
  return info;
}

/**
 * Proxy con el look ya aplicado (vista previa exacta del color, viñeta incluida). Uno por
 * medio y look; el look se aplica sobre el proxy escalado, que es mucho más rápido.
 */
export async function proxyConLook(medio, cadenaLook, onProgreso) {
  const h = crypto.createHash('sha1').update(cadenaLook).digest('hex').slice(0, 10);
  const salida = path.join(CACHE, 'proxies', `${medio.clave}-${h}.mp4`);
  if (fs.existsSync(salida)) return salida;
  const base = await proxy(medio); // fuera de la cola del color: si no, se esperarían mutuamente
  return enCola(2, medio.clave, () => hacerProxyLook(medio, base, salida, cadenaLook, onProgreso));
}
async function hacerProxyLook(medio, base, salida, cadenaLook, onProgreso) {
  if (fs.existsSync(salida)) return salida;
  const tmp = `${salida}.tmp.mp4`;
  const comun = ['-i', base, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${cadenaLook},format=yuv420p`, '-g', String(Math.max(1, Math.round(medio.fps / 2))), '-c:a', 'copy', '-movflags', '+faststart'];
  try {
    await ffmpegConProgreso([...comun, '-c:v', 'h264_videotoolbox', '-b:v', '5M', tmp], medio.duracion, onProgreso);
  } catch {
    await ffmpegConProgreso([...comun, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', tmp], medio.duracion, onProgreso);
  }
  fs.renameSync(tmp, salida);
  return salida;
}

// ── Persona en cámara ────────────────────────────────────────────
// Para separar los clips hablados del b-roll no basta el sonido (en un evento hay voces
// de fondo en todo): miramos si sale alguien en plano. Detector de caras de macOS
// (electron/caras, Vision): solo dice si hay una cara y su tamaño, no quién es.
const CARAS = (() => {
  const r = path.join(path.dirname(new URL(import.meta.url).pathname), 'caras', 'caras');
  return r.replace(`app.asar${'/'}`, 'app.asar.unpacked/');
})();
fs.mkdirSync(path.join(CACHE, 'caras'), { recursive: true });

/**
 * Para un tramo [desde, desde+dur] del medio: cuántos de 5 fotogramas tienen una cara y
 * el tamaño mediano de la mayor (fracción del fotograma). En caché por medio y tramo.
 */
export async function carasEnTramo(medio, desde, dur) {
  const k = `${medio.clave}-${desde.toFixed(2)}-${dur.toFixed(2)}`;
  const f = path.join(CACHE, 'caras', `${k}.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!fs.existsSync(CARAS) || medio.tipo !== 'video') return null;
  return enCola(0, medio.clave, async () => {
    const fuente = fs.existsSync(path.join(CACHE, 'proxies', `${medio.clave}.mp4`)) ? path.join(CACHE, 'proxies', `${medio.clave}.mp4`) : medio.ruta;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caras-'));
    try {
      const imgs = [];
      for (const [i, x] of [0.1, 0.3, 0.5, 0.7, 0.9].entries()) {
        const img = path.join(tmp, `${i}.jpg`);
        await ejecutar(FFMPEG, ['-hide_banner', '-y', '-ss', (desde + dur * x).toFixed(3), '-i', fuente, '-frames:v', '1', '-vf', 'scale=-2:480', '-q:v', '4', img]).catch(() => {});
        if (fs.existsSync(img)) imgs.push(img);
      }
      if (!imgs.length) return null;
      const out = String(await ejecutar(CARAS, imgs));
      const r = out.trim().split('\n').map((l) => JSON.parse(l));
      const areas = r.map((x) => x.area).sort((a, b) => a - b);
      const res = { fotos: r.length, conCara: r.filter((x) => x.n > 0).length, area: areas[Math.floor(areas.length / 2)], max: areas[areas.length - 1] };
      fs.writeFileSync(f, JSON.stringify(res));
      return res;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
}
