// Varias secuencias en un proyecto, como en Premiere: el vlog en 16:9 y sus reels en 9:16, con los mismos
// brutos. Y una secuencia dentro de otra, como un clip más.
//
//   proyecto.secuencia  = id de la que está abierta
//   proyecto.secuencias = [{ id, nombre, formato, fps, pistas, clips, … }] en el orden de las pestañas
//
// El contenido de la ABIERTA está donde siempre (proyecto.pistas, proyecto.clips, proyecto.formato…) y su
// entrada de la lista lleva solo id y nombre: así todo lo demás de la app trabaja con ella sin saber que hay
// otras, y una versión anterior de @Film abre el proyecto por la que estaba abierta. Al pasar a otra se guarda
// la que se deja y se saca la que se abre (activarSecuencia). Nadie más toca `secuencias` a mano.
//
// Con una sola no hay nada de esto en el archivo: es el proyecto de siempre.
//
// Una secuencia dentro de otra es un clip de un medio con `secuencia: id`. No se copia: si cambia, cambia
// donde esté puesta. Para pintarla (vista previa y exportación) `resolverSecuencias` le mete su montaje, como
// si fuera un clip unido (shared/compuestos.mjs); eso no se guarda nunca.
import { sinBorde } from './bordes.mjs';
import { huellaTexto } from './compuestos.mjs';
import { incluidosAlFormato } from './incluidos.mjs';
import { mediosDeGrafico } from './lamina.mjs';
import { aFotograma, dimsGiradas, duracionProyecto, encuadreEn, enlazados, fin, FORMATOS, localDeFuente, nuevoId, ocupada, nuevaPista, proyectoVacio, quitarRangos, tiemposDePalabras, valorEn, ZONA_SEGURA_REEL } from './modelo.mjs';
import { encuadreTexto, escalaPorDentro } from './animar-texto.mjs';
import { moverTiemposGrafico } from './parametros-documental.mjs';

/**
 * Lo que es de cada secuencia. Lo demás del proyecto es de todas: medios, estilos de texto, plantilla, look,
 * modo de los subtítulos, sonidos de cada momento, reglas de la IA, cliente y nombre.
 */
export const DE_CADA_UNA = ['formato', 'fps', 'pistas', 'clips', 'marcadores', 'rango', 'versiones', 'versionActiva', 'ducking', 'sonoridad', 'limitador', 'master', 'nota', 'duracionObjetivo'];
const PROPIO = new Set(DE_CADA_UNA);
/** Secuencias dentro de secuencias, contando la de fuera. */
export const PROFUNDIDAD = 5;
export const FPS = [24, 25, 30, 50, 60];
// Sube si cambia cómo se pinta la copia ligera: las hechas se rehacen.
const VERSION = 1;

const contenido = (o) => Object.fromEntries(DE_CADA_UNA.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const sinContenido = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !PROPIO.has(k)));
// Siempre en el mismo orden: ir a otra y volver deja el archivo igual, byte a byte.
function raiz(p, suyo, secuencias, secuencia) {
  const { secuencias: _s, secuencia: _i, ...comun } = sinContenido(p);
  return { ...comun, ...contenido(suyo), secuencias, secuencia };
}

/** El mismo proyecto con sus campos en el orden de siempre (al abrir un archivo). */
export const enOrden = (p) => raiz(p, p, p.secuencias, p.secuencia);

/** El proyecto con lista de secuencias (la que había, la única, pasa a ser la primera). */
export function conSecuencias(p, nombre = 'Secuencia 1') {
  if (p.secuencias?.length) return p;
  const id = nuevoId('s');
  return raiz(p, p, [{ id, nombre }], id);
}

/** El contenido de una secuencia, esté abierta o no (null si no existe). */
export const contenidoDe = (p, id) => (id === p.secuencia ? p : (p.secuencias?.find((s) => s.id === id) ?? null));

/** Para las pestañas y las listas: [{ id, nombre, activa, formato, fps, duracion, vacia }]. */
export function listaSecuencias(p) {
  return (p.secuencias ?? []).map(({ id, nombre }) => {
    const s = contenidoDe(p, id);
    return { id, nombre, activa: id === p.secuencia, formato: s.formato, fps: s.fps, duracion: duracionDe(s.clips), vacia: !s.clips.length };
  });
}
const duraciones = new WeakMap();
function duracionDe(clips) {
  if (!duraciones.has(clips)) duraciones.set(clips, duracionProyecto({ clips }));
  return duraciones.get(clips);
}

/** ¿Hay algo montado en alguna secuencia? (la abierta puede estar vacía y las demás no). */
export const hayMontaje = (p) => !!p?.clips?.length || !!p?.secuencias?.some((s) => s?.clips?.length);

