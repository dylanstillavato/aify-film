// Keyframes en la línea de tiempo: seleccionar, mover, duplicar, copiar, pegar, borrar y dar forma a
// su curva. Todo son funciones del proyecto al proyecto (sin estado): la interfaz las llama desde
// src/claves.ts con una foto del proyecto al empezar el gesto.
//
// Un keyframe se nombra con { clip, prop, t } (t = segundo del BRUTO, como se guarda). Al moverlos se
// trabaja en segundos del montaje: con la velocidad cambiando, lo que se arrastra en la línea de
// tiempo no es lo mismo en el bruto.
import {
  aFotograma, cambiarVelocidades, copiarVelocidad, enlazados, finFuente, fuenteEn, limitarFactor, localDeFuente, normalizarVelocidad,
  conValor, PROPS_ANIMABLES, PROPS_LIBRES_ANIMABLES, PROPS_TEXTO, quitarClaveVelocidad, textosSiguen, TODAS_CLAVES, valorEn,
} from './modelo.mjs';
import { esAjuste, propsFx, propsFxConClaves } from './pila.mjs';
import { limitarValor, ponerAtajo, ponerLados, recomponer } from './curvas.mjs';

const EPS = 1e-6;
const redondo = (t) => Math.round(t * 1e6) / 1e6;
const pistaDe = (p, c) => p.pistas.find((t) => t.id === c.pista);
const esImagen = (p, c) => p.medios?.[c.medio]?.tipo === 'imagen';

/** Propiedades con keyframes que admite el clip (un fotograma congelado no tiene tiempo: ninguna). */
export function propsDeClip(p, c) {
  const tipo = pistaDe(p, c)?.tipo;
  if (!tipo || c.congelado) return [];
  if (tipo === 'texto') return [...PROPS_TEXTO, ...PROPS_LIBRES_ANIMABLES, ...propsFx(c)];
  if (tipo === 'audio') return ['volumen', 'velocidad'];
  if (esAjuste(p.medios?.[c.medio])) return ['opacidad', ...propsFx(c)];
  return [...PROPS_ANIMABLES, 'opacidad', ...PROPS_LIBRES_ANIMABLES, ...(esImagen(p, c) ? [] : ['velocidad']), ...propsFx(c)];
}

/** Propiedades con keyframes del clip, en el orden de siempre (los ajustes de sus efectos, los últimos). */
export const propsConClaves = (c) => [...TODAS_CLAVES.filter((k) => c.claves?.[k]?.length), ...propsFxConClaves(c)];

/** Keyframes que caen dentro del clip: [{ prop, t, local (s desde que empieza), v, curva }]. */
export function clavesVisibles(c, props = propsConClaves(c)) {
  if (c.congelado) return [];
  return props.flatMap((prop) =>
    (c.claves?.[prop] || [])
      .map((k) => ({ prop, t: k.t, local: localDeFuente(c, k.t), v: k.v, curva: k.curva }))
      .filter((k) => k.local >= -1e-3 && k.local <= c.dur + 1e-3)
      .map((k) => ({ ...k, local: Math.min(c.dur, Math.max(0, k.local)) })),
  );
}

export const idClave = (r) => `${r.clip}|${r.prop}|${r.t}`;
const indice = (c, r) => (c.claves?.[r.prop] || []).findIndex((k) => Math.abs(k.t - r.t) < EPS);

/** Los nombrados que existen de verdad y se pueden tocar: Map clip → Map prop → índices (de menor a mayor). */
function porClip(p, refs) {
  const out = new Map();
  for (const r of refs) {
    const c = p.clips.find((x) => x.id === r.clip);
    if (!c || c.congelado || pistaDe(p, c)?.bloqueada) continue;
    const i = indice(c, r);
    if (i < 0) continue;
    if (!out.has(c.id)) out.set(c.id, new Map());
    const props = out.get(c.id);
    props.set(r.prop, [...new Set([...(props.get(r.prop) || []), i])].sort((a, b) => a - b));
  }
  return out;
}
/** De los keyframes nombrados, los que siguen existiendo en el proyecto. */
export const clavesVivas = (p, refs) => refs.filter((r) => p.clips.some((c) => c.id === r.clip && indice(c, r) >= 0));

