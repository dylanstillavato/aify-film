// La curva entre dos keyframes, en un solo sitio: la usan la vista previa (valorEn, en modelo.mjs),
// la velocidad (su integral) y la exportación (expresionClave, en electron/exportar.mjs).
//
// `curva` va en el keyframe de llegada y dice cómo se llega a él desde el anterior:
//   sin poner o 'suave', 'lineal', 'frena' → las de siempre, con la misma cuenta de siempre;
//   'mantener'                             → el valor de antes hasta llegar, y salta;
//   [x1, y1, x2, y2]                       → Bézier con los dos tiradores, como cubic-bezier de CSS:
//                                            (x1, y1) sale del keyframe anterior y (x2, y2) entra en
//                                            este; x = parte del tiempo, y = parte del cambio.

import { limitarFx } from './pila.mjs';

const suave = (u) => u * u * (3 - 2 * u);
const MANTENER = 'mantener';
/** Un keyframe que «mantiene» salta como mucho esto antes de su sitio (s): el redondeo no lo retrasa un fotograma. */
export const MARGEN_SALTO = 1e-4;

/** Curvas que no son las tres de siempre (tiradores o mantener). */
export const esCurvaNueva = (curva) => curva === MANTENER || Array.isArray(curva);

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
/** Los cuatro números de unos tiradores, siempre con sentido (el tiempo no puede ir hacia atrás). */
export function sanearTiradores(c) {
  const [x1, y1, x2, y2] = [0, 1, 2, 3].map((i) => (Number.isFinite(Number(c?.[i])) ? Number(c[i]) : [1 / 3, 0, 2 / 3, 1][i]));
  return [lim(x1, 0, 1), lim(y1, -5, 6), lim(x2, 0, 1), lim(y2, -5, 6)];
}

const cubica = (a, b, s) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
/** Parámetro s de la Bézier en el que x(s) = u (crece siempre: x1 y x2 están entre 0 y 1). */
function parametro(x1, x2, u) {
  let [lo, hi, s] = [0, 1, u];
  for (let i = 0; i < 60; i++) {
    const f = cubica(x1, x2, s) - u;
    if (Math.abs(f) < 1e-13) break;
    if (f > 0) hi = s;
    else lo = s;
    const d = 3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2);
    let n = d > 1e-9 ? s - f / d : (lo + hi) / 2;
    if (!(n > lo && n < hi)) n = (lo + hi) / 2;
    if (Math.abs(n - s) < 1e-15) break;
    s = n;
  }
  return s;
}

/** Parte del cambio (0 → 1) que se lleva hecha en la parte `u` del tiempo. `margen` = MARGEN_SALTO en partes del tramo. */
export function pesoCurva(curva, u, margen = 0) {
  if (curva === 'lineal') return u;
  if (curva === 'frena') return 1 - (1 - u) ** 3;
  if (curva === MANTENER) return u >= 1 - margen ? 1 : 0;
  if (Array.isArray(curva)) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const [x1, y1, x2, y2] = sanearTiradores(curva);
    return cubica(y1, y2, parametro(x1, x2, u));
  }
  return suave(u);
}

/** ∫₀ᵘ de pesoCurva, para las curvas nuevas (la velocidad se integra para saber qué segundo del bruto toca). */
export function integralPeso(curva, u) {
  if (curva === MANTENER || u <= 0) return 0;
  const [x1, y1, x2, y2] = sanearTiradores(curva);
  const S = u >= 1 ? 1 : parametro(x1, x2, u);
  // y(s)·x'(s) es un polinomio de grado 5: Gauss de 3 puntos da la integral exacta.
  let r = 0;
  for (const [p, w] of [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]]) {
    const s = (S / 2) * (1 + p);
    r += w * cubica(y1, y2, s) * (3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2));
  }
  return (r * S) / 2;
}

