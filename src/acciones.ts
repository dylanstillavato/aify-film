import { aFotograma, conPlantilla, duracionProyecto, enlazados, fin, MULETILLAS, normalizarProyecto, nuevoId, palabrasDelMontaje, partir, proyectoVacio, puntosDeEdicion, quitarRangos, sobrescribir, unirRangos, hayPersona, hayVoz, separarBroll, repararEnlaces, nuevaPista, ocupada } from '../shared/modelo.mjs';
import { ajustar, almacen, cambiar, ia, irA, reproducir, medios, progresoTexto, reiniciarHistorial, reloj, textos } from './estado';
import type { Clip, EstiloTexto, Medio, Palabra, Plantilla, Proyecto } from './tipos';

const est = () => almacen.get();
const proy = () => est().proyecto;

// ── Medios ────────────────────────────────────────────────────────
export async function importar(rutas: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const ruta of rutas) {
    const ya = Object.entries(proy().medios).find(([, m]) => m.ruta === ruta);
    if (ya) {
      ids.push(ya[0]);
      continue;
    }
    try {
      const m = (await window.film.analizar(ruta)) as Medio;
      const id = nuevoId('m');
      cambiar((p) => {
        const vacio = Object.keys(p.medios).length === 0;
        const fps = vacio && m.tipo === 'video' ? [24, 25, 30, 50, 60].reduce((a, b) => (Math.abs(b - m.fps) < Math.abs(a - m.fps) ? b : a)) : p.fps;
        return { ...p, fps, medios: { ...p.medios, [id]: m } };
      });
      medios.set((s) => ({ ...s, [id]: { proxyPct: 0 } }));
      window.film.preparar(id, m);
      ids.push(id);
    } catch (e) {
      console.error('No se pudo importar', ruta, e);
    }
  }
  return ids;
}

export function prepararTodos(p: Proyecto) {
  medios.set({});
  // En el orden en que salen en el montaje: lo primero que ves es lo primero que se prepara.
  const primero = (id: string) => Math.min(Infinity, ...p.clips.filter((c) => c.medio === id).map((c) => c.start));
  const orden = Object.entries(p.medios).sort(([a], [b]) => primero(a) - primero(b));
  for (const [id, m] of orden) {
    medios.set((s) => ({ ...s, [id]: { proxyPct: 0 } }));
    window.film.preparar(id, m);
    window.film2.textoCache(m).then((ws) => ws && textos.set((t) => ({ ...t, [m.clave]: ws })));
  }
  pedirProxiesDeColor(p);
}

/** Pide el proxy con color de cada (medio, look) que use el montaje. */
export function pedirProxiesDeColor(p: Proyecto) {
  const pedidos = new Set<string>();
  for (const c of p.clips) {
    if (!c.look || !c.medio) continue;
    const k = `${c.medio}|${c.look}`;
    const st = medios.get()[c.medio];
    if (pedidos.has(k) || st?.lookUrl?.[c.look] || st?.lookPct?.[c.look] !== undefined) continue;
    pedidos.add(k);
    medios.set((s) => ({ ...s, [c.medio]: { ...s[c.medio], lookPct: { ...s[c.medio]?.lookPct, [c.look!]: 0 } } }));
    window.film2.proxyLook(c.medio, p.medios[c.medio], c.look);
  }
}

/** Lo que está bajo el cabezal y aún no tiene proxy pasa delante en la cola. */
let ultimoPriorizado = '';
export function priorizarCabezal() {
  const p = proy();
  const t = reloj.get().t;
  for (const c of p.clips) {
    if (t < c.start || t >= c.start + c.dur || !p.medios[c.medio]) continue;
    const st = medios.get()[c.medio];
    const m = p.medios[c.medio];
    if (st?.urlProxy || m.clave === ultimoPriorizado) continue;
    ultimoPriorizado = m.clave;
    window.film2.priorizar(m.clave);
  }
}

// ── Colocar clips ────────────────────────────────────────────────
function pistaVozPorDefecto(p: Proyecto) {
  return p.pistas.find((t) => t.tipo === 'audio' && t.papel === 'voz') || p.pistas.find((t) => t.tipo === 'audio');
}
function pistaVideoPrincipal(p: Proyecto) {
  const v = p.pistas.filter((t) => t.tipo === 'video');
  return v[v.length - 1];
}

