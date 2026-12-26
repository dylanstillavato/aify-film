// Reemplazar el medio de un clip y deslizar su contenido («slip»), sin moverlo en el montaje.
//
// Deslizar = cambiar qué tramo del bruto se ve sin tocar dónde empieza ni cuánto dura el clip.
// Todo lo del clip que va pegado al segundo del bruto (keyframes de encuadre, volumen y velocidad,
// curvas de los filtros de audio) se mueve lo mismo que su `in`, así que en la línea de tiempo se
// queda donde estaba: la curva de velocidad, los rombos y la duración no cambian, solo el
// contenido. Con «Seguir la cara» el encuadre sigue pegado al bruto (va detrás de la cara).
// Los subtítulos (pista de subtítulos) van con la voz: se mueven lo que se mueve lo que se dice
// y se recortan al clip; los que se quedan fuera del clip se quitan. Títulos, gráficos y demás
// textos se quedan donde están.
//
// Reemplazar = el mismo clip (sitio, duración, pista, efectos, color, encuadre, keyframes,
// velocidad, fundidos, transiciones, enlace) con otro medio. El `in` se conserva si el medio nuevo
// da para todo el clip; si no, empieza en 0. Si el medio nuevo es más corto que lo que necesita
// el clip, el clip se acorta (no se pisa nada ni se deja un tramo en negro).
import { aFotograma, fin, finFuente, fuenteEn, localDeFuente, normalizarVelocidad } from './modelo.mjs';
import { clipConTiempos } from './claves-lamina.mjs';
import { papelTexto } from './pistas.mjs';

const r6 = (x) => Math.round(x * 1e6) / 1e6 + 0; // (sin -0)
const PROPS_CARA = new Set(['escala', 'x', 'y']);
const CURVAS_AUDIO = ['pasoBajo', 'medio', 'lados'];

const moverClaves = (ks, d) => (Array.isArray(ks) ? ks.map((k) => ({ ...k, t: r6(k.t + d) })) : ks);

/**
 * El clip leyendo `d` segundos más adelante (o atrás, si es negativo) en su bruto, con todo lo
 * que va pegado al bruto movido lo mismo: en el montaje no cambia nada más que el contenido.
 */
export function moverFuente(c0, d) {
  if (!d) return c0;
  const c = normalizarVelocidad(c0);
  const out = { ...clipConTiempos(c, (t) => t + d), in: r6(c.in + d) };
  if (c.claves) {
    out.claves = Object.fromEntries(Object.entries(c.claves).map(([k, ks]) => [k, c.seguirCara && PROPS_CARA.has(k) ? ks : moverClaves(ks, d)]));
  }
  if (c.seguirCara?.antes?.claves) {
    out.seguirCara = { ...c.seguirCara, antes: { ...c.seguirCara.antes, claves: Object.fromEntries(Object.entries(c.seguirCara.antes.claves).map(([k, ks]) => [k, moverClaves(ks, d)])) } };
  }
  if (c.movimiento?.atras && Number.isFinite(c.movimiento.atras.t)) out.movimiento = { ...c.movimiento, atras: { ...c.movimiento.atras, t: r6(c.movimiento.atras.t + d) } };
  if (c.audio && CURVAS_AUDIO.some((k) => Array.isArray(c.audio[k]))) {
    out.audio = { ...c.audio };
    for (const k of CURVAS_AUDIO) if (Array.isArray(c.audio[k])) out.audio[k] = moverClaves(c.audio[k], d);
  }
  return out;
}

const tipoDe = (pistas, c) => pistas.find((t) => t.id === c.pista)?.tipo;
const bloqueada = (pistas, c) => !!pistas.find((t) => t.id === c.pista)?.bloqueada;

/** Cuánto puede deslizarse el clip (segundos del bruto) sin salirse de su medio: [min, max]. */
export function margenDeslizar(c0, duracion) {
  const c = normalizarVelocidad(c0);
  if (!(duracion > 0) || !Number.isFinite(duracion)) return [0, 0];
  return [Math.min(0, -c.in), Math.max(0, duracion - finFuente(c))];
}

/** Se puede deslizar: vídeo o audio con medio de duración (las fotos y los textos no). */
export function deslizable(c, pistas, medios) {
  const m = medios?.[c.medio];
  const tipo = tipoDe(pistas, c);
  return !!m && m.tipo !== 'imagen' && (tipo === 'video' || tipo === 'audio') && !bloqueada(pistas, c) && m.duracion > 0;
}

