// Unir clips. Dos casos:
// - Trozos seguidos del mismo bruto (un clip cortado antes, con el mismo tramo continuo y la misma
//   velocidad): vuelven a ser un clip normal con los ajustes del primero.
// - Lo demás: un clip compuesto. Su «bruto» es un pequeño montaje guardado dentro del proyecto
//   (los clips de vídeo elegidos de una pista y su sonido enlazado, con sus looks, keyframes,
//   velocidades y fundidos) en un medio con `compuesto`. En el montaje se comporta como un clip
//   de un medio más: velocidad, keyframes, look, fundidos, ⌘T. «Separar» devuelve los clips.
//
// El compuesto lleva todo lo que necesita para verse (sus clips, sus pistas y una copia de los
// medios que usan), así que la vista previa lo puede pintar a un archivo intermedio y la
// exportación lo monta dentro de su grafo sin mirar el resto del proyecto.

import { unirBordes } from './bordes.mjs';
import { GANANCIA_MAX, volumenPista } from './mezcla.mjs';
import { FORMATOS, clipsDeOtras, enlazados, fin, finFuente, nuevoId, normalizarVelocidad, proyectoVacio } from './modelo.mjs';

const tipoPista = (p, c) => p.pistas.find((t) => t.id === c.pista)?.tipo;

/** Huella corta del contenido (cyrb53, sin dependencias: vale en la interfaz y en Node). */
export function huellaTexto(s) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export const esCompuesto = (m) => !!m?.compuesto;

/** Mismo ritmo (para unir trozos sin cambiar cómo se ven). */
const mismaVelocidad = (a, b) => {
  const x = normalizarVelocidad(a);
  const y = normalizarVelocidad(b);
  return JSON.stringify([x.velocidad ?? null, x.claves?.velocidad ?? null]) === JSON.stringify([y.velocidad ?? null, y.claves?.velocidad ?? null]);
};

/** Los clips (ordenados) son trozos seguidos del mismo bruto: continuos en el montaje y en el bruto. */
export function sonTrozosSeguidos(clips, fps) {
  if (clips.length < 2) return false;
  const o = [...clips].sort((a, b) => a.start - b.start);
  return o.every((c, i) => {
    if (!i) return true;
    const a = o[i - 1];
    return c.medio === a.medio && c.pista === a.pista && Math.abs(c.start - fin(a)) < 0.5 / fps && Math.abs(c.in - finFuente(a)) < 0.5 / fps && mismaVelocidad(a, c);
  });
}

/** Une trozos seguidos en uno: el primero con la duración de todos (y el fundido de salida del último). */
function unirTrozos(grupo) {
  const o = [...grupo].sort((a, b) => a.start - b.start);
  const primero = normalizarVelocidad(o[0]);
  const ultimo = o[o.length - 1];
  const out = { ...primero, dur: fin(ultimo) - primero.start };
  const entra = o[0].transicion?.entra;
  const sale = ultimo.transicion?.sale;
  if (entra || sale) out.transicion = { ...(entra ? { entra } : {}), ...(sale ? { sale } : {}) };
  else delete out.transicion;
  if (ultimo.fundidoSale) out.fundidoSale = ultimo.fundidoSale;
  else delete out.fundidoSale;
  return unirBordes(out, o[0], ultimo);
}

/**
 * Une los clips `ids` (vídeo de una sola pista, con su sonido enlazado; o trozos de audio seguidos).
 * Devuelve { proyecto, ids (lo que queda seleccionado), aviso, medio? (id del compuesto nuevo) }
 * o { error }.
 */
