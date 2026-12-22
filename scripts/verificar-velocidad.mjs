// Comprueba que la exportación enseña en cada fotograma el mismo fotograma del bruto que la vista
// previa con velocidad (constante y con keyframes). Uso: node scripts/verificar-velocidad.mjs
//
// El bruto de prueba lleva su número de fotograma escrito en binario (8 franjas blancas o negras), así se lee
// qué fotograma del bruto sale en cada fotograma exportado. La vista previa parada busca el vídeo en
// fuentePieza(c, k/fps) + 1 ms (src/motor.ts, fuenteQuieta) y enseña el fotograma que contiene ese
// segundo: floor((fuente + 0,001) · fps del bruto).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsGrafo, FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { FORMATOS, fuenteEn, proyectoVacio } from '../shared/modelo.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verificar-velocidad-'));

function bruto(fpsB, n) {
  const ruta = path.join(dir, `bruto-${Math.round(fpsB * 100)}.mp4`);
  // Fotograma n → 8 franjas de 20 px: la franja i en blanco si el bit i de n está a 1.
  const fuente = `color=c=black:s=160x90:r=${fpsB === 30000 / 1001 ? '30000/1001' : fpsB}:d=${n / fpsB},format=gray,geq=lum='255*mod(floor(N/pow(2\\,floor(X/20)))\\,2)'`;
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', fuente, '-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv444p', ruta]);
  return { ruta, nombre: `b${fpsB}`, tipo: 'video', duracion: n / fpsB, ancho: 160, alto: 90, fps: fpsB, audio: false, codec: 'h264', log: false, clave: `b${fpsB}` };
}

/** Número de fotograma del bruto que sale en cada fotograma exportado (las 8 franjas, en binario). */
function exportados(p, ventana = null) {
  const g = construirGrafo(p, { dirTmp: dir, ventana });
  const script = path.join(dir, 'grafo.txt');
  fs.writeFileSync(script, g.grafo);
  const raw = path.join(dir, 'f.raw');
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-nostdin'];
  for (const e of g.entradas) args.push(...e);
  args.push(...argsGrafo(script), '-map', '[vout]', '-f', 'rawvideo', '-pix_fmt', 'gray', raw, '-map', '[aout]', '-f', 'null', '-');
  execFileSync(FFMPEG, args);
  const { w, h } = FORMATOS[p.formato];
  const b = fs.readFileSync(raw);
  const out = [];
  for (let k = 0; k * w * h < b.length; k++) {
    // El bruto cubre todo el lienzo: cada franja mide w/8 px; se mira su centro a media altura.
    let num = 0;
    for (let i = 0; i < 8; i++) if (b[k * w * h + (h / 2) * w + Math.round(((i + 0.5) * w) / 8)] > 128) num += 2 ** i;
    out.push(num);
  }
  return out;
}

const CASOS = [
  { nombre: 'sin velocidad, bruto 25 fps en un proyecto de 30, in a mitad', fpsB: 25, clip: { in: 0.53, dur: 2 } },
  { nombre: 'sin velocidad, bruto 30 fps, in a mitad', fpsB: 30, clip: { in: 0.51, dur: 2 } },
  { nombre: 'claves de velocidad 1 → 2,5 → 0,5, bruto 25 fps, in a mitad de fotograma', fpsB: 25, clip: { in: 0.53, dur: 2, claves: { velocidad: [{ t: 0.53, v: 1 }, { t: 1.5, v: 2.5 }, { t: 2.6, v: 0.5 }] } } },
  { nombre: 'claves de velocidad 0,4 → 3 lineal, bruto 30 fps', fpsB: 30, clip: { in: 0.2, dur: 2, claves: { velocidad: [{ t: 0.2, v: 0.4 }, { t: 1.6, v: 3, curva: 'lineal' }] } } },
  { nombre: 'velocidad constante ×1,5, bruto 25 fps, in a mitad', fpsB: 25, clip: { in: 0.37, dur: 2, velocidad: { forma: 'constante', factor: 1.5 } } },
  { nombre: 'velocidad constante ×0,5, bruto 30 fps', fpsB: 30, clip: { in: 0.1, dur: 2, velocidad: { forma: 'constante', factor: 0.5 } } },
  { nombre: 'claves de velocidad + zoom animado, bruto 29,97 fps', fpsB: 30000 / 1001, clip: { in: 0.4, dur: 2, claves: { velocidad: [{ t: 0.4, v: 1.7 }, { t: 2, v: 0.6 }], escala: [{ t: 0.4, v: 1 }, { t: 2, v: 1.02 }] } } },
  { nombre: 'claves de velocidad + posición animada', fpsB: 25, clip: { in: 0.3, dur: 2, claves: { velocidad: [{ t: 0.3, v: 0.7 }, { t: 1.8, v: 2.2 }], x: [{ t: 0.3, v: 0 }, { t: 2, v: 0.005 }] } } },
  { nombre: 'claves de velocidad + transformación libre (giro y recorte)', fpsB: 25, clip: { in: 0.3, dur: 2, escala: 1.03, giro: 0.3, recorte: { izq: 0, der: 0, arriba: 0.1, abajo: 0 }, claves: { velocidad: [{ t: 0.3, v: 2 }, { t: 1.8, v: 0.8 }] } } },
  { nombre: 'claves de velocidad, exportado por trozos (trozo desde 0,8 s)', fpsB: 25, clip: { in: 0.53, dur: 2, claves: { velocidad: [{ t: 0.53, v: 1 }, { t: 1.5, v: 2.5 }, { t: 2.6, v: 0.5 }] } }, ventana: { a: 0.8, b: 1.8 } },
];

let mal = 0;
for (const caso of CASOS) {
  const m = bruto(caso.fpsB, 200);
  const p = { ...proyectoVacio('verificar'), formato: '16:9', fps: 30 };
  p.medios = { [m.nombre]: m };
  const c = { id: 'c1', medio: m.nombre, pista: 'v1', start: 0, ...caso.clip };
  // La duración la manda la velocidad (el tramo del bruto se conserva): se recorta a lo que dura.
  p.clips = [c];
  const sal = exportados(p, caso.ventana ? { a: caso.ventana.a, b: caso.ventana.b } : null);
  const k0 = caso.ventana ? Math.round(caso.ventana.a * p.fps) : 0;
  const fallos = [];
  for (let i = 0; i < sal.length; i++) {
    const k = k0 + i;
    if (k >= Math.round(c.dur * p.fps)) break;
    const previa = Math.floor((fuenteEn(c, k / p.fps) + 0.001) * caso.fpsB + 1e-9);
    if (Math.abs(previa - sal[i]) > 0.5) fallos.push(`f${k}: previa ${previa}, exportada ${sal[i]}`);
  }
  mal += fallos.length;
  console.log(`\n${caso.nombre}\n  ${sal.length} fotogramas, ${fallos.length ? `${fallos.length} distintos: ${fallos.slice(0, 8).join(' · ')}${fallos.length > 8 ? ' …' : ''}` : 'todos iguales'}`);
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(mal ? `\n${mal} fotogramas distintos de la vista previa` : '\nTodos los fotogramas como en la vista previa');
process.exit(mal ? 1 : 0);
