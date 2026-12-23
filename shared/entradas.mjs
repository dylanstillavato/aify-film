// «Entrada y salida» de cualquier clip que se ve (imagen, vídeo, texto o gráfico) y «Se queda atrás y
// se desenfoca». Todo opcional, en `clip.movimiento`:
//   { entra: { tipo, dur, fuerza, curva }, sale: { … }, atras: { t, desenfoque, encoge } }
// - `dur` en segundos; `fuerza` 1 = lo de fábrica; `curva` como la de los keyframes.
// - `atras.t` = segundo del bruto en que empieza (como los keyframes: cortar, recortar por la
//   izquierda o mover el clip no lo descoloca; en imágenes y textos, `in` + segundos del clip).
// «Desenfocado» es la entrada `zoom` de los subtítulos en bloque (src/componentes/Bloques.tsx):
// de 1,8 a 1, borroso y transparente, hasta quedar nítido.
//
// Aquí solo está qué pasa en cada instante, sin saber nada de píxeles: el visor, la capa fotografiada
// y el grafo de ffmpeg preguntan lo mismo (shared/movimiento.mjs, shared/animar-texto.mjs).
import { localDeFuente, pesoCurva } from './modelo.mjs';
import { MAX_DESENFOQUE, PROFUNDIDAD, SIGUE } from './profundidad.mjs';

export const TIPOS_ENTRADA = ['desenfocado', 'fundido', 'pop', 'sube', 'baja', 'desliza', 'encoge'];
/** Lo de fábrica: como entran las palabras de un bloque. «Desenfocado» dura lo que duran ellas. */
export const ENTRADA_DEF = { fuerza: 1, curva: 'subtitulos' };
export const durDefecto = (tipo) => (tipo === 'desenfocado' ? 0.16 : 0.35);
export const DUR_MIN = 0.05;
export const DUR_MAX = 5;
export const FUERZA_MAX = 2;
export const CURVAS = ['subtitulos', 'suave', 'lineal', 'frena'];
/**
 * «Se queda atrás»: lo mismo que las palabras de un bloque cuando ya se ha dicho la última
 * (shared/profundidad.mjs): el mismo ritmo, el mismo tope y el mismo desenfoque.
 */
export const ATRAS_DEF = PROFUNDIDAD;
const ARRANCA = 0.32; // s que tarda en coger su ritmo (sin tirón)

const lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const num = (v, d, a, b) => (Number.isFinite(v) ? lim(v, a, b) : d);
/** Peso de la curva; la de los subtítulos sale rápido y frena (cuadrática, `suave` en Bloques.tsx). */
const peso = (curva, x) => (curva === 'subtitulos' ? 1 - (1 - x) * (1 - x) : pesoCurva(curva, x));
/** Se pasa un poco y vuelve (el rebote del «pop» de los subtítulos). */
const rebote = (x) => 1 + 2.9 * Math.pow(x - 1, 3) + 1.9 * Math.pow(x - 1, 2);

/** La entrada (`entra`) o la salida (`sale`) completa y dentro de sus límites; null si no hay. */
export function cfgEntrada(c, lado) {
  const e = c?.movimiento?.[lado];
  if (!e || !TIPOS_ENTRADA.includes(e.tipo)) return null;
  return {
    tipo: e.tipo,
    dur: num(e.dur, durDefecto(e.tipo), DUR_MIN, DUR_MAX),
    fuerza: num(e.fuerza, ENTRADA_DEF.fuerza, 0, FUERZA_MAX),
    curva: CURVAS.includes(e.curva) ? e.curva : ENTRADA_DEF.curva,
  };
}
/** «Se queda atrás» completo, o null. */
export function cfgAtras(c) {
  const a = c?.movimiento?.atras;
  if (!a) return null;
  return { t: Number.isFinite(a.t) ? a.t : c.in ?? 0, desenfoque: num(a.desenfoque, ATRAS_DEF.desenfoque, 0, 30), encoge: num(a.encoge, ATRAS_DEF.encoge, 0, 0.6) };
}
/** Segundo del clip en que empieza a quedarse atrás. */
export const localAtras = (c, a = cfgAtras(c)) => (!a ? 0 : c.congelado ? a.t - (c.in ?? 0) : localDeFuente(c, a.t));

/** ¿Lleva entrada, salida o «se queda atrás»? (una ventana flotante tiene las suyas). */
export const tieneMovimiento = (c) => !!c && !c.ventana && !!(cfgEntrada(c, 'entra') || cfgEntrada(c, 'sale') || cfgAtras(c));

/** Clip quieto y nítido en su sitio. */
export const QUIETO = Object.freeze({ s: 1, dx: 0, dy: 0, op: 1, blur: 0 });
export const estaQuieto = (e) => Math.abs(e.s - 1) < 1e-6 && Math.abs(e.dx) < 1e-7 && Math.abs(e.dy) < 1e-7 && e.op > 0.9999 && e.blur < 0.05;

