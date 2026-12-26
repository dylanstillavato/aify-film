// Modelo de @Film compartido por la interfaz (React) y el proceso principal (exportación).
// Todo en segundos. Un clip ocupa [start, start + dur) en la línea de tiempo y lee
// [in, finFuente(c)) de su medio (= [in, in + dur) a velocidad normal).

import { sanearProyecto } from './sanear.mjs';
import { sinBorde } from './bordes.mjs';
import { clipConTiempos, normalizarLamina } from './lamina.mjs';
import { audioAbajo, sinNombreDeAntes } from './pistas.mjs';
import { ordenDeAntes } from './capas.mjs';
import { alDia as secuenciasAlDia, enOrden, sinCirculos } from './secuencias.mjs';
import { baseFx, deProp, ponerBaseFx, propsFx } from './pila.mjs';
import { alQuitar, curvaVelocidad, esCurvaNueva, insertarClave, integralPeso, limitarValor, MARGEN_SALTO, pesoCurva } from './curvas.mjs';

/** Formatos de salida. */
export const FORMATOS = {
  '9:16': { w: 1080, h: 1920, nombre: '9:16 Reel / TikTok' },
  '16:9': { w: 1920, h: 1080, nombre: '16:9 YouTube' },
  '4:3': { w: 1440, h: 1080, nombre: '4:3 Instagram' },
};

/** Zona segura de Reels sobre 1080×1920 (memoria: feedback_reels_ig_safe_zone). */
export const ZONA_SEGURA_REEL = { arriba: 220, abajo: 400, derecha: 140 };

/** Papel de cada pista de audio: la copia limpia solo lleva «voz». */
export const PAPELES_AUDIO = ['voz', 'musica', 'sfx'];

let contador = 0;
export function nuevoId(prefijo = 'x') {
  contador += 1;
  return `${prefijo}${Date.now().toString(36)}${contador.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function proyectoVacio(nombre = 'Sin título') {
  return {
    // 2 = la escala de los bloques y los gráficos (`clip.escala`) se ve; 3 = el orden de las pistas
    // es el de la pantalla (shared/capas.mjs) y los nombres de las pistas son automáticos.
    version: 3,
    nombre,
    formato: '9:16',
    fps: 30,
    cliente: null,
    medios: {},
    plantilla: null,
    reglasIA: [],
    ducking: true,
    estilos: estilosPorDefecto(),
    pistas: [
      { id: 't2', tipo: 'texto', papel: 'titulo', oculta: false, bloqueada: false },
      { id: 't1', tipo: 'texto', papel: 'subtitulo', oculta: false, bloqueada: false },
      { id: 'v2', tipo: 'video', oculta: false, bloqueada: false },
      { id: 'v1', tipo: 'video', oculta: false, bloqueada: false },
      { id: 'a1', tipo: 'audio', papel: 'voz', muda: false, bloqueada: false },
      { id: 'a2', tipo: 'audio', papel: 'musica', muda: false, bloqueada: false },
      { id: 'a3', tipo: 'audio', papel: 'sfx', muda: false, bloqueada: false },
    ],
    clips: [],
  };
}

/** Estilo de texto neutro (lo cambia la plantilla del cliente). Tamaños en px sobre 1080 de ancho. */
export function estilosPorDefecto() {
  return {
    subtitulo: { fuente: 'Helvetica Neue', archivoFuente: null, tamano: 64, color: '#FFFFFF', colorDestacado: '#C6FF3D', mayusculas: false, posicionY: 0.68, caja: null, contorno: { color: '#000000', grosor: 4 }, sombra: true, brillo: false, ancho: 0.84 },
    titulo: { fuente: 'Helvetica Neue', archivoFuente: null, tamano: 84, color: '#FFFFFF', colorDestacado: '#C6FF3D', mayusculas: true, posicionY: 0.22, caja: { color: '#000000', opacidad: 0.55 }, contorno: null, sombra: false, brillo: false, ancho: 0.84, duracion: 2.5 },
  };
}

/** Pone al día un proyecto guardado con una versión anterior (sin pistas de texto, etc.). */
export function normalizarProyecto(p0) {
  const p = sanearProyecto(p0); // puede venir de otra persona o estar dañado
  const base = proyectoVacio(p.nombre);
  const out = { ...base, ...p, estilos: { ...base.estilos, ...(p.estilos || {}) } };
  // Antes de que el orden de las pistas fuera el de la pantalla (versión 3), los textos iban siempre
  // encima de los vídeos: se colocan así (y entre ellos, como se pintaban) para que se vea igual.
  const sinOrden = (p.version ?? 1) < 3;
  const alDia = (q) => {
    if (!sinOrden) return { ...q, pistas: audioAbajo(q.pistas) };
    const faltan = base.pistas.filter((t) => t.tipo === 'texto' && !q.pistas.some((x) => x.id === t.id));
    const orden = { texto: 0, video: 1, audio: 2 };
    const pistas = [...faltan, ...q.pistas].sort((a, b) => orden[a.tipo] - orden[b.tipo]).map(sinNombreDeAntes);
    return { ...q, ...ordenDeAntes({ ...q, pistas }) };
  };
  // Las rampas de velocidad de antes pasan a claves de velocidad (se ven igual y se pueden retocar).
  // Antes de los keyframes de textos (versión 1), la escala fija de un bloque o de un gráfico no
  // hacía nada: se quita, para que esos proyectos se vean igual.
  const vieja = (p.version ?? 1) < 2;
  const alAbrir = (clips, pistas) => clips.map((c) => normalizarVelocidad(disenoSano(vieja ? sinEscalaMuerta(c, pistas, out.estilos) : c)));
  const deAntes = out.pistas; // las versiones sin pistas propias usaban estas
  const montaje = ({ pistas, clips }) => {
    const q = alDia({ estilos: out.estilos, medios: out.medios, pistas, clips: alAbrir(clips, pistas) });
    return { pistas: q.pistas, clips: q.clips };
  };
  const versionesDe = (s, pistas) => (Array.isArray(s.versiones) ? { versiones: s.versiones.map((v) => (Array.isArray(v?.clips) ? { ...v, ...montaje({ pistas: v.pistas || pistas, clips: v.clips }) } : v)) } : {});
  Object.assign(out, montaje({ pistas: deAntes, clips: out.clips || [] }), versionesDe(out, deAntes));
  out.clips = repararEnlaces(out.clips);
  out.version = 3;
  return conSusSecuencias(out, (s) => {
    const pistas = s.pistas?.length ? s.pistas : base.pistas;
    const m = montaje({ pistas, clips: s.clips || [] });
    return { ...s, formato: s.formato ?? base.formato, fps: s.fps ?? base.fps, ...m, clips: repararEnlaces(m.clips), ...versionesDe(s, pistas) };
  });
}
/** Las demás secuencias (shared/secuencias.mjs), al día una por una. Con una sola, el proyecto de siempre. */
function conSusSecuencias(out, alDia) {
  if (!Array.isArray(out.secuencias) || !out.secuencias.length) {
    delete out.secuencias;
    delete out.secuencia;
    return out;
  }
  let abierta = out.secuencia;
  const dentro = out.secuencias.some((s) => s.id === abierta);
  if (!dentro) {
    // La lista no dice cuál es la abierta (archivo a medias): lo que se ve es una más.
    abierta = nuevoId('s');
    out.secuencias = [{ id: abierta, nombre: 'Secuencia' }, ...out.secuencias];
  }
  out.secuencia = abierta;
  // (la abierta, por si trae un montaje: el bueno es el del proyecto)
  out.secuencias = out.secuencias.map((s) => (s.id === abierta ? { id: s.id, nombre: s.nombre } : alDia(s)));
  return secuenciasAlDia(sinCirculos(enOrden(out)));
}
/** Un diseño (grafico.lamina) se limpia al abrir: puede venir de un archivo de fuera. */
const disenoSano = (c) => (c?.grafico?.tipo === 'diseno' ? { ...c, grafico: { ...c.grafico, datos: c.grafico.datos || {}, lamina: normalizarLamina(c.grafico.lamina) } } : c);
function sinEscalaMuerta(c, pistas, estilos) {
  if ((c.escala ?? 1) === 1 || c.claves?.escala?.length) return c;
  const pista = pistas.find((t) => t.id === c.pista);
  if (pista?.tipo !== 'texto') return c;
  const bloque = pista.papel !== 'titulo' && !!(c.estilo ?? estilos?.subtitulo)?.bloques;
  if (!c.grafico && !bloque) return c;
  const { escala: _e, ...resto } = c;
  return resto;
}

export const fin = (c) => c.start + c.dur;

export function duracionProyecto(p) {
  return p.clips.reduce((m, c) => Math.max(m, fin(c)), 0);
}

/** Pistas de vídeo de abajo arriba (la última del array de pistas de vídeo es la de abajo). */
export function pistasVideoAbajoArriba(p) {
  return p.pistas.filter((t) => t.tipo === 'video').reverse();
}

export function clipsDePista(p, pistaId) {
  return p.clips.filter((c) => c.pista === pistaId).sort((a, b) => a.start - b.start);
}

export function clipEn(p, pistaId, t) {
  return p.clips.find((c) => c.pista === pistaId && t >= c.start - 1e-6 && t < fin(c) - 1e-6) || null;
}

/** Redondea un tiempo al fotograma más cercano. */
export function aFotograma(t, fps) {
  return Math.round(t * fps) / fps;
}

/** Los clips de las demás secuencias del proyecto (las que no están abiertas). */
export const clipsDeOtras = (p) => (p.secuencias ?? []).flatMap((s) => s.clips ?? []);

/** Puntos de edición (inicios y finales de clips) ordenados y sin repetir. */
export function puntosDeEdicion(p) {
  const s = new Set([0]);
  for (const c of p.clips) {
    s.add(+c.start.toFixed(4));
    s.add(+fin(c).toFixed(4));
  }
  return [...s].sort((a, b) => a - b);
}

/**
 * Sobrescribe [desde, hasta) en una pista: recorta, parte o quita lo que hay debajo,
 * como en Resolve. `excluir` = ids que no se tocan (los que se están colocando).
 * Devuelve la lista nueva de clips del proyecto.
 */
export function sobrescribir(clips, pistaId, desde, hasta, excluir = new Set()) {
  const out = [];
  for (let c of clips) {
    if (c.pista !== pistaId || excluir.has(c.id) || fin(c) <= desde + 1e-6 || c.start >= hasta - 1e-6) {
      out.push(c);
      continue;
    }
    c = normalizarVelocidad(c);
    // (si se parte en dos, la entrada se queda en el primer trozo y la salida en el segundo)
    const dos = c.start < desde - 1e-6 && fin(c) > hasta + 1e-6;
    // Trozo de antes
    if (c.start < desde - 1e-6) out.push({ ...(dos ? sinBorde(c, 'sale') : c), dur: desde - c.start });
    // Trozo de después
    if (fin(c) > hasta + 1e-6) {
      const corte = hasta - c.start;
      out.push({ ...(dos ? sinBorde(c, 'entra') : c), id: c.start < desde - 1e-6 ? nuevoId('c') : c.id, start: hasta, in: inTrasCorte(c, corte), dur: c.dur - corte });
    }
  }
  return out;
}

/** Parte un clip en el instante t de la línea de tiempo. Devuelve [izquierda, derecha] o null. */
export function partir(c0, t) {
  if (t <= c0.start + 1e-3 || t >= fin(c0) - 1e-3) return null;
  const c = normalizarVelocidad(c0);
  const izq = { ...c, dur: t - c.start };
  const der = { ...c, id: nuevoId('c'), start: t, in: inTrasCorte(c, t - c.start), dur: fin(c) - t };
  // Los fundidos se quedan en su borde: el de entrada en la izquierda, el de salida en la derecha.
  if (c.transicion) {
    const { entra, sale } = c.transicion;
    if (entra) izq.transicion = { entra };
    else delete izq.transicion;
    if (sale) der.transicion = { sale };
    else delete der.transicion;
  }
  return [sinBorde(izq, 'sale'), sinBorde(der, 'entra')];
}

/** Clips enlazados (vídeo + su audio) con el mismo `enlace`. */
export function enlazados(clips, ids) {
  // Solo el vídeo y el audio que van a la vez: los trozos de un clip cortado ya no se arrastran
  // entre sí aunque arrastren el mismo enlace de antes (cortes de silencios, muletillas…).
  const elegidos = clips.filter((c) => ids.has(c.id) && c.enlace);
  const out = new Set(ids);
  for (const c of clips) {
    if (!c.enlace || out.has(c.id)) continue;
    if (elegidos.some((e) => e.enlace === c.enlace && e.pista !== c.pista && c.start < e.start + e.dur - 1e-3 && e.start < c.start + c.dur - 1e-3)) out.add(c.id);
  }
  return out;
}

/**
 * Repara los enlaces: cada pareja vídeo + audio que va a la vez se queda con su propio enlace.
 * Los trozos de un clip cortado que compartían enlace reciben uno nuevo cada uno.
 */
export function repararEnlaces(clips) {
  const porEnlace = new Map();
  for (const c of clips) if (c.enlace) (porEnlace.get(c.enlace) || porEnlace.set(c.enlace, []).get(c.enlace)).push(c);
  const nuevo = new Map(); // id → enlace
  for (const [enlace, grupo] of porEnlace) {
    if (grupo.length <= 2 && new Set(grupo.map((c) => c.pista)).size === grupo.length) continue;
    const pendientes = [...grupo].sort((a, b) => a.start - b.start);
    let primero = true;
    while (pendientes.length) {
      const c = pendientes.shift();
      const pareja = pendientes.filter((o) => o.pista !== c.pista && o.start < c.start + c.dur - 1e-3 && c.start < o.start + o.dur - 1e-3);
      const id = primero ? enlace : nuevoId('e');
      primero = false;
      if (!pareja.length) {
        nuevo.set(c.id, undefined); // trozo suelto: sin enlace
        continue;
      }
      // Su pareja: la que más se solapa.
      const solape = (o) => Math.min(c.start + c.dur, o.start + o.dur) - Math.max(c.start, o.start);
      const o = pareja.sort((a, b) => solape(b) - solape(a))[0];
      pendientes.splice(pendientes.indexOf(o), 1);
      nuevo.set(c.id, id);
      nuevo.set(o.id, id);
    }
  }
  if (!nuevo.size) return clips;
  return clips.map((c) => (nuevo.has(c.id) ? { ...c, enlace: nuevo.get(c.id) } : c));
}

/** Ruta legible de tiempo: 00:01:02:15 (hh:mm:ss:ff). */
export function timecode(t, fps = 30) {
  const tot = Math.max(0, Math.round(t * fps));
  const ff = tot % fps;
  const s = Math.floor(tot / fps);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}:${p(ff)}`;
}