/** Clip de vídeo dueño del segundo `t` (pistas de vídeo de abajo arriba), como en textosSiguen. */
export function duenoEn(clips, pistas, t) {
  const pv = pistas.filter((x) => x.tipo === 'video').map((x) => x.id).reverse();
  for (const pid of pv) {
    const c = clips.find((x) => x.pista === pid && x.start - 1e-6 <= t && t < fin(x) - 1e-6);
    if (c) return c;
  }
  return null;
}

/**
 * Desliza el contenido de los clips `ids` (con su audio o vídeo enlazado si `conEnlazados`) `d`
 * segundos del bruto. `d` se limita para que ninguno se salga de su medio (todos lo mismo, para
 * que el vídeo y su sonido sigan a la vez). Devuelve `{ clips, d }` con la `d` aplicada.
 * @param {any[]} clips
 * @param {Set<string>} ids
 * @param {number} d
 * @param {{ pistas: any[], medios: Record<string, any>, fps?: number, conEnlazados?: boolean, enlazados?: (clips: any[], ids: Set<string>) => Set<string> }} op
 */
export function deslizar(clips, ids, d, { pistas, medios, fps = 30, conEnlazados = true, enlazados = null }) {
  const todos = conEnlazados && enlazados ? enlazados(clips, ids) : ids;
  const grupo = clips.filter((c) => todos.has(c.id) && deslizable(c, pistas, medios));
  if (!grupo.length || !Number.isFinite(d)) return { clips, d: 0 };
  let lo = -Infinity;
  let hi = Infinity;
  for (const c of grupo) {
    const [a, b] = margenDeslizar(c, medios[c.medio].duracion);
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
  }
  if (lo > hi) return { clips, d: 0 };
  d = r6(Math.min(hi, Math.max(lo, d)));
  if (!d) return { clips, d: 0 };
  const ahora = new Map(grupo.map((c) => [c.id, moverFuente(c, d)]));
  let out = clips.map((c) => ahora.get(c.id) || c);

  // Subtítulos sobre un vídeo deslizado: van con lo que se dice.
  const pistasTexto = new Set(pistas.filter((t) => t.tipo === 'texto').map((t) => t.id));
  const esSub = (c) => pistasTexto.has(c.pista) && !c.grafico && papelTexto({ pistas }, c) === 'subtitulo';
  if (!clips.some(esSub)) return { clips: out, d };
  const quitar = new Set();
  const cambios = new Map();
  for (const s of clips) {
    if (!esSub(s)) continue;
    const dueno = duenoEn(clips, pistas, s.start);
    const nuevo = dueno && ahora.get(dueno.id);
    if (!nuevo) continue;
    // Segundo del montaje donde se oye ahora lo que antes se oía en t.
    const mapa = (t) => dueno.start + localDeFuente(nuevo, fuenteEn(dueno, t - dueno.start));
    const a = mapa(s.start);
    const b = mapa(fin(s));
    const ini = aFotograma(Math.max(dueno.start, a), fps);
    const fn = aFotograma(Math.min(fin(dueno), b), fps);
    // Lo que se dice ya no está en el clip (o apenas un destello): fuera.
    if (fn - ini < Math.min(0.2, (b - a) / 2) - 1e-6) {
      quitar.add(s.id);
      continue;
    }
    const y = { ...s, start: ini, dur: r6(fn - ini) };
    const local = (t) => r6(Math.max(0, Math.min(y.dur, mapa(s.start + t) - ini)));
    if (Array.isArray(s.tiempos)) y.tiempos = s.tiempos.map(local);
    if (s.finPalabras) y.finPalabras = Object.fromEntries(Object.entries(s.finPalabras).map(([i, t]) => [i, local(t)]));
    if (s.claves) {
      const base = s.in ?? 0;
      y.claves = Object.fromEntries(Object.entries(s.claves).map(([k, ks]) => [k, Array.isArray(ks) ? ks.map((q) => ({ ...q, t: r6(base + mapa(s.start + q.t - base) - ini) })) : ks]));
    }
    cambios.set(s.id, y);
  }
  if (quitar.size || cambios.size) out = out.filter((c) => !quitar.has(c.id)).map((c) => cambios.get(c.id) || c);
  return { clips: out, d };
}