export function unirClips(p, ids, { fps = p.fps } = {}) {
  const sel = p.clips.filter((c) => ids.has(c.id) && tipoPista(p, c) !== 'texto' && p.medios[c.medio]);
  if (sel.length < 2) return { error: 'Elige al menos dos clips de vídeo o de audio.' };
  const video = sel.filter((c) => tipoPista(p, c) === 'video');
  const pistasVideo = new Set(video.map((c) => c.pista));
  if (pistasVideo.size > 1) return { error: 'Elige clips de una sola pista de vídeo.' };
  // Un clip unido se lleva una copia de lo de dentro, y una secuencia es siempre la misma en todas partes.
  const conSecuencia = sel.some((c) => p.medios[c.medio].secuencia);
  // Con su sonido o vídeo enlazado.
  const todos = p.clips.filter((c) => enlazados(p.clips, new Set(sel.map((x) => x.id))).has(c.id));
  const porPista = new Map();
  for (const c of todos) (porPista.get(c.pista) || porPista.set(c.pista, []).get(c.pista)).push(c);

  // 1. Trozos seguidos del mismo bruto, en cada pista: un clip normal.
  if ([...porPista.values()].every((g) => sonTrozosSeguidos(g, fps))) {
    const quitar = new Set(todos.map((c) => c.id));
    const nuevos = [...porPista.values()].map(unirTrozos);
    const n = [...porPista.values()][0].length;
    return {
      proyecto: { ...p, clips: [...p.clips.filter((c) => !quitar.has(c.id)), ...nuevos] },
      ids: nuevos.map((c) => c.id),
      aviso: `${n} trozos seguidos del mismo bruto, otra vez en un clip. Se queda con los ajustes del primero (encuadre, color, look y keyframes).`,
    };
  }
  if (conSecuencia) return { error: 'Una secuencia no se puede unir a otros clips: elígelos y usa «Meter en una secuencia».' };
  if (!video.length || [...porPista.keys()].some((id) => p.pistas.find((t) => t.id === id)?.tipo !== 'video' && p.pistas.find((t) => t.id === id)?.tipo !== 'audio'))
    return { error: 'Para unir sonidos sueltos tienen que ser trozos seguidos del mismo bruto.' };
  if (video.length < 2) return { error: 'Elige al menos dos clips de vídeo de la misma pista.' };

  // 2. Clip compuesto con los clips de vídeo de la pista y su sonido.
  const pv = [...pistasVideo][0];
  const origen = Math.min(...todos.map((c) => c.start));
  const final = Math.max(...todos.map(fin));
  const dentro = new Set(todos.map((c) => c.id));
  // Nada más en esas pistas entre medias (se quedaría debajo o encima del compuesto).
  const otro = p.clips.find((c) => !dentro.has(c.id) && porPista.has(c.pista) && c.start < final - 1e-3 && fin(c) > origen + 1e-3);
  if (otro) return { error: 'Entre los clips elegidos hay otros clips en esas pistas: elígelos también o muévelos antes de unir.' };
  const { w: W, h: H } = FORMATOS[p.formato] || FORMATOS['9:16'];
  const usados = new Set(todos.map((c) => c.medio));
  const medios = Object.fromEntries([...usados].map((id) => [id, p.medios[id]]));
  // El sonido unido va a la primera de sus pistas de audio, que ya le pone su volumen y su panorámica: de las
  // otras se guarda solo la diferencia de volumen (y su panorámica, si la de esa pista está en el centro).
  const pistaAudio = p.pistas.find((t) => t.id === todos.find((c) => tipoPista(p, c) === 'audio')?.pista);
  const mezclaDentro = (t) => {
    const { volumen: _v, pan, solo: _s, ...resto } = t;
    if (t.tipo !== 'audio' || t.id === pistaAudio?.id) return resto;
    const g = volumenPista(pistaAudio) > 0 ? Math.min(GANANCIA_MAX, volumenPista(t) / volumenPista(pistaAudio)) : 1;
    return { ...resto, ...(g !== 1 ? { volumen: g } : {}), ...(pan && !pistaAudio?.pan ? { pan } : {}) };
  };
  const pistas = p.pistas.filter((t) => porPista.has(t.id)).map((t) => ({ ...mezclaDentro(t), oculta: false, muda: false, bloqueada: false }));
  const compuesto = {
    version: 1,
    formato: p.formato,
    fps,
    origen,
    pistas,
    clips: todos.map((c) => JSON.parse(JSON.stringify(c))),
    medios,
  };
  const audio = todos.some((c) => tipoPista(p, c) === 'audio' && p.medios[c.medio]?.audio);
  const idMedio = nuevoId('m');
  const medio = {
    ruta: '',
    nombre: `Unidos · ${video.length} clips`,
    tipo: 'video',
    duracion: final - origen,
    ancho: W,
    alto: H,
    fps,
    audio,
    codec: 'compuesto',
    log: false,
    clave: `cmp${huellaTexto(JSON.stringify(compuesto))}`,
    compuesto,
  };
  const enlace = audio ? nuevoId('e') : undefined;
  const cv = { id: nuevoId('c'), medio: idMedio, pista: pv, start: origen, in: 0, dur: final - origen, volumen: 1, escala: 1, x: 0, y: 0, ...(enlace ? { enlace } : {}) };
  const nuevos = [cv];
  if (audio) {
    const pa = todos.find((c) => tipoPista(p, c) === 'audio')?.pista;
    nuevos.push({ id: nuevoId('c'), medio: idMedio, pista: pa, start: origen, in: 0, dur: final - origen, volumen: 1, escala: 1, x: 0, y: 0, enlace });
  }
  return {
    proyecto: { ...p, medios: { ...p.medios, [idMedio]: medio }, clips: [...p.clips.filter((c) => !dentro.has(c.id)), ...nuevos] },
    ids: nuevos.map((c) => c.id),
    medio: idMedio,
    aviso: `${video.length} clips unidos en uno: ahora la velocidad, los keyframes y el look van sobre todos a la vez. «Separar» los devuelve como estaban.`,
  };
}

