// Keyframes de los elementos de un diseño (shared/lamina.mjs): qué se puede animar en cada tipo de nodo, qué vale
// cada propiedad en un instante y cómo se ponen y se quitan. Las curvas son las del resto de la app
// (shared/curvas.mjs). Lo que mueve cajas y matrices va en shared/pose-lamina.mjs.
//
// `nodo.claves` = { propiedad: [{ t, v, curva }] }. La `t` se guarda como en los keyframes de los clips: en
// segundos del contenido, y el clip empieza en su `in` (el segundo `s` del clip es la `t` = in + s). Recortar por la
// izquierda, cortar con la cuchilla o quitar un trozo ya mueven el `in`, así que los keyframes se quedan donde
// estaban en el montaje sin tocar el dibujo, y al volver a alargar el clip siguen todos ahí.
//
// Lo que mueve un nodo es un desplazamiento SOBRE el diseño (`mx`, `my`, `escala`…, `giro`; `opacidad` multiplica):
// cambiar el diseño no rompe la animación y los hijos de un auto layout también se pueden animar. Lo demás (radio,
// grosor, colores, tamaño, recorrido del trazado) es el valor que se ve.
import { alQuitar, insertarClave, MARGEN_SALTO, pesoCurva, sanearTiradores } from './curvas.mjs';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const r6 = (x) => Math.round(x * 1e6) / 1e6 + 0;

/** Todas, en el orden de la lista. `k` = lo que vale 1 en el campo (100 = en %). */
export const PROPS_NODO = {
  mx: { nombre: 'Posición X', base: 0, min: -1e5, max: 1e5, dec: 2 },
  my: { nombre: 'Posición Y', base: 0, min: -1e5, max: 1e5, dec: 2 },
  escala: { nombre: 'Escala', base: 1, min: 0, max: 100, k: 100, dec: 1, sufijo: '%' },
  escalaX: { nombre: 'Escala X', base: 1, min: 0, max: 100, k: 100, dec: 1, sufijo: '%' },
  escalaY: { nombre: 'Escala Y', base: 1, min: 0, max: 100, k: 100, dec: 1, sufijo: '%' },
  giro: { nombre: 'Giro', base: 0, min: -36000, max: 36000, dec: 1, sufijo: '°' },
  opacidad: { nombre: 'Opacidad', base: 1, min: 0, max: 1, k: 100, dec: 0, sufijo: '%' },
  ancho: { nombre: 'Ancho', min: 0, max: 1e5, dec: 1 },
  alto: { nombre: 'Alto', min: 0, max: 1e5, dec: 1 },
  radio: { nombre: 'Radio', min: 0, max: 1e5, dec: 1 },
  relleno: { nombre: 'Color del relleno', color: true },
  borde: { nombre: 'Color del borde', color: true },
  grosor: { nombre: 'Grosor del borde', min: 0, max: 2000, dec: 1 },
  u0: { nombre: 'Trazado: desde', base: 0, min: 0, max: 1, k: 100, dec: 0, sufijo: '%' },
  u1: { nombre: 'Trazado: hasta', base: 1, min: 0, max: 1, k: 100, dec: 0, sufijo: '%' },
};
export const ORDEN_PROPS = Object.keys(PROPS_NODO);
const MUEVEN = ['mx', 'my', 'escala', 'escalaX', 'escalaY', 'giro', 'opacidad'];
const FIGURAS = ['rect', 'elipse', 'poligono', 'estrella', 'linea', 'trazado'];

/** Propiedades que admite un tipo de nodo (estén o no en uso). `colocado` = lo pone un auto layout: su tamaño no se anima. */
export function propsDeNodo(n, colocado = false) {
  const t = n.tipo;
  const figura = FIGURAS.includes(t);
  const si = { ancho: (figura || t === 'imagen') && !colocado, alto: ((figura && t !== 'linea') || t === 'imagen') && !colocado, radio: ['rect', 'imagen', 'marco', 'poligono', 'estrella'].includes(t), relleno: t !== 'grupo', borde: t !== 'grupo', grosor: t !== 'grupo', u0: figura, u1: figura };
  return ORDEN_PROPS.filter((p) => MUEVEN.includes(p) || si[p]);
}
/** El primer relleno (o borde) de un color liso: el que se puede animar. -1 si no hay. */
export const indiceSolido = (ps) => (ps || []).findIndex((p) => p.tipo === 'solido');
/** ¿Se puede poner ahora un keyframe de esa propiedad en ese nodo? */
export function puedeAnimar(n, prop, colocado = false) {
  if (!propsDeNodo(n, colocado).includes(prop)) return false;
  if (prop === 'relleno') return indiceSolido(n.rellenos) >= 0;
  if (prop === 'borde') return indiceSolido(n.bordes) >= 0;
  if (prop === 'grosor' || prop === 'u0' || prop === 'u1') return !!n.bordes?.length;
  return true;
}
export const clavesDe = (n, prop) => n?.claves?.[prop] ?? [];
export const tieneClave = (n, prop) => clavesDe(n, prop).length > 0;
/** Las propiedades de un nodo con keyframes, en su orden. */
export const propsConClavesNodo = (n) => (n?.claves ? ORDEN_PROPS.filter((p) => n.claves[p]?.length) : []);

