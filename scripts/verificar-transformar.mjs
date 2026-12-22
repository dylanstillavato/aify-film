// Comprueba con números que la exportación (ffmpeg) coloca un clip con transformación libre donde
// lo pone la vista previa (la matrix3d de cssMedio). Uso: node scripts/verificar-transformar.mjs
//
// Hace un bruto de prueba con testsrc2 (oscurecido) y 4 marcas de color en sitios conocidos, monta
// un proyecto 9:16 con ese clip transformado (giro libre, estirado, perspectiva, recorte, giro de
// 90° con volteo y keyframes), exporta un fotograma con el grafo de verdad (construirGrafo) y mide
// dónde caen las marcas. Las compara con la matriz de la vista previa.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsGrafo, FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { encuadreEn, FORMATOS, proyectoVacio } from '../shared/modelo.mjs';
import { aplicar, cssMedio } from '../shared/transformar.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verificar-transformar-'));
const TOL = 4; // px

// Marcas: centro en fracciones del bruto (sin girar) y color.
const COLORES = { rojo: [255, 0, 0], verde: [0, 255, 0], azul: [0, 0, 255], amarillo: [255, 255, 0] };

function bruto(nombre, ancho, alto, marcas, video) {
  const lado = 24;
  const cajas = marcas
    .map(([u, v, col]) => `drawbox=x=${Math.round(u * ancho - lado / 2)}:y=${Math.round(v * alto - lado / 2)}:w=${lado}:h=${lado}:color=${{ rojo: 'red', verde: 'lime', azul: 'blue', amarillo: 'yellow' }[col]}:t=fill`)
    .join(',');
  const ruta = path.join(dir, `${nombre}.${video ? 'mp4' : 'png'}`);
  const fuente = `testsrc2=s=${ancho}x${alto}:r=30:d=2,colorchannelmixer=rr=.35:gg=.35:bb=.35,${cajas}`;
  const salida = video ? ['-c:v', 'libx264', '-pix_fmt', 'yuv444p', '-crf', '1', ruta] : ['-frames:v', '1', ruta];
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', fuente, ...salida]);
  return { ruta, nombre, tipo: video ? 'video' : 'imagen', duracion: 2, ancho, alto, fps: 30, audio: false, codec: 'h264', log: false, clave: nombre };
}

function fotograma(p, n, ventana = null) {
  const g = construirGrafo(p, { dirTmp: dir, ventana });
  const script = path.join(dir, 'grafo.txt');
  fs.writeFileSync(script, g.grafo);
  const raw = path.join(dir, 'f.raw');
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-nostdin'];
  for (const e of g.entradas) args.push(...e);
  args.push(...argsGrafo(script), '-map', '[vout]', '-frames:v', String(n + 1), '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw, '-map', '[aout]', '-f', 'null', '-');
  execFileSync(FFMPEG, args);
  const { w, h } = FORMATOS[p.formato];
  const b = fs.readFileSync(raw);
  return b.subarray(n * w * h * 3, (n + 1) * w * h * 3);
}

/** Centro de los píxeles de ese color (saturado; el fondo va oscurecido). */
function centro(img, W, H, col) {
  const [r0, g0, b0] = COLORES[col];
  let sx = 0;
  let sy = 0;
  let k = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const ok = [img[i], img[i + 1], img[i + 2]].every((v, j) => ([r0, g0, b0][j] ? v > 170 : v < 90));
      if (ok) {
        sx += x;
        sy += y;
        k++;
      }
    }
  return k > 20 ? [sx / k + 0.5, sy / k + 0.5, k] : null;
}

/** Donde la vista previa pinta el punto (u, v) del bruto sin girar: la matrix3d del elemento. */
function prevista(m, c, W, H, u, v) {
  const k = 0.37; // como un visor pequeño: lo que importa es que no dependa del tamaño
  const css = cssMedio(m, c, W, H, k);
  const n = css.transform.match(/matrix3d\((.*)\)/)[1].split(',').map(Number);
  const M = [n[0], n[4], n[12], n[1], n[5], n[13], n[3], n[7], n[15]];
  const [x, y] = aplicar(M, u * css.ancho, v * css.alto);
  return [x / k, y / k];
}