/**
 * Coloca un medio en una pista a partir de `start`, sobrescribiendo lo que haya.
 * Un vídeo con sonido en la pista de vídeo de abajo arrastra su audio a la pista de voz;
 * en las de arriba (b-roll) entra sin sonido para no pisar la voz.
 */
/**
 * Pone un medio en la línea de tiempo. Con `capaNueva` (al soltar un archivo) nunca pisa: si
 * ahí ya hay algo, crea una pista nueva (encima si es vídeo, debajo si es audio).
 */
export function colocar(medioId: string, pistaId: string | null, start: number, desde = 0, dur?: number, capaNueva = false) {
  cambiar((p) => {
    const m = p.medios[medioId];
    if (!m) return p;
    let pista = p.pistas.find((t) => t.id === pistaId);
    const quiereVideo = m.tipo !== 'audio';
    if (!pista || (pista.tipo === 'video') !== quiereVideo) {
      pista = quiereVideo ? pistaVideoPrincipal(p) : p.pistas.find((t) => t.tipo === 'audio' && t.papel === 'musica') || pistaVozPorDefecto(p);
    }
    if (!pista) return p;
    const s = aFotograma(Math.max(0, start), p.fps);
    const d = dur ?? Math.max(1 / p.fps, m.duracion - desde);
    if (capaNueva && (pista.bloqueada || ocupada(p, pista.id, s, s + d))) {
      // Primero una pista libre de ese tipo justo al lado; si no hay, una nueva.
      const tipo = quiereVideo ? 'video' : 'audio';
      const vecinas = p.pistas.filter((t) => t.tipo === tipo && !t.bloqueada && !ocupada(p, t.id, s, s + d));
      const libre = vecinas.find((t) => t.id !== pistaVideoPrincipal(p)?.id);
      if (libre) pista = libre;
      else {
        const r = nuevaPista(p, tipo, pista.id);
        p = r.p as Proyecto;
        pista = p.pistas.find((t) => t.id === r.id)!;
      }
    }
    if (pista.bloqueada) return p;
    const base: Clip = { id: nuevoId('c'), medio: medioId, pista: pista.id, start: s, in: desde, dur: d, volumen: 1, escala: 1, x: 0, y: 0 };
    // El color de la plantilla entra solo en los vídeos (no en fotos ni audio).
    if (m.tipo === 'video' && p.look) base.look = p.look;
    let clips = sobrescribir(p.clips, pista.id, s, s + d);
    const nuevos: Clip[] = [base];
    const voz = pistaVozPorDefecto(p);
    if (m.tipo === 'video' && m.audio && pista.id === pistaVideoPrincipal(p)?.id && voz && !voz.bloqueada) {
      const enlace = nuevoId('e');
      base.enlace = enlace;
      clips = sobrescribir(clips, voz.id, s, s + d);
      nuevos.push({ ...base, id: nuevoId('c'), pista: voz.id, enlace });
    }
    return { ...p, clips: [...clips, ...nuevos] };
  });
}

/** Añade el medio al final de la pista principal (o de su pista de audio). */
export function anadirAlFinal(medioId: string) {
  const p = proy();
  const m = p.medios[medioId];
  if (!m) return;
  const pista = m.tipo === 'audio' ? p.pistas.find((t) => t.tipo === 'audio' && t.papel === 'musica') : pistaVideoPrincipal(p);
  const finPista = p.clips.filter((c) => c.pista === pista?.id).reduce((a, c) => Math.max(a, fin(c)), 0);
  colocar(medioId, pista?.id ?? null, finPista);
}

// ── Edición ──────────────────────────────────────────────────────
const pistaLibre = (p: Proyecto, c: Clip) => !p.pistas.find((t) => t.id === c.pista)?.bloqueada;

/** Corta en el cabezal: los seleccionados o, si no hay, todo lo que pasa por el cabezal. */
export function cortarEnCabezal() {
  const t = aFotograma(reloj.get().t, proy().fps);
  const sel = new Set(est().seleccion);
  cortarEn(t, sel.size ? enlazados(proy().clips, sel) : null);
}

