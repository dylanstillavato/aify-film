// Montar como en Premiere: mover el corte entre dos clips («rolling»), recortar un borde cerrando o
// abriendo el hueco («ripple»), deslizar un clip entre sus vecinos («slide»), llevar un tramo de un
// bruto al montaje (insertar o sobrescribir), recortar hasta el cabezal y los marcadores.
//
// Todo son funciones puras: reciben el proyecto y devuelven uno nuevo (el mismo objeto si no hay nada
// que hacer), con lo que se ha movido de verdad (`d`) y si se ha llegado a un `tope`. Un tope es el
// final del bruto, dejar un clip sin fotogramas o aplastar algo que va detrás; nunca se borra ni se
// pisa un clip para pasar de ahí.
//
// El sonido o el vídeo enlazado va siempre con su clip; las pistas con candado no se tocan.
import { clipConTiempos } from './claves-lamina.mjs';
import { aFotograma, enlazados, fin, fuenteEn, localDeFuente, normalizarVelocidad, nuevoId, partir, repararEnlaces, sobrescribir, textosSiguen } from './modelo.mjs';
import { nombrePista, papelTexto } from './pistas.mjs';
import { duenoEn, moverFuente } from './reemplazar.mjs';
import { clipAntes, clipDespues } from './transiciones.mjs';

const EPS = 1e-6;
const us = (x) => Math.round(x * 1e6) / 1e6 + 0; // (sin -0)
/** Al fotograma si ya caía en uno (quita el ruido de sumar y restar); si no, se queda donde estaba. */
const cuadro = (t, fps) => (Math.abs(aFotograma(t, fps) - t) < 1e-5 ? aFotograma(t, fps) : us(t));

const pistaDe = (p, c) => p.pistas.find((t) => t.id === c.pista);
const editable = (p, c) => !!pistaDe(p, c) && !pistaDe(p, c).bloqueada;
const esTexto = (p, c) => pistaDe(p, c)?.tipo === 'texto';
const esSubtitulo = (p, c) => esTexto(p, c) && !c.grafico && papelTexto(p, c) === 'subtitulo';
const clipsDe = (p, pistas) => p.clips.filter((c) => pistas.some((t) => t.id === c.pista));
const enSuPista = (p, c) => p.clips.filter((x) => x.pista === c.pista);
/** Fotos, textos y congelados se estiran sin límite: no tienen bruto que se acabe. */
const sinFinal = (p, c) => !p.medios[c.medio] || p.medios[c.medio].tipo === 'imagen' || !!c.congelado;

/** El clip y su sonido o vídeo enlazado, sin lo que esté en pistas con candado. */
function grupoDe(p, id, conEnlazados) {
  const ids = conEnlazados ? enlazados(p.clips, new Set([id])) : new Set([id]);
  return p.clips.filter((c) => ids.has(c.id) && editable(p, c) && !esTexto(p, c));
}

/** Los que van a la vez que alguno de `ids` (como `enlazados`, pero sin mirar todos con todos: se llama a cada paso del ratón). */
function conEnlazados(clips, ids) {
  const porEnlace = new Map();
  for (const c of clips) if (c.enlace) (porEnlace.get(c.enlace) || porEnlace.set(c.enlace, []).get(c.enlace)).push(c);
  return clips.filter((c) => !ids.has(c.id) && c.enlace && porEnlace.get(c.enlace).some((o) => ids.has(o.id) && o.pista !== c.pista && c.start < fin(o) - 1e-3 && o.start < fin(c) - 1e-3));
}

// ── Bordes ───────────────────────────────────────────────────────────

/** Cuánto puede moverse un borde del clip, en segundos del montaje: [hacia la izquierda, hacia la derecha]. */
export function margenBorde(p, c0, lado) {
  const c = normalizarVelocidad(c0);
  const uno = 1 / p.fps;
  if (lado === 'izq') return [sinFinal(p, c) ? -Infinity : Math.min(0, localDeFuente(c, 0)), c.dur - uno];
  return [uno - c.dur, sinFinal(p, c) ? Infinity : Math.max(0, localDeFuente(c, p.medios[c.medio].duracion) - c.dur)];
}