/**
 * Abre otra secuencia: guarda la que se deja y saca la que se abre, con los medios que dependen del lienzo
 * (colores y texturas) a su tamaño y las secuencias que lleve dentro al día.
 */
export function activarSecuencia(p, id) {
  const destino = p.secuencias?.find((s) => s.id === id);
  if (!destino || id === p.secuencia) return p;
  const secuencias = p.secuencias.map((s) => (s.id === p.secuencia ? { ...sinContenido(s), ...contenido(p) } : s === destino ? sinContenido(s) : s));
  return alDia(incluidosAlFormato(raiz(p, destino, secuencias, id)));
}

/** El proyecto como si estuviera abierta esa secuencia (para exportarla sin moverse de donde se está). */
export const proyectoDe = (p, id) => (id ? activarSecuencia(p, id) : p);

// ── Crear, duplicar, ordenar y borrar ─────────────────────────────────
const vacia = (formato, fps) => ({ formato, fps, pistas: proyectoVacio().pistas, clips: [], ducking: true });
/** «Reel», «Reel 2», «Reel 3»… el primero que no esté. */
export function nombreLibreDe(p, base) {
  const usados = new Set((p.secuencias ?? []).map((s) => s.nombre));
  let n = base;
  for (let i = 2; usados.has(n); i++) n = `${base} ${i}`;
  return n;
}

/**
 * Secuencia nueva detrás de la abierta (sin abrirla), vacía o con lo que se le dé (`clips`, `pistas`…). Devuelve { proyecto, id }.
 * @param {any} [op]
 */
export function nuevaSecuencia(p0, { nombre, formato, fps, ...suyo } = {}) {
  const p = conSecuencias(p0);
  const id = nuevoId('s');
  const s = { id, nombre: nombre?.trim() || nombreLibreDe(p, `Secuencia ${p.secuencias.length + 1}`), ...contenido({ ...vacia(formato ?? p.formato, fps ?? p.fps), ...suyo }) };
  const i = p.secuencias.findIndex((x) => x.id === p.secuencia);
  return { proyecto: { ...p, secuencias: [...p.secuencias.slice(0, i + 1), s, ...p.secuencias.slice(i + 1)] }, id };
}

export function renombrarSecuencia(p, id, nombre) {
  const n = String(nombre ?? '').trim();
  if (!n || !p.secuencias?.some((s) => s.id === id && s.nombre !== n)) return p;
  const q = { ...p, secuencias: p.secuencias.map((s) => (s.id === id ? { ...s, nombre: n } : s)) };
  const m = q.medios[idMedioDe(id)];
  return m ? { ...q, medios: { ...q.medios, [idMedioDe(id)]: { ...m, nombre: n } } } : q;
}

/** Lleva la secuencia `id` al sitio `hueco` (0 = la primera) de la lista de ahora. */
export function ordenarSecuencia(p, id, hueco) {
  const i = p.secuencias?.findIndex((s) => s.id === id) ?? -1;
  if (i < 0) return p;
  const secuencias = [...p.secuencias];
  const [s] = secuencias.splice(i, 1);
  secuencias.splice(Math.max(0, Math.min(secuencias.length, hueco > i ? hueco - 1 : hueco)), 0, s);
  return secuencias.every((x, j) => x === p.secuencias[j]) ? p : { ...p, secuencias };
}

/** Dónde está puesta una secuencia: [{ id, nombre, clips }]. */
export function usosDe(p, id) {
  const medio = idMedioDe(id);
  return listaSecuencias(p)
    .map(({ id: k, nombre }) => {
      const cs = contenidoDe(p, k).clips.filter((c) => c.medio === medio);
      return { id: k, nombre, clips: new Set(cs.map((c) => c.enlace || c.id)).size };
    })
    .filter((x) => x.clips);
}

/** Fuera de Medios y de todas las secuencias (y de sus versiones de «Edita con IA»). */
export function quitarMedio(p, medioId) {
  const { [medioId]: _fuera, ...medios } = p.medios;
  const sin = (clips) => (clips?.some((c) => c.medio === medioId) ? clips.filter((c) => c.medio !== medioId) : clips);
  const limpia = (s) => {
    const cambios = {};
    if (s.clips && sin(s.clips) !== s.clips) cambios.clips = sin(s.clips);
    if (s.versiones?.some((v) => sin(v.clips) !== v.clips)) cambios.versiones = s.versiones.map((v) => ({ ...v, clips: sin(v.clips) }));
    return Object.keys(cambios).length ? { ...s, ...cambios } : s;
  };
  return { ...limpia(p), medios, ...(p.secuencias ? { secuencias: p.secuencias.map(limpia) } : {}) };
}