/**
 * El clip con unos keyframes quitados y otros puestos. `cambios` = Map prop → { quitar: [índices],
 * poner: [{ local, v, de: { ks, i } }] } (`de` = de qué keyframe sale, para llevarse sus tiradores).
 * Uno puesto encima de otro lo cambia. Sin keyframes, la propiedad se queda con el valor que se
 * veía en `fuente`. Devuelve { clip, puestas: [{ clip, prop, t }] }.
 */
function rehacerClip(c, cambios, fps, fuente = c.in ?? 0) {
  let out = c;
  const puestas = [];
  // La velocidad, primero: decide a qué segundo del bruto cae cada sitio del montaje.
  for (const prop of [...cambios.keys()].sort((a, b) => (b === 'velocidad' ? 1 : 0) - (a === 'velocidad' ? 1 : 0))) {
    const { quitar = [], poner = [] } = cambios.get(prop);
    const antes = out.claves?.[prop] || [];
    const quedan = antes.map((k, i) => ({ t: k.t, v: k.v, de: { ks: antes, i } })).filter((_, i) => !quitar.includes(i));
    const nuevas = [];
    const lista = (extra = []) => [...quedan.filter((q) => !q.pisada), ...nuevas, ...extra].sort((a, b) => a.t - b.t);
    const conLista = (l) => ({ ...out, ...(prop === 'velocidad' ? { velocidad: undefined } : {}), claves: { ...(out.claves || {}), [prop]: recomponer(l) } });
    for (const e of [...poner].sort((a, b) => a.local - b.local)) {
      const nueva = { t: 0, v: e.v, de: e.de };
      if (prop === 'velocidad') {
        // Su sitio en el montaje depende de su propia velocidad: se busca (el sitio crece con t).
        let lo = c.in ?? 0;
        let hi = finFuente(c);
        for (let i = 0; i < 50 && hi - lo > 1e-9; i++) {
          nueva.t = (lo + hi) / 2;
          if (localDeFuente(conLista(lista([nueva])), nueva.t) < e.local) lo = nueva.t;
          else hi = nueva.t;
        }
        nueva.t = redondo((lo + hi) / 2);
      } else nueva.t = redondo(fuenteEn(out, e.local));
      const x = prop === 'velocidad' ? conLista(lista([nueva])) : out;
      for (const q of quedan) if (Math.abs(localDeFuente(x, q.t) - localDeFuente(x, nueva.t)) < 0.501 / fps) q.pisada = true;
      nuevas.push(nueva);
      puestas.push({ clip: c.id, prop, t: nueva.t });
    }
    const l = lista();
    if (l.length) {
      out = conLista(l);
      if (prop === 'velocidad') delete out.velocidad;
    } else if (prop === 'velocidad') {
      if (antes.length) out = quitarClaveVelocidad({ ...out, claves: { ...out.claves, velocidad: [antes[0]] } }, antes[0].t, valorEn(c, 'velocidad', fuente));
    } else {
      const { [prop]: _q, ...resto } = out.claves || {};
      out = { ...conValor(out, prop, valorEn(c, prop, fuente)), claves: Object.keys(resto).length ? resto : undefined };
    }
  }
  return { clip: out, puestas };
}

/**
 * El proyecto con esos clips cambiados (Map id → clip). Si a alguno le cambia la velocidad, su
 * sonido o su vídeo enlazado la copia, la duración la sigue y lo de después se recorre, como al
 * cambiarla en el inspector.
 */