/**
 * El clip con un borde movido `d` segundos. Los keyframes y la curva de velocidad van pegados al
 * bruto, así que lo que se sigue viendo no cambia. `quieto`: el principio se queda donde estaba y es
 * el contenido el que se adelanta (recortar por la izquierda con ripple).
 */
function moverBorde(p, c0, lado, d, quieto = false) {
  const c = normalizarVelocidad(c0);
  if (lado === 'der') return { ...c, dur: cuadro(c.dur + d, p.fps) };
  const n = { ...c, start: quieto ? c.start : cuadro(c.start + d, p.fps), in: fuenteEn(c, d), dur: cuadro(c.dur - d, p.fps) };
  if (n.in >= 0) return n;
  // Una foto alargada por delante: el `in` no baja de 0 y sus keyframes se quedan en su sitio.
  return sinFinal(p, c) ? { ...moverFuente(n, -n.in), in: 0 } : { ...n, in: 0 };
}

/** `d` llevado a un fotograma del montaje (para el borde que está en `T`) y dentro de [lo, hi]. */
function aTope(d, lo, hi, T, fps) {
  if (Math.abs(d) * fps < 0.5) return 0;
  const min = Math.ceil((T + lo) * fps - 1e-4);
  const max = Math.floor((T + hi) * fps + 1e-4);
  if (min > max) return 0;
  const r = Math.min(max, Math.max(min, Math.round((T + d) * fps))) / fps - T;
  return Math.abs(r) < EPS || r * d < 0 ? 0 : r;
}
const resultado = (p, clips, d, pedida) => ({ proyecto: d ? { ...p, clips } : p, d, tope: Math.abs(d - pedida) * p.fps > 0.75 });

// ── Mover el corte entre dos clips («rolling») ───────────────────────

/** El corte de un borde del clip con el vecino pegado: { a, b, t }, o null si ahí no hay corte. */
export function corteDe(p, id, lado) {
  const c = p.clips.find((x) => x.id === id);
  if (!c || esTexto(p, c) || !editable(p, c)) return null;
  const v = (lado === 'izq' ? clipAntes : clipDespues)(enSuPista(p, c), c, p.fps);
  if (!v) return null;
  const [a, b] = lado === 'izq' ? [v, c] : [c, v];
  return { a, b, t: b.start };
}

/** Todos los cortes de una pista de vídeo o audio, en orden. */
export function cortesDe(p, pistaId) {
  const cs = p.clips.filter((c) => c.pista === pistaId).sort((x, y) => x.start - y.start);
  const out = [];
  for (let i = 1; i < cs.length; i++) if (Math.round(fin(cs[i - 1]) * p.fps) === Math.round(cs[i].start * p.fps)) out.push({ a: cs[i - 1], b: cs[i], t: cs[i].start });
  return out;
}

/**
 * Los cortes que se mueven juntos: el pedido y, en la pista del sonido (o vídeo) enlazado, el que cae
 * en el mismo fotograma. Si ahí el sonido entra antes o después que su imagen, se queda como está.
 */
function cortesJuntos(p, a, b, conEnlazados) {
  const juntos = [[a, b]];
  if (!conEnlazados) return juntos;
  const f = Math.round(b.start * p.fps);
  const suyos = enlazados(p.clips, new Set([a.id, b.id]));
  const vistos = new Set([a.id, b.id]);
  for (const c of p.clips) {
    if (!suyos.has(c.id) || vistos.has(c.id) || !editable(p, c)) continue;
    const pista = enSuPista(p, c);
    const [x, y] = Math.round(fin(c) * p.fps) === f ? [c, clipDespues(pista, c, p.fps)] : Math.round(c.start * p.fps) === f ? [clipAntes(pista, c, p.fps), c] : [null, null];
    if (!x && !y) continue;
    for (const z of [x, y]) if (z) vistos.add(z.id);
    juntos.push([x, y]);
  }
  return juntos;
}

/** Hueco libre alrededor de un clip en su pista: [final del de antes, principio del de después]. */
function hueco(p, c) {
  let [a, b] = [0, Infinity];
  for (const x of enSuPista(p, c)) {
    if (x.id === c.id) continue;
    if (fin(x) <= c.start + 1e-3) a = Math.max(a, fin(x));
    if (x.start >= fin(c) - 1e-3) b = Math.min(b, x.start);
  }
  return [a, b];
}