/** Borra una secuencia y los clips que la usan en las demás. La última no se puede borrar. */
export function borrarSecuencia(p, id) {
  const i = p.secuencias?.findIndex((s) => s.id === id) ?? -1;
  if (i < 0 || p.secuencias.length < 2) return p;
  let q = id === p.secuencia ? activarSecuencia(p, (p.secuencias[i + 1] ?? p.secuencias[i - 1]).id) : p;
  q = { ...q, secuencias: q.secuencias.filter((s) => s.id !== id) };
  return q.medios[idMedioDe(id)] || usosDe(q, id).length ? quitarMedio(q, idMedioDe(id)) : q;
}

/**
 * Copia de una secuencia, en su formato o en otro. `medir`: ver enFormato. Devuelve { proyecto, id }.
 * @param {{ nombre?: string, formato?: any, fps?: number, medir?: ((q: any, c: any) => any) | null }} [op]
 */
export function duplicarSecuencia(p0, id, { nombre, formato, fps, medir } = {}) {
  const p = conSecuencias(p0);
  const de = contenidoDe(p, id ?? p.secuencia) ?? p;
  const era = p.secuencias.find((s) => s.id === (id ?? p.secuencia))?.nombre ?? 'Secuencia';
  // Las versiones de «Edita con IA» se quedan en la original: la copia parte de lo que se ve.
  const { versiones: _v, versionActiva: _a, ...suyo } = contenido(de);
  return nuevaSecuencia(p, { ...enFormato(p, suyo, formato ?? de.formato, fps ?? de.fps, medir), nombre: nombre || nombreLibreDe(p, `${era} copia`) });
}

// ── Una dentro de otra ────────────────────────────────────────────────
/** El medio con el que se pone una secuencia en otra: uno por secuencia. */
export const idMedioDe = (secuencia) => `sec-${secuencia}`;
export const esSecuencia = (m) => !!m?.secuencia;

const usados = new WeakMap();
/** Los medios que usan unos clips (también los de dentro de los gráficos). */
export function mediosDe(clips) {
  let s = usados.get(clips);
  if (!s) {
    s = new Set();
    for (const c of clips) {
      if (c.medio) s.add(c.medio);
      if (c.grafico) for (const id of mediosDeGrafico(c.grafico)) s.add(id);
    }
    usados.set(clips, s);
  }
  return s;
}
/** Las secuencias que lleva dentro, directamente. */
const hijas = (p, id) => {
  const s = contenidoDe(p, id);
  return s ? [...mediosDe(s.clips)].map((k) => p.medios[k]?.secuencia).filter(Boolean) : [];
};

/** Niveles que tiene cada secuencia contando las de dentro (1 = ninguna dentro): Map id → n. Infinity si lleva a un círculo. */
export function honduras(p) {
  const hechas = new Map();
  const abiertas = new Set();
  const medir = (id) => {
    if (hechas.has(id)) return hechas.get(id);
    if (abiertas.has(id)) return Infinity;
    abiertas.add(id);
    const h = 1 + Math.max(0, ...hijas(p, id).map(medir));
    abiertas.delete(id);
    hechas.set(id, h);
    return h;
  };
  for (const s of p.secuencias ?? []) medir(s.id);
  return hechas;
}
const conAnidadas = (p) => !!p.secuencias?.length && Object.values(p.medios).some(esSecuencia);

/** Por qué no puede quedar así el proyecto (un círculo o demasiadas unas dentro de otras), o null. */
export function problemaAnidado(p) {
  if (!conAnidadas(p)) return null;
  const hs = honduras(p);
  const peor = Math.max(...hs.values());
  if (peor <= PROFUNDIDAD) return null;
  if (peor < Infinity) return `Hay demasiadas secuencias unas dentro de otras (como mucho, ${PROFUNDIDAD}).`;
  const nombre = (id) => p.secuencias.find((s) => s.id === id)?.nombre ?? '';
  const culpable = hijas(p, p.secuencia).find((x) => x !== p.secuencia && hs.get(x) === Infinity);
  return culpable && !hijas(p, p.secuencia).includes(p.secuencia)
    ? `«${nombre(culpable)}» ya lleva dentro «${nombre(p.secuencia)}»: si la pones aquí, darían vueltas la una dentro de la otra.`
    : `«${nombre(p.secuencia)}» no se puede poner dentro de sí misma.`;
}