// ── Qué vale en un instante ───────────────────────────────────────────
const hex2 = (x) => Math.round(lim(x, 0, 255)).toString(16).padStart(2, '0');
/** Entre dos valores: números, los cuatro radios o un color `#RRGGBB`. */
export function mezclarValor(a, b, w) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * w;
  if (typeof a === 'string' && typeof b === 'string') {
    if (w === 0 || w === 1) return w ? b : a; // (tal cual se escribió)
    return `#${[1, 3, 5].map((i) => { const [x, y] = [parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)]; return hex2(x + (y - x) * w); }).join('')}`.toUpperCase();
  }
  const lista = (v) => (Array.isArray(v) ? v : [v, v, v, v]);
  return lista(a).map((x, i) => x + (lista(b)[i] - x) * w);
}
/** Dentro de lo que tiene sentido (una curva con tiradores puede pasarse de los dos keyframes). */
export function limitarNodo(prop, v) {
  const { min, max, color } = PROPS_NODO[prop];
  if (color) return v;
  return Array.isArray(v) ? v.map((x) => lim(x, min, max)) : lim(v, min, max);
}
/** Valor de una lista de keyframes en el segundo `t` (undefined si no hay ninguno). */
export function valorClaves(ks, prop, t) {
  if (!ks?.length) return undefined;
  if (t <= ks[0].t) return ks[0].v;
  for (let i = 1; i < ks.length; i++) {
    const [a, b] = [ks[i - 1], ks[i]];
    if (t > b.t) continue;
    const D = Math.max(1e-6, b.t - a.t);
    return limitarNodo(prop, mezclarValor(a.v, b.v, pesoCurva(b.curva, (t - a.t) / D, MARGEN_SALTO / D)));
  }
  return ks[ks.length - 1].v;
}
const QUIETO = Object.freeze({ mx: 0, my: 0, sx: 1, sy: 1, giro: 0, op: 1, u0: 0, u1: 1 });
/** Lo que mueve a un nodo en el segundo `t`: desplazamiento, escala, giro, opacidad y recorrido del trazado. */
export function movimientoNodo(n, t) {
  const c = n.claves;
  if (!c) return QUIETO;
  const v = (p) => valorClaves(c[p], p, t) ?? PROPS_NODO[p].base;
  const e = v('escala');
  return { mx: v('mx'), my: v('my'), sx: e * v('escalaX'), sy: e * v('escalaY'), giro: v('giro'), op: v('opacidad'), u0: v('u0'), u1: v('u1') };
}
const ABSOLUTAS = ['ancho', 'alto', 'radio', 'grosor', 'relleno', 'borde'];
const conColor = (ps, color) => {
  const i = indiceSolido(ps);
  return i < 0 || ps[i].color === color ? ps : ps.map((p, j) => (j === i ? { ...p, color } : p));
};
/** El nodo con sus valores absolutos (tamaño, radio, grosor y colores) del segundo `t`; el mismo si no anima ninguno. */
export function conAbsolutos(n, t) {
  const c = n.claves;
  if (!c || !ABSOLUTAS.some((p) => c[p]?.length)) return n;
  const q = { ...n };
  for (const p of ['ancho', 'alto', 'radio', 'grosor']) if (c[p]?.length) q[p] = valorClaves(c[p], p, t);
  if (c.relleno?.length && q.rellenos) q.rellenos = conColor(q.rellenos, valorClaves(c.relleno, 'relleno', t));
  if (c.borde?.length && q.bordes) q.bordes = conColor(q.bordes, valorClaves(c.borde, 'borde', t));
  return q;
}
/** El valor de una propiedad en el segundo `t`, tenga o no keyframes. */
export function valorNodo(n, prop, t) {
  const v = valorClaves(n.claves?.[prop], prop, t);
  if (v !== undefined) return v;
  if (prop === 'relleno') return n.rellenos?.[indiceSolido(n.rellenos)]?.color ?? '#FFFFFF';
  if (prop === 'borde') return n.bordes?.[indiceSolido(n.bordes)]?.color ?? '#FFFFFF';
  if (prop === 'grosor') return n.grosor ?? 1;
  if (prop === 'radio') return n.radio ?? 0;
  if (prop === 'ancho' || prop === 'alto') return n[prop];
  return PROPS_NODO[prop].base;
}