export function cortarEn(t: number, ids: Set<string> | null) {
  cambiar((p) => {
    let tocado = false;
    const clips: Clip[] = [];
    for (const c of p.clips) {
      const elegible = (ids ? ids.has(c.id) : true) && pistaLibre(p, c);
      const r = elegible ? partir(c, t) : null;
      if (r) {
        tocado = true;
        clips.push(...r);
      } else clips.push(c);
    }
    if (!tocado) return p;
    // Las dos mitades de un vídeo y su audio siguen enlazadas entre sí.
    const porEnlace = new Map<string, string>();
    for (const c of clips) {
      if (c.enlace && c.start >= t - 1e-6 && clips.some((o) => o.enlace === c.enlace && o.start < t - 1e-6)) {
        if (!porEnlace.has(c.enlace)) porEnlace.set(c.enlace, nuevoId('e'));
      }
    }
    const res = clips.map((c) => (c.enlace && porEnlace.has(c.enlace) && c.start >= t - 1e-6 ? { ...c, enlace: porEnlace.get(c.enlace) } : c));
    return { ...p, clips: repararEnlaces(res) };
  });
}

export function borrarSeleccion(cerrarHueco = false) {
  const sel = enlazados(proy().clips, new Set(est().seleccion));
  if (!sel.size) return;
  cambiar(
    (p) => {
      const quitados = p.clips.filter((c) => sel.has(c.id) && pistaLibre(p, c));
      if (!quitados.length) return p;
      let clips = p.clips.filter((c) => !quitados.includes(c));
      if (cerrarHueco) {
        // Ripple: en cada pista tocada, lo de después se adelanta lo que se ha quitado.
        const pistas = new Set(quitados.map((c) => c.pista));
        for (const pid of pistas) {
          const huecos = quitados.filter((c) => c.pista === pid).sort((a, b) => b.start - a.start);
          for (const h of huecos) {
            clips = clips.map((c) => (c.pista === pid && c.start >= fin(h) - 1e-6 ? { ...c, start: aFotograma(c.start - h.dur, p.fps) } : c));
          }
        }
      }
      return { ...p, clips };
    },
    { seleccion: [] },
  );
}

/** Seleccionar un clip (con su enlazado). */
export function seleccionar(id: string | null, sumar = false) {
  if (!id) return ajustar({ seleccion: [] });
  const base = new Set(sumar ? est().seleccion : []);
  if (sumar && base.has(id)) {
    const fuera = enlazados(proy().clips, new Set([id]));
    ajustar({ seleccion: [...base].filter((x) => !fuera.has(x)) });
    return;
  }
  base.add(id);
  ajustar({ seleccion: [...enlazados(proy().clips, base)] });
}

export function editarClip(id: string, cambios: Partial<Clip>, conEnlazados = false) {
  cambiar((p) => {
    const ids = conEnlazados ? enlazados(p.clips, new Set([id])) : new Set([id]);
    return { ...p, clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, ...cambios } : c)) };
  });
}

export function desenlazar() {
  const sel = new Set(est().seleccion);
  cambiar((p) => ({ ...p, clips: p.clips.map((c) => (sel.has(c.id) ? { ...c, enlace: undefined } : c)) }));
}

// ── Navegación ───────────────────────────────────────────────────
export function saltarEdicion(dir: 1 | -1) {
  const t = reloj.get().t;
  const pts = puntosDeEdicion(proy());
  const sig = dir > 0 ? pts.find((x) => x > t + 1e-3) : [...pts].reverse().find((x) => x < t - 1e-3);
  if (sig !== undefined) irA(sig);
}

export function pasoFotograma(n: number) {
  const fps = proy().fps;
  irA(aFotograma(reloj.get().t + n / fps, fps));
}

export function ajustarZoomATodo(anchoVisible: number) {
  const d = Math.max(5, duracionProyecto(proy()));
  ajustar({ zoom: Math.max(2, Math.min(800, (anchoVisible - 40) / d)) });
}

// ── Proyecto ─────────────────────────────────────────────────────
export function nuevoProyecto() {
  reiniciarHistorial();
  irA(0);
  ajustar({ proyecto: normalizarProyecto(proyectoVacio()) as Proyecto, ruta: null, guardado: true, seleccion: [], pantalla: 'editor' });
  ia.set((x) => ({ ...x, propuestas: null, firma: '' }));
  medios.set({});
}