/**
 * Cómo está un clip a `a` (0 fuera … 1 en su sitio) de su entrada; la salida es lo mismo al revés,
 * hacia el lado contrario.
 * → { s (escala), dx, dy (fracciones del ancho y del alto), op, blur (px a 1080 de ancho, ya escalado) }
 */
export function pasoEntrada(e, a, sale = false) {
  if (a >= 1) return QUIETO;
  const x = lim(a);
  const u = peso(e.curva, x);
  const f = e.fuerza;
  const lado = sale ? -1 : 1;
  switch (e.tipo) {
    case 'desenfocado': {
      const s = 1 + 0.8 * f * (1 - u);
      return { s, dx: 0, dy: 0, op: u, blur: 10 * f * (1 - u) * s };
    }
    case 'pop':
      return { s: Math.max(0.02, 1 - 0.6 * f * (1 - rebote(x))), dx: 0, dy: 0, op: lim(x * 3), blur: 0 };
    case 'sube':
      return { s: 1, dx: 0, dy: 0.08 * f * (1 - u) * lado, op: u, blur: 0 };
    case 'baja':
      return { s: 1, dx: 0, dy: -0.08 * f * (1 - u) * lado, op: u, blur: 0 };
    case 'desliza':
      return { s: 1, dx: -0.15 * f * (1 - u) * lado, dy: 0, op: u, blur: 0 };
    case 'encoge':
      // Entra: llega grande y se encoge hasta su sitio. Sale: se hace pequeño hasta desaparecer.
      return { s: sale ? Math.max(0.02, 1 - 0.5 * f * (1 - u)) : 1 + 0.8 * f * (1 - u), dx: 0, dy: 0, op: u, blur: 0 };
    default:
      return { s: 1, dx: 0, dy: 0, op: u, blur: 0 };
  }
}

/** Cuánto se ha quedado atrás a los `x` segundos de empezar (blur en px a 1080 de alto). */
export function pasoAtras(a, x) {
  if (x <= 0) return QUIETO;
  const d = SIGUE * (x < ARRANCA ? (x * x) / (2 * ARRANCA) : x - ARRANCA / 2);
  const s = 1 / (1 + a.encoge * d);
  return { s, dx: 0, dy: 0, op: 1, blur: Math.min(MAX_DESENFOQUE, a.desenfoque * d) * s };
}

/** Todo lo que lleva el clip en el segundo `local`, junto, con el desenfoque en px de un lienzo W×H. */
export function estadoMovimiento(c, local, W, H) {
  if (!tieneMovimiento(c)) return QUIETO;
  let r = QUIETO;
  const sumar = (p, k) => (r = { s: r.s * p.s, dx: r.dx + p.dx, dy: r.dy + p.dy, op: r.op * p.op, blur: Math.hypot(r.blur * p.s, p.blur * k) });
  const entra = cfgEntrada(c, 'entra');
  const sale = cfgEntrada(c, 'sale');
  const atras = cfgAtras(c);
  // (en el fotograma del clip: 1e-6 por los redondeos de los segundos)
  if (entra) sumar(pasoEntrada(entra, Math.max(0, local + 1e-6) / Math.min(entra.dur, c.dur)), W / 1080);
  if (sale) sumar(pasoEntrada(sale, Math.max(0, c.dur - local + 1e-6) / Math.min(sale.dur, c.dur), true), W / 1080);
  if (atras) sumar(pasoAtras(atras, local - localAtras(c, atras)), H / 1080);
  return estaQuieto(r) ? QUIETO : r;
}

// ── Edición ───────────────────────────────────────────────────────────
const conMovimiento = (c, m) => {
  const limpio = Object.fromEntries(Object.entries(m).filter(([, v]) => v));
  const { movimiento: _m, ...otro } = c;
  return Object.keys(limpio).length ? { ...otro, movimiento: limpio } : otro;
};
/** Pone o cambia la entrada o la salida (`cambios` parcial); null la quita. */
export function ponerEntrada(c, lado, cambios) {
  if (cambios === null) return conMovimiento(c, { ...c.movimiento, [lado]: undefined });
  return conMovimiento(c, { ...c.movimiento, [lado]: { ...ENTRADA_DEF, dur: durDefecto(cambios.tipo ?? c.movimiento?.[lado]?.tipo), ...(cambios.tipo && cambios.tipo !== c.movimiento?.[lado]?.tipo ? {} : c.movimiento?.[lado]), ...cambios } });
}
/** Pone o cambia «Se queda atrás»; null lo quita. */
export function ponerAtras(c, cambios) {
  if (cambios === null) return conMovimiento(c, { ...c.movimiento, atras: undefined });
  return conMovimiento(c, { ...c.movimiento, atras: { t: c.in ?? 0, ...ATRAS_DEF, ...c.movimiento?.atras, ...cambios } });
}
