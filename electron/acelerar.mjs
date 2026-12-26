// Exportar deprisa sin que cambie la imagen: qué se puede acelerar en cada trozo y qué no.
//
// Son tres atajos, y ninguno depende de cómo se llame el archivo:
// - El chip del Mac descodifica los HEVC y H.264 de más de 1080 que admite (da los mismos píxeles que ffmpeg).
// - Del bruto se lee solo lo que se ve en el trozo. Antes, el trozo que caía al final de un clip largo
//   (o con keyframes) lo descodificaba entero desde su principio.
// - Lo que sale más pequeño de lo que entra (4K → 1080) se reduce primero: el LUT, el color y la viñeta
//   se hacen sobre los píxeles del lienzo, a 10 bits.
//
// construirGrafo los usa cuando se le pasa `op.prisa` = { fichas: Map(ruta → ficha) }. Sin él, el grafo
// de siempre: es la vuelta atrás si un trozo falla (exportarTrozo). Aquí solo hay decisiones, sin
// ffmpeg, salvo fichasDe (ffprobe).

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { FFPROBE } from './binarios.mjs';

/** Cuántos vídeos descodifica el chip a la vez en un trozo: cada uno guarda sus fotogramas en la gráfica. */
export const MAX_CHIP = 8;

// Hasta 1080, ffmpeg descodifica en menos de lo que cuesta traerse los fotogramas de la gráfica (medido:
// un trozo H.264 de 1080 pasaba de 3 a 7 s con el chip). Por encima, el chip deja libre el procesador.
const PIXELES_CHIP = 1920 * 1200;

const FORMATOS_CHIP = { hevc: ['yuv420p', 'yuvj420p', 'yuv420p10le'], h264: ['yuv420p', 'yuvj420p'] };

const fraccion = (x) => {
  const [a, b] = String(x || '').split('/').map(Number);
  return a > 0 && (b ?? 1) > 0 ? a / (b ?? 1) : 0;
};

/** Lo que hace falta saber de un bruto, de la salida de ffprobe (una pista de vídeo). */
export function fichaDe(s, ruta = '') {
  if (!s) return { chip: false, fija: false, bits: 8 };
  const ts = /\.(mts|m2ts|ts)$/i.test(ruta);
  const [real, media] = [fraccion(s.r_frame_rate), fraccion(s.avg_frame_rate)];
  return {
    // De más de 1080 y 4:2:0 progresivo: lo que descodifican todos los Mac con chip de vídeo. El resto (4:2:2, entrelazado,
    // MPEG-TS de cámara, ProRes…), por ffmpeg.
    chip: !ts && s.width * s.height > PIXELES_CHIP && !!FORMATOS_CHIP[s.codec_name]?.includes(s.pix_fmt) && (!s.field_order || ['progressive', 'unknown'].includes(s.field_order)),
    // Con transparencia (ProRes 4444…): el color, en su orden, que por el camino corto la perdería.
    alfa: /^(yuva|gbrap|rgba|bgra|argb|abgr|ya\d|pal8)/.test(s.pix_fmt || ''),
    bits: Number(/p(\d\d)(le|be)$/.exec(s.pix_fmt || '')?.[1] || 8),
    // Fotogramas a paso fijo: el que toca en cada segundo se sabe sin leer desde el principio del clip.
    // (los móviles graban a paso variable: esos se leen como siempre)
    fija: !ts && real > 0 && Math.abs(real - media) < 1e-3 * real,
    fps: real,
  };
}

/** Fotogramas por segundo del bruto si se puede leer solo un tramo suyo (0 = hay que leerlo como siempre). */
export function pasoFijoDe(ficha, m) {
  // Con los fps del proyecto distintos de los del archivo (30 por 29,97), el tramo saldría un fotograma corrido.
  return ficha?.fija && m.fps > 0 && Math.abs(ficha.fps - m.fps) < 1e-4 * ficha.fps ? m.fps : 0;
}

const guardadas = new Map(); // ruta|mtime → promesa de la ficha
function fichaRuta(ruta) {
  let mt = 0;
  try {
    mt = fs.statSync(ruta).mtimeMs;
  } catch {}
  const k = `${ruta}|${mt}`;
  if (!guardadas.has(k)) {
    guardadas.set(
      k,
      new Promise((res) => {
        const args = ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,width,height,field_order,r_frame_rate,avg_frame_rate', '-of', 'json', ruta];
        execFile(FFPROBE, args, { timeout: 20000 }, (e, so) => {
          try {
            res(fichaDe(JSON.parse(so).streams?.[0], ruta));
          } catch {
            res(fichaDe(null));
          }
        });
      }),
    );
  }
  return guardadas.get(k);
}