/** La curva de una clave de velocidad: sin pasarse de los dos valores (la velocidad no puede bajar de 0). */
export function curvaVelocidad(curva) {
  if (curva === MANTENER) return MANTENER;
  if (!Array.isArray(curva)) return curva === 'lineal' ? 'lineal' : 'suave';
  const [x1, y1, x2, y2] = sanearTiradores(curva);
  return [x1, lim(y1, 0, 1), x2, lim(y2, 0, 1)];
}

/** Con tiradores el valor puede pasarse de los dos keyframes: aquí se queda en lo que tiene sentido. */
export function limitarValor(prop, v) {
  if (typeof v !== 'number') return v;
  if (prop.startsWith('fx.')) return limitarFx(prop, v);
  if (prop === 'escala') return Math.max(0.01, v);
  if (prop === 'opacidad') return lim(v, 0, 1);
  if (prop === 'volumen') return Math.max(0, v);
  return v;
}

// ── Tiradores de cada keyframe ────────────────────────────────────────
const TIRADORES = { suave: [1 / 3, 0, 2 / 3, 1], lineal: [1 / 3, 1 / 3, 2 / 3, 2 / 3], frena: [1 / 3, 1, 2 / 3, 1] };

/** Los tiradores que dibujan una curva (las tres de siempre son Bézier exactas); null si mantiene. */
export function tiradoresDe(curva) {
  if (curva === MANTENER) return null;
  return Array.isArray(curva) ? sanearTiradores(curva) : TIRADORES[curva] || TIRADORES.suave;
}
/** Con los tiradores de «suave» o «lineal» se guarda su nombre, como siempre. */
export function curvaDe(tiradores) {
  const t = sanearTiradores(tiradores).map((x) => Math.round(x * 1e5) / 1e5);
  for (const k of ['suave', 'lineal']) if (TIRADORES[k].every((x, i) => Math.abs(x - t[i]) < 2e-5)) return k;
  return t;
}
/** Une la salida de un keyframe (`[x, y]`, 'mantener' o null = no lo dice) con la entrada del siguiente. */
export function unirLados(sale, entra) {
  if (sale === MANTENER) return MANTENER;
  const recto = (l, i) => !!l && Math.abs(l[0] - TIRADORES.lineal[i]) < 1e-4 && Math.abs(l[1] - TIRADORES.lineal[i + 1]) < 1e-4;
  const s = sale || TIRADORES[recto(entra, 2) ? 'lineal' : 'suave'].slice(0, 2);
  const e = entra || TIRADORES[recto(s, 0) ? 'lineal' : 'suave'].slice(2);
  return curvaDe([...s, ...e]);
}

/** Lo que hace cada atajo con la salida y la entrada del keyframe (sin poner = no la toca). */
const ATAJOS = {
  lineal: { sale: TIRADORES.lineal.slice(0, 2), entra: TIRADORES.lineal.slice(2) },
  mantener: { sale: MANTENER },
  suave: { sale: TIRADORES.suave.slice(0, 2), entra: TIRADORES.suave.slice(2) },
  suaveEntrar: { entra: TIRADORES.suave.slice(2) },
  suaveSalir: { sale: TIRADORES.suave.slice(0, 2) },
};
export const CURVAS_ATAJO = Object.keys(ATAJOS);

/** Los keyframes con la entrada y/o la salida del `i` cambiadas: `{ entra?, sale? }` ([x, y] o 'mantener'). */
export function ponerLados(ks, i, { entra, sale }) {
  const out = [...ks];
  // La entrada de un tramo que mantiene no se ve: manda el keyframe del que sale.
  if (entra && i > 0 && out[i].curva !== MANTENER) out[i] = { ...out[i], curva: unirLados(tiradoresDe(out[i].curva).slice(0, 2), entra) };
  if (sale && i < out.length - 1) out[i + 1] = { ...out[i + 1], curva: unirLados(sale, tiradoresDe(out[i + 1].curva)?.slice(2) ?? null) };
  return out;
}
export const ponerAtajo = (ks, i, atajo) => (ATAJOS[atajo] ? ponerLados(ks, i, ATAJOS[atajo]) : ks);