/** Un proyecto dañado, sin los clips que harían un círculo (o demasiados niveles). Uno bueno sale igual. */
export function sinCirculos(p) {
  while (problemaAnidado(p)) {
    const hs = honduras(p);
    const { id } = p.secuencias.reduce((a, b) => (hs.get(b.id) >= hs.get(a.id) ? b : a));
    const limpia = (s) => ({ ...s, clips: s.clips.filter((c) => ![...mediosDe([c])].some((k) => p.medios[k]?.secuencia)) });
    p = id === p.secuencia ? limpia(p) : { ...p, secuencias: p.secuencias.map((s) => (s.id === id ? limpia(s) : s)) };
  }
  return p;
}

const huellas = new WeakMap();
const huellaDe = (xs) => {
  if (!huellas.has(xs)) huellas.set(xs, huellaTexto(JSON.stringify(xs)));
  return huellas.get(xs);
};
/** Huella de todo lo que se ve y se oye en una secuencia: da nombre a su copia ligera. */
export function claveSecuencia(p, id, hechas = new Map(), camino = []) {
  if (hechas.has(id)) return hechas.get(id);
  const s = contenidoDe(p, id);
  if (!s || camino.includes(id)) return 'nada';
  const medios = [...mediosDe(s.clips)].sort().map((k) => {
    const m = p.medios[k];
    if (!m) return [k];
    if (m.secuencia) return [k, claveSecuencia(p, m.secuencia, hechas, [...camino, id])];
    // (el tamaño de un color o una textura es el del lienzo de quien lo usa, no el de la secuencia abierta)
    return m.incluido ? [k, m.incluido] : [k, m.ruta, m.clave, m.tipo, m.duracion, m.ancho, m.alto, m.fps, m.vozLimpia ?? null];
  });
  const clave = `sec${huellaTexto(JSON.stringify([VERSION, s.formato, s.fps, s.master ?? 1, s.ducking !== false, huellaDe(s.pistas), huellaDe(s.clips), p.estilos, p.modoSubtitulos ?? null, medios]))}`;
  hechas.set(id, clave);
  return clave;
}

/** El medio de una secuencia, tal como está ahora (null si no existe). */
export function medioSecuencia(p, id, hechas = new Map()) {
  const s = contenidoDe(p, id);
  const nombre = p.secuencias?.find((x) => x.id === id)?.nombre;
  if (!s || nombre === undefined) return null;
  const { w, h } = FORMATOS[s.formato];
  return { ruta: '', nombre, tipo: 'video', duracion: duracionDe(s.clips), ancho: w, alto: h, fps: s.fps, audio: true, codec: 'secuencia', log: false, clave: claveSecuencia(p, id, hechas), secuencia: id };
}

/** Un medio del proyecto; si es el de una secuencia que aún no se ha puesto en ningún sitio, se hace. */
export const medioDe = (p, medioId) => p.medios[medioId] ?? (medioId?.startsWith('sec-') ? medioSecuencia(p, medioId.slice(4)) : null) ?? undefined;
/** El proyecto con ese medio apuntado. */
export function conMedioDe(p, medioId) {
  const m = p.medios[medioId] ? null : medioDe(p, medioId);
  return m ? { ...p, medios: { ...p.medios, [medioId]: m } } : p;
}

/** Pone al día los medios de las secuencias que se ven en la abierta (duración, tamaño y huella). */
export function alDia(p) {
  if (!p.secuencias?.length) return p;
  const hechas = new Map();
  let medios = null;
  for (const k of mediosDe(p.clips)) {
    const m = p.medios[k];
    const n = m?.secuencia ? medioSecuencia(p, m.secuencia, hechas) : null;
    if (n && Object.keys(n).some((x) => n[x] !== m[x])) (medios ??= { ...p.medios })[k] = n;
  }
  return medios ? { ...p, medios } : p;
}

/**
 * El proyecto listo para pintarlo: cada secuencia que lleva dentro, con su montaje en `compuesto` (como un
 * clip unido, pero con sus textos y su mezcla). Los clips que piden más de lo que dura la de dentro acaban
 * donde acaba ella, y los de una secuencia que ya no existe o que haría un círculo no salen.
 */