/**
 * Quita tramos [a, b) de la línea de tiempo y cierra el hueco (ripple) en todas las pistas
 * de `pistas` (las no bloqueadas): lo que cae dentro se va, lo que lo cruza se parte y lo de
 * después se adelanta. Es lo que hace «cortar por el texto». Rangos en tiempo de línea.
 */
export function quitarRangos(clips, rangos, pistas) {
  const orden = unirRangos(rangos).sort((x, y) => y[0] - x[0]); // de atrás adelante
  let out = clips;
  for (const [a, b] of orden) {
    const d = b - a;
    const nuevos = [];
    for (let c of out) {
      if (!pistas.has(c.pista)) {
        nuevos.push(c);
        continue;
      }
      const f = fin(c);
      if (f <= a + 1e-6) nuevos.push(c); // antes
      else if (c.start >= b - 1e-6) nuevos.push({ ...c, start: c.start - d }); // después
      else {
        // Cruza el tramo: queda lo de antes de a y lo de después de b (pegado en a).
        c = normalizarVelocidad(c);
        const dos = c.start < a - 1e-6 && f > b + 1e-6;
        if (c.start < a - 1e-6) nuevos.push({ ...(dos ? sinBorde(c, 'sale') : c), dur: a - c.start });
        if (f > b + 1e-6) {
          const corte = b - c.start;
          nuevos.push({ ...(dos ? sinBorde(c, 'entra') : c), id: c.start < a - 1e-6 ? nuevoId('c') : c.id, start: a, in: inTrasCorte(c, corte), dur: f - b });
        }
      }
    }
    out = nuevos;
  }
  return out;
}

/** Une rangos que se tocan o se solapan. */
export function unirRangos(rangos) {
  const r = rangos.filter(([a, b]) => b - a > 1e-4).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const x of r) {
    if (out.length && x[0] <= out[out.length - 1][1] + 1e-4) out[out.length - 1][1] = Math.max(out[out.length - 1][1], x[1]);
    else out.push(x);
  }
  return out;
}

/** Muletillas que se pueden quitar sin cambiar el sentido. */
export const MULETILLAS = /^(e+h*|e+m+|m+|a+h+|u+m+|eh+m+|ehm+)$/i;

/**
 * Palabras del montaje en tiempo de línea: las de los clips de las pistas de voz, con su
 * clip y su tiempo en la línea. `textos` = { [claveMedio]: [{ s, e, t }] } en tiempo del archivo.
 */
