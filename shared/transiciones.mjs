// Fundidos de vídeo: en el corte entre dos clips pegados de la misma pista («encadenado»: A se
// disuelve en B; «negro»: A se va a negro y B sale de negro) o en un borde sin vecino (entra desde
// negro / sale a negro). Se guardan en el clip: `transicion.entra` = el corte con el clip de antes
// (o el principio si no hay), `transicion.sale` = el final cuando no hay clip pegado detrás.
//
// La vista previa y la exportación parten de las mismas piezas (piezasPista), en fotogramas
// enteros del montaje:
// - un clip normal, con `_entraNegro` / `_saleNegro` (fotogramas que se funden con negro);
// - un encadenado `{ fundido: { a, b } }` que dura 2h fotogramas centrado en el corte: `a` es A
//   siguiendo h fotogramas más allá de su final (tiradores del bruto) y `b` es B empezando h antes.
//   Si el bruto no da para tanto, se congela el primer fotograma de B (`_congela`, fotogramas) o el
//   último de A. La duración del montaje no cambia.
// Mezcla del fotograma i (0 … N−1) del encadenado: B pesa i/N (como xfade=fade de ffmpeg).
// Negro de entrada en el fotograma i: 1 − i/n; de salida (i desde el principio del fundido): i/n
// (como fade=in / fade=out de ffmpeg).
import { sinBorde } from './bordes.mjs';
import { esRampa, fin, fuenteEn, localDeFuente } from './modelo.mjs';

export const FUNDIDO_MIN = 0.2;
export const FUNDIDO_MAX = 2;
export const FUNDIDO_DEF = 0.5;
/** Fundido de la voz enlazada en el corte (s por lado). */
export const FUNDIDO_VOZ = 0.08;

export const durFundido = (t) => Math.min(FUNDIDO_MAX, Math.max(FUNDIDO_MIN, Number(t?.dur) || FUNDIDO_DEF));

const fr = (x, fps) => Math.round(x * fps + 1e-6);

/** Clip de la misma lista (ordenada, una pista) que acaba justo donde empieza c. */
export function clipAntes(clips, c, fps) {
  const f = fr(c.start, fps);
  return clips.find((o) => o !== c && o.id !== c.id && fr(fin(o), fps) === f) || null;
}
/** Clip de la misma lista que empieza justo donde acaba c. */
export function clipDespues(clips, c, fps) {
  const f = fr(fin(c), fps);
  return clips.find((o) => o !== c && o.id !== c.id && fr(o.start, fps) === f) || null;
}

/**
 * Piezas de una pista de vídeo con los fundidos resueltos (ver arriba). `clips`: los clips de la
 * pista; `medios`: los del proyecto (las imágenes no tienen tiradores: su encadenado va a negro).
 */
