// Seguir un punto de un clip de vídeo (shared/seguimiento.mjs): ffmpeg da los fotogramas del clip uno a uno,
// los mismos que se ven en el montaje (con su recorte y su velocidad), y el rastreador va detrás. Sale del
// archivo ligero de la vista previa: hacia atrás se lee por tandas cortas.
import { spawn } from 'node:child_process';
import { fichasDe, lecturaCorta, pasoFijoDe } from './acelerar.mjs';
import { FFMPEG } from './binarios.mjs';
import { entradaVideo, tiempoVideo } from './exportar.mjs';
import { fuenteEn, largoFuente, normalizarVelocidad } from '../shared/modelo.mjs';
import { piramide, Rastreador } from '../shared/seguimiento.mjs';

const TANDA = 45;

/** Fotogramas [a, b) del clip en gris, de w × h: llama a `cada(datos, k)`, que devuelve false para parar. */
function leerFotogramas({ ruta, c, m, fps, fija, a, b, w, h }, cada) {
  const entero = Math.max(1, Math.round(c.dur * fps));
  const lee = fija ? lecturaCorta({ corte: a, N: b - a, entero, fpsFuente: m.fps, fps, inicioClip: c.in, segundoEn: (q) => fuenteEn(c, q / fps) }) : { primero: 0, desde: c.in, dura: largoFuente(c) };
  const ev = entradaVideo(ruta, lee.desde, lee.dura, m.fps);
  const cadena = `${ev.pre},${tiempoVideo(c, ev.inicio, fps, lee.primero)},trim=start_frame=${a - lee.primero}:end_frame=${b - lee.primero},scale=${w}:${h}:flags=area,format=gray`;
  const args = ['-hide_banner', '-nostdin', '-v', 'error', ...ev.args, '-vf', cadena, '-an', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'];
  return new Promise((res, rej) => {
    const hijo = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const T = w * h;
    let resto = Buffer.alloc(0);
    let k = a;
    let parado = false;
    let err = '';
    hijo.stdout.on('data', (x) => {
      if (parado) return;
      resto = resto.length ? Buffer.concat([resto, x]) : x;
      while (resto.length >= T && !parado) {
        const d = new Uint8Array(resto.subarray(0, T));
        resto = resto.subarray(T);
        if (cada(d, k++) === false) {
          parado = true;
          hijo.kill('SIGKILL');
        }
      }
    });
    hijo.stderr.on('data', (x) => (err = (err + x).slice(-800)));
    hijo.on('error', rej);
    hijo.on('close', (cod) => (parado || cod === 0 ? res(k - a) : rej(new Error(err || 'No se ha podido leer el vídeo.'))));
  });
}

/**
 * Sigue el punto { x, y } (partes del bruto derecho) que se ve en el fotograma `k0` del clip, con un trozo de
 * `radio` a cada lado (parte del lado corto del bruto), hasta los fotogramas `desde` y `hasta` (este no). `sentidos`: ['delante', 'atras'].
 * Devuelve { puntos: [{ k, x, y, s, g, r }], perdido: { delante?: { k, motivo }, atras? }, pega }.
 */
export async function seguirPunto({ ruta, clip, medio: m, fps, k0, x, y, radio, sentidos = ['delante'], desde = 0, hasta = Infinity }, { alProgreso, cancelado } = {}) {
  const c = normalizarVelocidad(clip);
  const N = Math.min(hasta, Math.max(1, Math.round(c.dur * fps)));
  const ficha = (await fichasDe({ clips: [{ medio: 'm' }], medios: { m: { tipo: 'video', ruta } } })).get(ruta);
  const fija = !c.congelado && pasoFijoDe(ficha, m) > 0;
  const q = Math.min(1, 720 / Math.min(m.ancho, m.alto));
  const [w, h] = [m.ancho, m.alto].map((v) => Math.max(2, Math.round((v * q) / 2) * 2));
  const leer = (a, b, cada) => leerFotogramas({ ruta, c, m, fps, fija, a, b, w, h }, cada);
  const punto = { x: x * w - 0.5, y: y * h - 0.5, radio: radio * Math.min(w, h) };
  const total = (sentidos.includes('delante') ? N - 1 - k0 : 0) + (sentidos.includes('atras') ? k0 - desde : 0);
  let hechos = 0;
  const puntos = [{ k: k0, x, y, s: 1, g: 0, r: 1 }];
  const perdido = {};
  let inicial = null;
  await leer(k0, k0 + 1, (d) => void (inicial = piramide(d, w, h)));
  if (!inicial) throw new Error('No se ha podido leer ese fotograma.');
  const { pega } = new Rastreador(inicial, punto);
  if (pega === 'liso') return { puntos: [], perdido, pega };
  const uno = (ras, d, k, sentido) => {
    const r = ras.siguiente(piramide(d, w, h));
    if (r.perdido) return (perdido[sentido] = { k, motivo: r.perdido }), false;
    puntos.push({ k, x: (r.x + 0.5) / w, y: (r.y + 0.5) / h, s: r.s, g: r.g, r: Math.round(r.r * 1e3) / 1e3 });
    alProgreso?.(++hechos, total);
    return !cancelado?.();
  };
  if (sentidos.includes('delante') && k0 + 1 < N) {
    const ras = new Rastreador(inicial, punto);
    await leer(k0 + 1, N, (d, k) => uno(ras, d, k, 'delante'));
  }
  if (sentidos.includes('atras')) {
    const ras = new Rastreador(inicial, punto);
    for (let b = k0; b > desde && !perdido.atras && !cancelado?.(); b -= TANDA) {
      const a = Math.max(desde, b - TANDA);
      const tanda = [];
      await leer(a, b, (d) => void tanda.push(d));
      for (let i = tanda.length - 1; i >= 0; i--) if (uno(ras, tanda[i], a + i, 'atras') === false) break;
    }
  }
  puntos.sort((a, b) => a.k - b.k);
  return { puntos, perdido, pega };
}