export function palabrasDelMontaje(p, textos) {
  const voz = new Set(p.pistas.filter((t) => t.tipo === 'audio' && t.papel === 'voz').map((t) => t.id));
  const out = [];
  for (const c of p.clips.filter((x) => voz.has(x.pista)).sort((x, y) => x.start - y.start)) {
    const m = p.medios[c.medio];
    const ws = m && textos[m.clave];
    if (!ws) continue;
    for (const w of ws) {
      const mitad = (w.s + w.e) / 2;
      if (mitad < c.in || mitad >= finFuente(c)) continue;
      const s = Math.max(c.start, c.start + localDeFuente(c, w.s));
      const e = Math.min(fin(c), c.start + localDeFuente(c, w.e));
      out.push({ s, e, t: w.t, clip: c.id });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/**
 * Inicio (s, relativo al clip) de cada palabra de un texto, para el karaoke.
 * Usa los tiempos guardados al generar los subtítulos si el texto no ha cambiado
 * de número de palabras; si no, reparte el clip a partes iguales.
 */
export function tiemposDePalabras(clip) {
  const fichas = (clip.texto || '').split(/\s+/).filter(Boolean);
  if (Array.isArray(clip.tiempos) && clip.tiempos.length === fichas.length) return fichas.map((t, i) => ({ t, s: clip.tiempos[i] }));
  const paso = (clip.dur || 1) / Math.max(1, fichas.length);
  return fichas.map((t, i) => ({ t, s: i * paso }));
}

/** Escala del «pop» de entrada en el fotograma n desde que aparece el texto (3 fotogramas). */
export const POP = [1.16, 1.07, 1.02];

/** El proyecto con una plantilla aplicada (formato, estilos, color, reglas para la IA y destino). */
export function conPlantilla(p, pl, reglasGlobales = []) {
  const { modo, palabras, notas: _n, ...sub } = pl.subtitulos;
  return {
    ...p,
    plantilla: pl.id,
    formato: pl.formato,
    cliente: pl.destinoLinea,
    reglasIA: [...reglasGlobales, ...(pl.reglasIA || [])],
    look: pl.look,
    modoSubtitulos: { modo, palabras: palabras || 3 },
    estilos: { subtitulo: sub, titulo: pl.hook },
    ...(pl.sfxMomentos ? { sfx: { ...(p.sfx || {}), ...pl.sfxMomentos } } : {}),
    ...(pl.ducking !== undefined ? { ducking: pl.ducking } : {}),
    clips: p.clips.map((c) => (p.medios[c.medio]?.tipo === 'video' && !p.medios[c.medio].secuencia ? { ...c, look: pl.look || undefined } : c)),
  };
}

/**
 * Pone los medios uno detrás de otro en V1 (los vídeos con su audio enlazado en la pista de voz;
 * el audio suelto, en la de música). `medios` = [[id, medio], …] en el orden del montaje.
 */
export function montarEnOrden(p, medios) {
  const v1 = p.pistas.find((t) => t.tipo === 'video' && t.id === 'v1') || p.pistas.filter((t) => t.tipo === 'video').pop();
  const voz = p.pistas.find((t) => t.papel === 'voz');
  const musica = p.pistas.find((t) => t.papel === 'musica');
  const primero = medios.find(([, m]) => m.tipo === 'video')?.[1];
  const fps = primero ? [24, 25, 30, 50, 60].reduce((a, b) => (Math.abs(b - primero.fps) < Math.abs(a - primero.fps) ? b : a)) : p.fps;
  let t = 0;
  let tAudio = 0;
  const clips = [];
  for (const [id, m] of medios) {
    if (m.tipo === 'audio') {
      clips.push({ id: nuevoId('c'), medio: id, pista: musica.id, start: tAudio, in: 0, dur: m.duracion, volumen: 1, escala: 1, x: 0, y: 0 });
      tAudio += m.duracion;
      continue;
    }
    const dur = Math.max(1 / fps, Math.floor(m.duracion * fps + 1e-6) / fps); // nunca más allá del final del bruto
    const c = { id: nuevoId('c'), medio: id, pista: v1.id, start: t, in: 0, dur, volumen: 1, escala: 1, x: 0, y: 0 };
    if (m.tipo === 'video' && p.look) c.look = p.look;
    clips.push(c);
    if (m.tipo === 'video' && m.audio && voz) {
      c.enlace = nuevoId('e');
      clips.push({ ...c, id: nuevoId('c'), pista: voz.id, look: undefined });
    }
    t = aFotograma(t + dur, fps);
  }
  return { ...p, fps, medios: { ...p.medios, ...Object.fromEntries(medios) }, clips: [...p.clips, ...clips] };
}

/** Ancho y alto del clip tal como se ve: si está girado 90° o 270°, se intercambian. */
export function dimsGiradas(m, c) {
  const r = (((c?.rot ?? 0) % 360) + 360) % 360;
  return r === 90 || r === 270 ? { ancho: m.alto, alto: m.ancho } : { ancho: m.ancho, alto: m.alto };
}

/** Filtros de ffmpeg para el giro (en el sentido de las agujas) y los volteos de un clip. */
export function filtrosGiro(c) {
  const r = (((c?.rot ?? 0) % 360) + 360) % 360;
  const f = [];
  if (r === 90) f.push('transpose=clock');
  else if (r === 270) f.push('transpose=cclock');
  else if (r === 180) f.push('hflip', 'vflip');
  if (c?.espejoH) f.push('hflip');
  if (c?.espejoV) f.push('vflip');
  return f;
}

/**
 * B-roll arriba, clips hablados abajo.
 * Los clips de vídeo de V1 que `esHablado(clip)` marca se quedan en V1 (con su audio en A1),
 * pegados uno tras otro en el mismo orden. Los demás (b-roll) suben a V2, cada uno en el
 * sitio de la historia donde estaba (encima del clip hablado que venía después), uno tras
 * otro sin pisarse. El sonido ambiente del b-roll se quita de A1 (⌘Z lo devuelve).
 */
export function separarBroll(p, esHablado) {
  const v1 = p.pistas.find((t) => t.id === 'v1') || p.pistas.filter((t) => t.tipo === 'video').pop();
  const v2 = p.pistas.find((t) => t.tipo === 'video' && t.id !== v1.id);
  if (!v1 || !v2) return { p, hablados: 0, broll: 0 };
  const base = p.clips.filter((c) => c.pista === v1.id).sort((a, b) => a.start - b.start);
  const hablados = base.filter((c) => esHablado(c));
  const broll = base.filter((c) => !esHablado(c));
  if (!hablados.length || !broll.length) return { p, hablados: hablados.length, broll: broll.length };
  const enlaceDe = new Map(base.filter((c) => c.enlace).map((c) => [c.id, c.enlace]));
  const enlacesBroll = new Set(broll.map((c) => enlaceDe.get(c.id)).filter(Boolean));
  const enlacesHabla = new Set(hablados.map((c) => enlaceDe.get(c.id)).filter(Boolean));
  const moverIds = new Set(base.map((c) => c.id));
  const nuevo = new Map(); // id → start nuevo (para los hablados y su audio)
  // 1. Hablados pegados en V1, en su orden.
  let t = base[0].start;
  for (const c of hablados) {
    nuevo.set(c.id, t);
    t = aFotograma(t + c.dur, p.fps);
  }
  // 2. Cada b-roll, al principio del siguiente hablado (o al final), en V2 sin pisarse.
  const yaEnV2 = p.clips.filter((c) => c.pista === v2.id).map((c) => [c.start, c.start + c.dur]);
  const libre = (a, d) => yaEnV2.every(([s, e]) => a + d <= s + 1e-6 || a >= e - 1e-6);
  const v2Nuevos = [];
  let cursor = 0;
  for (const c of broll) {
    const sig = hablados.find((h) => h.start > c.start);
    let a = Math.max(cursor, sig ? nuevo.get(sig.id) : t);
    while (!libre(a, c.dur)) a = aFotograma(a + 1 / p.fps, p.fps);
    v2Nuevos.push({ ...c, pista: v2.id, start: a, enlace: undefined });
    yaEnV2.push([a, a + c.dur]);
    cursor = aFotograma(a + c.dur, p.fps);
  }
  // 3. El audio enlazado de los hablados sigue a su vídeo; el del b-roll se va.
  const vozDe = new Map(hablados.filter((c) => c.enlace).map((c) => [c.enlace, nuevo.get(c.id)]));
  const clips = [];
  for (const c of p.clips) {
    if (moverIds.has(c.id)) {
      if (nuevo.has(c.id)) clips.push({ ...c, start: nuevo.get(c.id) });
      continue;
    }
    if (c.enlace && c.pista !== v1.id && enlacesBroll.has(c.enlace) && !enlacesHabla.has(c.enlace)) continue;
    if (c.enlace && vozDe.has(c.enlace) && p.pistas.find((x) => x.id === c.pista)?.tipo === 'audio') {
      clips.push({ ...c, start: vozDe.get(c.enlace) });
      continue;
    }
    clips.push(c);
  }
  return { p: { ...p, clips: [...clips, ...v2Nuevos] }, hablados: hablados.length, broll: broll.length };
}

/** ¿Sale alguien en cámara? Cara en 3 de 5 fotogramas y de un tamaño que no sea público de fondo. */
export function hayPersona(r) {
  return !!r && r.conCara >= Math.ceil(r.fotos * 0.6) && r.area >= 0.005;
}

/** ¿Se habla en este tramo? Por las palabras si están, si no por la forma de onda (picos cada 10 ms, 0-255). */
export function hayVoz(c, { palabras, picos, frase } = {}) {
  // Palabras de verdad: fuera [MÚSICA], [Motor], (risas)…
  const reales = (txt) => txt.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/\s+/).filter((w) => /[a-záéíóúñü]{2,}/i.test(w)).length;
  if (palabras) return reales(palabras.filter((w) => w.e > c.in && w.s < finFuente(c)).map((w) => w.t).join(' ')) >= 3;
  if (frase !== undefined && frase !== null) return reales(frase) >= 3;
  if (!picos?.length) return false;
  // Voz: nivel alto que sube y baja (sílabas). Ambiente: plano o casi silencio.
  const tramo = picos.slice(Math.floor(c.in * 100), Math.ceil(finFuente(c) * 100));
  if (tramo.length < 50) return false;
  const v = [];
  for (let i = 0; i + 10 <= tramo.length; i += 10) v.push(Math.max(...tramo.slice(i, i + 10)));
  const o = [...v].sort((a, b) => a - b);
  const q = (x) => o[Math.floor(x * (o.length - 1))];
  return q(0.6) > 95 && q(0.9) - q(0.2) > 45;
}

/**
 * Pista nueva, sin nombre propio (sale el automático). Vídeo: encima de `junto` (o encima de todas las
 * de vídeo). Texto y gráficos: encima de `junto` (o encima de todo). Audio: debajo de `junto` (o al
 * final). Devuelve { p, id }.
 * @param {any} p
 * @param {'video'|'audio'|'texto'} tipo
 * @param {string|null} [junto]
 * @param {'subtitulo'|'titulo'|'grafico'} [papel] el de una pista de texto ('grafico' = pista de gráficos)
 */
export function nuevaPista(p, tipo, junto = null, papel = 'subtitulo') {
  const mismas = p.pistas.filter((t) => t.tipo === tipo && (tipo !== 'texto' || (t.papel === 'grafico') === (papel === 'grafico')));
  const letra = tipo === 'video' ? 'v' : tipo === 'audio' ? 'a' : papel === 'grafico' ? 'g' : 't';
  let n = mismas.length + 1;
  while (p.pistas.some((t) => t.id === `${letra}${n}`)) n++;
  const id = `${letra}${n}`;
  const pista = tipo === 'video'
    ? { id, tipo, oculta: false, bloqueada: false }
    : tipo === 'texto'
      ? { id, tipo, papel, oculta: false, bloqueada: false }
      : { id, tipo, muda: false, bloqueada: false };
  const pistas = [...p.pistas];
  const ref = junto ? pistas.findIndex((t) => t.id === junto) : -1;
  if (tipo !== 'audio') {
    const i = ref >= 0 ? ref : tipo === 'texto' ? 0 : pistas.findIndex((t) => t.tipo === 'video');
    pistas.splice(i < 0 ? pistas.length : i, 0, pista);
  } else {
    const ultima = pistas.map((t) => t.tipo).lastIndexOf('audio');
    const i = ref >= 0 ? ref + 1 : ultima + 1;
    pistas.splice(i, 0, pista);
  }
  return { p: { ...p, pistas }, id };
}

/** ¿Hay algún clip en la pista entre a y b? */
export function ocupada(p, pistaId, a, b) {
  return p.clips.some((c) => c.pista === pistaId && c.start < b - 1e-3 && a < c.start + c.dur - 1e-3);
}

/**
 * Tramos del montaje con el clip de vídeo que se ve arriba del todo en cada momento
 * (para recortar a la persona de lo que de verdad se ve). Solo dentro de [desde, hasta).
 * Devuelve [{ clip, a, b }].
 */
export function tramosArriba(p, rangos) {
  const pistas = p.pistas.filter((t) => t.tipo === 'video' && !t.oculta); // de arriba abajo
  const clips = p.clips.filter((c) => p.medios[c.medio]?.tipo === 'video' && pistas.some((t) => t.id === c.pista));
  const out = [];
  for (const [a0, b0] of rangos) {
    const cortes = new Set([a0, b0]);
    for (const c of clips) for (const x of [c.start, c.start + c.dur]) if (x > a0 && x < b0) cortes.add(x);
    const ts = [...cortes].sort((x, y) => x - y);
    for (let i = 0; i + 1 < ts.length; i++) {
      const m = (ts[i] + ts[i + 1]) / 2;
      let arriba = null;
      for (const t of pistas) {
        arriba = clips.find((c) => c.pista === t.id && m >= c.start && m < c.start + c.dur);
        if (arriba) break;
      }
      if (!arriba) continue;
      const ult = out[out.length - 1];
      if (ult && ult.clip.id === arriba.id && Math.abs(ult.b - ts[i]) < 1e-6) ult.b = ts[i + 1];
      else out.push({ clip: arriba, a: ts[i], b: ts[i + 1] });
    }
  }
  return out;
}

/** Rangos [a, b) unidos de una lista de clips. */
export function rangosDe(clips) {
  return unirRangos(clips.map((c) => [c.start, c.start + c.dur]));
}

const VACIAS = new Set('el la los las un una unos unas de del al a en y o que es por para con se lo le su sus mi tu te me nos esto esta este eso esa ese pero como más muy ya hay son está tiene no sí'.split(' '));
const PALETA = ['#FF7A1A', '#2F5BE0', '#FFE21A', '#7B2FF7', '#22C55E'];

/**
 * Propuesta sin IA para un clip, como las referencias: todo lo que se dice a cámara sale en
 * bloques seguidos de 1 a 5 palabras (la más fuerte, enorme y a color); lo que se dice sobre
 * un b-roll (w.broll), palabra a palabra pequeño. `ws` = palabras del clip.
 * Devuelve segmentos [{ tipo, desde, hasta, diseno? }] con índices sobre `ws`.
 */
export function planAutomatico(ws, semilla = 0, op = {}) {
  const limpia = (t) => t.replace(/[^\p{L}\p{N}'’.,€%$-]/gu, '').replace(/[.,]$/, '');
  if (!ws.length) return [];
  // Frases: cortes en pausas, puntuación, cambio a/desde b-roll o 4 palabras.
  const frases = [];
  let f = [0];
  for (let i = 1; i < ws.length; i++) {
    const prev = ws[i - 1];
    const corte = ws[i].s - (prev.e ?? prev.s) > 0.3 || /[.,;:?!…]$/.test(prev.t) || !!ws[i].broll !== !!prev.broll || f.length >= 4;
    if (corte) {
      frases.push(f);
      f = [i];
    } else f.push(i);
  }
  frases.push(f);
  // Solo claves: una frase clave cada ~3 s (con número o palabra larga), una palabra por línea
  // y a lo grande; el resto, palabra a palabra.
  if (op.soloClaves) {
    const segs = [];
    let ultima = -Infinity;
    for (const fr of frases) {
      const desde = fr[0];
      const hasta = fr[fr.length - 1];
      const fuerte = fr.some((i) => /\d/.test(ws[i].t)) || fr.some((i) => limpia(ws[i].t).length >= 6 && !VACIAS.has(limpia(ws[i].t).toLowerCase()));
      const t0 = ws[desde].s;
      if (!ws[desde].broll && fuerte && fr.length <= 4 && t0 - ultima >= 3) {
        ultima = t0;
        const fin = Math.min(hasta, desde + 2); // como mucho 3 palabras enormes
        const lineas = Array.from({ length: fin - desde + 1 }, () => ({ n: 1, tipo: 'clave', color: op.color || '#3DF0F5', tam: 'mega', peso: 700, delante: true }));
        segs.push({ tipo: 'bloque', desde, hasta: fin, diseno: { y: fin - desde >= 2 ? 0.16 : 0.26, alinear: 'centro', lineas } });
        if (fin < hasta) segs.push({ tipo: 'palabras', desde: fin + 1, hasta });
      } else segs.push({ tipo: 'palabras', desde, hasta });
    }
    return segs;
  }
  const paleta = op.negativo ? ['#E0A060', '#0050C8'] : PALETA;
  const alturas = [0.1, 0.15, 0.08, 0.13, 0.36];
  const segs = [];
  let nb = semilla;
  for (const fr of frases) {
    const desde = fr[0];
    const hasta = fr[fr.length - 1];
    if (ws[desde].broll) {
      segs.push({ tipo: 'palabras', desde, hasta });
      continue;
    }
    // La clave: un número; si no, la palabra con más letras que no sea de unión (la última si empatan).
    let k = fr.find((i) => /\d/.test(ws[i].t));
    if (k === undefined) {
      let mejor = -1;
      for (const i of fr) {
        const l = limpia(ws[i].t);
        const v = VACIAS.has(l.toLowerCase()) ? 0 : l.length;
        if (v >= mejor) {
          mejor = v;
          k = i;
        }
      }
    }
    const antes = k - desde;
    const despues = hasta - k;
    const lineas = [];
    if (antes >= 3) lineas.push({ n: antes - 1, tipo: 'pequena' }, { n: 1, tipo: 'grande' });
    else if (antes > 0) lineas.push({ n: antes, tipo: 'pequena' });
    const numero = /\d/.test(ws[k].t);
    const color = op.negativo ? paleta[nb % paleta.length] : numero ? '#FFE21A' : paleta[nb % paleta.length];
    const variantes = op.variado !== false ? { serif: !numero && nb % 4 === 1, mayus: !numero && nb % 5 === 3 } : {};
    lineas.push({ n: 1, tipo: 'clave', color, ...variantes, ...(op.negativo ? { negativo: true, tono: nb % 2 ? 'naranja' : 'azul' } : { brillo: numero }) });
    if (despues > 0) lineas.push({ n: despues, tipo: 'pequena' });
    segs.push({ tipo: 'bloque', desde, hasta, diseno: { y: alturas[nb % alturas.length], alinear: nb % 2 ? 'izquierda' : 'centro', lineas } });
    nb++;
  }
  return segs;
}

/** Comprueba un plan de la IA: segmentos en orden que cubren todas las palabras una vez. */
export function planValido(plan, n) {
  if (!Array.isArray(plan) || !plan.length) return false;
  let sig = 0;
  for (const s of plan) {
    if (!s || s.desde !== sig || !(s.hasta >= s.desde) || s.hasta >= n) return false;
    if (s.tipo === 'bloque') {
      const ls = s.diseno?.lineas;
      if (!Array.isArray(ls) || !ls.length) return false;
      if (ls.reduce((a, l) => a + (l.n | 0), 0) !== s.hasta - s.desde + 1) return false;
    } else if (s.tipo !== 'palabras') return false;
    sig = s.hasta + 1;
  }
  return sig === n;
}

// ── Keyframes y velocidad ─────────────────────────────────────────────
// Los keyframes van pegados al BRUTO (segundo del archivo), no a la línea de tiempo: cortar,
// recortar o mover el clip no los descoloca, como en Premiere.
// La velocidad (constante o con keyframes) conserva el tramo del bruto y cambia la duración: ver
// «Velocidad con keyframes» más abajo.

export const PROPS_ANIMABLES = ['escala', 'x', 'y', 'giro']; // encuadre (vídeo e imagen); giro = rotación libre en grados
/**
 * Transformación libre con keyframes de varias partes (vídeo e imagen): el recorte
 * ({ izq, der, arriba, abajo }) y la perspectiva (las 4 esquinas [{ x, y }]). Cada parte se
 * interpola por su lado, con la misma curva que el resto.
 */
export const PROPS_LIBRES_ANIMABLES = ['recorte', 'esquinas'];
/** Lo que admite keyframes en un texto o un gráfico (shared/animar-texto.mjs). */
export const PROPS_TEXTO = ['escala', 'x', 'y', 'giro', 'opacidad'];
/** Todo lo que puede llevar keyframes: el encuadre, la opacidad (textos y gráficos), el recorte y la perspectiva, el volumen (audio) y la velocidad. */
export const TODAS_CLAVES = ['escala', 'x', 'y', 'giro', 'opacidad', 'recorte', 'esquinas', 'volumen', 'velocidad'];
/** Lo guardado de una propiedad sin mirar sus keyframes (los ajustes de un efecto están en su pila: shared/pila.mjs). */
const guardado = (c, prop) => (deProp(prop) ? baseFx(c, prop) : c[prop] ?? BASE_PROP[prop]);
/** El clip con ese valor guardado. */
export const conValor = (c, prop, v) => (deProp(prop) ? ponerBaseFx(c, prop, v) : { ...c, [prop]: v });
const BASE_PROP = { escala: 1, x: 0, y: 0, giro: 0, opacidad: 1, volumen: 1 };
/** Cómo se llega a un keyframe desde el anterior: suave (entra y sale), lineal o frena (arranca rápido y frena al final). */
export const CURVAS_CLAVE = ['suave', 'lineal', 'frena'];
/** Esas y las de los tiradores (Bézier) y mantener: shared/curvas.mjs. */
export { pesoCurva };
/** Dos keyframes a menos de esto (s del bruto) son el mismo. Al editar se usa medio fotograma: `medioFotograma(fps)`. */
const MISMA = 1 / 120;
export const medioFotograma = (fps) => Math.max(MISMA, 0.501 / (fps || 25));
/** El keyframe de `prop` que hay en el segundo `fuente` del bruto (el más cercano dentro de `tol`). */
export function claveEn(c, prop, fuente, tol = MISMA) {
  let mejor;
  for (const k of c?.claves?.[prop] || []) if (Math.abs(k.t - fuente) <= tol && (!mejor || Math.abs(k.t - fuente) < Math.abs(mejor.t - fuente))) mejor = k;
  return mejor;
}
/** Cambia la curva con la que se llega a los keyframes de `props` que hay en `fuente`. */
export function ponerCurva(c, props, fuente, curva, tol = MISMA) {
  let out = c;
  for (const prop of props) {
    const ya = claveEn(c, prop, fuente, tol);
    if (ya) out = { ...out, claves: { ...out.claves, [prop]: out.claves[prop].map((k) => (k === ya ? { ...k, curva } : k)) } };
  }
  return out;
}

/** Valor de una propiedad sin nada puesto (el recorte y las esquinas, a cero). */
export function valorBase(prop) {
  if (prop === 'recorte') return { izq: 0, der: 0, arriba: 0, abajo: 0 };
  if (prop === 'esquinas') return [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  return BASE_PROP[prop];
}
/** El valor completo (con todas sus partes) de un recorte o unas esquinas. */
function completo(prop, v) {
  if (prop === 'recorte') return { ...valorBase('recorte'), ...(v || {}) };
  if (prop === 'esquinas') return [0, 1, 2, 3].map((i) => ({ x: Number(v?.[i]?.x) || 0, y: Number(v?.[i]?.y) || 0 }));
  return v;
}
function mezclar(a, b, w) {
  if (typeof a === 'number') return a + ((b ?? a) - a) * w;
  if (Array.isArray(a)) return a.map((x, i) => mezclar(x, b?.[i], w));
  const o = {};
  for (const k of Object.keys(a)) o[k] = mezclar(a[k], b?.[k], w);
  return o;
}

/** Valor de una propiedad en el segundo `fuente` del bruto. */
export function valorEn(c, prop, fuente) {
  if (prop === 'velocidad') return velocidadEnFuente(c, fuente);
  const ks = c.claves?.[prop];
  const obj = PROPS_LIBRES_ANIMABLES.includes(prop);
  if (!ks?.length) return obj ? completo(prop, c[prop]) : guardado(c, prop);
  const v = (k) => (obj ? completo(prop, k.v) : k.v);
  if (fuente <= ks[0].t) return v(ks[0]);
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i];
    const b = ks[i + 1];
    if (fuente <= b.t) {
      const u = (fuente - a.t) / Math.max(1e-6, b.t - a.t);
      const r = mezclar(v(a), v(b), pesoCurva(b.curva, u, MARGEN_SALTO / Math.max(1e-6, b.t - a.t)));
      return Array.isArray(b.curva) ? limitarValor(prop, r) : r;
    }
  }
  return v(ks[ks.length - 1]);
}

/** ¿Tiene keyframes de recorte o de perspectiva? */
export const tieneClavesLibres = (c) => PROPS_LIBRES_ANIMABLES.some((k) => c.claves?.[k]?.length);
export const tieneClaves = (c) => PROPS_ANIMABLES.some((k) => c.claves?.[k]?.length) || tieneClavesLibres(c);

/** El clip con su encuadre (zoom, posición, giro, recorte y perspectiva) en el segundo `local` desde que empieza. */
export function encuadreEn(c, local) {
  if (!tieneClaves(c)) return c;
  const f = fuenteEn(c, local);
  const out = { ...c, escala: valorEn(c, 'escala', f), x: valorEn(c, 'x', f), y: valorEn(c, 'y', f), giro: valorEn(c, 'giro', f) };
  for (const k of PROPS_LIBRES_ANIMABLES) if (c.claves?.[k]?.length) out[k] = valorEn(c, k, f);
  return out;
}

/**
 * Encuadre donde acaba el movimiento del clip: su último keyframe (partir o recortar el clip no lo
 * cambia). Un fotograma congelado a mitad de un zoom guarda el del clip del que salió.
 */
export function encuadreFinal(c) {
  if (c.escenaFinal) return c.escenaFinal;
  const ultimo = (k) => (c.claves?.[k]?.length ? c.claves[k][c.claves[k].length - 1].v : c[k] ?? BASE_PROP[k]);
  return { escala: ultimo('escala'), x: ultimo('x'), y: ultimo('y') };
}

/** Pone (o cambia) un keyframe de `prop` con valor `v` en el segundo `fuente` del bruto. */
export function ponerClave(c, prop, fuente, v, tol = MISMA) {
  // Si ya hay uno en este fotograma se cambia ese (y conserva su curva), en vez de dejar dos pegados.
  const ya = claveEn(c, prop, fuente, tol);
  const ks = [...(c.claves?.[prop] || [])].filter((k) => k !== ya && Math.abs(k.t - fuente) > MISMA);
  // El primer keyframe de una propiedad guarda también el valor de antes al principio del clip,
  // para que haya movimiento desde ya (si el cabezal no está en el principio).
  const ini = c.in ?? 0;
  if (!ya && !ks.length && fuente - ini > 1 / 30) ks.push({ t: ini, v: PROPS_LIBRES_ANIMABLES.includes(prop) ? completo(prop, c[prop]) : guardado(c, prop) });
  const nueva = { t: fuente, v, ...(ya?.curva ? { curva: ya.curva } : {}) };
  const lista = ya ? [...ks, nueva].sort((a, b) => a.t - b.t) : insertarClave(ks, nueva);
  return { ...conValor(c, prop, v), claves: { ...(c.claves || {}), [prop]: lista } };
}

export function quitarClave(c, prop, fuente, tol = MISMA) {
  const ya = claveEn(c, prop, fuente, tol);
  const ks = (c.claves?.[prop] || []).filter((k) => k !== ya && Math.abs(k.t - fuente) > MISMA);
  const claves = { ...(c.claves || {}), [prop]: alQuitar(c.claves?.[prop] || [], ks) };
  if (!ks.length) delete claves[prop];
  return { ...c, claves: Object.keys(claves).length ? claves : undefined };
}

// ── Seguir la cara (auto-reframe) ─────────────────────────────────────
// Solo se usa DÓNDE hay una cara (el rectángulo de Vision), nunca quién es.

/** Pasa un punto (u, v) del bruto derecho (fracción, origen arriba izq.) a como se ve con el giro y los volteos del clip (como filtrosGiro: primero el giro, luego los volteos). */
export function puntoGirado(c, u, v) {
  const r = (((c?.rot ?? 0) % 360) + 360) % 360;
  let [a, b] = r === 90 ? [1 - v, u] : r === 180 ? [1 - u, 1 - v] : r === 270 ? [v, 1 - u] : [u, v];
  if (c?.espejoH) a = 1 - a;
  if (c?.espejoV) b = 1 - b;
  return [a, b];
}

/**
 * Cuánto mide la imagen del clip (ya girada) en anchos y altos del lienzo a una escala dada:
 * llena el lienzo (cover) y luego se aplica la escala, como en la exportación y la vista previa.
 * `aspMedio` = ancho/alto del bruto derecho; `aspLienzo` = W/H del proyecto.
 */
export function tamanoEnLienzo(c, aspMedio, aspLienzo, escala) {
  const r = (((c?.rot ?? 0) % 360) + 360) % 360;
  const a = r === 90 || r === 270 ? 1 / aspMedio : aspMedio;
  return { kx: escala * Math.max(1, a / aspLienzo), ky: escala * Math.max(1, aspLienzo / a) };
}

/** x (o y) del clip para que el punto `u` de la imagen quede en el centro, sin enseñar nada fuera de la imagen. */
function centrar(u, k) {
  const lim = Math.max(0, (k - 1) / 2);
  return Math.max(-lim, Math.min(lim, -(u - 0.5) * k));
}

/**
 * Keyframes para que la cara siga en el centro del encuadre con zoom (como un auto-reframe).
 * `muestras` = [{ t (segundo del bruto), cx, cy, w, h } | null] (fracción del bruto derecho).
 * `op` = { zoom (escala), suavidad 0-1 }. `aspectos` = { medio: ancho/alto, lienzo: W/H }.
 * Devuelve el clip con escala = zoom y claves de x e y, o null si casi nunca hay cara (b-roll).
 */
export function clavesSeguirCara(c, muestras, op = {}, aspectos = {}) {
  const zoom = Math.max(1, op.zoom ?? 1.6);
  const suavidad = Math.max(0, Math.min(1, op.suavidad ?? 0.6));
  const aspMedio = aspectos.medio || 9 / 16;
  const aspLienzo = aspectos.lienzo || 9 / 16;
  // Caras demasiado pequeñas (gente al fondo) no cuentan.
  const vale = (m) => m && Number.isFinite(m.cx) && Number.isFinite(m.cy) && (m.w ?? 1) * (m.h ?? 1) >= 0.0015;
  const ms = (muestras || []).filter((m) => m && Number.isFinite(m.t)).sort((a, b) => a.t - b.t);
  const todas = (muestras || []).filter((m) => m === null || Number.isFinite(m?.t));
  const conCara = ms.filter(vale);
  if (!conCara.length || conCara.length < Math.max(1, 0.3 * todas.length)) return null;
  // Huecos: se mantiene la última cara vista (y antes de la primera, la primera).
  let ultima = conCara[0];
  const pts = ms.map((m) => {
    if (vale(m)) ultima = m;
    return { t: m.t, cx: ultima.cx, cy: ultima.cy };
  });
  // Mediana de 3 contra saltos sueltos (otra cara un instante), luego recta local con pesos
  // gaussianos (sin retraso, y en los bordes no se queda atrás si la cara se va moviendo).
  const med3 = (arr, k) => arr.map((_, i) => [arr[Math.max(0, i - 1)][k], arr[i][k], arr[Math.min(arr.length - 1, i + 1)][k]].sort((a, b) => a - b)[1]);
  const mx = med3(pts, 'cx');
  const my = med3(pts, 'cy');
  const sigma = 0.15 + suavidad * 1.1; // s
  const liso = (vals) =>
    pts.map((p) => {
      let [sw, st, sv, stt, stv] = [0, 0, 0, 0, 0];
      for (let j = 0; j < pts.length; j++) {
        const d = pts[j].t - p.t;
        if (Math.abs(d) > 3 * sigma) continue;
        const g = Math.exp((-d * d) / (2 * sigma * sigma));
        sw += g;
        st += g * d;
        sv += g * vals[j];
        stt += g * d * d;
        stv += g * d * vals[j];
      }
      const den = sw * stt - st * st;
      const v = den > 1e-9 ? (stt * sv - st * stv) / den : sv / sw;
      return Math.max(0, Math.min(1, v));
    });
  const ux = liso(mx);
  const uy = liso(my);
  // Zoom que hace falta para poder centrar la cara: si está cerca del borde del bruto, con el
  // zoom pedido no hay imagen de sobra y se quedaba torcida. Se acerca lo justo (hasta zoomMax),
  // empezando un poco antes de llegar al borde y soltándolo despacio.
  const base = tamanoEnLienzo(c, aspMedio, aspLienzo, 1);
  // Zoom siempre el mismo (el que se pide): solo acerca más si se pide zoomMax a propósito.
  const zoomMax = Math.max(zoom, op.zoomMax ?? zoom);
  const giradas = pts.map((p, i) => puntoGirado(c, ux[i], uy[i]));
  const hace = giradas.map(([a, b]) => {
    const nec = (u, k0) => 1 / Math.max(1e-3, 1 - 2 * Math.abs(u - 0.5)) / k0;
    return Math.min(zoomMax, Math.max(zoom, nec(a, base.kx) * 1.02, nec(b, base.ky) * 1.02));
  });
  const ventana = 0.5 + 0.5 * suavidad; // s: se adelanta y se suelta con este margen
  const maxV = pts.map((p) => Math.max(...pts.map((q, j) => (Math.abs(q.t - p.t) <= ventana ? hace[j] : zoom))));
  const sigE = 0.25 + 0.5 * suavidad;
  const esc = pts.map((p) => {
    let [sw, sv] = [0, 0];
    for (let j = 0; j < pts.length; j++) {
      const d = pts[j].t - p.t;
      if (Math.abs(d) > 3 * sigE) continue;
      const g = Math.exp((-d * d) / (2 * sigE * sigE));
      sw += g;
      sv += g * maxV[j];
    }
    return Math.max(zoom, sv / sw);
  });
  const xy = pts.map((p, i) => {
    const [a, b] = giradas[i];
    const { kx, ky } = tamanoEnLienzo(c, aspMedio, aspLienzo, esc[i]);
    return { t: p.t, x: centrar(a, kx), y: centrar(b, ky), e: esc[i] };
  });
  // Tramo del bruto que usa el clip: claves de borde a borde, una cada ~0,3-0,5 s.
  const t0 = c.in;
  const t1 = fuenteEn(c, c.dur);
  const en = (t, k) => {
    if (t <= xy[0].t) return xy[0][k];
    for (let i = 0; i < xy.length - 1; i++) {
      if (t <= xy[i + 1].t) return xy[i][k] + ((xy[i + 1][k] - xy[i][k]) * (t - xy[i].t)) / Math.max(1e-6, xy[i + 1].t - xy[i].t);
    }
    return xy[xy.length - 1][k];
  };
  const paso = 0.15 + 0.25 * suavidad;
  const n = Math.max(1, Math.round((t1 - t0) / paso));
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const claves = (k) => {
    const ks = Array.from({ length: n + 1 }, (_, i) => ({ t: r4(t0 + ((t1 - t0) * i) / n), v: r4(en(t0 + ((t1 - t0) * i) / n, k)), curva: 'lineal' }));
    // Fuera las intermedias que no aportan (la cara quieta no necesita claves).
    const out = [ks[0]];
    for (let i = 1; i < ks.length - 1; i++) {
      const a = out[out.length - 1];
      const b = ks[i + 1];
      const pre = a.v + ((b.v - a.v) * (ks[i].t - a.t)) / Math.max(1e-6, b.t - a.t);
      if (Math.abs(pre - ks[i].v) > 0.002) out.push(ks[i]);
    }
    if (ks.length > 1) out.push(ks[ks.length - 1]);
    return out;
  };
  const kx2 = claves('x');
  const ky2 = claves('y');
  const ke = claves('e');
  const { escala: _e, ...resto } = c.claves || {};
  const zoomFijo = ke.every((k) => Math.abs(k.v - zoom) < 0.002);
  return {
    ...c,
    escala: zoomFijo ? zoom : ke[0].v,
    x: kx2[0].v,
    y: ky2[0].v,
    claves: { ...resto, x: kx2, y: ky2, ...(zoomFijo ? {} : { escala: ke }) },
    seguirCara: { zoom, suavidad, antes: c.seguirCara?.antes ?? { escala: c.escala, x: c.x, y: c.y, claves: c.claves } },
  };
}

/** Quita el seguimiento de la cara: el clip vuelve al encuadre que tenía antes. */
export function quitarSeguirCara(c) {
  if (!c.seguirCara) return c;
  const { seguirCara, ...resto } = c;
  const a = seguirCara.antes || {};
  const out = { ...resto, escala: a.escala, x: a.x, y: a.y, claves: a.claves };
  for (const k of ['escala', 'x', 'y', 'claves']) if (out[k] === undefined) delete out[k];
  return out;
}

// ── Velocidad con keyframes (remapeo de tiempo) ───────────────────────
// `claves.velocidad` = [{ t: segundo del BRUTO, v: × (0,1 a 8), curva }], pegados al bruto como
// los demás keyframes. Entre dos claves la velocidad pasa de una a otra con el tiempo DEL
// MONTAJE (lineal o suave), así que el segundo del bruto es la integral de la velocidad:
//   s(u) = s_i + ∫ v,  y entre dos claves Δu = Δs / media(v_i, v_i+1)  (lineal y suave: media 1/2;
//   con tiradores o mantener, la integral de su curva).
// Antes de la primera clave y después de la última, la velocidad de esa clave.
// Modelo de duración (el de la velocidad constante): el clip conserva su tramo del bruto y su
// duración en el montaje sigue a la curva, dur = ∫ ds / v. Cambiar la velocidad alarga o acorta
// el clip y lo de después en la pista se recorre.
// Sin claves, la velocidad es la constante del clip (`velocidad: { forma: 'constante', factor }`)
// o ×1. Las rampas de antes (`velocidad: { forma, lento }`) se leen como claves equivalentes.

/** Formas de las rampas: puntos (τ, w) con w=0 lento y w=1 rápido; entre puntos, curva suave. */
export const RAMPAS = {
  rampa: { nombre: 'Rápido → lento → rápido', forma: [[0, 1], [0.1, 1], [0.25, 0], [0.75, 0], [0.9, 1], [1, 1]] },
  frenada: { nombre: 'Rápido → lento', forma: [[0, 1], [0.15, 1], [0.45, 0], [1, 0]] },
  arranque: { nombre: 'Lento → rápido', forma: [[0, 0], [0.55, 0], [0.85, 1], [1, 1]] },
  pulso: { nombre: 'Lento → rápido → lento', forma: [[0, 0], [0.3, 0], [0.42, 1], [0.58, 1], [0.7, 0], [1, 0]] },
};
/** Lo lento de cada intensidad (×). Lo rápido sale solo, para que la media sea 1. */
export const INTENSIDADES = { suave: 0.5, media: 0.3, fuerte: 0.18 };

/** Límites de la velocidad (×). */
export const FACTOR_MIN = 0.1;
export const FACTOR_MAX = 8;
export const limitarFactor = (k) => Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, Number(k) || 1));
export const esConstante = (c) => c?.velocidad?.forma === 'constante';
/** Rampa guardada con el formato de antes (`velocidad: { forma, lento }`). */
export const esRampa = (c) => !!c?.velocidad && c.velocidad.forma !== 'constante' && !!RAMPAS[c.velocidad.forma];
/** Factor de la velocidad constante del clip (1 si no tiene o si es una rampa). */
export const factorConstante = (c) => (esConstante(c) ? limitarFactor(c.velocidad.factor) : 1);

// Integral de la curva entre dos claves: g(w) = forma (0→1) y G(w) = ∫₀ʷ g (G(1) = 1/2 en lineal y
// suave; con tiradores o mantener, la de shared/curvas.mjs).
const formaCurva = (curva, w) => (esCurvaNueva(curva) ? pesoCurva(curva, w) : curva === 'lineal' ? w : w * w * (3 - 2 * w));
export const integralCurva = (curva, w) => (esCurvaNueva(curva) ? integralPeso(curva, w) : curva === 'lineal' ? (w * w) / 2 : w * w * w - (w * w * w * w) / 2);

/** Rampa de antes → claves de velocidad que dan el mismo tiempo (sobre el in y la dur del clip). */
export function clavesDeRampa(vel, inicio, dur) {
  const forma = RAMPAS[vel?.forma]?.forma;
  if (!forma || !(dur > 0)) return null;
  const l = Math.min(0.95, Math.max(0.05, vel.lento));
  let W = 0;
  for (let j = 0; j < forma.length - 1; j++) W += ((forma[j + 1][0] - forma[j][0]) * (forma[j][1] + forma[j + 1][1])) / 2;
  const r = l + (1 - l) / Math.max(0.05, W);
  const v = forma.map(([, w]) => l + (r - l) * w);
  const out = [{ t: inicio, v: v[0], curva: 'suave' }];
  let s = inicio;
  for (let j = 1; j < forma.length; j++) {
    s += (dur * (forma[j][0] - forma[j - 1][0]) * (v[j - 1] + v[j])) / 2;
    out.push({ t: s, v: v[j], curva: 'suave' });
  }
  return out;
}

/**
 * Claves de una forma de rampa para el tramo del bruto [desde, hasta): misma duración que a ×1
 * (la media es 1), con lo lento a `lento` (×). Lo que escribe el botón de cada rampa.
 */
export function clavesRampa(forma, lento, desde, hasta) {
  const ks = clavesDeRampa({ forma, lento }, desde, Math.max(0, hasta - desde));
  if (!ks) return null;
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  return ks.map((k) => ({ t: r4(k.t), v: r4(limitarFactor(k.v)), curva: 'suave' }));
}

/** Mapa del tiempo de unas claves: s (bruto), u (montaje, la primera en 0), v y la curva de cada tramo. */
function construirMapa(ks) {
  const orden = [...ks].filter((k) => Number.isFinite(k.t) && Number.isFinite(k.v)).sort((a, b) => a.t - b.t);
  const s = [];
  const v = [];
  const g = [];
  for (const k of orden) {
    if (s.length && k.t - s[s.length - 1] < 1e-6) continue; // dos claves en el mismo sitio: vale la primera
    s.push(k.t);
    v.push(Math.max(0.01, k.v));
    g.push(curvaVelocidad(k.curva));
  }
  if (!s.length) return null;
  const u = [0];
  for (let i = 1; i < s.length; i++) u.push(u[i - 1] + (esCurvaNueva(g[i]) ? (s[i] - s[i - 1]) / (v[i - 1] + (v[i] - v[i - 1]) * integralPeso(g[i], 1)) : (2 * (s[i] - s[i - 1])) / (v[i - 1] + v[i])));
  return { s, u, v, g };
}

const mapas = new WeakMap(); // array de claves → mapa
const mapasRampa = new Map(); // rampa de antes (forma|lento|in|dur) → mapa

/** Mapa del tiempo del clip, o null si va a velocidad fija (constante o ×1). */
export function mapaVelocidad(c) {
  const ks = c?.claves?.velocidad;
  if (ks?.length) {
    let m = mapas.get(ks);
    if (m === undefined) {
      m = construirMapa(ks);
      mapas.set(ks, m);
    }
    return m;
  }
  if (!esRampa(c)) return null;
  const k = `${c.velocidad.forma}|${c.velocidad.lento}|${c.in}|${c.dur}`;
  let m = mapasRampa.get(k);
  if (m === undefined) {
    const r = clavesDeRampa(c.velocidad, c.in, c.dur);
    m = r ? construirMapa(r) : null;
    if (mapasRampa.size > 500) mapasRampa.clear();
    mapasRampa.set(k, m);
  }
  return m;
}

const tramoDe = (arr, x) => {
  let lo = 0;
  let hi = arr.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= x) lo = mid;
    else hi = mid;
  }
  return lo;
};