export function cargarProyecto(json: string, ruta: string | null) {
  const p = normalizarProyecto(JSON.parse(json)) as Proyecto;
  reiniciarHistorial();
  irA(0);
  ajustar({ proyecto: p, ruta, guardado: !!ruta, seleccion: [], pantalla: 'editor' });
  ia.set((x) => ({ ...x, propuestas: null, firma: '' }));
  prepararTodos(p);
}

export async function guardar(como = false) {
  const e = est();
  const ruta = await window.film.guardar(JSON.stringify(e.proyecto, null, 1), como ? null : e.ruta);
  if (ruta) ajustar({ ruta, guardado: true });
  return !!ruta;
}

/** Volver a la pantalla de inicio (guarda antes si el proyecto ya tiene archivo). */
export async function irAInicio() {
  const e = est();
  reproducir(false);
  if (!e.guardado && e.proyecto.clips.length) {
    if (!(await guardar())) return;
  }
  ajustar({ pantalla: 'inicio', seleccion: [] });
}

export async function abrir() {
  const r = await window.film.abrir();
  if (r) cargarProyecto(r.json, r.ruta);
}

// ── Desde una ruta (biblioteca de sonidos): importar y colocar ────
export async function colocarRuta(ruta: string, pistaId: string | null, t: number, capaNueva = false) {
  const [id] = await importar([ruta]);
  if (id) colocar(id, pistaId, t, 0, undefined, capaNueva);
}

// ── Fase 2: cortar por el texto ──────────────────────────────────
const pistasLibres = (p: Proyecto) => new Set(p.pistas.filter((t) => !t.bloqueada).map((t) => t.id));

export function palabrasMontaje() {
  return palabrasDelMontaje(proy(), textos.get()) as (Palabra & { clip: string })[];
}

/** Transcribe los brutos que suenan en las pistas de voz (los que aún no tienen texto). */
export async function transcribirMontaje() {
  const p = proy();
  const voz = new Set(p.pistas.filter((t) => t.papel === 'voz').map((t) => t.id));
  const ids = [...new Set(p.clips.filter((c) => voz.has(c.pista)).map((c) => c.medio))];
  for (const id of ids) {
    const m = p.medios[id];
    if (!m || textos.get()[m.clave]) continue;
    progresoTexto.set((s) => ({ ...s, [m.clave]: 0 }));
    try {
      const ws = await window.film2.transcribir(m);
      textos.set((t) => ({ ...t, [m.clave]: ws }));
    } catch (e: any) {
      progresoTexto.set((s) => ({ ...s, [m.clave]: -1 }));
      throw e;
    } finally {
      progresoTexto.set((s) => {
        const { [m.clave]: _x, ...resto } = s;
        return resto;
      });
    }
  }
}

/** Quita tramos de tiempo cerrando el hueco en todas las pistas libres (un paso de deshacer). */
export function quitarTramos(rangos: [number, number][], margen = 0) {
  const fps = proy().fps;
  const r = unirRangos(rangos.map(([a, b]) => [aFotograma(a + margen, fps), aFotograma(b - margen, fps)] as [number, number]).filter(([a, b]) => b - a >= 1 / fps));
  if (!r.length) return 0;
  const quitado = r.reduce((s: number, [a, b]: number[]) => s + (b - a), 0);
  cambiar((p) => ({ ...p, clips: repararEnlaces(quitarRangos(p.clips, r, pistasLibres(p))) }), { seleccion: [] });
  return quitado;
}

/** Rango de una selección de palabras (de la primera a la última), hasta el inicio de la siguiente. */
export function rangoDePalabras(ws: Palabra[], i: number, j: number): [number, number] {
  const a = Math.min(i, j);
  const b = Math.max(i, j);
  const ini = a > 0 ? Math.max(ws[a - 1].e, ws[a].s - 0.12) : ws[a].s - 0.05;
  const fin_ = b + 1 < ws.length ? Math.min(ws[b + 1].s, ws[b].e + 0.12) : ws[b].e + 0.1;
  return [Math.max(0, ini), fin_];
}