function aplicar(p, nuevos) {
  const op = { fps: p.fps, duracionMedio: (c) => (esImagen(p, c) ? Infinity : p.medios?.[c.medio]?.duracion ?? Infinity) };
  const cambios = new Map();
  const clips = p.clips.map((c) => {
    const n = nuevos.get(c.id);
    if (!n) return c;
    if (n.claves?.velocidad === c.claves?.velocidad && n.velocidad === c.velocidad) return n;
    if (!cambios.has(c.id)) {
      cambios.set(c.id, () => n);
      for (const id of enlazados(p.clips, new Set([c.id]))) {
        const x = p.clips.find((y) => y.id === id);
        if (id === c.id || !x || pistaDe(p, x)?.bloqueada || pistaDe(p, x)?.tipo === 'texto' || esImagen(p, x)) continue;
        if (Math.abs(x.start - c.start) < 1e-3 && Math.abs(x.dur - c.dur) < 1e-3) cambios.set(id, () => copiarVelocidad(n, nuevos.get(id) || x));
      }
    }
    return c;
  });
  if (!cambios.size) return { ...p, clips };
  return { ...p, clips: textosSiguen(p.clips, cambiarVelocidades(clips, cambios, op), p.pistas, { fps: p.fps }) };
}

/** Los clips con keyframes nombrados, cambiados por `fn(clip, Map prop → índices)` → { clip, puestas }. */
function cambiarClips(p, refs, fn) {
  const nuevos = new Map();
  const puestas = [];
  for (const [id, props] of porClip(p, refs)) {
    const r = fn(normalizarVelocidad(p.clips.find((c) => c.id === id)), props);
    nuevos.set(id, r.clip);
    puestas.push(...(r.puestas || []));
  }
  return { proyecto: nuevos.size ? aplicar(p, nuevos) : p, refs: puestas };
}

/** Cuánto se pueden mover (s del montaje) sin que ninguno se salga de su clip. */
export function limitarMovimiento(p, refs, dt) {
  let [lo, hi] = [-Infinity, Infinity];
  for (const [id, props] of porClip(p, refs)) {
    const c = p.clips.find((x) => x.id === id);
    for (const [prop, is] of props)
      for (const i of is) {
        const local = localDeFuente(c, c.claves[prop][i].t);
        lo = Math.max(lo, Math.min(0, -local));
        hi = Math.min(hi, Math.max(0, c.dur - local));
      }
  }
  return lo === -Infinity ? 0 : Math.max(lo, Math.min(hi, dt));
}

/**
 * Mueve los keyframes `dt` s del montaje (sin salirse del clip) y, los que son un número, `dv`.
 * `copiar`: los de origen se quedan y se mueven unas copias. Devuelve { proyecto, refs } con los
 * nombres nuevos.
 */
export function moverClaves(p, refs, dt, { copiar = false, dv = 0 } = {}) {
  const d = limitarMovimiento(p, refs, dt);
  if (Math.abs(d) < EPS && !dv) return { proyecto: p, refs };
  return cambiarClips(p, refs, (c, props) => {
    const cambios = new Map();
    for (const [prop, is] of props) {
      const ks = c.claves[prop];
      const valor = (v) => (typeof v !== 'number' || !dv ? v : prop === 'velocidad' ? limitarFactor(v + dv) : limitarValor(prop, v + dv));
      cambios.set(prop, { quitar: copiar ? [] : is, poner: is.map((i) => ({ local: localDeFuente(c, ks[i].t) + d, v: valor(ks[i].v), de: { ks, i } })) });
    }
    return rehacerClip(c, cambios, p.fps);
  });
}

/** Borra los keyframes. La propiedad que se queda sin ninguno guarda lo que se veía en el segundo `t` del montaje. */
export function borrarClaves(p, refs, t = 0) {
  return cambiarClips(p, refs, (c, props) =>
    rehacerClip(c, new Map([...props].map(([prop, is]) => [prop, { quitar: is }])), p.fps, fuenteEn(c, Math.min(c.dur, Math.max(0, t - c.start)))),
  ).proyecto;
}