/** Rutas de los vídeos del proyecto (también los de dentro de los clips unidos). */
export function rutasVideo(p, out = new Set()) {
  for (const c of p.clips || []) {
    const m = p.medios?.[c.medio];
    if (m?.compuesto) rutasVideo(m.compuesto, out);
    else if (m?.tipo === 'video' && m.ruta) out.add(m.ruta);
  }
  return out;
}

/** Map(ruta → ficha) de los vídeos del proyecto. */
export async function fichasDe(p) {
  return new Map(await Promise.all([...rutasVideo(p)].map(async (r) => [r, await fichaRuta(r)])));
}

/**
 * Las entradas del grafo con la descodificación del chip en los vídeos que la admiten. Con más de
 * `max` vídeos en el trozo, los que más leen; los demás, por ffmpeg.
 */
export function conChip(entradas, fichas, max = MAX_CHIP) {
  const largo = (e) => Number(e[e.indexOf('-t') + 1]) || 0;
  const si = entradas
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !e.includes('-f') && !e.includes('-loop') && fichas?.get(e[e.length - 1])?.chip)
    .sort((a, b) => largo(b.e) - largo(a.e))
    .slice(0, max);
  const cuales = new Set(si.map((x) => x.i));
  return entradas.map((e, i) => (cuales.has(i) ? ['-hwaccel', 'videotoolbox', ...e] : e));
}

// Filtros que tratan cada píxel por su cuenta: da igual hacerlos antes o después de reducir.
const PUNTUALES = new Set(['lut3d', 'lut1d', 'lut', 'lutrgb', 'lutyuv', 'curves', 'eq', 'hue', 'colorbalance', 'colorchannelmixer', 'colorlevels', 'colortemperature', 'colorcontrast', 'colorcorrect', 'huesaturation', 'vibrance', 'exposure', 'monochrome', 'negate', 'format', 'null', 'setparams']);

/** Nombres de los filtros de una cadena («a=x,b=y»), sin partir por las comas que van entre comillas. */
export function nombresFiltros(cadena) {
  const partes = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < cadena.length; i++) {
    const x = cadena[i];
    if (x === '\\' && !comillas) actual += x + (cadena[++i] ?? '');
    else {
      if (x === "'") comillas = !comillas;
      if (x === ',' && !comillas) {
        partes.push(actual);
        actual = '';
      } else actual += x;
    }
  }
  partes.push(actual);
  return partes.map((p) => p.trim().split(/[=@]/)[0].trim());
}

/** El look solo cambia el color de cada píxel (sin viñetas, grano, desenfoques ni ramas). */
export const esPuntual = (look) => !look || (!/[;[\]]/.test(look.replace(/\\[\s\S]/g, '').replace(/'[^']*'/g, '')) && nombresFiltros(look).every((x) => PUNTUALES.has(x)));

/**
 * Qué se lee del bruto y desde qué fotograma del clip sale la cadena, para los fotogramas
 * [corte, corte + N) de un clip de `entero`. `segundoEn(k)` = segundo del bruto en el fotograma k.
 * El primer fotograma que sale es `primero` (antes de `corte` solo si un fundido a negro ya ha
 * empezado: ese filtro tiene que ver su principio).
 */
export function lecturaCorta({ corte, N, entero, entraNegro = 0, saleNegro = 0, fpsFuente, fps, inicioClip, segundoEn }) {
  let primero = corte;
  if (entraNegro && corte < entraNegro) primero = 0;
  if (saleNegro) primero = Math.min(primero, entero - saleNegro);
  primero = Math.max(0, primero);
  // Dos fotogramas de margen por delante y por detrás: tiempoVideo se queda con el que toca.
  const j = Math.max(Math.floor(inicioClip * fpsFuente + 1e-6), Math.floor(segundoEn(primero) * fpsFuente + 1e-6) - 2);
  const desde = Math.max(inicioClip, j / fpsFuente);
  return { primero, desde, dura: Math.max(1 / fps, segundoEn(corte + N) - desde) + 2 / fpsFuente };
}
