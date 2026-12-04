import { aFotograma, duracionProyecto, enlazados, fin, nuevoId, partir, proyectoVacio, puntosDeEdicion, sobrescribir } from '../shared/modelo.mjs';
import { ajustar, almacen, cambiar, irA, medios, reiniciarHistorial, reloj } from './estado';
import type { Clip, Medio, Proyecto } from './tipos';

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
  for (const [id, m] of Object.entries(p.medios)) {
    medios.set((s) => ({ ...s, [id]: { proxyPct: 0 } }));
    window.film.preparar(id, m);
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
export function colocar(medioId: string, pistaId: string | null, start: number, desde = 0, dur?: number) {
  cambiar((p) => {
    const m = p.medios[medioId];
    if (!m) return p;
    let pista = p.pistas.find((t) => t.id === pistaId);
    const quiereVideo = m.tipo !== 'audio';
    if (!pista || (pista.tipo === 'video') !== quiereVideo) {
      pista = quiereVideo ? pistaVideoPrincipal(p) : p.pistas.find((t) => t.tipo === 'audio' && t.papel === 'musica') || pistaVozPorDefecto(p);
    }
    if (!pista || pista.bloqueada) return p;
    const s = aFotograma(Math.max(0, start), p.fps);
    const d = dur ?? Math.max(1 / p.fps, m.duracion - desde);
    const base: Clip = { id: nuevoId('c'), medio: medioId, pista: pista.id, start: s, in: desde, dur: d, volumen: 1, escala: 1, x: 0, y: 0 };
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
    return { ...p, clips: res };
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
  ajustar({ proyecto: proyectoVacio() as Proyecto, ruta: null, guardado: true, seleccion: [] });
  medios.set({});
}

export function cargarProyecto(json: string, ruta: string | null) {
  const p = JSON.parse(json) as Proyecto;
  reiniciarHistorial();
  irA(0);
  ajustar({ proyecto: p, ruta, guardado: !!ruta, seleccion: [] });
  prepararTodos(p);
}

export async function guardar(como = false) {
  const e = est();
  const ruta = await window.film.guardar(JSON.stringify(e.proyecto, null, 1), como ? null : e.ruta);
  if (ruta) ajustar({ ruta, guardado: true });
}

export async function abrir() {
  const r = await window.film.abrir();
  if (r) cargarProyecto(r.json, r.ruta);
}