/**
 * Mueve el corte entre `idA` y `idB` (pegados) `d` segundos: cambian a la vez la salida de uno y la
 * entrada del otro, y nada más se mueve.
 * @param {any} p
 * @param {string} idA
 * @param {string} idB
 * @param {number} d
 * @param {{ conEnlazados?: boolean }} [op]
 */
export function moverCorte(p, idA, idB, d, { conEnlazados = true } = {}) {
  const corte = corteDe(p, idA, 'der');
  if (!corte || corte.b.id !== idB || !Number.isFinite(d)) return resultado(p, p.clips, 0, 0);
  const juntos = cortesJuntos(p, corte.a, corte.b, conEnlazados);
  let [lo, hi] = [-Infinity, Infinity];
  const limitar = ([x, y]) => {
    lo = Math.max(lo, x);
    hi = Math.min(hi, y);
  };
  for (const [a, b] of juntos) {
    if (a) limitar(margenBorde(p, a, 'der'));
    if (b) limitar(margenBorde(p, b, 'izq'));
    // Un sonido sin vecino en el corte no pasa por encima de lo siguiente de su pista.
    if (!b) limitar([-Infinity, hueco(p, a)[1] - fin(a)]);
    if (!a) limitar([hueco(p, b)[0] - b.start, Infinity]);
  }
  const r = aTope(d, lo, hi, corte.t, p.fps);
  const nuevos = new Map();
  for (const [a, b] of juntos) {
    if (a) nuevos.set(a.id, moverBorde(p, a, 'der', r));
    if (b) nuevos.set(b.id, moverBorde(p, b, 'izq', r));
  }
  return resultado(p, p.clips.map((c) => nuevos.get(c.id) || c), r, d);
}

// ── Correr lo de detrás ──────────────────────────────────────────────

/** Un texto con sus tiempos (principio, final, palabras y keyframes) pasados por `g` (montaje → montaje). */
function textoPorMapa(x, g, gFin = g) {
  const ini = us(g(x.start));
  const y = { ...x, start: ini, dur: us(gFin(fin(x)) - ini) };
  const local = (s) => us(Math.max(0, Math.min(Math.max(0, y.dur), g(x.start + s) - ini)));
  if (Array.isArray(x.tiempos)) y.tiempos = x.tiempos.map(local);
  if (x.finPalabras) y.finPalabras = Object.fromEntries(Object.entries(x.finPalabras).map(([i, s]) => [i, local(s)]));
  if (x.grafico?.datos?.tiempos) y.grafico = { ...x.grafico, datos: { ...x.grafico.datos, tiempos: String(x.grafico.datos.tiempos).split('|').map((s) => local(Number(s)).toFixed(4)).join('|') } };
  if (x.claves) {
    const base = x.in ?? 0;
    y.claves = Object.fromEntries(Object.entries(x.claves).map(([k, ks]) => [k, Array.isArray(ks) ? ks.map((q) => ({ ...q, t: us(base + g(x.start + q.t - base) - ini) })) : ks]));
  }
  // (los de un diseño van con el dibujo)
  return clipConTiempos(y, (t) => (x.in ?? 0) + g(x.start + t - (x.in ?? 0)) - ini);
}
/** Un subtítulo del que no queda más que un destello: lo que decía ya no está en el montaje. */
const seHaIdo = (antes, dur) => dur < Math.min(0.2, antes.dur / 2) - EPS;

/**
 * Lo que venía sonando o viéndose y ahora pisaría a lo siguiente de su pista se acorta por el final.
 * null si a alguno no le quedaría ni un fotograma (ahí está el tope).
 */
function sinPisar(p, clips) {
  const antes = new Map(p.clips.map((c) => [c.id, c]));
  const porPista = new Map();
  for (const c of clips) if (antes.has(c.id)) (porPista.get(c.pista) || porPista.set(c.pista, []).get(c.pista)).push(c);
  const corto = new Map();
  for (const lista of porPista.values()) {
    lista.sort((x, y) => antes.get(x.id).start - antes.get(y.id).start);
    for (let i = 1; i < lista.length; i++) {
      const [c, n] = [lista[i - 1], lista[i]];
      const [c0, n0] = [antes.get(c.id), antes.get(n.id)];
      if (c === c0 && n === n0) continue;
      if (n0.start < fin(c0) - 1e-3 || n.start >= fin(c) - 1e-5) continue; // ya se pisaban, o siguen sin pisarse
      const dur = us(n.start - c.start);
      if (dur < 1 / p.fps - 1e-5) return null;
      corto.set(c.id, { ...c, dur });
    }
  }
  return corto.size ? clips.map((c) => corto.get(c.id) || c) : clips;
}

