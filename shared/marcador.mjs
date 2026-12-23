// Marcador de la semana (Gráficos → Marcadores): HUD pequeño en una esquina con una etiqueta
// («demos agendadas»), el valor de ahora, el objetivo y una barra de progreso. El valor cambia en
// sus claves (segundos desde el principio del clip): cuenta hasta el nuevo, da un pulso suave y
// un destello breve del color de acento. Aquí solo la matemática; lo pinta Marcador.tsx, igual en
// la vista previa y en la captura de la exportación (todo depende del segundo local del clip).
//
// Los datos son texto (Record<string, string>): las claves van en JSON,
//   claves = '[{"t":120,"v":3}]'   (a los 120 s del clip pasa a 3)

import { curvaContador, escribirCifra, leerCifra } from './contador.mjs';

const lim = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - Math.pow(1 - lim(x), 3);
const easeIn = (x) => Math.pow(lim(x), 3);

export const ESQUINAS_MARCADOR = ['arriba-izq', 'arriba-dcha', 'abajo-izq', 'abajo-dcha'];
export const ENTRADAS_MARCADOR = ['fundido', 'desliza', 'pop', 'ninguna'];

/** Estilo Mejuto para el vlog de Gonzalo: grafito, texto blanco y acento naranja. */
export const COLORES_MARCADOR = { fondo: '#1C1C1F', texto: '#FFFFFF', acento: '#FF7A1A' };

export const DATOS_MARCADOR = {
  etiqueta: 'demos agendadas',
  valor: '0', // valor al empezar el clip
  objetivo: '10',
  claves: JSON.stringify([{ t: 1.2, v: 1 }]),
  separador: '/', // entre el valor y el objetivo
  esquina: 'arriba-dcha',
  margenX: '3.5', // % del ancho desde el borde
  margenY: '5', // % del alto desde el borde
  durCuenta: '0.6',
  curva: 'rapida',
  pulso: 'si',
  destello: 'si',
  verEtiqueta: 'si',
  verObjetivo: 'si',
  verBarra: 'si',
  visible: 'si', // «no»: el clip se queda pero no se ve
  radio: '16', // px a 1080
  opacidad: '0.9',
  ancho: '300', // px a 1080
  tamValor: '54',
  tamEtiqueta: '19',
  entra: 'fundido',
  durEntra: '0.35',
  sale: 'fundido',
  durSale: '0.3',
};

/** Número de un dato (con coma o punto), o `d` si no hay. */
export function numMarcador(datos, k, d) {
  const s = String(datos?.[k] ?? '').trim();
  if (s === '') return d;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : d;
}

/** Claves del marcador en orden: [{ t, v }] (sin romperse con datos raros). */
export function leerClavesMarcador(datos) {
  let ks;
  try {
    ks = JSON.parse(datos?.claves || '[]');
  } catch {
    ks = [];
  }
  if (!Array.isArray(ks)) return [];
  return ks
    .filter((k) => k && typeof k === 'object' && Number.isFinite(Number(k.t)) && Number.isFinite(Number(typeof k.v === 'string' ? k.v.replace(',', '.') : k.v)))
    .map((k) => ({ t: Math.max(0, Number(k.t)), v: Number(typeof k.v === 'string' ? k.v.replace(',', '.') : k.v) }))
    .sort((a, b) => a.t - b.t);
}

/** Decimales que enseña el marcador (los del valor, del objetivo o de alguna clave). */
function decimales(datos, claves) {
  const ds = [leerCifra(datos?.valor).dec, leerCifra(datos?.objetivo).dec, ...claves.map((k) => (String(k.v).split('.')[1] || '').length)];
  return Math.min(2, Math.max(0, ...ds));
}

/**
 * El marcador en el segundo `local` del clip: valor que se ve (contando), progreso de la barra
 * (0-1), pulso (escala de más, 0 … ~0,08) y destello (0-1).
 */
export function estadoMarcador(local, datos) {
  const claves = leerClavesMarcador(datos);
  const durCuenta = Math.max(0.01, numMarcador(datos, 'durCuenta', 0.6));
  const curva = datos?.curva || 'rapida';
  const objetivo = numMarcador(datos, 'objetivo', leerCifra(datos?.objetivo).v || 0);
  let antes = leerCifra(datos?.valor).v;
  let valor = antes;
  let desde = null; // la última clave que ya ha llegado
  for (const k of claves) {
    if (k.t > local + 1e-9) break;
    antes = valor;
    valor = k.v;
    desde = k.t;
  }
  let visto = valor;
  let pulso = 0;
  let destello = 0;
  if (desde !== null) {
    const x = (local - desde) / durCuenta;
    if (x < 1) visto = antes + (valor - antes) * curvaContador(curva, x);
    const sube = valor >= antes;
    // Pulso: sube y baja en 0,45 s desde que cambia; destello: se enciende y se apaga en 0,55 s.
    const p = (local - desde) / 0.45;
    if (datos?.pulso !== 'no' && p < 1) pulso = 0.08 * Math.sin(Math.PI * lim(p));
    const d = (local - desde) / 0.55;
    if (datos?.destello !== 'no' && sube && d < 1) destello = d < 0.12 ? d / 0.12 : Math.pow(1 - (d - 0.12) / 0.88, 2);
  }
  const dec = decimales(datos, claves);
  const f = Math.pow(10, dec);
  // Mientras cuenta, como un marcador: no llega al número nuevo antes de tiempo.
  const redondo = valor >= antes ? Math.floor(visto * f + 1e-9) / f : Math.ceil(visto * f - 1e-9) / f;
  const progreso = objetivo > 0 ? lim(visto / objetivo) : 0;
  return { valor: redondo, texto: escribirCifra(redondo, dec), objetivo, textoObjetivo: escribirCifra(objetivo, dec), progreso, pulso, destello, claves };
}

/** Entrada y salida: opacidad, desplazamiento (px a 1080, hacia su borde) y escala. */
export function presenciaMarcador(local, dur, datos) {
  const te = Math.max(0.04, numMarcador(datos, 'durEntra', 0.35));
  const ts = Math.max(0.04, numMarcador(datos, 'durSale', 0.3));
  const out = { a: 1, dx: 0, dy: 0, escala: 1 };
  if (local < 0 || local >= dur) return { ...out, a: 0 };
  const pe = local / te;
  const ps = (local - (dur - ts)) / ts;
  const lado = String(datos?.esquina || 'arriba-dcha');
  const sx = lado.endsWith('dcha') ? 1 : -1;
  const forma = (tipo, u) => {
    if (tipo === 'ninguna') return { a: 1, dx: 0, escala: 1 };
    if (tipo === 'desliza') return { a: lim(u * 1.4), dx: sx * 90 * (1 - u), escala: 1 };
    if (tipo === 'pop') return { a: lim(u * 2), dx: 0, escala: 0.7 + 0.3 * u };
    return { a: u, dx: 0, escala: 1 };
  };
  if (pe < 1) {
    const e = datos?.entra === 'pop' ? rebote(pe) : easeOut(pe);
    Object.assign(out, forma(datos?.entra || 'fundido', e));
  }
  if (ps > 0) {
    const f = forma(datos?.sale || 'fundido', 1 - easeIn(ps));
    out.a = Math.min(out.a, f.a);
    out.dx = out.dx || f.dx;
    out.escala = Math.min(out.escala, f.escala);
  }
  return out;
}

/** Sube y se pasa un poco antes de quedarse. */
function rebote(x) {
  const t = lim(x);
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}