/**
 * Los ratos [a, b] en los que un nodo cambia por sus keyframes (en `t`): fuera de ellos, un fotograma es igual al
 * anterior. Entre dos iguales no hay cambio, y «mantener» solo cambia al llegar.
 */
export function ratosDeClaves(n) {
  const out = [];
  for (const p of propsConClavesNodo(n)) {
    const ks = n.claves[p];
    for (let i = 1; i < ks.length; i++) {
      const [a, b] = [ks[i - 1], ks[i]];
      if (JSON.stringify(a.v) === JSON.stringify(b.v)) continue;
      out.push([b.curva === 'mantener' ? Math.max(a.t, b.t - 2 * MARGEN_SALTO) : a.t, b.t]);
    }
  }
  return out;
}

// ── Poner y quitar ────────────────────────────────────────────────────
/** El nodo con la lista de una propiedad cambiada (vacía = fuera). */
export function conLista(n, prop, ks) {
  if (ks === n.claves?.[prop]) return n;
  const { [prop]: _p, ...resto } = n.claves ?? {};
  const claves = ks?.length ? { ...resto, [prop]: ks } : resto;
  if (Object.keys(claves).length) return { ...n, claves };
  const { claves: _c, ...q } = n;
  return q;
}
/** El keyframe que hay en `t` (a menos de `tol`), o -1. */
export function claveCerca(ks, t, tol = 1e-4) {
  let mejor = -1;
  ks.forEach((k, i) => {
    if (Math.abs(k.t - t) <= tol && (mejor < 0 || Math.abs(k.t - t) < Math.abs(ks[mejor].t - t))) mejor = i;
  });
  return mejor;
}
/** Pone un keyframe (o cambia el que hay ahí). Metido en mitad de una curva, la curva sigue pasando por donde pasaba. */
export function ponerClaveNodo(n, prop, t, v, tol = 1e-4) {
  v = PROPS_NODO[prop].color ? v : limitarNodo(prop, Array.isArray(v) ? v.map((x) => r6(x)) : r6(v));
  const ks = clavesDe(n, prop);
  const i = claveCerca(ks, t, tol);
  if (i >= 0) return JSON.stringify(ks[i].v) === JSON.stringify(v) ? n : conLista(n, prop, ks.map((k, j) => (j === i ? { ...k, v } : k)));
  return conLista(n, prop, insertarClave(ks, { t: r6(t), v }));
}
/**
 * Quita keyframes de una propiedad (los de los índices `is`). Si se va el último, lo que se veía en `t` se queda en
 * el diseño, como en los clips; la escala y el recorrido del trazado, que solo existen como animación, vuelven a su sitio.
 */
export function quitarClavesNodo(n, prop, is, t, colocado = false) {
  const ks = clavesDe(n, prop);
  const quedan = ks.filter((_, i) => !is.includes(i));
  if (quedan.length === ks.length) return n;
  if (quedan.length) return conLista(n, prop, alQuitar(ks, quedan));
  const v = valorClaves(ks, prop, t);
  let q = conLista(n, prop, []);
  if (prop === 'mx' && !colocado) q = { ...q, x: r6(q.x + v) };
  else if (prop === 'my' && !colocado) q = { ...q, y: r6(q.y + v) };
  else if (prop === 'giro') q = { ...q, giro: r6(((((q.giro ?? 0) + v + 180) % 360) + 360) % 360 - 180) };
  else if (prop === 'opacidad') q = { ...q, opacidad: r6((q.opacidad ?? 1) * v) };
  else if (prop === 'relleno') q = { ...q, rellenos: conColor(q.rellenos, v) };
  else if (prop === 'borde') q = { ...q, bordes: conColor(q.bordes, v) };
  else if (prop === 'radio' || prop === 'grosor') q = { ...q, [prop]: v };
  if (q.giro === 0) delete q.giro;
  if (q.radio === 0) delete q.radio;
  if (q.opacidad === 1) delete q.opacidad;
  return q;
}