/**
 * Abre un hueco de `delta` en `a`, o quita el tramo [a, a − delta) si es negativo, y corre todo lo de
 * detrás en todas las pistas sin candado: cada cosa sigue sobre lo que tenía debajo. Lo que ya venía
 * sonando o viéndose (la música, un b-roll largo) no se mueve ni se parte. Los subtítulos de lo que se
 * quita se van con ello; un rótulo o un b-roll que empezaba ahí se queda en el corte.
 * `clips` = los del proyecto con lo recortado ya puesto; `fijos` = los recortados. null = no cabe.
 */
function correr(p, clips, a, delta, fijos) {
  const { fps } = p;
  const b = delta < 0 ? a - delta : a;
  const g = delta < 0 ? (t) => (t >= b - EPS ? t + delta : Math.min(t, a)) : (t) => (t >= a - EPS ? t + delta : t);
  const gFin = delta < 0 ? g : (t) => (t > a + EPS ? t + delta : t);
  // Un sonido que entra antes que su imagen se corre con ella.
  const detras = new Set(clips.filter((c) => !fijos.has(c.id) && editable(p, c) && !esTexto(p, c) && c.start >= b - EPS).map((c) => c.id));
  for (const c of conEnlazados(clips, detras)) if (!fijos.has(c.id) && editable(p, c)) detras.add(c.id);
  const out = [];
  for (const c of clips) {
    if (fijos.has(c.id) || !editable(p, c)) out.push(c);
    else if (detras.has(c.id) || c.start >= b - EPS) out.push({ ...c, start: cuadro(Math.max(0, c.start + delta), fps) });
    else if (!esTexto(p, c)) out.push(c.start > a + EPS ? { ...c, start: a } : c);
    else if (gFin(fin(c)) === fin(c)) out.push(c); // acaba antes
    else {
      const y = textoPorMapa(c, g, gFin);
      if (delta > 0 || !seHaIdo(c, y.dur)) out.push(y);
      else if (!esSubtitulo(p, c)) out.push({ ...c, start: Math.min(c.start, a) });
    }
  }
  return sinPisar(p, out);
}

/**
 * El movimiento `r` con `probar(r)` (los clips, o null si algo se quedaría sin sitio); si no cabe
 * entero, lo más que quepa: cuanto menos se mueve, más sitio hay.
 */
function loQueQuepa(p, r, pedida, probar) {
  let clips = probar(r);
  if (clips) return resultado(p, clips, r, pedida);
  const paso = Math.sign(r) / p.fps;
  let [cabe, no] = [0, Math.round(Math.abs(r) * p.fps)];
  while (no - cabe > 1) {
    const medio = (cabe + no) >> 1;
    const prueba = probar(medio * paso);
    if (prueba) [cabe, clips] = [medio, prueba];
    else no = medio;
  }
  return resultado(p, clips ?? p.clips, cabe * paso, pedida);
}

// ── Recortar con ripple ──────────────────────────────────────────────

/**
 * Mueve un borde del clip `d` segundos (como se arrastra: + = a la derecha) y cierra o abre el hueco:
 * lo de detrás se corre lo mismo. Por la izquierda, el clip sigue empezando donde empezaba.
 * @param {any} p
 * @param {string} id
 * @param {'izq'|'der'} lado
 * @param {number} d
 * @param {{ conEnlazados?: boolean }} [op]
 */