/** Segundo del bruto en el instante u del mapa (la integral de la velocidad). */
export function brutoDeMapa(m, u) {
  const N = m.s.length - 1;
  if (u <= m.u[0]) return m.s[0] + m.v[0] * (u - m.u[0]);
  if (u >= m.u[N]) return m.s[N] + m.v[N] * (u - m.u[N]);
  const i = tramoDe(m.u, u);
  const D = m.u[i + 1] - m.u[i];
  const x = u - m.u[i];
  return m.s[i] + m.v[i] * x + (m.v[i + 1] - m.v[i]) * D * integralCurva(m.g[i + 1], x / D);
}

/** Velocidad en el instante u del mapa. */
export function velocidadDeMapa(m, u) {
  const N = m.s.length - 1;
  if (u <= m.u[0]) return m.v[0];
  if (u >= m.u[N]) return m.v[N];
  const i = tramoDe(m.u, u);
  const D = m.u[i + 1] - m.u[i];
  return m.v[i] + (m.v[i + 1] - m.v[i]) * formaCurva(m.g[i + 1], (u - m.u[i]) / D);
}

/** Inverso de brutoDeMapa: el instante u del mapa en que se ve el segundo `s` del bruto. */
export function tiempoDeMapa(m, s) {
  const N = m.s.length - 1;
  if (s <= m.s[0]) return m.u[0] + (s - m.s[0]) / m.v[0];
  if (s >= m.s[N]) return m.u[N] + (s - m.s[N]) / m.v[N];
  const i = tramoDe(m.s, s);
  const D = m.u[i + 1] - m.u[i];
  const a = m.v[i];
  const dv = m.v[i + 1] - a;
  const g = m.g[i + 1];
  const meta = s - m.s[i];
  // Newton con horquilla: s(x) crece siempre (v > 0), así que converge en pocas vueltas.
  let lo = 0;
  let hi = D;
  let x = Math.min(D, Math.max(0, (2 * meta) / (a + m.v[i + 1])));
  for (let it = 0; it < 60; it++) {
    const f = a * x + dv * D * integralCurva(g, x / D) - meta;
    if (Math.abs(f) < 1e-12) break;
    if (f > 0) hi = x;
    else lo = x;
    const d = a + dv * formaCurva(g, x / D);
    let nx = x - f / d;
    if (!(nx > lo && nx < hi)) nx = (lo + hi) / 2;
    if (Math.abs(nx - x) < 1e-13) {
      x = nx;
      break;
    }
    x = nx;
  }
  return m.u[i] + x;
}