/**
 * Separa un clip compuesto: vuelven sus clips (con su sonido) tal cual, movidos lo que se haya
 * movido el compuesto. Lo que se le hubiera puesto al compuesto (velocidad, keyframes, recortes) se
 * pierde. Devuelve { proyecto, ids } o { error }.
 */
export function separarCompuesto(p, id) {
  const c = p.clips.find((x) => x.id === id);
  const m = c && p.medios[c.medio];
  if (!m?.compuesto) return { error: 'Ese clip no es un clip unido.' };
  const comp = m.compuesto;
  const quitar = new Set(p.clips.filter((x) => x.medio === c.medio && (x.id === c.id || (c.enlace && x.enlace === c.enlace))).map((x) => x.id));
  // Lo que se ha movido el compuesto (su segundo 0 está en start − in, sin velocidad).
  const desp = c.start - c.in - comp.origen;
  const existe = new Set(p.pistas.map((t) => t.id));
  const vueltos = comp.clips.map((x) => {
    const y = JSON.parse(JSON.stringify(x));
    if (Math.abs(desp) > 1e-9) y.start = x.start + desp;
    if (!existe.has(y.pista)) y.pista = c.pista;
    return y;
  });
  const clips = [...p.clips.filter((x) => !quitar.has(x.id)), ...vueltos];
  const medios = { ...p.medios };
  if (![...clips, ...clipsDeOtras(p)].some((x) => x.medio === c.medio)) delete medios[c.medio];
  // Los medios de dentro, por si el proyecto ya no los tiene.
  for (const [k, v] of Object.entries(comp.medios || {})) if (!medios[k]) medios[k] = v;
  return { proyecto: { ...p, medios, clips }, ids: vueltos.map((x) => x.id) };
}

/**
 * El montaje de dentro de un compuesto, listo para la exportación (empieza en 0, sin normalizar el volumen).
 * Una secuencia (shared/secuencias.mjs) lleva además sus textos y la música que baja con su voz; la sonoridad
 * final y el limitador son del vídeo que se exporta, una sola vez.
 */
export function proyectoCompuesto(m) {
  const comp = m.compuesto;
  const base = proyectoVacio('compuesto');
  return {
    ...base,
    formato: comp.formato,
    fps: comp.fps,
    medios: comp.medios,
    pistas: comp.pistas,
    clips: comp.clips.map((c) => ({ ...c, start: c.start - comp.origen })),
    ducking: comp.secuencia ? comp.ducking !== false : false,
    ...(comp.secuencia && comp.master !== undefined ? { master: comp.master } : {}), // (el de esa secuencia, no el de la de fuera)
    sonoridad: false,
    sfx: [],
    ...(comp.secuencia ? { estilos: { ...base.estilos, ...comp.estilos }, ...(comp.modoSubtitulos ? { modoSubtitulos: comp.modoSubtitulos } : {}), ...(comp.look !== undefined ? { look: comp.look } : {}) } : {}),
  };
}