export function recortarRipple(p, id, lado, d, { conEnlazados = true } = {}) {
  const c = p.clips.find((x) => x.id === id);
  const grupo = c && editable(p, c) ? grupoDe(p, id, conEnlazados) : [];
  if (!grupo.length || !Number.isFinite(d)) return resultado(p, p.clips, 0, 0);
  let [lo, hi] = [-Infinity, Infinity];
  for (const x of grupo) {
    const [m, n] = margenBorde(p, x, lado);
    lo = Math.max(lo, m);
    hi = Math.min(hi, n);
  }
  const T = lado === 'der' ? fin(c) : c.start;
  const r = aTope(d, lo, hi, T, p.fps);
  if (!r) return resultado(p, p.clips, 0, d);
  const fijos = new Set(grupo.map((x) => x.id));
  const probar = (dd) => {
    const delta = lado === 'der' ? dd : -dd;
    const clips = p.clips.map((x) => (fijos.has(x.id) ? moverBorde(p, x, lado, dd, true) : x));
    return correr(p, clips, lado === 'der' && delta < 0 ? T + delta : T, delta, fijos);
  };
  return loQueQuepa(p, r, d, probar);
}

/**
 * Clip que se recorta con Q y W: el elegido si está bajo el cabezal; si no, el vídeo de más abajo que
 * haya ahí (o la voz, si no hay ninguno). Con el cabezal justo en su corte, ninguno.
 */
function clipDelCabezal(p, t, seleccion) {
  const medio = 0.5 / p.fps;
  const toca = p.clips.filter((c) => editable(p, c) && !esTexto(p, c) && t >= c.start - medio && t <= fin(c) + medio);
  const dentro = (c) => t > c.start + medio && t < fin(c) - medio;
  const audios = p.pistas.filter((x) => x.tipo === 'audio');
  const videos = p.pistas.filter((x) => x.tipo === 'video' && !x.oculta).reverse();
  const primero = (pistas, cs) => pistas.map((x) => cs.find((c) => c.pista === x.id)).find(Boolean);
  const sel = new Set(seleccion);
  const elegido = primero([...videos, ...audios], toca.filter((c) => sel.has(c.id) && dentro(c)));
  if (elegido) return elegido;
  const abajo = primero([...videos, ...audios.filter((x) => x.papel === 'voz')], toca);
  return (abajo && p.clips.find((c) => c.pista === abajo.pista && toca.includes(c) && dentro(c))) || null;
}

/**
 * Quita con ripple lo que va del corte de antes al cabezal (`izq`, Q) o del cabezal al corte de
 * después (`der`, W). Devuelve también dónde queda el cabezal, sobre el mismo fotograma.
 * @param {any} p
 * @param {'izq'|'der'} lado
 * @param {number} t0
 * @param {string[]} [seleccion]
 */
export function recortarHastaCabezal(p, lado, t0, seleccion = []) {
  const t = aFotograma(t0, p.fps);
  const c = clipDelCabezal(p, t, seleccion);
  if (!c) return { ...resultado(p, p.clips, 0, 0), t: t0 };
  const r = recortarRipple(p, c.id, lado, lado === 'izq' ? t - c.start : t - fin(c));
  return { ...r, t: lado === 'izq' ? cuadro(t - r.d, p.fps) : t };
}

// ── Deslizar un clip entre sus vecinos («slide») ─────────────────────

/**
 * Mueve el clip `d` segundos sin cambiar lo que se ve en él: el de antes se alarga o se acorta por su
 * final y el de después por su principio. Hacia un hueco, se mueve hasta donde haya sitio.
 * @param {any} p
 * @param {string} id
 * @param {number} d
 * @param {{ conEnlazados?: boolean }} [op]
 */