/**
 * Keyframes que han cambiado de vecinos (movidos, copiados, pegados o con otros borrados), con su
 * curva puesta al día: cada uno se lleva sus tiradores. `lista` (ordenada) = [{ t, v, de: { ks, i } }],
 * con el keyframe del que sale cada uno. Entre dos que ya iban seguidos, o si solo hay curvas de las
 * de siempre, la curva se queda como estaba.
 */
export function recomponer(lista) {
  return lista.map((b, j) => {
    const o = b.de.ks[b.de.i];
    const a = lista[j - 1];
    let curva = o.curva;
    if (a && !(a.de.ks === b.de.ks && b.de.i === a.de.i + 1)) {
      const sig = a.de.ks[a.de.i + 1];
      if (esCurvaNueva(o.curva) || esCurvaNueva(sig?.curva)) curva = unirLados(sig ? (sig.curva === MANTENER ? MANTENER : tiradoresDe(sig.curva).slice(0, 2)) : null, tiradoresDe(o.curva)?.slice(2) ?? null);
    }
    if (o.t === b.t && o.v === b.v && o.curva === curva) return o;
    const { curva: _c, ...resto } = o;
    return { ...resto, t: b.t, v: b.v, ...(curva === undefined ? {} : { curva }) };
  });
}
/** Los que quedan de `antes` al quitar algunos. */
export const alQuitar = (antes, quedan) => recomponer(quedan.map((k) => ({ t: k.t, v: k.v, de: { ks: antes, i: antes.indexOf(k) } })));

/** La Bézier partida en la parte `u` del tiempo: las curvas de los dos trozos (juntas dibujan la misma). */
function partirBezier(curva, u) {
  const [x1, y1, x2, y2] = sanearTiradores(curva);
  const s = parametro(x1, x2, u);
  const m = (a, b) => a + (b - a) * s;
  const eje = (a, b) => {
    const [p, q, r] = [m(0, a), m(a, b), m(b, 1)];
    const [v, w] = [m(p, q), m(q, r)];
    return { izq: [p, v], der: [w, r], z: m(v, w) };
  };
  const [X, Y] = [eje(x1, x2), eje(y1, y2)];
  if (Math.min(Math.abs(Y.z), Math.abs(1 - Y.z)) < 1e-3) return null;
  return [
    curvaDe([X.izq[0] / X.z, Y.izq[0] / Y.z, X.izq[1] / X.z, Y.izq[1] / Y.z]),
    curvaDe([(X.der[0] - X.z) / (1 - X.z), (Y.der[0] - Y.z) / (1 - Y.z), (X.der[1] - X.z) / (1 - X.z), (Y.der[1] - Y.z) / (1 - Y.z)]),
  ];
}

/**
 * Mete un keyframe nuevo entre los que hay sin estropear la curva por la que pasa: si el tramo
 * mantiene, sigue manteniendo; si lleva tiradores, se reparten entre los dos trozos (menos en la
 * velocidad, que no se interpola en el tiempo del bruto: `partirCurva` = false).
 */
export function insertarClave(ks, nueva, partirCurva = true) {
  const orden = [...ks].sort((a, b) => a.t - b.t);
  const i = orden.findIndex((k) => k.t > nueva.t);
  const [a, b] = [orden[i - 1], orden[i]];
  if (a && b && esCurvaNueva(b.curva)) {
    if (b.curva === MANTENER) nueva = { ...nueva, curva: MANTENER };
    else {
      const r = partirCurva ? partirBezier(b.curva, (nueva.t - a.t) / Math.max(1e-6, b.t - a.t)) : null;
      if (r) {
        nueva = { ...nueva, curva: r[0] };
        orden[i] = { ...b, curva: r[1] };
      }
    }
  }
  return [...orden, nueva].sort((x, y) => x.t - y.t);
}
