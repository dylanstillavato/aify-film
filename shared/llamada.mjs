// Globo de llamada (Gráficos → Notificaciones): un aviso del estilo de las notificaciones de iOS
// que entra desde arriba o desde un lado, con un icono de teléfono, un texto («llamando…») y el
// tiempo de la llamada corriendo; en su segundo pasa al estado final («demo agendada») con un
// check del color de acento. Aquí solo la matemática; lo pinta GloboLlamada.tsx, igual en la
// vista previa y en la captura de la exportación (todo depende del segundo local del clip).

import { leerReloj, reloj } from './contador.mjs';

const lim = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - Math.pow(1 - lim(x), 3);
const easeIn = (x) => Math.pow(lim(x), 3);

export const ENTRADAS_LLAMADA = ['arriba', 'izquierda', 'derecha', 'fundido'];
export const COLORES_LLAMADA = { fondo: '#1C1C1F', texto: '#FFFFFF', acento: '#FF7A1A' };

/** Sin nombres: el título va vacío y cada uno pone el suyo si quiere. */
export const DATOS_LLAMADA = {
  titulo: '', // quién (opcional, vacío por defecto)
  texto: 'llamando…',
  final: 'demo agendada',
  tLlamada: '0.5', // segundo (del clip) en que empieza a correr el tiempo
  tFinal: '3.2', // segundo en que pasa al estado final (vacío = no hay final)
  cronometro: 'si',
  cronoHasta: '', // «12:40»: el tiempo llega a eso en tFinal (vacío = corre a tiempo real)
  cronoDesde: '0', // segundos (o «mm:ss») con los que empieza
  icono: 'telefono',
  entra: 'arriba',
  durEntra: '0.45',
  sale: 'arriba',
  durSale: '0.35',
  x: '50', // % del ancho: centro del globo
  ancho: '620', // px a 1080
  radio: '38',
  opacidad: '0.94',
  sombra: '1',
  tamTexto: '30',
};

export function numLlamada(datos, k, d) {
  const s = String(datos?.[k] ?? '').trim();
  if (s === '') return d;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : d;
}

/** Segundos de llamada que marca el cronómetro en el segundo `local` del clip. */
export function segundosLlamada(local, datos) {
  const t0 = numLlamada(datos, 'tLlamada', 0.5);
  const tf = String(datos?.tFinal ?? '').trim() === '' ? null : numLlamada(datos, 'tFinal', null);
  const desde = leerReloj(datos?.cronoDesde) ?? 0;
  const hasta = leerReloj(datos?.cronoHasta);
  const fin = tf === null ? local : Math.min(local, tf);
  if (fin < t0) return desde;
  if (hasta !== null && tf !== null && tf > t0) return desde + (hasta - desde) * lim((fin - t0) / (tf - t0));
  return desde + (fin - t0);
}

/**
 * El globo en el segundo `local` de un clip de `dur` s: entrada y salida (`a`, `dx`, `dy` en px a
 * 1080, `escala`), el cronómetro, cuánto ha pasado al estado final (`final`, 0-1) y el pop del
 * check (`check`: escala 0 … 1).
 */
export function estadoLlamada(local, dur, datos) {
  const te = Math.max(0.04, numLlamada(datos, 'durEntra', 0.45));
  const ts = Math.max(0.04, numLlamada(datos, 'durSale', 0.35));
  const out = { a: 1, dx: 0, dy: 0, escala: 1, crono: '00:00', final: 0, check: 0, llamando: 0 };
  if (local < 0 || local >= dur) return { ...out, a: 0 };
  const desplazar = (tipo, u) => {
    if (tipo === 'izquierda') return { dx: -700 * (1 - u), dy: 0, a: lim(u * 1.6) };
    if (tipo === 'derecha') return { dx: 700 * (1 - u), dy: 0, a: lim(u * 1.6) };
    if (tipo === 'fundido') return { dx: 0, dy: 0, a: u };
    return { dx: 0, dy: -260 * (1 - u), a: lim(u * 1.6) };
  };
  const pe = local / te;
  if (pe < 1) {
    const e = easeOut(pe);
    const m = desplazar(datos?.entra || 'arriba', e);
    Object.assign(out, m, { escala: 0.94 + 0.06 * e });
  }
  const ps = (local - (dur - ts)) / ts;
  if (ps > 0) {
    const m = desplazar(datos?.sale || 'arriba', 1 - easeIn(ps));
    out.a = Math.min(out.a, m.a);
    out.dx = out.dx || m.dx;
    out.dy = out.dy || m.dy;
  }
  out.crono = reloj(segundosLlamada(local, datos));
  const tf = String(datos?.tFinal ?? '').trim() === '' ? null : numLlamada(datos, 'tFinal', null);
  if (tf !== null && local >= tf) {
    out.final = easeOut((local - tf) / 0.28);
    const u = (local - tf - 0.08) / 0.3;
    out.check = u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.4 * Math.pow(u - 1, 3) + 1.4 * Math.pow(u - 1, 2);
  }
  // «llamando…»: los puntos laten mientras llama (fase 0-1, un ciclo por segundo).
  out.llamando = ((local % 1) + 1) % 1;
  return out;
}