/** Segundos del bruto que usa el clip (con velocidad, lo que recorre en su duración). */
export const largoFuente = (c) => (esConstante(c) ? c.dur * factorConstante(c) : fuenteEn(c, c.dur) - c.in);
/** Segundo del bruto donde acaba el clip. */
export const finFuente = (c) => (esConstante(c) ? c.in + largoFuente(c) : fuenteEn(c, c.dur));
/**
 * `in` del trozo de después al cortar el clip a `local` segundos de su principio: el segundo del
 * bruto que se ve ahí (las claves de velocidad siguen pegadas al bruto en los dos trozos).
 */
export const inTrasCorte = (c, local) => fuenteEn(c, local);

/** La velocidad del clip cambia con el tiempo (claves o rampa de antes). */
export const velocidadVariable = (c) => !!mapaVelocidad(c);

/**
 * El clip con la rampa de antes convertida en claves de velocidad (mismo tiempo; el sonido de
 * esos clips iba siempre a velocidad normal y así sigue). Sin rampa de antes, el mismo clip.
 */
export function normalizarVelocidad(c) {
  if (!esRampa(c) || c.claves?.velocidad?.length) return c;
  const ks = clavesDeRampa(c.velocidad, c.in, c.dur);
  const { velocidad: _v, ...resto } = c;
  return ks ? { ...resto, claves: { ...(c.claves || {}), velocidad: ks } } : resto;
}