export function resolverSecuencias(p) {
  if (!conAnidadas(p)) return p;
  const claves = new Map();
  const hechos = new Map();
  const montar = (q, camino) => {
    const medios = {};
    const fuera = new Set();
    for (const k of mediosDe(q.clips)) {
      const m = p.medios[k];
      if (!m) continue;
      if (!m.secuencia) medios[k] = q.medios[k] ?? m;
      else {
        const n = resuelto(m.secuencia, camino);
        if (n) medios[k] = n;
        else fuera.add(k);
      }
    }
    return { medios, clips: hastaElFinal(q.clips.filter((c) => !fuera.has(c.medio)), medios, q.fps) };
  };
  const resuelto = (id, camino) => {
    if (hechos.has(id)) return hechos.get(id);
    const s = contenidoDe(p, id);
    if (!s || camino.includes(id) || camino.length > PROFUNDIDAD) return null;
    const suyos = incluidosAlFormato({ formato: s.formato, medios: Object.fromEntries([...mediosDe(s.clips)].filter((k) => p.medios[k]).map((k) => [k, p.medios[k]])) }).medios;
    const { medios, clips } = montar({ clips: s.clips, fps: s.fps, medios: suyos }, [...camino, id]);
    const m = {
      ...medioSecuencia(p, id, claves),
      compuesto: { version: 1, secuencia: true, formato: s.formato, fps: s.fps, origen: 0, pistas: s.pistas, clips, medios, estilos: p.estilos, ...(p.modoSubtitulos ? { modoSubtitulos: p.modoSubtitulos } : {}), ...(p.look !== undefined ? { look: p.look } : {}), ...(s.master !== undefined ? { master: s.master } : {}), ducking: s.ducking !== false },
    };
    hechos.set(id, m);
    return m;
  };
  const { medios, clips } = montar(p, p.secuencia ? [p.secuencia] : []);
  const { secuencias: _s, ...resto } = p;
  return { ...resto, clips, medios: { ...p.medios, ...medios } };
}
/** Los clips de una secuencia que ahora dura menos, cortados donde acaba. */
function hastaElFinal(clips, medios, fps) {
  if (!clips.some((c) => medios[c.medio]?.secuencia)) return clips;
  return clips.flatMap((c) => {
    const m = medios[c.medio];
    if (!m?.secuencia) return [c];
    if (c.in >= m.duracion - 1e-6) return [];
    if (c.congelado) return [c];
    const cabe = localDeFuente(c, m.duracion);
    return cabe >= c.dur - 0.5 / fps ? [c] : cabe < 0.5 / fps ? [] : [{ ...c, dur: aFotograma(cabe, fps) }];
  });
}
/** En el segundo `t`, ¿ya se ha acabado la secuencia que enseña el clip? (la vista previa deja de verlo, como la exportación). */
export const agotada = (c, m, t) => !!m?.secuencia && !c.congelado && t - c.start >= localDeFuente(c, m.duracion) - 1e-3;

// ── Sacar un trozo a otra secuencia y meter lo elegido en una ─────────
/** El clip por un lado por el que se ha cortado: sin su entrada (o su salida), que era del borde que ya no tiene. */
function cortado(c0, lado) {
  const c = { ...sinBorde(c0, lado) };
  if (c.transicion?.[lado]) {
    const { [lado]: _q, ...resto } = c.transicion;
    if (Object.keys(resto).length) c.transicion = resto;
    else delete c.transicion;
  }
  delete c[lado === 'entra' ? 'fundidoEntra' : 'fundidoSale'];
  return c;
}
/** Un texto al que se le han quitado `d` s del principio: cada palabra sigue entrando cuando se dice. */
function adelantado(c, antes, d) {
  const out = { ...c };
  if (c.grafico) out.grafico = moverTiemposGrafico(c.grafico, -d, c.dur);
  else if (c.texto) {
    const tope = Math.max(0, c.dur - 0.05);
    out.tiempos = tiemposDePalabras(antes).map((w) => Math.max(0, Math.min(tope, w.s - d)));
    if (c.finPalabras) out.finPalabras = Object.fromEntries(Object.entries(c.finPalabras).map(([i, v]) => [i, Math.max(0.05, v - d)]));
  }
  return out;
}

/** Lo que hay entre `a` y `b`, con todas sus pistas y empezando en 0: el contenido de una secuencia nueva. */
export function contenidoDelTramo(p, a, b) {
  const antes = new Map(p.clips.map((c) => [c.id, c]));
  const todas = new Set(p.pistas.map((t) => t.id));
  const clips = quitarRangos(p.clips, [[0, a], [b, Math.max(b + 1, duracionProyecto(p) + 1)]], todas)
    .map((c) => ({ ...c, start: aFotograma(c.start, p.fps), dur: aFotograma(c.dur, p.fps) }))
    .filter((c) => c.dur > 0.5 / p.fps)
    .map((c) => {
      const o = antes.get(c.id);
      if (!o) return c;
      if (o.start < a - 1e-6) c = cortado(!o.medio ? adelantado(c, o, a - o.start) : c, 'entra');
      if (fin(o) > b + 1e-6) c = cortado(c, 'sale');
      return c;
    });
  const marcadores = (p.marcadores ?? []).filter((k) => k.t >= a && k.t < b).map((k) => ({ ...k, t: aFotograma(k.t - a, p.fps) }));
  return { ...mezclaDe(p), clips, ...(marcadores.length ? { marcadores } : {}) };
}
const mezclaDe = (p) => {
  const { formato, fps, pistas, ducking, sonoridad, limitador, master } = p;
  return contenido({ formato, fps, pistas: pistas.map((t) => (t.bloqueada ? { ...t, bloqueada: false } : t)), ducking, sonoridad, limitador, master });
};