export function piezasPista(clips, medios, fps) {
  const orden = [...clips].sort((a, b) => a.start - b.start);
  if (!orden.some((c) => c.transicion)) return orden;
  const copia = new Map(orden.map((c) => [c.id, { ...c }]));
  const encadenados = [];
  const sinTiradores = (c) => esRampa(c) || medios?.[c.medio]?.tipo === 'imagen';
  for (const c0 of orden) {
    const t = c0.transicion;
    if (!t) continue;
    const c = copia.get(c0.id);
    const largo = fr(fin(c0), fps) - fr(c0.start, fps);
    if (t.entra) {
      const n = fr(durFundido(t.entra), fps);
      const antes = clipAntes(orden, c0, fps);
      // Sin clip pegado delante: «negro» sale de negro; un encadenado que se ha quedado sin vecino
      // (has movido el clip) no hace nada.
      if (!antes) {
        if (t.entra.tipo === 'negro') c._entraNegro = Math.min(n, largo);
      }
      else if (t.entra.tipo === 'negro' || sinTiradores(antes) || sinTiradores(c0)) {
        const a = copia.get(antes.id);
        const la = fr(fin(antes), fps) - fr(antes.start, fps);
        a._saleNegro = Math.min(Math.round(n / 2), la);
        c._entraNegro = Math.min(n - Math.round(n / 2), largo);
      } else {
        encadenados.push([antes.id, c0.id, n]);
        // El encadenado ya hace de salida de A y de entrada de B: las suyas, ahí, no se suman.
        copia.set(antes.id, sinBorde(copia.get(antes.id), 'sale'));
        copia.set(c0.id, sinBorde(c, 'entra'));
      }
    }
    if (t.sale && !clipDespues(orden, c0, fps)) copia.get(c0.id)._saleNegro = Math.min(fr(durFundido(t.sale), fps), largo);
  }
  const extra = [];
  for (const [ia, ib, n] of encadenados) {
    const A = copia.get(ia);
    const B = copia.get(ib);
    const la = fr(fin(A), fps) - fr(A.start, fps);
    const lb = fr(fin(B), fps) - fr(B.start, fps);
    const h = Math.min(Math.round(n / 2), la - 1, lb - 1);
    if (h < 1) continue;
    const tc = fr(B.start, fps);
    const ini = (tc - h) / fps;
    const sinFundidos = ({ _entraNegro, _saleNegro, transicion, ...x }) => x;
    const a = { ...sinBorde(sinFundidos(A), 'entra'), start: ini, dur: (2 * h) / fps, in: fuenteEn(A, ini - A.start) };
    // B empieza h fotogramas antes en su bruto (con velocidad, lo que recorre la curva ahí).
    const inB = fuenteEn(B, -h / fps);
    const b = { ...sinBorde(sinFundidos(B), 'sale'), start: ini, dur: (2 * h) / fps, in: inB };
    if (inB < 0) {
      b._congela = Math.round((h / fps + localDeFuente(B, 0)) * fps);
      b.in = 0;
    }
    extra.push({ id: `fundido-${B.id}`, pista: B.pista, medio: B.medio, start: ini, dur: (2 * h) / fps, in: 0, fundido: { a, b } });
    // A acaba h antes del corte; B empieza h después (mismo tramo del bruto que tenía ahí).
    const finA = ini;
    A.dur = finA - A.start;
    if (A._saleNegro) A._saleNegro = Math.min(A._saleNegro, la - h);
    B.in = fuenteEn(B, h / fps);
    B.start = (tc + h) / fps;
    B.dur = (fr(fin(orden.find((c) => c.id === ib)), fps) - tc - h) / fps;
    B._entraNegro = 0;
  }
  return [...copia.values(), ...extra].filter((c) => c.dur > 0.5 / fps).sort((a, b) => a.start - b.start);
}

/** Segundo del bruto de una pieza (con el primer fotograma congelado si no había tirador). */
export function fuentePieza(c, local, fps) {
  const k = c._congela ? Math.max(0, local - c._congela / fps) : local;
  return fuenteEn(c, k);
}

/** Cuánto negro tiene encima la pieza en el segundo `local` (0 … 1). */
export function negroEn(c, local, fps) {
  const largo = Math.round(c.dur * fps);
  const i = Math.floor(local * fps + 1e-4);
  let v = 0;
  if (c._entraNegro && i < c._entraNegro) v = Math.max(v, 1 - i / c._entraNegro);
  if (c._saleNegro) {
    const j = i - (largo - c._saleNegro);
    if (j >= 0) v = Math.max(v, Math.min(1, j / c._saleNegro));
  }
  return v;
}

/** Peso de B en el encadenado en el segundo `local` de la pieza. */
export function mezclaEn(x, local, fps) {
  const N = Math.max(1, Math.round(x.dur * fps));
  return Math.min(1, Math.max(0, Math.floor(local * fps + 1e-4) / N));
}

/** Pieza de la lista en el segundo t (o null). */
export function piezaEn(piezas, t) {
  return piezas.find((c) => t >= c.start - 1e-4 && t < fin(c) - 1e-4) || null;
}
