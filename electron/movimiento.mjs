// Entrada, salida, «se queda atrás» y «Seguir el zoom de la escena» de vídeos e imágenes en el grafo
// de ffmpeg. La cuenta es la del visor (shared/movimiento.mjs), fotograma a fotograma: la geometría va
// en la misma `perspective` que la transformación libre (geometriaMuestreada, con `post`) y detrás, el
// desenfoque y la opacidad, que cambian con comandos.
//
// El desenfoque se hace con los colores premultiplicados por su transparencia: el borde de un PNG se
// difumina sin mezclarse con el negro de los píxeles vacíos. Y en un lienzo con margen, para que
// también cuente lo que queda justo fuera y no se corte en el borde.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { movimientoMedio, seMueve } from '../shared/movimiento.mjs';

let UNICO = 0;

/** El clip en cada uno de sus fotogramas [desdeF, desdeF + N), o null si no se mueve en ninguno. */
export function estadosMedio(proyecto, c, m, { W, H, fps, desdeF, N }) {
  if (!seMueve(proyecto, c) || !m?.ancho) return null;
  const estados = Array.from({ length: Math.max(1, N) }, (_, j) => movimientoMedio(proyecto, c, m, Math.max(0, Math.min(c.dur, (desdeF + j) / fps)), W, H));
  return estados.every((e) => e.quieto) ? null : estados;
}

/** Margen del lienzo (px, par): lo que alcanza el desenfoque más grande. */
export function margenDesenfoque(estados) {
  const max = Math.max(...estados.map((e) => e.blur));
  return max > 0.05 ? Math.min(400, Math.ceil((max * 3) / 2) * 2) : 0;
}

/**
 * Un vídeo largo que solo se mueve al entrar o al salir se parte: los fotogramas quietos van por el
 * camino de siempre (más rápido y sin remuestrear). Devuelve los tramos [a, b) en fotogramas del
 * montaje. `f0` = fotograma en que empieza el clip.
 */
export function cortesQuietos(proyecto, c, m, { W, H, fps, f0, fIni, fFin }) {
  const todo = [[fIni, fFin]];
  if (m?.tipo !== 'video' || c.seguirEscena || !seMueve(proyecto, c)) return todo;
  const est = estadosMedio(proyecto, c, m, { W, H, fps, desdeF: fIni - f0, N: fFin - fIni });
  if (!est) return todo;
  let a = est.findIndex((e) => e.quieto);
  if (a < 0) return todo;
  let mejor = [0, 0];
  for (; a < est.length; a++) {
    if (!est[a].quieto) continue;
    let b = a;
    while (b < est.length && est[b].quieto) b++;
    if (b - a > mejor[1] - mejor[0]) mejor = [a, b];
    a = b;
  }
  if (mejor[1] - mejor[0] < fps) return todo;
  return [[fIni, fIni + mejor[0]], [fIni + mejor[0], fIni + mejor[1]], [fIni + mejor[1], fFin]].filter(([x, y]) => y > x);
}

/**
 * Filtros que van detrás de la geometría (yuva, W + 2·margen × H + 2·margen): desenfoque y opacidad
 * de cada fotograma y recorte al lienzo.
 */
export function filtrosMovimiento(estados, { W, H, fps, margen, dirTmp }) {
  const blur = estados.map((e) => (e.blur > 0.05 ? Math.round(e.blur * 1000) / 1000 : 0));
  const op = estados.map((e) => Math.round(Math.max(0, Math.min(1, e.op)) * 10000) / 10000);
  const hayBlur = blur.some((x) => x > 0);
  const hayOp = op.some((x) => x < 0.9999);
  const corte = margen ? [`crop=${W}:${H}:${margen}:${margen}`] : [];
  if (!hayBlur && !hayOp) return corte;
  const u = ++UNICO;
  const [g, o] = [`gblur@mv${u}`, `colorchannelmixer@mv${u}`];
  // Un cambio por fotograma, un cuarto de fotograma antes de que llegue.
  const lineas = [];
  estados.forEach((_, j) => {
    const cs = [];
    if (hayBlur && (j === 0 || blur[j] !== blur[j - 1])) for (const x of ['sigma', 'sigmaV']) cs.push(`${g} ${x} ${blur[j].toFixed(3)}`);
    if (hayOp && (j === 0 || op[j] !== op[j - 1])) for (const x of ['rr', 'gg', 'bb', 'aa']) cs.push(`${o} ${x} ${op[j].toFixed(4)}`);
    if (cs.length) lineas.push(`${Math.max(0, (j - 0.25) / fps).toFixed(5)} ${cs.join(', ')};`);
  });
  const ruta = path.join(dirTmp || os.tmpdir(), `movimiento-${process.pid}-${u}.cmd`);
  fs.writeFileSync(ruta, lineas.join('\n') + '\n');
  const f = ['format=gbrap', `sendcmd=f='${ruta.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}'`, 'premultiply=inplace=1'];
  if (hayBlur) f.push(`${g}=sigma=${blur[0].toFixed(3)}:sigmaV=${blur[0].toFixed(3)}:steps=3:enable='${tramos(blur.map((x) => x > 0))}'`);
  // Con el lienzo lleno, el color desenfocado sin transparencia (si no, los bordes se aclaran).
  const cubre = estados.map((e, j) => e.cubre && blur[j] > 0);
  if (cubre.some(Boolean)) f.push('unpremultiply=inplace=1', `lutrgb=a=maxval:enable='${tramos(cubre)}'`, 'premultiply=inplace=1');
  if (hayOp) f.push(`${o}=rr=${op[0]}:gg=${op[0]}:bb=${op[0]}:aa=${op[0]}`);
  f.push('unpremultiply=inplace=1', ...corte);
  return f;
}

/** Condición de ffmpeg (sobre `n`, el fotograma) que se cumple donde `si` es verdad. */
function tramos(si) {
  const out = [];
  for (let a = 0; a < si.length; a++) {
    if (!si[a]) continue;
    let b = a;
    while (b + 1 < si.length && si[b + 1]) b++;
    // (los fotogramas que sobran detrás del último siguen como él)
    out.push(b === si.length - 1 ? `gte(n,${a})` : `between(n,${a},${b})`);
    a = b;
  }
  return out.join('+') || '0';
}

/** Tamaño en el lienzo más grande que llega a tener el clip, para reducir antes sin dientes. */
export function reducirAntes(anchos, altos, iw, ih) {
  const par = (x) => Math.max(2, Math.round(x / 2) * 2);
  const [qw, qh] = [Math.max(...anchos), Math.max(...altos)];
  return qw < iw * 0.7 || qh < ih * 0.7 ? `scale=${par(Math.min(iw, qw))}:${par(Math.min(ih, qh))}:flags=area` : null;
}