/** Los clips elegidos (con su sonido o su vídeo enlazado), empezando en 0. null si no hay ninguno. */
export function contenidoDeSeleccion(p, ids) {
  const todos = enlazados(p.clips, new Set(ids));
  const clips = p.clips.filter((c) => todos.has(c.id));
  if (!clips.length) return null;
  const origen = Math.min(...clips.map((c) => c.start));
  // (los que empiezan en el origen quedan en 0 exacto)
  return { contenido: { ...mezclaDe(p), clips: clips.map((c) => ({ ...c, start: aFotograma(c.start - origen, p.fps) })) }, clips, origen, final: Math.max(...clips.map(fin)) };
}

/**
 * «Meter en una secuencia» (el Nest de Premiere): lo elegido pasa a una secuencia nueva y en su sitio queda un
 * clip con ella y su sonido. Devuelve { proyecto, id, ids (los clips nuevos), aviso } o { error }.
 */
export function anidar(p0, ids, { nombre } = {}) {
  const s = contenidoDeSeleccion(p0, ids);
  if (!s) return { error: 'Elige antes los clips que quieres meter.' };
  const tipo = new Map(p0.pistas.map((t) => [t.id, t]));
  const deTipo = (x) => s.clips.filter((c) => tipo.get(c.pista)?.tipo === x);
  const [video, audio] = [deTipo('video'), deTipo('audio')];
  if (deTipo('texto').length && !video.length) return { error: 'Una secuencia es opaca: con solo textos o gráficos taparía el vídeo de debajo con negro. Elige también el vídeo.' };
  if (s.clips.some((c) => tipo.get(c.pista)?.bloqueada)) return { error: 'Alguno de esos clips está en una pista bloqueada.' };
  const r = nuevaSecuencia(p0, { ...s.contenido, nombre: nombre || nombreLibreDe(p0, 'Secuencia anidada') });
  let p = r.proyecto;
  const dentro = new Set(s.clips.map((c) => c.id));
  p = conMedioDe({ ...p, clips: p.clips.filter((c) => !dentro.has(c.id)) }, idMedioDe(r.id));
  const dur = s.final - s.origen;
  const enlace = video.length && audio.length ? nuevoId('e') : undefined;
  const nuevos = [];
  const poner = (clase, cs, preferida) => {
    if (!cs.length) return;
    // En la pista de más abajo de las que se han quitado; si ahí queda algo en medio, en otra.
    const suyas = p.pistas.filter((t) => t.tipo === clase && cs.some((c) => c.pista === t.id));
    let pista = suyas.find(preferida) ?? (clase === 'video' ? suyas[suyas.length - 1] : suyas[0]);
    if (ocupada(p, pista.id, s.origen, s.final)) {
      const libre = suyas.find((t) => !ocupada(p, t.id, s.origen, s.final));
      if (libre) pista = libre;
      else {
        const n = nuevaPista(p, clase, pista.id);
        const papel = pista.papel;
        p = n.p;
        pista = p.pistas.find((t) => t.id === n.id);
        if (papel && pista.papel !== papel) p = { ...p, pistas: p.pistas.map((t) => (t.id === pista.id ? { ...t, papel } : t)) };
      }
    }
    const c = { id: nuevoId('c'), medio: idMedioDe(r.id), pista: pista.id, start: s.origen, in: 0, dur, volumen: 1, escala: 1, x: 0, y: 0, ...(enlace ? { enlace } : {}) };
    nuevos.push(c);
    p = { ...p, clips: [...p.clips, c] };
  };
  poner('video', video, () => false);
  poner('audio', audio, (t) => t.papel === 'voz');
  // Donde lo elegido no tiene vídeo, la secuencia es negra y taparía lo que haya debajo sin elegir.
  const v = nuevos.find((c) => tipo.get(c.pista)?.tipo === 'video' || p.pistas.find((t) => t.id === c.pista)?.tipo === 'video');
  const debajo = new Set(v ? p.pistas.slice(p.pistas.findIndex((t) => t.id === v.pista) + 1).filter((t) => t.tipo !== 'audio' && !t.oculta).map((t) => t.id) : []);
  const tapa = p.clips.some((c) => debajo.has(c.pista) && c.start < s.final - 1e-3 && fin(c) > s.origen + 1e-3);
  return { proyecto: p, id: r.id, ids: nuevos.map((c) => c.id), aviso: tapa ? 'Ojo: una secuencia es opaca. Lo que tenía debajo y no has elegido ya no se ve (⌘Z lo deshace).' : '' };
}