/** El medio `m` vale para un clip de una pista de este tipo. */
export function medioCompatible(tipoPista, m) {
  if (!m) return false;
  if (tipoPista === 'video') return m.tipo === 'video' || m.tipo === 'imagen';
  if (tipoPista === 'audio') return m.tipo === 'audio' || (m.tipo === 'video' && !!m.audio);
  return false;
}

/** El clip `c` con el medio `medioId` (de duración `m.duracion`), sin moverse ni cambiar nada más. */
function conMedio(c0, medioId, m, fps, dForzada) {
  const c = normalizarVelocidad(c0);
  if (m.tipo === 'imagen') return { clip: { ...moverFuente(c, -c.in), medio: medioId, in: 0 }, d: -c.in, acortado: false };
  const D = m.duracion;
  // El `in` vale si el medio nuevo da para todo el clip desde ahí; si no, desde el principio.
  const d = dForzada ?? (finFuente(c) <= D + 1e-6 ? 0 : -c.in);
  let n = { ...moverFuente(c, d), medio: medioId };
  if (n.in < 0) n = moverFuente(n, -n.in);
  let acortado = false;
  if (finFuente(n) > D + 1e-6) {
    const dur = Math.max(1 / fps, Math.floor(localDeFuente(n, D) * fps + 1e-6) / fps);
    if (dur < n.dur - 1e-6) {
      n = { ...n, dur };
      acortado = true;
    }
  }
  return { clip: n, d, acortado };
}

/**
 * Pone el medio `medioId` en los clips `ids` (vídeo o audio; los textos y los que no casan con el
 * medio se saltan). El sonido enlazado del mismo bruto de un vídeo reemplazado se reemplaza también
 * si el medio nuevo tiene sonido (con el mismo desplazamiento, para que sigan a la vez); si no lo
 * tiene, se queda como estaba y se avisa. Devuelve
 * `{ clips, cambiados, acortados, sinSonido, saltados }` (ids).
 * @param {any[]} clips
 * @param {Set<string>} ids
 * @param {string} medioId
 * @param {{ pistas: any[], medios: Record<string, any>, fps?: number }} op
 */
export function reemplazar(clips, ids, medioId, { pistas, medios, fps = 30 }) {
  const m = medios[medioId];
  const res = { clips, cambiados: [], acortados: [], sinSonido: [], saltados: [] };
  if (!m) return res;
  const nuevos = new Map();
  const hecho = new Set();
  const objetivos = clips.filter((c) => ids.has(c.id) && tipoDe(pistas, c) !== 'texto');
  // Primero los vídeos: su sonido enlazado va con ellos.
  const orden = [...objetivos].sort((a, b) => (tipoDe(pistas, a) === 'video' ? 0 : 1) - (tipoDe(pistas, b) === 'video' ? 0 : 1));
  for (const c of orden) {
    if (hecho.has(c.id)) continue;
    hecho.add(c.id);
    const tipo = tipoDe(pistas, c);
    if (bloqueada(pistas, c) || !medioCompatible(tipo, m) || c.medio === medioId) {
      res.saltados.push(c.id);
      continue;
    }
    const r = conMedio(c, medioId, m, fps);
    nuevos.set(c.id, r.clip);
    res.cambiados.push(c.id);
    if (r.acortado) res.acortados.push(c.id);
    if (tipo !== 'video' || !c.enlace) continue;
    // Su sonido: el enlazado del mismo bruto que va a la vez.
    const parejas = clips.filter(
      (o) => o.id !== c.id && o.enlace === c.enlace && o.medio === c.medio && tipoDe(pistas, o) === 'audio' && o.start < fin(c) - 1e-3 && c.start < fin(o) - 1e-3,
    );
    for (const o of parejas) {
      if (hecho.has(o.id)) continue;
      hecho.add(o.id);
      if (bloqueada(pistas, o)) continue;
      if (!medioCompatible('audio', m)) {
        res.sinSonido.push(o.id);
        continue;
      }
      let a = conMedio(o, medioId, m, fps, r.d).clip;
      // Si el vídeo se ha acortado, su sonido acaba con él.
      const finV = fin(r.clip);
      if (fin(a) > finV + 1e-6 && fin(o) <= fin(c) + 1e-6) a = { ...a, dur: Math.max(1 / fps, aFotograma(finV - a.start, fps)) };
      nuevos.set(o.id, a);
      res.cambiados.push(o.id);
    }
  }
  if (nuevos.size) res.clips = clips.map((c) => nuevos.get(c.id) || c);
  return res;
}