/**
 * Cambia la velocidad de los clips sin cambiar el tramo del bruto que leen: `cambios` = id →
 * (clip) => clip con su velocidad nueva. La duración sigue a la curva (en fotogramas enteros y sin
 * pasar del final del medio) y lo que sobra o falta se recorre en la misma pista: lo de después
 * se adelanta o se retrasa, nada se pisa. Devuelve la lista nueva de clips.
 * @param {any[]} clips
 * @param {Map<string, (c: any) => any>} cambios
 * @param {{ fps?: number, duracionMedio?: (c: any) => number }} [op]
 */
export function cambiarVelocidades(clips, cambios, { fps = 30, duracionMedio = () => Infinity } = {}) {
  const nuevos = new Map(); // id → clip nuevo
  for (const c of clips) {
    const f = cambios.get(c.id);
    if (!f) continue;
    const n0 = f(c);
    if (!n0 || n0 === c) continue;
    const D = duracionMedio(c);
    const hasta = Math.min(finFuente(c), D);
    const exacta = localDeFuente(n0, hasta);
    // Sin cambio de duración (p. ej. a ×1 otra vez), la de antes tal cual.
    let dur = Math.abs(exacta - c.dur) < 1e-6 ? c.dur : Math.max(1 / fps, Math.round(exacta * fps) / fps);
    if (fuenteEn(n0, dur) > D + 1e-6) dur = Math.max(1 / fps, Math.floor(localDeFuente(n0, D) * fps + 1e-6) / fps);
    nuevos.set(c.id, { ...n0, dur });
  }
  if (!nuevos.size) return clips;
  // Ripple por pista: cada clip de después se mueve lo que han crecido o encogido los de antes.
  const porPista = new Map();
  for (const c of clips) (porPista.get(c.pista) || porPista.set(c.pista, []).get(c.pista)).push(c);
  const movido = new Map(); // id → start nuevo
  for (const lista of porPista.values()) {
    if (!lista.some((c) => nuevos.has(c.id))) continue;
    const orden = [...lista].sort((a, b) => a.start - b.start);
    let desp = 0;
    let finCambio = -Infinity;
    for (const c of orden) {
      if (desp && c.start >= finCambio - 1e-6) movido.set(c.id, Math.max(0, c.start + desp));
      const n = nuevos.get(c.id);
      if (n) {
        desp += n.dur - c.dur;
        finCambio = Math.max(finCambio, fin(c));
      }
    }
  }
  return clips.map((c) => {
    const n = nuevos.get(c.id) || c;
    return movido.has(c.id) ? { ...n, start: aFotograma(movido.get(c.id), fps) } : n;
  });
}