const CASOS = [
  {
    nombre: 'giro libre + estirado + perspectiva (imagen 16:9)',
    marcas: [[0.06, 0.08, 'rojo'], [0.94, 0.08, 'verde'], [0.94, 0.92, 'azul'], [0.06, 0.92, 'amarillo']],
    medio: (marcas) => bruto('a', 1920, 1080, marcas, false),
    clip: { escala: 0.24, x: 0.04, y: -0.05, giro: 17, escalaX: 1.15, escalaY: 0.9, esquinas: [{ x: 0.06, y: 0.05 }, { x: -0.04, y: 0 }, { x: 0.02, y: -0.07 }, { x: 0, y: 0.03 }] },
    t: 0.2,
  },
  {
    nombre: 'recorte + giro negativo (imagen 16:9, marcas dentro del recorte)',
    marcas: [[0.2, 0.18, 'rojo'], [0.85, 0.18, 'verde'], [0.85, 0.9, 'azul'], [0.2, 0.9, 'amarillo']],
    medio: (marcas) => bruto('b', 1920, 1080, marcas, false),
    clip: { escala: 0.27, x: -0.06, y: 0.08, giro: -32, recorte: { izq: 0.15, der: 0.1, arriba: 0.12, abajo: 0.05 } },
    t: 0.2,
  },
  {
    nombre: 'vídeo girado 90° con espejo + giro libre + perspectiva',
    marcas: [[0.1, 0.1, 'rojo'], [0.9, 0.12, 'verde'], [0.88, 0.9, 'azul'], [0.12, 0.88, 'amarillo']],
    medio: (marcas) => bruto('c', 1280, 720, marcas, true),
    clip: { rot: 90, espejoH: true, escala: 0.55, x: 0.03, y: 0.02, giro: 8, esquinas: [{ x: 0, y: 0 }, { x: -0.08, y: 0.06 }, { x: -0.08, y: -0.06 }, { x: 0, y: 0 }] },
    t: 0.3,
  },
  {
    nombre: 'keyframes de escala, posición y giro (vídeo), fotograma a mitad',
    marcas: [[0.08, 0.1, 'rojo'], [0.92, 0.1, 'verde'], [0.92, 0.9, 'azul'], [0.08, 0.9, 'amarillo']],
    medio: (marcas) => bruto('d', 1920, 1080, marcas, true),
    clip: {
      escala: 0.25,
      escalaX: 1.2,
      claves: {
        escala: [{ t: 0, v: 0.2 }, { t: 1, v: 0.3, curva: 'lineal' }],
        x: [{ t: 0, v: -0.1 }, { t: 1, v: 0.1, curva: 'lineal' }],
        giro: [{ t: 0, v: 0 }, { t: 1, v: 40 }],
      },
    },
    t: 0.6,
  },
  {
    nombre: 'lo mismo exportado por trozos (trozo desde 0,4 s)',
    marcas: [[0.08, 0.1, 'rojo'], [0.92, 0.1, 'verde'], [0.92, 0.9, 'azul'], [0.08, 0.9, 'amarillo']],
    medio: (marcas) => bruto('e', 1920, 1080, marcas, true),
    clip: {
      escala: 0.25,
      escalaX: 1.2,
      claves: {
        escala: [{ t: 0, v: 0.2 }, { t: 1, v: 0.3, curva: 'lineal' }],
        x: [{ t: 0, v: -0.1 }, { t: 1, v: 0.1, curva: 'lineal' }],
        giro: [{ t: 0, v: 0 }, { t: 1, v: 40 }],
      },
    },
    t: 0.6,
    ventana: { a: 0.4, b: 1 },
  },
  {
    nombre: 'recorte + perspectiva sin keyframes, por trozos (trozo desde 0,5 s)',
    marcas: [[0.2, 0.18, 'rojo'], [0.85, 0.18, 'verde'], [0.85, 0.9, 'azul'], [0.2, 0.9, 'amarillo']],
    medio: (marcas) => bruto('f', 1920, 1080, marcas, true),
    clip: { escala: 0.3, giro: 12, recorte: { izq: 0.15, der: 0.1, arriba: 0.12, abajo: 0.05 }, esquinas: [{ x: 0.05, y: 0 }, { x: -0.05, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] },
    t: 0.7,
    ventana: { a: 0.5, b: 1 },
  },
  {
    nombre: 'keyframes de perspectiva y de escala (vídeo), fotograma a mitad',
    marcas: [[0.1, 0.1, 'rojo'], [0.9, 0.12, 'verde'], [0.88, 0.9, 'azul'], [0.12, 0.88, 'amarillo']],
    medio: (marcas) => bruto('g', 1920, 1080, marcas, true),
    clip: {
      escala: 0.3,
      giro: 6,
      claves: {
        escala: [{ t: 0, v: 0.25 }, { t: 1, v: 0.35 }],
        esquinas: [
          { t: 0, v: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] },
          { t: 1, v: [{ x: 0.1, y: 0.06 }, { x: -0.08, y: 0 }, { x: 0, y: -0.05 }, { x: 0.02, y: 0 }] },
        ],
      },
    },
    t: 0.53,
  },
  {
    nombre: 'keyframes de recorte + perspectiva fija (imagen), fotograma a mitad',
    marcas: [[0.3, 0.3, 'rojo'], [0.7, 0.3, 'verde'], [0.7, 0.75, 'azul'], [0.3, 0.75, 'amarillo']],
    medio: (marcas) => bruto('h', 1920, 1080, marcas, false),
    clip: {
      escala: 0.3,
      giro: -10,
      esquinas: [{ x: 0.04, y: 0.03 }, { x: -0.03, y: 0 }, { x: 0, y: 0 }, { x: 0, y: -0.02 }],
      claves: {
        recorte: [
          { t: 0, v: { izq: 0, der: 0, arriba: 0, abajo: 0 } },
          { t: 1, v: { izq: 0.25, der: 0.22, arriba: 0.2, abajo: 0.18 }, curva: 'lineal' },
        ],
      },
    },
    t: 0.6,
  },
  {
    nombre: 'keyframes de recorte y perspectiva con velocidad, por trozos (trozo desde 0,4 s)',
    marcas: [[0.3, 0.3, 'rojo'], [0.7, 0.3, 'verde'], [0.7, 0.75, 'azul'], [0.3, 0.75, 'amarillo']],
    medio: (marcas) => bruto('i', 1280, 720, marcas, true),
    clip: {
      escala: 0.4,
      claves: {
        velocidad: [{ t: 0, v: 0.8 }, { t: 0.8, v: 1.3 }],
        recorte: [{ t: 0, v: { izq: 0.05, der: 0, arriba: 0, abajo: 0.1 } }, { t: 0.8, v: { izq: 0.2, der: 0.2, arriba: 0.15, abajo: 0.15 } }],
        esquinas: [{ t: 0.1, v: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }, { t: 0.8, v: [{ x: 0, y: 0.08 }, { x: 0, y: -0.04 }, { x: 0, y: 0.05 }, { x: 0, y: -0.06 }] }],
      },
    },
    t: 0.7,
    ventana: { a: 0.4, b: 1 },
  },
];