// ── A otro formato ────────────────────────────────────────────────────
/** Donde se lee bien un texto (partes del lienzo): en 9:16, lo que no tapa Instagram, centrado; en los demás, un 5 % de margen. */
export function zonaDeTextos(formato) {
  if (formato !== '9:16') return { x0: 0.05, x1: 0.95, y0: 0.05, y1: 0.95 };
  const { w, h } = FORMATOS[formato];
  const { arriba, abajo, derecha } = ZONA_SEGURA_REEL;
  return { x0: derecha / w, x1: 1 - derecha / w, y0: arriba / h, y1: 1 - abajo / h };
}

/**
 * El contenido de una secuencia en otro formato y a otros fps:
 * - Los clips que llenaban el lienzo lo llenan (centrados en lo mismo que se veía); los que se veían enteros,
 *   enteros; los pequeños, del mismo ancho que antes y en el mismo sitio.
 * - Los textos y gráficos quedan dentro de la zona segura: `medir(contenido, clip)` da el recuadro que ocupa
 *   cada uno en el lienzo nuevo sin contar su x ni su y (partes del lienzo) o null si no hay que tocarlo.
 * @param {((q: any, c: any) => any) | null} [medir]
 */
export function enFormato(p, suyo, formato, fps = suyo.fps, medir = null) {
  let s = fps === suyo.fps ? suyo : aFps(suyo, fps);
  if (formato === s.formato) return s;
  const [de, a] = [FORMATOS[s.formato], FORMATOS[formato]];
  s = { ...s, formato };
  const tipo = new Map(s.pistas.map((t) => [t.id, t.tipo]));
  s.clips = s.clips.map((c) => {
    const m = p.medios[c.medio];
    return tipo.get(c.pista) === 'video' && m?.ancho && m?.alto && !m.incluido ? reencuadrar(c, m, de, a) : c;
  });
  if (medir) {
    const zona = zonaDeTextos(formato);
    const q = { ...p, ...s };
    s.clips = s.clips.map((c) => {
      const caja = tipo.get(c.pista) === 'texto' ? medir(q, c) : null;
      return caja ? encajarTexto(q, c, caja, zona) : c;
    });
  }
  return s;
}

function aFps(s, fps) {
  const f = (t) => aFotograma(t, fps);
  const rango = s.rango && Object.fromEntries(Object.entries(s.rango).map(([k, t]) => [k, f(t)]));
  return {
    ...s,
    fps,
    clips: s.clips.map((c) => ({ ...c, start: f(c.start), dur: Math.max(1 / fps, f(fin(c)) - f(c.start)) })),
    ...(s.marcadores ? { marcadores: s.marcadores.map((k) => ({ ...k, t: f(k.t) })) } : {}),
    ...(rango ? { rango } : {}),
  };
}

