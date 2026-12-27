// Un proyecto .aifyfilm es un archivo como otro cualquiera: puede venir de otra persona, estar a medias o
// traer números absurdos. Aquí se deja en lo que @Film sabe tratar antes de que llegue a la interfaz, a
// ffmpeg o a los nombres de la caché. Un proyecto normal sale igual (los mismos objetos, sin copiarlos).
import { GANANCIA_MAX } from './mezcla.mjs';
import { FORMATOS } from './modelo.mjs';

export const LIMITES = {
  clips: 60_000,
  pistas: 500,
  medios: 20_000,
  segundos: 24 * 3600, // más de un día de montaje no es un montaje
  lado: 65_536, // px de una foto o un vídeo
  ladoIncluido: 8192, // px de lo que se pinta aquí (colores y texturas): se reserva entero en memoria
  unidos: 8, // clips unidos dentro de clips unidos
  secuencias: 200,
  hondo: 60, // objetos dentro de objetos
  nombre: 500,
};

const objeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const suyo = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/g;

/** Texto de una línea, sin caracteres de control. */
export const textoLlano = (x, max = LIMITES.nombre) => (typeof x === 'string' || typeof x === 'number' ? String(x).replace(CONTROL, ' ').slice(0, max) : '');

/**
 * Un id (de clip, pista, medio, efecto…) sin nada que signifique algo en HTML, en CSS o en una ruta: acaban en
 * el `id` de los filtros SVG y en `url(#…)`. Los normales no cambian; el mismo id da siempre el mismo.
 */