/** El clip sin velocidad propia (ni claves de velocidad, ni constante, ni rampa de antes). */
function sinVelocidad(c) {
  const { velocidad: _v, ...x } = c;
  if (x.claves?.velocidad) {
    const { velocidad: _k, ...resto } = x.claves;
    x.claves = Object.keys(resto).length ? resto : undefined;
    if (!x.claves) delete x.claves;
  }
  return x;
}

/**
 * Pone la velocidad `vel` a los clips `ids` sin cambiar el tramo del bruto que leen:
 * - null: normal (×1).
 * - `{ forma: 'constante', factor }`: todo el clip al mismo ritmo (cambia su duración).
 * - `{ forma: 'rampa' | 'frenada' | 'arranque' | 'pulso', lento }`: escribe las claves de velocidad
 *   de esa forma sobre el tramo del bruto (media ×1: misma duración), para retocarlas después.
 * Vale para vídeo y audio (el audio sigue la velocidad sin cambiar el tono).
 * `duracionMedio(c)` = cuánto dura su bruto. Devuelve la lista nueva de clips.
 * @param {any[]} clips
 * @param {Set<string>} ids
 * @param {any} vel
 * @param {{ fps?: number, esAudio?: (c: any) => boolean, duracionMedio?: (c: any) => number }} [op]
 */
export function aplicarVelocidad(clips, ids, vel, { fps = 30, duracionMedio = () => Infinity } = {}) {
  const cambios = new Map();
  for (const c of clips) {
    if (!ids.has(c.id)) continue;
    cambios.set(c.id, (x) => {
      const base = sinVelocidad(normalizarVelocidad(x));
      if (!vel) return base;
      if (vel.forma === 'constante') {
        const k = limitarFactor(vel.factor);
        return Math.abs(k - 1) < 1e-4 ? base : { ...base, velocidad: { forma: 'constante', factor: k } };
      }
      const ks = clavesRampa(vel.forma, vel.lento ?? INTENSIDADES.media, x.in, finFuente(x));
      return ks ? { ...base, claves: { ...(base.claves || {}), velocidad: ks } } : base;
    });
  }
  return cambiarVelocidades(clips, cambios, { fps, duracionMedio });
}

/**
 * El clip `a` con la velocidad de `desde` (vídeo → su sonido enlazado): las claves se mueven lo que
 * va de un `in` al otro, para que los dos sigan a la vez.
 */
export function copiarVelocidad(desde, a) {
  const o = normalizarVelocidad(desde);
  const base = sinVelocidad(a);
  if (o.claves?.velocidad?.length) {
    const d = a.in - o.in;
    return { ...base, claves: { ...(base.claves || {}), velocidad: o.claves.velocidad.map((k) => ({ ...k, t: k.t + d })) } };
  }
  return o.velocidad ? { ...base, velocidad: { ...o.velocidad } } : base;
}

/** Segundo del bruto que se ve a `local` segundos del principio del clip. */
export function fuenteEn(c, local) {
  if (c?.congelado) return c.in;
  if (esConstante(c)) return c.in + local * factorConstante(c);
  const m = mapaVelocidad(c);
  if (!m) return (c.in ?? 0) + local;
  return brutoDeMapa(m, tiempoDeMapa(m, c.in) + local);
}
/** Inverso de fuenteEn: a qué segundo del clip corresponde el segundo `fuente` del bruto. */
export function localDeFuente(c, fuente) {
  if (c?.congelado) return 0;
  if (esConstante(c)) return (fuente - c.in) / factorConstante(c);
  const m = mapaVelocidad(c);
  if (!m) return fuente - (c.in ?? 0);
  return tiempoDeMapa(m, fuente) - tiempoDeMapa(m, c.in);
}
/** Velocidad (×) a `local` segundos del principio del clip. */
export function velocidadEn(c, local) {
  if (esConstante(c)) return factorConstante(c);
  const m = mapaVelocidad(c);
  if (!m) return 1;
  return velocidadDeMapa(m, tiempoDeMapa(m, c.in) + local);
}
/** Velocidad (×) cuando se ve el segundo `fuente` del bruto. */
export function velocidadEnFuente(c, fuente) {
  if (esConstante(c)) return factorConstante(c);
  const m = mapaVelocidad(c);
  if (!m) return 1;
  return velocidadDeMapa(m, tiempoDeMapa(m, fuente));
}
/** Lo más rápido y lo más lento de una rampa (para enseñarlo). */
export function extremosRampa(vel) {
  const ks = vel && vel.forma !== 'constante' ? clavesDeRampa(vel, 0, 1) : null;
  return ks ? { rapido: Math.max(...ks.map((k) => k.v)), lento: Math.min(...ks.map((k) => k.v)) } : null;
}

/**
 * Pone (o cambia) una clave de velocidad `v` en el segundo `fuente` del bruto. La primera guarda
 * también la velocidad de antes al principio del clip. Solo cambia las claves: la duración la
 * ajusta cambiarVelocidades.
 */
export function ponerClaveVelocidad(c, fuente, v, curva) {
  const x = normalizarVelocidad(c);
  const ks = [...(x.claves?.velocidad || [])].filter((k) => Math.abs(k.t - fuente) > 1 / 120);
  const antes = (x.claves?.velocidad || []).find((k) => Math.abs(k.t - fuente) <= 1 / 120);
  if (!ks.length && !antes && fuente - x.in > 1 / 30) ks.push({ t: x.in, v: factorConstante(x), curva: 'suave' });
  const nueva = { t: fuente, v: limitarFactor(v), curva: curva || antes?.curva || 'suave' };
  const lista = curva || antes ? [...ks, nueva].sort((a, b) => a.t - b.t) : insertarClave(ks, nueva, false);
  const { velocidad: _v, ...resto } = x;
  return { ...resto, claves: { ...(x.claves || {}), velocidad: lista } };
}

/**
 * Quita la clave de velocidad del segundo `fuente`. Sin claves, el clip se queda a la velocidad
 * constante `queda` (la que se veía ahí; ×1 = normal).
 */
export function quitarClaveVelocidad(c, fuente, queda = 1) {
  const x = normalizarVelocidad(c);
  const ks = (x.claves?.velocidad || []).filter((k) => Math.abs(k.t - fuente) > 1 / 120);
  if (ks.length) return { ...x, claves: { ...x.claves, velocidad: alQuitar(x.claves.velocidad, ks) } };
  const base = sinVelocidad(x);
  const k = limitarFactor(queda);
  return Math.abs(k - 1) < 1e-4 ? base : { ...base, velocidad: { forma: 'constante', factor: k } };
}

// ── Color manual por clip ─────────────────────────────────────────────
// Una sola matriz 3x3 + desplazamiento (sobre RGB con su gamma, como el vídeo) para la vista
// previa (feColorMatrix en sRGB) y la exportación (colorchannelmixer + lutrgb): se ven igual.
export const COLOR_NEUTRO = { exposicion: 0, contraste: 1, saturacion: 1, temperatura: 0, tinte: 0 };

export const colorNeutro = (k) =>
  !k || Object.entries(COLOR_NEUTRO).every(([p, v]) => Math.abs((k[p] ?? v) - v) < 1e-4);