export function quitarMuletillas() {
  const ws = palabrasMontaje();
  const rangos: [number, number][] = [];
  ws.forEach((w, i) => {
    const limpia = w.t.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (MULETILLAS.test(limpia)) rangos.push(rangoDePalabras(ws, i, i));
    // Palabra repetida seguida («que que»): fuera la primera.
    else if (i + 1 < ws.length && limpia && limpia === ws[i + 1].t.toLowerCase().replace(/[^\p{L}]/gu, '') && ws[i + 1].s - w.e < 0.4) rangos.push([w.s, ws[i + 1].s]);
  });
  return quitarTramos(rangos);
}

/**
 * Silencios: huecos entre palabras de más de `umbral` s (dentro de lo que suena en voz),
 * dejando `respiro` a cada lado para no comerse finales ni ataques.
 */
export function quitarSilencios(umbral = 0.45, respiro = 0.12) {
  const ws = palabrasMontaje();
  const rangos: [number, number][] = [];
  for (let i = 0; i + 1 < ws.length; i++) {
    const hueco = ws[i + 1].s - ws[i].e;
    if (hueco > umbral) rangos.push([ws[i].e + respiro, ws[i + 1].s - respiro]);
  }
  // Antes de la primera palabra
  if (ws.length && ws[0].s > umbral) rangos.push([0, ws[0].s - respiro]);
  return quitarTramos(rangos);
}

// ── Fase 4: subtítulos y títulos ─────────────────────────────────
const pistaDe = (p: Proyecto, papel: string) => p.pistas.find((t) => t.tipo === 'texto' && t.papel === papel);