export function deslizarEntre(p, id, d, { conEnlazados = true } = {}) {
  const c = p.clips.find((x) => x.id === id);
  const grupo = c && editable(p, c) ? grupoDe(p, id, conEnlazados) : [];
  if (!grupo.length || !Number.isFinite(d) || !(corteDe(p, id, 'izq') || corteDe(p, id, 'der'))) return resultado(p, p.clips, 0, 0);
  let [lo, hi] = [-c.start, Infinity];
  const vecinos = grupo.map((x) => [x, corteDe(p, x.id, 'izq')?.a, corteDe(p, x.id, 'der')?.b]);
  for (const [x, ant, sig] of vecinos) {
    const [antes, despues] = hueco(p, x);
    const [a0, a1] = ant ? margenBorde(p, ant, 'der') : [antes - x.start, Infinity];
    const [b0, b1] = sig ? margenBorde(p, sig, 'izq') : [-Infinity, despues - fin(x)];
    lo = Math.max(lo, a0, b0);
    hi = Math.min(hi, a1, b1);
  }
  const r = aTope(d, lo, hi, c.start, p.fps);
  if (!r) return resultado(p, p.clips, 0, d);
  // Sus textos van con él; los de los vecinos no se mueven, y sus subtítulos se quitan de donde ya no
  // se oye lo que dicen.
  const suyos = new Set(grupo.map((x) => x.id));
  const deVecinos = new Map();
  const [desde, hasta] = [Math.min(...vecinos.map(([x, ant]) => (ant ?? x).start)), Math.max(...vecinos.map(([x, , sig]) => fin(sig ?? x)))];
  for (const x of p.clips) {
    if (!esTexto(p, x)) continue;
    const cerca = x.start > desde - EPS && x.start < hasta + EPS && editable(p, x);
    const dueno = cerca ? duenoEn(p.clips, p.pistas, x.start) : null;
    if (!dueno || !suyos.has(dueno.id)) deVecinos.set(x.id, dueno);
  }
  const quietos = new Set(deVecinos.keys());
  return loQueQuepa(p, r, d, (dd) => {
    const nuevos = new Map();
    for (const [x, ant, sig] of vecinos) {
      nuevos.set(x.id, { ...x, start: cuadro(x.start + dd, p.fps) });
      if (ant) nuevos.set(ant.id, moverBorde(p, ant, 'der', dd));
      if (sig) nuevos.set(sig.id, moverBorde(p, sig, 'izq', dd));
    }
    const out = [];
    for (const x of textosSiguen(p.clips, p.clips.map((c) => nuevos.get(c.id) || c), p.pistas, { fps: p.fps, excluir: quietos })) {
      const dueno = deVecinos.get(x.id);
      const v = dueno && esSubtitulo(p, x) && vecinos.find(([, ant, sig]) => dueno === ant || dueno === sig);
      if (!v) {
        out.push(x);
        continue;
      }
      const [m, ant] = v;
      const y = textoPorMapa(x, dueno === ant ? (t) => (dd < 0 ? Math.min(t, m.start + dd) : t) : (t) => (dd > 0 ? Math.max(t, fin(m) + dd) : t));
      if (y.start === x.start && Math.abs(y.dur - x.dur) < EPS) out.push(x);
      else if (!seHaIdo(x, y.dur)) out.push(y);
    }
    return sinPisar(p, out);
  });
}

// ── Del monitor de origen al montaje ─────────────────────────────────

/** Entrada y salida del tramo marcado de un bruto (sin marcas, entero). */
export function tramoDe(m, marcas) {
  const D = m.duracion || 0;
  const entra = Math.min(Math.max(0, marcas?.entra ?? 0), D);
  return { entra, sale: Math.max(entra, Math.min(D, marcas?.sale ?? D)) };
}

/**
 * Marca la entrada (I) o la salida (O) en el fotograma del bruto que se está viendo; ese fotograma
 * entra en el tramo. Si la otra marca queda del revés, se quita.
 */
export function marcar(m, marcas, lado, t) {
  const f = m.fps > 0 ? m.fps : 30;
  const n = Math.floor(t * f + 0.01);
  const { entra, sale } = marcas ?? {};
  if (lado === 'entra') {
    const e = us(Math.min(n / f, Math.max(0, m.duracion - 1 / f)));
    return sale !== undefined && sale > e + EPS ? { entra: e, sale } : { entra: e };
  }
  const s = us(Math.min((n + 1) / f, m.duracion));
  return entra !== undefined && entra < s - EPS ? { entra, sale: s } : { sale: s };
}

/**
 * Pone el tramo [entra, sale) de un medio en el montaje a partir de `t`, con su sonido enlazado.
 * - `insertar`: parte ahí el vídeo y la voz de todas las pistas y corre lo de detrás, para que nada
 *   se descuadre; la música y los efectos que ya vienen sonando siguen enteros.
 * - `sobrescribir`: tapa lo que haya debajo, sin mover nada.
 * `pista` = la de vídeo y `pistaAudio` = la del sonido (null = sin él). Devuelve
 * { proyecto, ids, fin } o { error }.
 * @param {any} p
 * @param {{ medio: string, entra?: number, sale?: number, t: number, modo: 'insertar'|'sobrescribir', pista?: string|null, pistaAudio?: string|null }} op
 * @returns {{ proyecto?: any, ids?: string[], fin?: number, error?: string }}
 */