/** { m: 3x3 por filas, o: [r,g,b] en 0-1 } o null si no cambia nada. */
export function matrizColor(k) {
  if (colorNeutro(k)) return null;
  const c = { ...COLOR_NEUTRO, ...k };
  const E = Math.pow(2, c.exposicion);
  // Balance de blancos: temperatura (+ cálido) y tinte (+ magenta).
  const D = [E * (1 + 0.18 * c.temperatura) * (1 + 0.04 * c.tinte), E * (1 - 0.12 * c.tinte), E * (1 - 0.18 * c.temperatura) * (1 + 0.04 * c.tinte)];
  const L = [0.2126, 0.7152, 0.0722];
  const s = c.saturacion;
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => c.contraste * ((1 - s) * L[j] + (i === j ? s : 0)) * D[j]));
  const off = 0.5 * (1 - c.contraste);
  return { m, o: [off, off, off] };
}

/** Valores para feColorMatrix (4x5). */
export function valoresFeColor(k) {
  const x = matrizColor(k);
  if (!x) return null;
  const f = (v) => Number(v.toFixed(5));
  return [...x.m.map((fila, i) => [...fila.map(f), 0, f(x.o[i])]).flat(), 0, 0, 0, 1, 0].join(' ');
}

/** Filtros de ffmpeg para el color manual del clip (vacío si es neutro). */
export function filtrosColor(k) {
  const x = matrizColor(k);
  if (!x) return [];
  const n = (v) => v.toFixed(5);
  const [r, g, b] = x.m;
  const mezcla = `colorchannelmixer=rr=${n(r[0])}:rg=${n(r[1])}:rb=${n(r[2])}:gr=${n(g[0])}:gg=${n(g[1])}:gb=${n(g[2])}:br=${n(b[0])}:bg=${n(b[1])}:bb=${n(b[2])}`;
  if (Math.abs(x.o[0]) <= 1e-4) return [mezcla];
  // El desplazamiento va en la misma cuenta que la mezcla (con el canal alfa, que vale 1), como feColorMatrix: en
  // un filtro aparte, lo que pasaba de blanco se recortaba antes de restar y un blanco quemado salía gris.
  return ['format=gbrap|gbrap10le|gbrap12le|gbrap16le', `${mezcla}:ra=${n(x.o[0])}:ga=${n(x.o[1])}:ba=${n(x.o[2])}`];
}

// ── Los textos siguen a su vídeo ────────────────────────
// Un texto, subtítulo, rótulo o gráfico (pistas de texto) es del clip de vídeo que tiene debajo
// cuando empieza: el de la pista de vídeo más baja con un clip en ese segundo (la principal; si
// ahí no hay nada, la de encima). Cuando ese vídeo cambia de tiempo (velocidad, mover, recortar,
// el ripple de lo de antes), el texto se recoloca para seguir sobre los mismos momentos del bruto:
// su inicio, su final, los tiempos de cada palabra y sus keyframes pasan por el segundo del bruto
// con el clip de antes y vuelven al montaje con el de después. Un texto que no está sobre ningún
// vídeo, o que la propia acción ya ha movido, se queda como está.

/** Clip de vídeo dueño del segundo `t` (pistas de vídeo de abajo arriba). */
function duenoEn(pistasVideo, porPista, t) {
  for (const pid of pistasVideo) {
    const c = (porPista.get(pid) || []).find((x) => x.start - 1e-6 <= t && t < fin(x) - 1e-6);
    if (c) return c;
  }
  return null;
}

/**
 * Los clips `despues` con los textos recolocados según cómo han cambiado sus vídeos desde `antes`.
 * `pistas` = las del proyecto; `excluir` = ids de textos que no se tocan (los que se arrastran).
 */
export function textosSiguen(antes, despues, pistas, { fps = 30, excluir = new Set() } = {}) {
  const tipoDe = new Map(pistas.map((t) => [t.id, t.tipo]));
  const pistasVideo = pistas.filter((t) => t.tipo === 'video').map((t) => t.id).reverse(); // de abajo arriba
  if (!pistasVideo.length) return despues;
  const ahora = new Map(despues.map((c) => [c.id, c]));
  const eraAntes = new Map(antes.map((c) => [c.id, c]));
  const cambiado = (c) => {
    const d = ahora.get(c.id);
    if (!d) return false;
    return d.start !== c.start || d.dur !== c.dur || d.in !== c.in || d.velocidad !== c.velocidad || d.claves?.velocidad !== c.claves?.velocidad;
  };
  const videosAntes = antes.filter((c) => tipoDe.get(c.pista) === 'video');
  if (!videosAntes.some(cambiado)) return despues;
  const porPista = new Map();
  for (const c of videosAntes) (porPista.get(c.pista) || porPista.set(c.pista, []).get(c.pista)).push(c);
  for (const l of porPista.values()) l.sort((a, b) => a.start - b.start);
  /** Segundo `t` del montaje de antes → el de después, por el clip de la pista `pid` que lo tiene. */
  const mapear = (pid, t) => {
    const lista = porPista.get(pid) || [];
    const c = lista.find((x) => x.start - 1e-6 <= t && t <= fin(x) + 1e-6) || [...lista].reverse().find((x) => fin(x) <= t + 1e-6);
    const d = c && ahora.get(c.id);
    if (!d) return t;
    if (t > fin(c) + 1e-6) return t + fin(d) - fin(c); // en un hueco: se mueve con el final del clip de antes
    return d.start + localDeFuente(d, fuenteEn(c, t - c.start));
  };
  return despues.map((x) => {
    const a = eraAntes.get(x.id);
    if (!a || tipoDe.get(x.pista) !== 'texto' || excluir.has(x.id)) return x;
    // Lo que la acción ya ha cambiado (borrado con ripple de su pista, recorte de silencios…) no se toca.
    if (a.start !== x.start || a.dur !== x.dur) return x;
    const dueno = duenoEn(pistasVideo, porPista, x.start);
    if (!dueno || !cambiado(dueno)) return x;
    const pid = dueno.pista;
    const ini = aFotograma(mapear(pid, x.start), fps);
    const finN = aFotograma(mapear(pid, fin(x)), fps);
    if (Math.abs(ini - x.start) < 1e-6 && Math.abs(finN - fin(x)) < 1e-6) return x;
    const y = { ...x, start: Math.max(0, ini), dur: Math.max(1 / fps, finN - ini) };
    // Cada palabra sigue cayendo donde se dice.
    const us = (v) => Math.round(v * 1e6) / 1e6 + 0; // (sin -0)
    if (Array.isArray(x.tiempos)) y.tiempos = x.tiempos.map((s) => us(Math.max(0, Math.min(y.dur, mapear(pid, x.start + s) - y.start))));
    // Keyframes del texto (segundos desde su `in`): sobre los mismos momentos del vídeo.
    if (x.claves) {
      const base = x.in ?? 0;
      y.claves = Object.fromEntries(
        Object.entries(x.claves).map(([k, ks]) => [k, Array.isArray(ks) ? ks.map((q) => ({ ...q, t: us(base + mapear(pid, x.start + q.t - base) - y.start) })) : ks]),
      );
    }
    return clipConTiempos(y, (t) => (x.in ?? 0) + mapear(pid, x.start + t - (x.in ?? 0)) - y.start);
  });
}

// ── Congelar fotograma ───────────────────────────────────────────────
/**
 * «Congelar aquí»: parte el clip de vídeo `id` en el segundo `t` del montaje (al fotograma) y mete
 * un fotograma congelado de `dur` s; lo de después (en todas las pistas: el resto del clip, su
 * audio, los textos y los gráficos que empiezan a partir de ahí) se retrasa `dur`. Lo que pasa por
 * encima del corte en otras pistas (música, un subtítulo largo) se queda como está. El congelado
 * lleva el encuadre de ese instante ya fijo (sin keyframes ni velocidad) y nada de audio.
 * Devuelve { proyecto, id } (id del congelado) o null si no se puede.
 */
export function congelarEn(p, id, t0, dur) {
  const fps = p.fps || 30;
  const c0 = p.clips.find((c) => c.id === id);
  if (!c0) return null;
  const t = aFotograma(t0, fps);
  const N = Math.max(1, Math.round(dur * fps)) / fps;
  if (t < c0.start - 1e-6 || t >= fin(c0) - 0.5 / fps) return null;
  const c = normalizarVelocidad(c0);
  const local = Math.max(0, t - c.start);
  const fuente = fuenteEn(c, Math.floor(local * fps + 1e-4) / fps);
  const enc = encuadreEn(c, local);
  // El congelado: el fotograma que se ve en `t`, con el encuadre de ese instante fijo.
  const { claves: _k, velocidad: _v, transicion: _tr, enlace: _e, seguirCara: _s, origen: _o, movimiento: _mv, ...base } = c;
  const congelado = { ...base, id: nuevoId('c'), start: t, dur: N, in: fuente, congelado: true };
  for (const k of ['escala', 'x', 'y', 'giro', 'recorte', 'esquinas']) if (enc[k] !== undefined) congelado[k] = enc[k];
  // Los efectos y la opacidad, también con los valores de ese instante.
  for (const k of [...propsFx(c), 'opacidad']) if (c.claves?.[k]?.length) Object.assign(congelado, conValor(congelado, k, valorEn(c, k, fuenteEn(c, local))));
  // Los textos que siguen el zoom de la escena se quedan donde estaban en ese instante.
  if (['escala', 'x', 'y'].some((k) => c.claves?.[k]?.length)) congelado.escenaFinal = encuadreFinal(c);
  // Los enlazados (su audio) se parten también en `t`.
  const juntos = enlazados(p.clips, new Set([id]));
  const clips = [];
  for (const x of p.clips) {
    const r = juntos.has(x.id) && x.start < t - 1e-6 && fin(x) > t + 1e-6 ? partir(x, t) : null;
    if (r) clips.push(...r);
    else clips.push(x);
  }
  // Lo que empieza en `t` o después, `dur` más tarde.
  const movidos = clips.map((x) => (x.start >= t - 1e-6 ? { ...x, start: aFotograma(x.start + N, fps) } : x));
  // Las mitades de después de un vídeo y su audio, con un enlace nuevo entre ellas.
  const porEnlace = new Map();
  for (const x of movidos) if (x.enlace && x.start >= t + N - 1e-6 && movidos.some((o) => o.enlace === x.enlace && o.start < t - 1e-6) && !porEnlace.has(x.enlace)) porEnlace.set(x.enlace, nuevoId('e'));
  const res = movidos.map((x) => (x.enlace && porEnlace.has(x.enlace) && x.start >= t + N - 1e-6 ? { ...x, enlace: porEnlace.get(x.enlace) } : x));
  return { proyecto: { ...p, clips: repararEnlaces([...res, congelado]) }, id: congelado.id };
}
