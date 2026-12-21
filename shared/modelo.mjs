// Modelo de @Film compartido por la interfaz (React) y el proceso principal (exportación).
// Todo en segundos. Un clip ocupa [start, start + dur) en la línea de tiempo y lee
// [in, finFuente(c)) de su medio (= [in, in + dur) salvo con velocidad constante).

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
    plantilla: null,
    reglasIA: [],
    ducking: true,
    estilos: estilosPorDefecto(),
    pistas: [
      { id: 't2', tipo: 'texto', papel: 'titulo', nombre: 'T2 Títulos', oculta: false, bloqueada: false },
      { id: 't1', tipo: 'texto', papel: 'subtitulo', nombre: 'T1 Subtítulos', oculta: false, bloqueada: false },
      { id: 'v2', tipo: 'video', nombre: 'V2 B-roll', oculta: false, bloqueada: false },
      { id: 'v1', tipo: 'video', nombre: 'V1 Principal', oculta: false, bloqueada: false },
      { id: 'a1', tipo: 'audio', papel: 'voz', nombre: 'A1 Voz', muda: false, bloqueada: false },
      { id: 'a2', tipo: 'audio', papel: 'musica', nombre: 'A2 Música', muda: false, bloqueada: false },
      { id: 'a3', tipo: 'audio', papel: 'sfx', nombre: 'A3 SFX', muda: false, bloqueada: false },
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
export function normalizarProyecto(p) {
  const base = proyectoVacio(p.nombre);
  const out = { ...base, ...p, estilos: { ...base.estilos, ...(p.estilos || {}) } };
  const faltan = base.pistas.filter((t) => t.tipo === 'texto' && !out.pistas.some((x) => x.id === t.id));
  out.pistas = [...faltan, ...out.pistas];
  const orden = { texto: 0, video: 1, audio: 2 };
  out.pistas = [...out.pistas].sort((a, b) => orden[a.tipo] - orden[b.tipo]);
  out.clips = repararEnlaces(out.clips || []);
  return out;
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
      out.push({ ...c, id: c.start < desde - 1e-6 ? nuevoId('c') : c.id, start: hasta, in: inTrasCorte(c, corte), dur: c.dur - corte });
    }
  }
  return out;
}