/** Agrupa las palabras del montaje según el modo y crea los subtítulos (sustituye los que haya). */
export function generarSubtitulos(modo: 'palabra' | 'frase' | 'n-palabras', n = 3) {
  let ws = palabrasMontaje();
  const pr = proy();
  if (pr.estilos.subtitulo.sinBroll) {
    // Mientras se ve un b-roll (vídeo en una pista por encima de V1), sin subtítulos.
    const v1 = pr.pistas.find((t) => t.id === 'v1') || pr.pistas.filter((t) => t.tipo === 'video').pop();
    const encima = pr.clips.filter((c) => c.medio && c.pista !== v1?.id && pr.pistas.find((t) => t.id === c.pista && t.tipo === 'video' && !t.oculta));
    const tapada = (t: number) => encima.some((c) => t >= c.start && t < c.start + c.dur);
    ws = ws.filter((w) => !tapada((w.s + w.e) / 2));
  }
  const prop = ia.get().propuestas;
  const corr = prop?.correcciones || {};
  const dest = new Set((prop?.destacadas || []).map((x) => x.toLowerCase()));
  const grupos: (Palabra & { clip: string })[][] = [];
  let g: (Palabra & { clip: string })[] = [];
  const max = modo === 'palabra' ? 1 : modo === 'n-palabras' ? n : Math.max(n, 7);
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    g.push(w);
    const sig = ws[i + 1];
    const pausa = sig ? sig.s - w.e > 0.35 : true;
    const puntuacion = /[.,;:?!…]$/.test(w.t);
    if (g.length >= max || pausa || (modo !== 'palabra' && puntuacion) || (sig && sig.clip !== w.clip && modo === 'frase')) {
      grupos.push(g);
      g = [];
    }
  }
  if (g.length) grupos.push(g);
  cambiar((p) => {
    const pista = pistaDe(p, 'subtitulo');
    if (!pista) return p;
    const fps = p.fps;
    const nuevos: Clip[] = grupos.map((gr, k) => {
      const ini = aFotograma(gr[0].s, fps);
      const sig = grupos[k + 1];
      const finG = sig ? Math.min(sig[0].s, gr[gr.length - 1].e + 0.6) : gr[gr.length - 1].e + 0.3;
      const texto = gr
        .map((w) => {
          const limpia = w.t.replace(/[^\p{L}\p{N}'’-]/gu, '');
          const t = corr[w.t] ?? corr[limpia] ?? w.t;
          return dest.has(limpia.toLowerCase()) ? `*${t.replace(/[.,;:]$/, '')}*` : t;
        })
        .join(' ')
        .replace(/\s*([.,;:])$/, modo === 'frase' ? '$1' : '');
      const tiempos = gr.map((w) => Math.max(0, Math.round((w.s - ini) * 1000) / 1000));
      return { id: nuevoId('c'), medio: '', pista: pista.id, start: ini, in: 0, dur: Math.max(1 / fps, aFotograma(finG, fps) - ini), texto, tiempos };
    });
    return { ...p, modoSubtitulos: { modo, palabras: n }, clips: [...p.clips.filter((c) => c.pista !== pista.id), ...nuevos] };
  });
  return grupos.length;
}

/** Pone un título (hook) al principio, sustituyendo el que hubiera en ese tramo. */
export function ponerTitulo(texto: string, start = 0) {
  cambiar((p) => {
    const pista = pistaDe(p, 'titulo');
    if (!pista) return p;
    const dur = p.estilos.titulo.duracion || 2.5;
    const clips = sobrescribir(p.clips, pista.id, start, start + dur);
    return { ...p, clips: [...clips, { id: nuevoId('c'), medio: '', pista: pista.id, start, in: 0, dur, texto }] };
  });
}

export function editarEstilo(rol: 'subtitulo' | 'titulo', cambios: Partial<EstiloTexto>) {
  cambiar((p) => ({ ...p, estilos: { ...p.estilos, [rol]: { ...p.estilos[rol], ...cambios } } }));
}

// ── Fase 3: color ────────────────────────────────────────────────
export function ponerLook(ids: Set<string> | 'todos', look: string | null) {
  cambiar((p) => ({
    ...p,
    look: ids === 'todos' ? look : p.look,
    clips: p.clips.map((c) => {
      const m = p.medios[c.medio];
      const sirve = m && m.tipo === 'video' && (ids === 'todos' || ids.has(c.id));
      return sirve ? { ...c, look: look || undefined } : c;
    }),
  }));
  pedirProxiesDeColor(proy());
}

// ── Fase 5: plantillas ───────────────────────────────────────────
export function aplicarPlantilla(pl: Plantilla, reglasGlobales: string[]) {
  const { modo, palabras } = pl.subtitulos;
  cambiar((p) => conPlantilla(p, pl, reglasGlobales) as Proyecto);
  pedirProxiesDeColor(proy());
  // Si ya hay subtítulos, se rehacen con el modo de la plantilla.
  const p = proy();
  if (p.clips.some((c) => c.pista === pistaDe(p, 'subtitulo')?.id)) generarSubtitulos(modo, palabras || 3);
}

// ── Pistas ───────────────────────────────────────────────────────
export function anadirPista(tipo: 'video' | 'audio') {
  cambiar((p) => nuevaPista(p, tipo).p as Proyecto);
}
/** Quita una pista con lo que tenga (⌘Z la devuelve). Deja siempre una de vídeo y una de audio. */
export function borrarPista(id: string) {
  cambiar((p) => {
    const t = p.pistas.find((x) => x.id === id);
    if (!t || t.tipo === 'texto' || p.pistas.filter((x) => x.tipo === t.tipo).length <= 1) return p;
    return { ...p, pistas: p.pistas.filter((x) => x.id !== id), clips: p.clips.filter((c) => c.pista !== id) };
  }, { seleccion: [] });
}

// ── Varios clips a la vez ────────────────────────────────────────
const tipoPista = (p: Proyecto, c: Clip) => p.pistas.find((t) => t.id === c.pista)?.tipo;

/** Aplica el mismo cambio a todos los clips seleccionados de ese tipo de pista (vídeo o audio). */
export function editarSeleccion(cambios: Partial<Clip> | ((c: Clip) => Partial<Clip>), tipo: 'video' | 'audio' | 'texto' = 'video') {
  const sel = new Set(est().seleccion);
  cambiar((p) => ({
    ...p,
    clips: p.clips.map((c) => (sel.has(c.id) && tipoPista(p, c) === tipo && pistaLibre(p, c) ? { ...c, ...(typeof cambios === 'function' ? cambios(c) : cambios) } : c)),
  }));
}

export const rotarSeleccion = (grados: 90 | -90) => editarSeleccion((c) => ({ rot: ((((c.rot ?? 0) + grados) % 360) + 360) % 360 }));
export const voltearSeleccion = (eje: 'H' | 'V') => editarSeleccion((c) => (eje === 'H' ? { espejoH: !c.espejoH } : { espejoV: !c.espejoV }));
export const restablecerEncuadre = () => editarSeleccion({ escala: 1, x: 0, y: 0, rot: 0, espejoH: false, espejoV: false });

/** Seleccionar todo, o todo lo de una pista. */
export function seleccionarTodo(pistaId?: string) {
  ajustar({ seleccion: proy().clips.filter((c) => !pistaId || c.pista === pistaId).map((c) => c.id) });
}

/** Mismo bruto: todos los clips que salen de los mismos brutos que la selección (para girarlos todos). */
export function seleccionarMismoBruto() {
  const p = proy();
  const medios = new Set(p.clips.filter((c) => est().seleccion.includes(c.id)).map((c) => c.medio));
  ajustar({ seleccion: [...enlazados(p.clips, new Set(p.clips.filter((c) => medios.has(c.medio)).map((c) => c.id)))] });
}

/** Copiar y pegar ajustes (encuadre, giro, color, volumen) de un clip a otros. */
const AJUSTES = ['escala', 'x', 'y', 'rot', 'espejoH', 'espejoV', 'look', 'volumen'] as const;
let ajustesCopiados: { tipo: string; v: Partial<Clip> } | null = null;
export function copiarAjustes() {
  const p = proy();
  const c = p.clips.find((x) => x.id === est().seleccion[0] && tipoPista(p, x) !== 'texto');
  if (!c) return;
  const v: Partial<Clip> = {};
  for (const k of AJUSTES) (v as any)[k] = (c as any)[k];
  ajustesCopiados = { tipo: tipoPista(p, c)!, v };
}
export const hayAjustesCopiados = () => !!ajustesCopiados;
export function pegarAjustes() {
  if (!ajustesCopiados) return;
  const { tipo, v } = ajustesCopiados;
  const soloTipo: Partial<Clip> = tipo === 'video' ? { ...v, volumen: undefined } : { volumen: v.volumen };
  for (const k of Object.keys(soloTipo)) if ((soloTipo as any)[k] === undefined && k !== 'look') delete (soloTipo as any)[k];
  editarSeleccion(soloTipo, tipo as 'video' | 'audio');
}

export function silenciarSeleccion() {
  const p = proy();
  const sel = enlazados(p.clips, new Set(est().seleccion));
  const todosMudos = p.clips.filter((c) => sel.has(c.id) && tipoPista(p, c) === 'audio').every((c) => (c.volumen ?? 1) === 0);
  cambiar((q) => ({ ...q, clips: q.clips.map((c) => (sel.has(c.id) && tipoPista(q, c) === 'audio' ? { ...c, volumen: todosMudos ? 1 : 0 } : c)) }));
}

/**
 * B-roll arriba: los clips hablados se quedan en V1 en orden y pegados; el resto sube a V2.
 * Decide por lo que se dice (transcripción o lo que se oyó al ordenar) y, si no hay, por la onda.
 */
export async function brollArriba() {
  const p = proy();
  const rutas = Object.values(p.medios).map((m) => m.ruta);
  const frases = await window.film2.frasesGuardadas(rutas);
  const fraseDe = new Map(rutas.map((r, i) => [r, frases[i]]));
  const tx = textos.get();
  const med = medios.get();
  // Persona en cámara (detector de caras del Mac): sin alguien en plano, es b-roll aunque se oiga hablar.
  const v1 = p.clips.filter((c) => c.pista === 'v1' && p.medios[c.medio]?.tipo === 'video');
  const caras = await window.film2.caras(v1.map((c) => ({ medio: p.medios[c.medio], in: c.in, dur: c.dur })));
  const carasDe = new Map(v1.map((c, i) => [c.id, caras[i]]));
  const esHablado = (c: Clip) => {
    const m = p.medios[c.medio];
    if (!m || m.tipo !== 'video' || !m.audio) return false;
    const voz = hayVoz(c, { palabras: tx[m.clave] || undefined, frase: fraseDe.get(m.ruta) ?? undefined, picos: med[c.medio]?.picos });
    const r = carasDe.get(c.id);
    return voz && (r === null || r === undefined ? true : hayPersona(r)); // sin detector: solo la voz
  };
  const r = separarBroll(p, esHablado);
  if (r.p !== p) cambiar(() => r.p as Proyecto, { seleccion: [] });
  return { hablados: r.hablados, broll: r.broll };
}