/** Los keyframes de un nodo y de todo lo suyo pasados por `fn(t)`. */
export function conTiempos(n, fn) {
  const q = { ...n };
  if (n.claves) q.claves = Object.fromEntries(Object.entries(n.claves).map(([p, ks]) => [p, Array.isArray(ks) ? ks.map((k) => ({ ...k, t: r6(fn(k.t)) })) : ks]));
  if (n.hijos) q.hijos = n.hijos.map((c) => conTiempos(c, fn));
  return q;
}
/** Corre todos los keyframes `d` s (al copiar un elemento de un clip a otro que empieza en otro `in`). */
export const correrClaves = (n, d) => (Math.abs(d) < 1e-9 ? n : conTiempos(n, (t) => t + d));
/** Lo mismo con el dibujo de un clip; el mismo clip si no es un diseño con keyframes. */
export function clipConTiempos(c, fn) {
  const l = c?.grafico?.lamina;
  if (!Array.isArray(l?.nodos) || !l.nodos.some(conClavesDentro)) return c;
  return { ...c, grafico: { ...c.grafico, lamina: { ...l, nodos: l.nodos.map((n) => conTiempos(n, fn)) } } };
}
const dentro = new WeakMap();
/** ¿Lleva keyframes él o algo de lo suyo? */
export function conClavesDentro(n) {
  if (!n || typeof n !== 'object') return false;
  if (!n.claves && !n.hijos) return false;
  let r = dentro.get(n);
  if (r === undefined) dentro.set(n, (r = propsConClavesNodo(n).length > 0 || (Array.isArray(n.hijos) && n.hijos.some(conClavesDentro))));
  return r;
}

/** Los valores de unas propiedades × lo que diga `fn(prop)` (al escalar un elemento o el grupo que lo lleva). */
export function escalarClaves(n, fn) {
  if (!n.claves) return n;
  let q = n;
  for (const p of propsConClavesNodo(n)) {
    const k = fn(p);
    if (k === 1 || k === undefined) continue;
    q = conLista(q, p, q.claves[p].map((x) => ({ ...x, v: Array.isArray(x.v) ? x.v.map((y) => y * k) : x.v * k })));
  }
  return q;
}
/** `mx` y `my` pasados por una matriz (al cambiar a un padre girado o volteado): se juntan los instantes de los dos. */
export function girarSitio(n, m) {
  const [X, Y] = [clavesDe(n, 'mx'), clavesDe(n, 'my')];
  if ((!X.length && !Y.length) || (Math.abs(m[0] - 1) + Math.abs(m[3] - 1) + Math.abs(m[1]) + Math.abs(m[2]) < 1e-9)) return n;
  const ts = [...X, ...Y.filter((k) => claveCerca(X, k.t) < 0)].sort((a, b) => a.t - b.t);
  const en = ts.map((k) => ({ ...k, a: valorNodo(n, 'mx', k.t), b: valorNodo(n, 'my', k.t) }));
  const lista = (fx, fy) => en.map(({ a, b, ...k }) => ({ ...k, v: r6(fx * a + fy * b) }));
  return conLista(conLista(n, 'mx', lista(m[0], m[2])), 'my', lista(m[1], m[3]));
}

// ── Limpiar lo que llega de fuera ─────────────────────────────────────
export const MAX_CLAVES_LISTA = 2000;
/** `nodo.claves` con solo lo que se conoce, en orden y dentro de sus límites. `cupo.n` = las que quedan en el documento. */
export function clavesSanas(claves, tipo, cupo, color) {
  if (!claves || typeof claves !== 'object') return undefined;
  const out = {};
  for (const p of propsDeNodo({ tipo })) {
    const ks = Object.hasOwn(claves, p) ? claves[p] : null;
    if (!Array.isArray(ks)) continue;
    const def = PROPS_NODO[p];
    const numero = (v) => typeof v === 'number' && Number.isFinite(v);
    const lista = [];
    for (const k of ks.slice(0, MAX_CLAVES_LISTA)) {
      if (!k || typeof k !== 'object' || !numero(k.t) || cupo.n <= 0) continue;
      let v = null;
      if (def.color) v = typeof k.v === 'string' ? color(k.v) : null;
      else if (numero(k.v)) v = lim(k.v, def.min, def.max);
      else if (p === 'radio' && Array.isArray(k.v) && k.v.length === 4 && k.v.every(numero)) v = k.v.map((x) => lim(x, def.min, def.max));
      if (v === null) continue;
      const curva = Array.isArray(k.curva) ? sanearTiradores(k.curva) : ['suave', 'lineal', 'frena', 'mantener'].includes(k.curva) ? k.curva : undefined;
      lista.push({ t: lim(k.t, -1e5, 1e5), v, ...(curva ? { curva } : {}) });
      cupo.n--;
    }
    lista.sort((a, b) => a.t - b.t);
    // Dos en el mismo sitio no pueden ser: vale el último.
    const unicas = lista.filter((k, i) => !(lista[i + 1] && lista[i + 1].t - k.t < 1e-6));
    if (unicas.length) out[p] = unicas;
  }
  return Object.keys(out).length ? out : undefined;
}
