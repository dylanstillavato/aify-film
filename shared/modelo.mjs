// Modelo de @Film compartido por la interfaz (React) y el proceso principal (exportación).
// Todo en segundos. Un clip ocupa [start, start + dur) en la línea de tiempo y lee
// [in, in + dur) de su medio.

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
    version: 1,
    nombre,
    formato: '9:16',
    fps: 30,
    cliente: null,
    medios: {},
    pistas: [
      { id: 'v2', tipo: 'video', nombre: 'V2 B-roll', oculta: false, bloqueada: false },
      { id: 'v1', tipo: 'video', nombre: 'V1 Principal', oculta: false, bloqueada: false },
      { id: 'a1', tipo: 'audio', papel: 'voz', nombre: 'A1 Voz', muda: false, bloqueada: false },
      { id: 'a2', tipo: 'audio', papel: 'musica', nombre: 'A2 Música', muda: false, bloqueada: false },
      { id: 'a3', tipo: 'audio', papel: 'sfx', nombre: 'A3 SFX', muda: false, bloqueada: false },
    ],
    clips: [],
  };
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
  for (const c of clips) {
    if (c.pista !== pistaId || excluir.has(c.id) || fin(c) <= desde + 1e-6 || c.start >= hasta - 1e-6) {
      out.push(c);
      continue;
    }
    // Trozo de antes
    if (c.start < desde - 1e-6) out.push({ ...c, dur: desde - c.start });
    // Trozo de después
    if (fin(c) > hasta + 1e-6) {
      const corte = hasta - c.start;
      out.push({ ...c, id: c.start < desde - 1e-6 ? nuevoId('c') : c.id, start: hasta, in: c.in + corte, dur: c.dur - corte });
    }
  }
  return out;
}

/** Parte un clip en el instante t de la línea de tiempo. Devuelve [izquierda, derecha] o null. */
export function partir(c, t) {
  if (t <= c.start + 1e-3 || t >= fin(c) - 1e-3) return null;
  const izq = { ...c, dur: t - c.start };
  const der = { ...c, id: nuevoId('c'), start: t, in: c.in + (t - c.start), dur: fin(c) - t };
  return [izq, der];
}

/** Clips enlazados (vídeo + su audio) con el mismo `enlace`. */
export function enlazados(clips, ids) {
  const enlaces = new Set(clips.filter((c) => ids.has(c.id) && c.enlace).map((c) => c.enlace));
  const out = new Set(ids);
  for (const c of clips) if (c.enlace && enlaces.has(c.enlace)) out.add(c.id);
  return out;
}

/** Ruta legible de tiempo: 00:01:02:15 (hh:mm:ss:ff). */
export function timecode(t, fps = 30) {
  const tot = Math.max(0, Math.round(t * fps));
  const ff = tot % fps;
  const s = Math.floor(tot / fps);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}:${p(ff)}`;
}