/** Lo que guarda ⌘C: de cada clip, sus keyframes con la distancia al primero de todos. null = nada. */
export function copiarClaves(p, refs) {
  const clips = [];
  for (const [id, props] of porClip(p, refs)) {
    const c = p.clips.find((x) => x.id === id);
    const items = [...props].flatMap(([prop, is]) => {
      const ks = JSON.parse(JSON.stringify(c.claves[prop]));
      return is.map((i) => ({ prop, en: c.start + localDeFuente(c, ks[i].t), de: { ks, i } }));
    });
    clips.push({ id, items });
  }
  if (!clips.length) return null;
  const t0 = Math.min(...clips.flatMap((x) => x.items.map((k) => k.en)));
  for (const x of clips) for (const k of x.items) k.en -= t0;
  return { clips, n: clips.reduce((a, x) => a + x.items.length, 0) };
}

/**
 * Pega lo copiado en los clips `ids`, con el primer keyframe en el segundo `t` del montaje. A cada
 * clip le llegan solo las propiedades que admite y lo que cabe antes de su final. Con varios clips
 * copiados, cada uno recibe lo suyo si está entre los elegidos; si no, todos los juntos.
 * Devuelve { proyecto, refs, fuera (los que no caben), clips (cuántos lo reciben) }.
 */
export function pegarClaves(p, copia, ids, t0) {
  const t = aFotograma(t0, p.fps);
  const nuevos = new Map();
  const refs = [];
  let fuera = 0;
  for (const id of ids) {
    const c0 = p.clips.find((x) => x.id === id);
    if (!c0 || pistaDe(p, c0)?.bloqueada || t < c0.start - EPS || t > c0.start + c0.dur + EPS) continue;
    const c = normalizarVelocidad(c0);
    const admite = propsDeClip(p, c);
    const propio = copia.clips.length > 1 && copia.clips.find((x) => x.id === id);
    const cambios = new Map();
    const vistos = new Map(); // prop → clip del que sale (dos copiados con la misma: manda el primero)
    for (const o of propio ? [propio] : copia.clips)
      for (const k of o.items) {
        if (!admite.includes(k.prop) || (vistos.get(k.prop) ?? o.id) !== o.id) continue;
        vistos.set(k.prop, o.id);
        const local = t - c.start + k.en;
        if (local > c.dur + EPS) {
          fuera++;
          continue;
        }
        if (!cambios.has(k.prop)) cambios.set(k.prop, { poner: [] });
        cambios.get(k.prop).poner.push({ local, v: k.de.ks[k.de.i].v, de: k.de });
      }
    if (!cambios.size) continue;
    const r = rehacerClip(c, cambios, p.fps);
    nuevos.set(id, r.clip);
    refs.push(...r.puestas);
  }
  return { proyecto: nuevos.size ? aplicar(p, nuevos) : p, refs, fuera, clips: nuevos.size };
}

/** Los keyframes `is` de cada propiedad del clip, cambiados por `fn(lista, i)`. */
const conCurvas = (p, refs, fn) =>
  cambiarClips(p, refs, (c, props) => {
    const claves = { ...c.claves };
    for (const [prop, is] of props) claves[prop] = is.reduce(fn, claves[prop]);
    return { clip: { ...c, claves } };
  }).proyecto;

/** Atajo de curva a todos: lineal, mantener, suave, suaveEntrar o suaveSalir (CURVAS_ATAJO). */
export const atajoClaves = (p, refs, atajo) => conCurvas(p, refs, (ks, i) => ponerAtajo(ks, i, atajo));

/** Tirador de un keyframe: `lado` 'entra' o 'sale', en partes de su tramo ([tiempo, cambio]). */
export const moverTirador = (p, ref, lado, punto) => conCurvas(p, [ref], (ks, i) => ponerLados(ks, i, { [lado]: ref.prop === 'velocidad' ? [punto[0], Math.min(1, Math.max(0, punto[1]))] : punto }));