let mal = 0;
for (const caso of CASOS) {
  const m = caso.medio(caso.marcas);
  const p = { ...proyectoVacio('verificar'), formato: '9:16', fps: 30 };
  p.medios = { [m.nombre]: m };
  const c = { id: 'c1', medio: m.nombre, pista: 'v1', start: 0, in: 0, dur: 1, ...caso.clip };
  p.clips = [c];
  const { w: W, h: H } = FORMATOS[p.formato];
  const nF = Math.round(caso.t * p.fps);
  const v = caso.ventana ? { ...caso.ventana, fa: Math.round(caso.ventana.a * p.fps), fb: Math.round(caso.ventana.b * p.fps) } : null;
  const img = fotograma(p, nF - (v ? v.fa : 0), v);
  const ahora = encuadreEn(c, nF / p.fps);
  console.log(`\n${caso.nombre}`);
  for (const [u, v, col] of caso.marcas) {
    const pre = prevista(m, ahora, W, H, u, v);
    const med = centro(img, W, H, col);
    if (!med) {
      console.log(`  ${col.padEnd(9)} prevista (${pre.map((x) => x.toFixed(1)).join(', ')})  exportada: NO SE VE`);
      mal++;
      continue;
    }
    const d = Math.hypot(pre[0] - med[0], pre[1] - med[1]);
    if (d > TOL) mal++;
    console.log(`  ${col.padEnd(9)} prevista (${pre.map((x) => x.toFixed(1)).join(', ')})  exportada (${med.slice(0, 2).map((x) => x.toFixed(1)).join(', ')})  diferencia ${d.toFixed(2)} px ${d > TOL ? 'MAL' : 'ok'}`);
  }
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(mal ? `\n${mal} marcas fuera de ${TOL} px` : `\nTodas las marcas a menos de ${TOL} px`);
process.exit(mal ? 1 : 0);