export function ponerTramo(p, { medio, entra = 0, sale, t, modo, pista = null, pistaAudio = null }) {
  const m = p.medios[medio];
  if (!m) return { error: 'Ese medio ya no está en el proyecto.' };
  const video = m.tipo !== 'audio' ? p.pistas.find((x) => x.id === pista && x.tipo === 'video') : null;
  const audio = m.tipo === 'audio' || (m.tipo === 'video' && m.audio) ? p.pistas.find((x) => x.id === pistaAudio && x.tipo === 'audio') : null;
  const destinos = [video, audio].filter(Boolean);
  if (!destinos.length) return { error: 'Elige en qué pista va.' };
  const candado = destinos.find((x) => x.bloqueada);
  if (candado) return { error: `La pista «${nombrePista(p, candado)}» tiene el candado puesto.` };
  const D = Math.min(sale ?? m.duracion, m.tipo === 'imagen' ? Infinity : m.duracion) - entra;
  const dur = Math.max(1, Math.floor(D * p.fps + 1e-3)) / p.fps;
  // En un corte de esas pistas que no caiga justo en un fotograma, el corte (si no, quedaría una esquirla).
  const bordes = clipsDe(p, destinos).flatMap((c) => [c.start, fin(c)]);
  const ini = bordes.find((x) => Math.abs(x - t) < 0.5 / p.fps) ?? aFotograma(Math.max(0, t), p.fps);

  let clips = p.clips;
  if (modo === 'insertar') {
    const cruza = (c) => c.start < ini - 1e-3 && fin(c) > ini + 1e-3;
    const deFondo = (c) => ['musica', 'sfx'].includes(pistaDe(p, c)?.papel) && !destinos.some((x) => x.id === c.pista);
    const partidos = enlazados(clips, new Set(clips.filter((c) => cruza(c) && !deFondo(c)).map((c) => c.id)));
    clips = clips.flatMap((c) => (partidos.has(c.id) && editable(p, c) && !esTexto(p, c) && partir(c, ini)) || [c]);
    const abiertos = correr(p, clips, ini, dur, new Set());
    if (!abiertos) return { error: 'Ahí no cabe.' };
    clips = abiertos;
  } else for (const x of destinos) clips = sobrescribir(clips, x.id, ini, ini + dur);

  const base = { medio, start: ini, in: us(entra), dur, volumen: 1, escala: 1, x: 0, y: 0 };
  // El color de la plantilla entra solo en los vídeos (como al soltarlos en la línea de tiempo).
  if (m.tipo === 'video' && p.look) base.look = p.look;
  if (destinos.length > 1) base.enlace = nuevoId('e');
  const nuevos = destinos.map((x) => ({ ...base, id: nuevoId('c'), pista: x.id }));
  return { proyecto: { ...p, clips: repararEnlaces([...clips, ...nuevos]) }, ids: nuevos.map((c) => c.id), fin: cuadro(ini + dur, p.fps) };
}

// ── Marcadores del montaje ───────────────────────────────────────────

const enFotograma = (p, t) => (k) => Math.abs(k.t - t) < 0.5 / p.fps;

/** Pone un marcador en `t`, o quita el que haya en ese fotograma. */
export function alternarMarcador(p, t0) {
  const t = aFotograma(t0, p.fps);
  const ks = p.marcadores ?? [];
  const quedan = ks.filter((k) => !enFotograma(p, t)(k));
  return { ...p, marcadores: quedan.length < ks.length ? quedan : [...ks, { id: nuevoId('k'), t }].sort((a, b) => a.t - b.t) };
}
export const nombrarMarcador = (p, id, nombre) => ({ ...p, marcadores: (p.marcadores ?? []).map((k) => (k.id === id ? { ...k, nombre: nombre.trim() || undefined } : k)) });
/** El marcador de después (o de antes) de `t`; al pasar del último, vuelve al primero. */
export function marcadorDesde(p, t, dir = 1) {
  const ks = p.marcadores ?? [];
  if (dir > 0) return ks.find((k) => k.t > t + 1e-3) ?? ks[0] ?? null;
  return [...ks].reverse().find((k) => k.t < t - 1e-3) ?? ks[ks.length - 1] ?? null;
}