export const idSano = (x) => textoLlano(x, 160).replace(/[<>"'`&\\/()]/g, '_');

/** La clave de un medio da nombre a sus archivos de la caché: nunca una carpeta ni un «..». */
export function claveSana(x) {
  const k = (typeof x === 'string' ? x : '').replace(/[^\w.-]/g, '_').replace(/\.{2,}/g, '_').replace(/^\./, '_').slice(0, 120);
  return k || 'sin-clave';
}

/** Un archivo del Mac, con la ruta entera. Lo demás («http://…», «concat:…», «-i»…) ffmpeg lo entendería como otra cosa. */
export const esRutaLocal = (r) => typeof r === 'string' && r.startsWith('/') && r.length < 4096 && !r.includes('\0');
export const esLook = (r) => esRutaLocal(r) && /\.(cube|ffgraph)$/i.test(r);
export const esFuente = (r) => esRutaLocal(r) && /\.(ttf|otf|ttc|otc|woff2?|dfont)$/i.test(r);

/** Cambia en `o` los campos que `cambios` da distintos; si no cambia nada, devuelve el mismo objeto. `undefined` = fuera. */
function con(o, cambios) {
  let out = o;
  for (const [k, v] of Object.entries(cambios)) {
    if (v === o[k] && (v !== undefined || !suyo(o, k))) continue;
    if (out === o) out = { ...o };
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out;
}
const lista = (xs, fn) => {
  let igual = true;
  const out = [];
  for (const x of xs) {
    const y = fn(x);
    if (y !== x) igual = false;
    if (y !== null) out.push(y);
  }
  return igual ? xs : out;
};
/** Un número, o `si` cuando no lo es. Se recorta a ±max. */
const num = (x, si, max = 1e9) => (typeof x === 'number' && Number.isFinite(x) ? (Math.abs(x) > max ? Math.sign(x) * max : x) : si);

/** Fuera las llaves que tocan el prototipo, y un tope de anidado (lo de dentro de un gráfico es libre). */
function sinTrampas(x, hondo = 0) {
  if (!x || typeof x !== 'object') return x;
  if (hondo > LIMITES.hondo) throw new Error('El proyecto está dañado: tiene demasiadas cosas unas dentro de otras.');
  if (Array.isArray(x)) {
    const y = x.map((v) => sinTrampas(v, hondo + 1));
    return y.some((v, i) => v !== x[i]) ? y : x;
  }
  let out = x;
  for (const k of Object.keys(x)) {
    const mala = k === '__proto__' || k === 'constructor' || k === 'prototype';
    const v = mala ? undefined : sinTrampas(x[k], hondo + 1);
    if (!mala && v === x[k]) continue;
    if (out === x) out = { ...x };
    if (mala) delete out[k];
    else out[k] = v;
  }
  return out;
}

const NUMEROS_CLIP = ['volumen', 'fundidoEntra', 'fundidoSale', 'escala', 'x', 'y', 'rot', 'giro', 'escalaX', 'escalaY', 'opacidad', 'radio', 'obturador'];
const conId = (e) => (objeto(e) ? con(e, { ...(suyo(e, 'id') ? { id: idSano(e.id) } : {}), ...(suyo(e, 'efecto') && typeof e.efecto === 'string' ? { efecto: idSano(e.efecto) } : {}) }) : null);

function sanearEstilo(e) {
  if (!objeto(e)) return undefined;
  return con(e, {
    ...(suyo(e, 'fuente') ? { fuente: textoLlano(e.fuente, 120).replace(/,/g, ' ') || 'Helvetica Neue' } : {}),
    ...(suyo(e, 'archivoFuente') ? { archivoFuente: esFuente(e.archivoFuente) ? e.archivoFuente : null } : {}),
    ...(suyo(e, 'tamano') ? { tamano: Math.max(1, num(e.tamano, 64, 4000)) } : {}),
  });
}

const sanearEstilos = (es) => (objeto(es) ? con(es, Object.fromEntries(Object.entries(es).map(([k, e]) => [k, sanearEstilo(e)]))) : undefined);

function sanearClaves(ks) {
  if (!objeto(ks)) return undefined;
  const cambios = {};
  for (const [k, v] of Object.entries(ks)) {
    const k2 = k.startsWith('fx.') ? idSano(k) : k;
    const v2 = Array.isArray(v) ? lista(v, (x) => (objeto(x) && Number.isFinite(x.t) ? x : null)) : undefined;
    if (k2 !== k) cambios[k] = undefined;
    cambios[k2] = v2;
  }
  return con(ks, cambios);
}

/** Un clip que se puede montar, o null si no tiene una duración que lo sea. */
function sanearClip(c) {
  if (!objeto(c)) return null;
  const S = LIMITES.segundos;
  const dur = num(c.dur, -1, S);
  if (dur < 0) return null;
  const cambios = { id: idSano(c.id), medio: idSano(c.medio), pista: idSano(c.pista), start: num(c.start, 0, S), in: num(c.in, 0, S), dur };
  for (const k of NUMEROS_CLIP) if (suyo(c, k)) cambios[k] = num(c[k], undefined, 1e6);
  if (suyo(c, 'enlace')) cambios.enlace = c.enlace ? idSano(c.enlace) : undefined;
  if (suyo(c, 'look')) cambios.look = esLook(c.look) ? c.look : undefined;
  if (suyo(c, 'texto') && typeof c.texto !== 'string') cambios.texto = typeof c.texto === 'number' ? String(c.texto) : undefined;
  if (suyo(c, 'claves')) cambios.claves = sanearClaves(c.claves);
  if (suyo(c, 'estilo')) cambios.estilo = sanearEstilo(c.estilo);
  for (const k of ['pila', 'mascaras']) if (suyo(c, k)) cambios[k] = Array.isArray(c[k]) ? lista(c[k], conId) : undefined;
  if (objeto(c.grafico?.datos) && typeof c.grafico.datos.medios === 'string') {
    const medios = c.grafico.datos.medios.split(',').map(idSano).join(',');
    if (medios !== c.grafico.datos.medios) cambios.grafico = { ...c.grafico, datos: { ...c.grafico.datos, medios } };
  }
  return con(c, cambios);
}

// La misma secuencia puesta en muchos sitios es el mismo objeto: se mira una vez.
const yaSaneados = new WeakMap();
/** Una ganancia (0 a +12 dB), o nada si no es un número. */
const ganancia = (x) => {
  const g = num(x, undefined);
  return g === undefined ? undefined : Math.max(0, Math.min(GANANCIA_MAX, g));
};
/** Lo que se pone en el mezclador a cada pista (shared/mezcla.mjs). */
const mezclaSana = (t) => ({
  ...(suyo(t, 'volumen') ? { volumen: ganancia(t.volumen) } : {}),
  ...(suyo(t, 'pan') ? { pan: num(t.pan, undefined, 100) } : {}),
  ...(suyo(t, 'solo') ? { solo: t.solo === true || undefined } : {}),
});

const TIPOS_MEDIO = ['video', 'audio', 'imagen'];
/** Un medio cuya ruta y cuya clave se pueden usar. Con otra ruta que no sea un archivo del Mac se queda sin ella (se ve como que falta). */
export function sanearMedio(m, unido = 0) {
  if (!objeto(m)) return null;
  const lado = m.incluido ? LIMITES.ladoIncluido : LIMITES.lado;
  const cambios = {
    ruta: esRutaLocal(m.ruta) ? m.ruta : '',
    tipo: TIPOS_MEDIO.includes(m.tipo) ? m.tipo : 'video',
    clave: claveSana(m.clave),
  };
  if (suyo(m, 'nombre')) cambios.nombre = textoLlano(m.nombre);
  for (const [k, si, max] of [['duracion', 0, 7 * LIMITES.segundos], ['ancho', 0, lado], ['alto', 0, lado], ['fps', 30, 1000]]) if (suyo(m, k)) cambios[k] = Math.max(0, num(m[k], si, max));
  if (suyo(m, 'vozLimpia')) cambios.vozLimpia = esRutaLocal(m.vozLimpia) ? m.vozLimpia : undefined;
  if (suyo(m, 'incluido')) cambios.incluido = objeto(m.incluido) ? m.incluido : undefined;
  // Otra secuencia del proyecto, puesta como un clip (shared/secuencias.mjs).
  if (suyo(m, 'secuencia')) cambios.secuencia = m.secuencia ? idSano(m.secuencia) : undefined;
  if (suyo(m, 'compuesto')) {
    if (yaSaneados.has(m)) return yaSaneados.get(m);
    if (unido >= LIMITES.unidos) throw new Error('El proyecto tiene demasiados clips unidos unos dentro de otros.');
    cambios.compuesto = objeto(m.compuesto)
      ? con(sanearMontaje(m.compuesto, unido + 1), { origen: num(m.compuesto.origen, 0, LIMITES.segundos), ...(suyo(m.compuesto, 'estilos') ? { estilos: sanearEstilos(m.compuesto.estilos) } : {}) })
      : undefined;
  }
  const out = con(m, cambios);
  if (m.secuencia && m.compuesto) yaSaneados.set(m, out).set(out, out);
  return out;
}

/** Lo que comparten un proyecto, una versión y un clip unido: formato, fps, medios, pistas y clips. */
function sanearMontaje(p, unido = 0) {
  const cambios = {};
  if (suyo(p, 'formato')) cambios.formato = typeof p.formato === 'string' && suyo(FORMATOS, p.formato) ? p.formato : '9:16';
  if (suyo(p, 'fps')) cambios.fps = num(p.fps, 30) >= 1 && num(p.fps, 30) <= 240 ? num(p.fps, 30) : 30;
  if (suyo(p, 'medios')) {
    const medios = objeto(p.medios) ? p.medios : {};
    if (Object.keys(medios).length > LIMITES.medios) throw new Error(`El proyecto tiene demasiados medios (más de ${LIMITES.medios}).`);
    const m2 = {};
    for (const [k, m] of Object.entries(medios)) {
      const k2 = idSano(k);
      if (k2 !== k) m2[k] = undefined;
      m2[k2] = sanearMedio(m, unido) ?? undefined;
    }
    cambios.medios = con(medios, m2);
  }
  if (suyo(p, 'pistas')) {
    const pistas = Array.isArray(p.pistas) ? p.pistas : [];
    if (pistas.length > LIMITES.pistas) throw new Error(`El proyecto tiene demasiadas pistas (más de ${LIMITES.pistas}).`);
    cambios.pistas = lista(pistas, (t) => (objeto(t) && ['video', 'audio', 'texto'].includes(t.tipo) ? con(t, { id: idSano(t.id), ...(suyo(t, 'nombre') ? { nombre: textoLlano(t.nombre) || undefined } : {}), ...mezclaSana(t) }) : null));
  }
  if (suyo(p, 'clips')) {
    const clips = Array.isArray(p.clips) ? p.clips : [];
    if (clips.length > LIMITES.clips) throw new Error(`El proyecto tiene demasiados clips (más de ${LIMITES.clips}).`);
    cambios.clips = lista(clips, sanearClip);
  }
  return con(p, cambios);
}

/**
 * El proyecto, listo para abrirlo o exportarlo. Lanza un error que se entiende si no es un proyecto o si es
 * tan grande que colgaría la app; lo que no vale (una ruta que no es de un archivo, un número que no lo es)
 * se quita o vuelve a lo de fábrica.
 */
export function sanearProyecto(p0) {
  if (!objeto(p0)) throw new Error('Esto no es un proyecto de @Film.');
  const p = sinTrampas(p0);
  const cambios = {};
  if (suyo(p, 'nombre')) cambios.nombre = textoLlano(p.nombre) || undefined;
  for (const k of ['cliente', 'plantilla']) if (suyo(p, k)) cambios[k] = typeof p[k] === 'string' ? textoLlano(p[k]) : p[k] == null ? p[k] : null;
  if (suyo(p, 'look')) cambios.look = p.look == null || esLook(p.look) ? p.look : null;
  if (suyo(p, 'master')) cambios.master = ganancia(p.master);
  if (suyo(p, 'version')) cambios.version = num(p.version, 1);
  if (suyo(p, 'estilos')) cambios.estilos = sanearEstilos(p.estilos);
  if (suyo(p, 'secuencias')) cambios.secuencias = sanearSecuencias(p.secuencias);
  if (suyo(p, 'secuencia')) cambios.secuencia = p.secuencia ? idSano(p.secuencia) : undefined;
  return con(con(sanearMontaje(p), sanearResto(p)), cambios);
}

/** Lo que además del montaje es de cada secuencia: versiones, marcadores, tramo marcado y nota. */
function sanearResto(p) {
  const cambios = {};
  if (suyo(p, 'nota')) cambios.nota = typeof p.nota === 'string' ? p.nota.slice(0, 20_000) : undefined;
  if (Array.isArray(p.versiones)) cambios.versiones = lista(p.versiones, (v) => (objeto(v) ? con(sanearMontaje(v), suyo(v, 'id') ? { id: idSano(v.id) } : {}) : null));
  if (Array.isArray(p.marcadores)) cambios.marcadores = lista(p.marcadores, (m) => (objeto(m) && Number.isFinite(m.t) ? conId(m) : null));
  return cambios;
}

/** Las secuencias del proyecto, con ids distintos. La abierta solo lleva id y nombre: su montaje es el del proyecto. */
function sanearSecuencias(ss) {
  if (!Array.isArray(ss)) return undefined;
  if (ss.length > LIMITES.secuencias) throw new Error(`El proyecto tiene demasiadas secuencias (más de ${LIMITES.secuencias}).`);
  const vistas = new Set();
  return lista(ss, (s) => {
    if (!objeto(s)) return null;
    const id = idSano(s.id);
    if (!id || vistas.has(id)) return null;
    vistas.add(id);
    const cambios = { id, nombre: textoLlano(s.nombre, 120) || 'Secuencia' };
    if (suyo(s, 'rango')) cambios.rango = objeto(s.rango) ? s.rango : undefined;
    for (const k of ['ducking', 'sonoridad']) if (suyo(s, k) && typeof s[k] !== 'boolean') cambios[k] = undefined;
    for (const k of ['limitador', 'duracionObjetivo']) if (suyo(s, k)) cambios[k] = num(s[k], undefined, LIMITES.segundos);
    if (suyo(s, 'master')) cambios.master = ganancia(s.master);
    return con(con(sanearMontaje(s), sanearResto(s)), cambios);
  });
}
