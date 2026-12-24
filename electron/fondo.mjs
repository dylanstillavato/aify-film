// El «Fondo del clip» (shared/fondo.mjs) en el grafo de ffmpeg. El clip va siempre por el camino de la
// transformación libre (con transparencia fuera de él, también con zoom y posición animados) y se pone
// encima de esto en vez de encima del negro o de lo de debajo.
import { cfgFondo, lienzoFondo, trozoFondo } from '../shared/fondo.mjs';
import { medioIncluido } from '../shared/incluidos.mjs';
import { dimsGiradas } from '../shared/modelo.mjs';
import { A_BT709, archivoIncluido } from './incluidos.mjs';
import { filtrosMovimiento } from './movimiento.mjs';

const n = (x) => Number(x).toFixed(4);
/** Un clip que no se ve en el lienzo (todo fuera): solo queda su fondo. */
export const SIN_CLIP = ['scale=2:2', 'format=yuva444p', 'colorchannelmixer=aa=0'];

/**
 * `N` fotogramas; `estados` = la entrada o la salida del clip (electron/movimiento.mjs): el fondo no
 * se mueve, pero aparece y desaparece con él; `negro` = los filtros de sus fundidos con negro;
 * `debajo` = el color de lo que no tapa. Devuelve null si el clip no lleva fondo, o:
 *   corte: lo que va en la cadena del clip, detrás del giro, para sacar de ahí su copia (o null);
 *   filtros(et): las cadenas que dejan el fondo en la etiqueta `et`.
 */
export function fondoDeClip(c, m, { W, H, fps, N, pix, debajo, negro = [], estados = null, formato, entradas, sig, dirTmp }) {
  const f = cfgFondo(c);
  if (!f) return null;
  const u = sig();
  const copia = `fo${u}`;
  const largo = n((N + 2) / fps);
  const op = estados?.some((e) => e.op < 0.9999) ? filtrosMovimiento(estados.map((e) => ({ op: e.op, blur: 0, cubre: false })), { W, H, fps, margen: 0, dirTmp }) : null;
  return {
    corte: f.tipo === 'desenfoque' ? `split[fc${u}][${copia}];[fc${u}]null` : null,
    filtros(et) {
      let cadena;
      if (f.tipo === 'desenfoque') {
        const g = dimsGiradas(m, c);
        const z = trozoFondo(m, c, W, H, f.zoom);
        const w = Math.max(2, Math.min(g.ancho, Math.round((z.u1 - z.u0) * g.ancho)));
        const h = Math.max(2, Math.min(g.alto, Math.round((z.v1 - z.v0) * g.alto)));
        const l = lienzoFondo(W, H, f.desenfoque);
        const o = 1 - f.oscurece;
        cadena = [
          `[${copia}]crop=${w}:${h}:${Math.max(0, Math.round(z.u0 * g.ancho))}:${Math.max(0, Math.round(z.v0 * g.alto))}`,
          `scale=${l.w}:${l.h}:flags=area`,
          'format=yuv420p',
          l.sigma > 0.05 ? `gblur=sigma=${n(l.sigma)}:steps=2` : null,
          // Oscurecer sin salir de YUV (lo mismo que multiplicar el RGB): ni un color cambia por el camino.
          o < 0.999 ? `lutyuv=y='16+(val-16)*${n(o)}':u='128+(val-128)*${n(o)}':v='128+(val-128)*${n(o)}'` : null,
          `scale=${W}:${H}:flags=bilinear`,
          `tpad=stop_mode=clone:stop_duration=${largo}`,
        ];
      } else {
        const i = entradas.length;
        const d = f.tipo === 'color' ? { tipo: 'color', color: f.color } : { tipo: 'degradado', color: f.color, color2: f.color2, forma: f.forma, angulo: f.angulo };
        entradas.push(['-loop', '1', '-framerate', String(fps), '-t', largo, '-i', archivoIncluido(medioIncluido(d, formato), dirTmp)]);
        cadena = [`[${i}:v]setpts=PTS-STARTPTS`, ...negro, A_BT709];
      }
      const fin = `format=${pix},setsar=1`;
      if (!op) return [`${cadena.filter(Boolean).join(',')},${fin}[${et}]`];
      return [
        `${[...cadena, ...op].filter(Boolean).join(',')}[fa${u}]`,
        `color=c=${debajo}:s=${W}x${H}:r=${fps}:d=${largo},format=${pix},setsar=1[fb${u}]`,
        `[fb${u}][fa${u}]overlay=0:0:format=auto:eof_action=repeat,${fin}[${et}]`,
      ];
    },
  };
}