const lim = (x, a, b) => Math.min(b, Math.max(a, x));
/** Zoom y sitio en un segundo del bruto (sin él, al empezar el clip). */
const enc = (c, t) => {
  if (t !== undefined) return { escala: valorEn(c, 'escala', t), x: valorEn(c, 'x', t), y: valorEn(c, 'y', t) };
  const { escala = 1, x = 0, y = 0 } = encuadreEn(c, 0);
  return { escala, x, y };
};
const conClaves = (c, ks) => (c.claves ? { claves: { ...c.claves, ...ks } } : {});
/** Un vídeo o una foto, del lienzo `de` al lienzo `a`. */
export function reencuadrar(c, m, de, a) {
  const g = dimsGiradas(m, c);
  // Lo que mide a zoom 1 (llenando el lienzo), en partes del ancho y del alto del lienzo.
  const lados = ({ w, h }) => {
    const k = Math.max(w / g.ancho, h / g.alto);
    return [(g.ancho * k) / w, (g.alto * k) / h];
  };
  const [[aw, ah], [bw, bh]] = [lados(de), lados(a)];
  const claves = ['escala', 'x', 'y'].flatMap((k) => c.claves?.[k]?.map((q) => q.t) ?? []);
  const estados = [enc(c), ...claves.map((t) => enc(c, t))];
  const llenaba = estados.every((e) => (aw * e.escala - 1) / 2 - Math.abs(e.x) > -0.01 && (ah * e.escala - 1) / 2 - Math.abs(e.y) > -0.01);
  const e0 = estados[0];
  const entero = !llenaba && !claves.length && Math.abs(Math.max(aw, ah) * e0.escala - 1) < 0.02 && Math.abs(e0.x) + Math.abs(e0.y) < 0.02;
  const kz = llenaba ? 1 : entero ? 1 / Math.max(bw, bh) / e0.escala : Math.min(aw / bw, ah / bh);
  // Lo que estaba en el centro del lienzo sigue en el centro.
  const [kx, ky] = llenaba ? [bw / aw, bh / ah] : [1, 1];
  const tope = (v, lado, escala) => {
    if (!llenaba) return v;
    const sobra = Math.max(0, (lado * escala - 1) / 2);
    return lim(v, -sobra, sobra);
  };
  const escalaEn = (t) => enc(c, t).escala * kz;
  const mueve = (k, lado) => c.claves?.[k]?.map((q) => ({ ...q, v: tope(q.v * (k === 'x' ? kx : ky), lado, escalaEn(q.t)) }));
  const [cx, cy] = [mueve('x', bw), mueve('y', bh)];
  const out = { ...c };
  if ((c.escala ?? 1) * kz !== (c.escala ?? 1)) out.escala = (c.escala ?? 1) * kz;
  if (c.x) out.x = tope(c.x * kx, bw, escalaEn());
  if (c.y) out.y = tope(c.y * ky, bh, escalaEn());
  Object.assign(out, conClaves(c, { ...(cx ? { x: cx } : {}), ...(cy ? { y: cy } : {}), ...(c.claves?.escala && kz !== 1 ? { escala: c.claves.escala.map((q) => ({ ...q, v: q.v * kz })) } : {}) }));
  // Las zonas desenfocadas tapan algo de la imagen: van con ella, no con el lienzo.
  if (c.desenfoque?.zonas?.length) {
    const llevar = (r, t) => {
      const [v0, v1] = [enc(c, t), enc(out, t)];
      const [fx, fy] = [(bw * v1.escala) / (aw * v0.escala), (bh * v1.escala) / (ah * v0.escala)];
      return { ...r, x: 0.5 + v1.x + (r.x - 0.5 - v0.x) * fx, y: 0.5 + v1.y + (r.y - 0.5 - v0.y) * fy, w: r.w * fx, h: r.h * fy };
    };
    out.desenfoque = { ...c.desenfoque, zonas: c.desenfoque.zonas.map((z) => ({ ...llevar(z), ...(z.claves ? { claves: z.claves.map((k) => llevar(k, k.t)) } : {}) })) };
  }
  return out;
}

/** Un texto o gráfico que ocupa `caja` (sin su x ni su y), dentro de `zona`: se encoge si no cabe y se mueve lo justo. */
export function encajarTexto(p, c, caja, zona) {
  const e = encuadreTexto(c, (c.dur ?? 0) / 2);
  // En los textos normales la escala fija ya va dentro del recuadro medido.
  const porDentro = escalaPorDentro(p, c) && !c.claves?.escala?.length;
  const s = porDentro ? 1 : (e.escala ?? 1);
  const [w, h] = [caja.w * s * (c.escalaX ?? 1), caja.h * s * (c.escalaY ?? 1)];
  const k = Math.min(1, (zona.x1 - zona.x0) / w, (zona.y1 - zona.y0) / h);
  const [cx, cy] = [caja.x + caja.w / 2 + (e.x ?? 0), caja.y + caja.h / 2 + (e.y ?? 0)];
  const dx = lim(cx, zona.x0 + (w * k) / 2, zona.x1 - (w * k) / 2) - cx;
  const dy = lim(cy, zona.y0 + (h * k) / 2, zona.y1 - (h * k) / 2) - cy;
  const quieto = k > 0.999 && Math.abs(dx) < 5e-4 && Math.abs(dy) < 5e-4;
  if (quieto && !c.cajaTexto) return c;
  const out = { ...c };
  // El recuadro guardado era el del otro lienzo. Encogido, hace falta para que lo haga desde su centro.
  if (c.cajaTexto || (k <= 0.999 && !porDentro)) out.cajaTexto = porDentro && k <= 0.999 ? { x: caja.x + (caja.w * (1 - k)) / 2, y: caja.y + (caja.h * (1 - k)) / 2, w: caja.w * k, h: caja.h * k } : caja;
  if (quieto) return out;
  const suma = (prop, d) => {
    if (Math.abs(d) < 5e-4) return;
    out[prop] = (c[prop] ?? 0) + d;
    if (c.claves?.[prop]?.length) out.claves = { ...out.claves, [prop]: c.claves[prop].map((q) => ({ ...q, v: q.v + d })) };
  };
  suma('x', dx);
  suma('y', dy);
  if (k <= 0.999) {
    out.escala = (c.escala ?? 1) * k;
    if (c.claves?.escala?.length) out.claves = { ...out.claves, escala: c.claves.escala.map((q) => ({ ...q, v: q.v * k })) };
  }
  return out;
}