/** Parte un clip en el instante t de la línea de tiempo. Devuelve [izquierda, derecha] o null. */
export function partir(c, t) {
  if (t <= c.start + 1e-3 || t >= fin(c) - 1e-3) return null;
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
  return [izq, der];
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
    for (const c of out) {
      if (!pistas.has(c.pista)) {
        nuevos.push(c);
        continue;
      }
      const f = fin(c);
      if (f <= a + 1e-6) nuevos.push(c); // antes
      else if (c.start >= b - 1e-6) nuevos.push({ ...c, start: c.start - d }); // después
      else {
        // Cruza el tramo: queda lo de antes de a y lo de después de b (pegado en a).
        if (c.start < a - 1e-6) nuevos.push({ ...c, dur: a - c.start });
        if (f > b + 1e-6) {
          const corte = b - c.start;
          nuevos.push({ ...c, id: c.start < a - 1e-6 ? nuevoId('c') : c.id, start: a, in: inTrasCorte(c, corte), dur: f - b });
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
      const k = factorConstante(c);
      const s = Math.max(c.start, c.start + (w.s - c.in) / k);
      const e = Math.min(fin(c), c.start + (w.e - c.in) / k);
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
    clips: p.clips.map((c) => (p.medios[c.medio]?.tipo === 'video' ? { ...c, look: pl.look || undefined } : c)),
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
 * Pista nueva. Vídeo: encima de `junto` (o encima de todas las de vídeo). Audio: debajo de
 * `junto` (o al final). Devuelve { p, id }.
 * @param {any} p
 * @param {'video'|'audio'} tipo
 * @param {string|null} [junto]
 */
export function nuevaPista(p, tipo, junto = null) {
  const mismas = p.pistas.filter((t) => t.tipo === tipo);
  const letra = tipo === 'video' ? 'v' : 'a';
  let n = mismas.length + 1;
  while (p.pistas.some((t) => t.id === `${letra}${n}`)) n++;
  const id = `${letra}${n}`;
  const pista = tipo === 'video'
    ? { id, tipo, nombre: `V${n} Vídeo`, oculta: false, bloqueada: false }
    : { id, tipo, nombre: `A${n} Audio`, muda: false, bloqueada: false };
  const pistas = [...p.pistas];
  const ref = junto ? pistas.findIndex((t) => t.id === junto) : -1;
  if (tipo === 'video') {
    const i = ref >= 0 ? ref : pistas.findIndex((t) => t.tipo === 'video');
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
// La velocidad puede ser una rampa, que NO cambia la duración del clip ni el tramo del bruto que
// usa (la velocidad media es 1: lo que se gana en lo rápido se gasta en lo lento), o constante
// (`{ forma: 'constante', factor }`, como «Velocidad/duración» de Premiere): el clip lee
// [in, in + dur·factor) del bruto, así que cambiar el factor cambia su duración.

export const PROPS_ANIMABLES = ['escala', 'x', 'y', 'giro']; // encuadre (vídeo e imagen); giro = rotación libre en grados
/** Todo lo que puede llevar keyframes: el encuadre y el volumen (audio). */
export const TODAS_CLAVES = ['escala', 'x', 'y', 'giro', 'volumen'];
const BASE_PROP = { escala: 1, x: 0, y: 0, giro: 0, volumen: 1 };
const suave = (u) => u * u * (3 - 2 * u);

/** Valor de una propiedad en el segundo `fuente` del bruto. */
export function valorEn(c, prop, fuente) {
  const ks = c.claves?.[prop];
  if (!ks?.length) return c[prop] ?? BASE_PROP[prop];
  if (fuente <= ks[0].t) return ks[0].v;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i];
    const b = ks[i + 1];
    if (fuente <= b.t) {
      const u = (fuente - a.t) / Math.max(1e-6, b.t - a.t);
      return a.v + (b.v - a.v) * (b.curva === 'lineal' ? u : suave(u));
    }
  }
  return ks[ks.length - 1].v;
}

export const tieneClaves = (c) => PROPS_ANIMABLES.some((k) => c.claves?.[k]?.length);

/** El clip con su encuadre (zoom, posición) en el segundo `local` desde que empieza. */
export function encuadreEn(c, local) {
  if (!tieneClaves(c)) return c;
  const f = fuenteEn(c, local);
  return { ...c, escala: valorEn(c, 'escala', f), x: valorEn(c, 'x', f), y: valorEn(c, 'y', f), giro: valorEn(c, 'giro', f) };
}

/** Pone (o cambia) un keyframe de `prop` con valor `v` en el segundo `fuente` del bruto. */
export function ponerClave(c, prop, fuente, v) {
  const ks = [...(c.claves?.[prop] || [])].filter((k) => Math.abs(k.t - fuente) > 1 / 120);
  // El primer keyframe de una propiedad guarda también el valor de antes al principio del clip,
  // para que haya movimiento desde ya (si el cabezal no está en el principio).
  if (!ks.length && fuente - c.in > 1 / 30) ks.push({ t: c.in, v: c[prop] ?? BASE_PROP[prop] });
  ks.push({ t: fuente, v });
  ks.sort((a, b) => a.t - b.t);
  return { ...c, [prop]: v, claves: { ...(c.claves || {}), [prop]: ks } };
}

export function quitarClave(c, prop, fuente) {
  const ks = (c.claves?.[prop] || []).filter((k) => Math.abs(k.t - fuente) > 1 / 120);
  const claves = { ...(c.claves || {}), [prop]: ks };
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

/** Formas de las rampas: puntos (τ, w) con w=0 lento y w=1 rápido; entre puntos, curva suave. */
export const RAMPAS = {
  rampa: { nombre: 'Rápido → lento → rápido', forma: [[0, 1], [0.1, 1], [0.25, 0], [0.75, 0], [0.9, 1], [1, 1]] },
  frenada: { nombre: 'Rápido → lento', forma: [[0, 1], [0.15, 1], [0.45, 0], [1, 0]] },
  arranque: { nombre: 'Lento → rápido', forma: [[0, 0], [0.55, 0], [0.85, 1], [1, 1]] },
  pulso: { nombre: 'Lento → rápido → lento', forma: [[0, 0], [0.3, 0], [0.42, 1], [0.58, 1], [0.7, 0], [1, 0]] },
};
/** Lo lento de cada intensidad (×). Lo rápido sale solo, para que la media sea 1. */
export const INTENSIDADES = { suave: 0.5, media: 0.3, fuerte: 0.18 };

const N_TABLA = 400;
const tablas = new Map();
function pesoEn(forma, tau) {
  if (tau <= forma[0][0]) return forma[0][1];
  for (let i = 0; i < forma.length - 1; i++) {
    const [a, wa] = forma[i];
    const [b, wb] = forma[i + 1];
    if (tau <= b) return wa + (wb - wa) * suave((tau - a) / Math.max(1e-6, b - a));
  }
  return forma[forma.length - 1][1];
}
/** Tabla de la rampa: velocidad v(τ) y avance acumulado F(τ) (0→1) en N_TABLA pasos. */
function tablaRampa(vel) {
  const k = `${vel.forma}|${vel.lento}`;
  if (tablas.has(k)) return tablas.get(k);
  const forma = RAMPAS[vel.forma]?.forma;
  if (!forma) return null;
  const w = Array.from({ length: N_TABLA + 1 }, (_, i) => pesoEn(forma, i / N_TABLA));
  const W = w.reduce((s, x, i) => s + (i ? (x + w[i - 1]) / 2 : 0), 0) / N_TABLA;
  const l = Math.min(0.95, Math.max(0.05, vel.lento));
  const r = l + (1 - l) / Math.max(0.05, W);
  const v = w.map((x) => l + (r - l) * x);
  const F = [0];
  for (let i = 1; i <= N_TABLA; i++) F.push(F[i - 1] + (v[i] + v[i - 1]) / 2 / N_TABLA);
  const tot = F[N_TABLA];
  const t = { v: v.map((x) => x / tot), F: F.map((x) => x / tot), rapido: r / tot, lento: l / tot };
  tablas.set(k, t);
  return t;
}
const interpTabla = (arr, tau) => {
  const x = Math.min(1, Math.max(0, tau)) * N_TABLA;
  const i = Math.min(N_TABLA - 1, Math.floor(x));
  return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
};

/** Límites de la velocidad constante (×). */
export const FACTOR_MIN = 0.1;
export const FACTOR_MAX = 8;
export const limitarFactor = (k) => Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, Number(k) || 1));
export const esConstante = (c) => c?.velocidad?.forma === 'constante';
export const esRampa = (c) => !!c?.velocidad && c.velocidad.forma !== 'constante' && !!RAMPAS[c.velocidad.forma];
/** Factor de la velocidad constante del clip (1 si no tiene o si es una rampa). */
export const factorConstante = (c) => (esConstante(c) ? limitarFactor(c.velocidad.factor) : 1);
/** Segundos del bruto que usa el clip (con velocidad constante, dur·factor; si no, dur). */
export const largoFuente = (c) => c.dur * factorConstante(c);
/** Segundo del bruto donde acaba el clip. */
export const finFuente = (c) => c.in + largoFuente(c);
/**
 * `in` del trozo de después al cortar el clip a `local` segundos de su principio. Con velocidad
 * constante avanza local·factor; las rampas conservan su comportamiento de siempre (in + local).
 */
export const inTrasCorte = (c, local) => c.in + local * factorConstante(c);

/**
 * Pone la velocidad `vel` (null = normal, una rampa o `{ forma: 'constante', factor }`) a los
 * clips `ids` sin cambiar el tramo del bruto que leen: cambia su duración (lo que sobra o falta
 * se recorre en la misma pista: lo de después se adelanta o se retrasa, nada se pisa).
 * Las rampas solo van en vídeo: los clips de audio con una rampa se quedan a velocidad normal.
 * `esAudio(c)` dice si un clip es de audio; `duracionMedio(c)`, cuánto dura su bruto.
 * Devuelve la lista nueva de clips.
 * @param {any[]} clips
 * @param {Set<string>} ids
 * @param {any} vel
 * @param {{ fps?: number, esAudio?: (c: any) => boolean, duracionMedio?: (c: any) => number }} [op]
 */
export function aplicarVelocidad(clips, ids, vel, { fps = 30, esAudio = () => false, duracionMedio = () => Infinity } = {}) {
  const k = vel?.forma === 'constante' ? limitarFactor(vel.factor) : 1;
  const nuevos = new Map(); // id → clip nuevo
  for (const c of clips) {
    if (!ids.has(c.id)) continue;
    let v = vel && (vel.forma === 'constante' ? (Math.abs(k - 1) < 1e-4 ? undefined : { forma: 'constante', factor: k }) : esAudio(c) ? undefined : vel);
    const kv = v?.forma === 'constante' ? k : 1;
    const largo = largoFuente(c);
    // Duración en fotogramas enteros, sin pasar del final del tramo del bruto.
    // Duración en fotogramas enteros (redondeada: cambiar varias veces el factor no va comiendo
    // bruto), sin pasar del final del medio.
    let dur = c.dur;
    if (esConstante(c) || kv !== 1) {
      dur = Math.max(1 / fps, Math.round((largo / kv) * fps) / fps);
      if (c.in + dur * kv > duracionMedio(c) + 1e-6) dur = Math.max(1 / fps, Math.floor(((duracionMedio(c) - c.in) / kv) * fps + 1e-6) / fps);
    }
    if (!c.velocidad && !v && dur === c.dur) continue; // ya estaba así
    nuevos.set(c.id, { ...c, velocidad: v || undefined, dur });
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

/** Segundo del bruto que se ve a `local` segundos del principio del clip. */
export function fuenteEn(c, local) {
  if (esConstante(c)) return c.in + local * factorConstante(c);
  const tb = c.velocidad ? tablaRampa(c.velocidad) : null;
  if (!tb || c.dur <= 0) return c.in + local;
  return c.in + c.dur * interpTabla(tb.F, local / c.dur);
}
/** Velocidad (×) a `local` segundos del principio del clip. */
export function velocidadEn(c, local) {
  if (esConstante(c)) return factorConstante(c);
  const tb = c.velocidad ? tablaRampa(c.velocidad) : null;
  if (!tb || c.dur <= 0) return 1;
  return interpTabla(tb.v, local / c.dur);
}
/** Lo más rápido y lo más lento de la rampa (para enseñarlo). */
export function extremosRampa(vel) {
  const tb = vel && vel.forma !== 'constante' ? tablaRampa(vel) : null;
  return tb ? { rapido: tb.rapido, lento: tb.lento } : null;
}
/** Inverso de fuenteEn: a qué segundo del clip corresponde el segundo `fuente` del bruto. */
export function localDeFuente(c, fuente) {
  if (esConstante(c)) return (fuente - c.in) / factorConstante(c);
  const tb = c.velocidad ? tablaRampa(c.velocidad) : null;
  if (!tb || c.dur <= 0) return fuente - c.in;
  const f = (fuente - c.in) / c.dur;
  let lo = 0;
  let hi = N_TABLA;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tb.F[m] <= f) lo = m;
    else hi = m;
  }
  const u = (f - tb.F[lo]) / Math.max(1e-9, tb.F[hi] - tb.F[lo]);
  return Math.min(c.dur, Math.max(0, ((lo + Math.min(1, Math.max(0, u))) / N_TABLA) * c.dur));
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
  const o = (i) => `'clip(val+${(x.o[i] * 255).toFixed(3)},0,255)'`;
  return Math.abs(x.o[0]) > 1e-4 ? [mezcla, `lutrgb=r=${o(0)}:g=${o(1)}:b=${o(2)}`] : [mezcla];
}
