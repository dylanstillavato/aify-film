// Reemplazar el medio de un clip y deslizar su contenido (slip) desde la interfaz: la lógica pura
// está en shared/reemplazar.mjs. Cada gesto es un solo paso de deshacer.
import { aFotograma, enlazados, fin, finFuente, fuenteEn, nuevoId, timecode } from '../shared/modelo.mjs';
import { conMedioDe, medioDe } from '../shared/secuencias.mjs';
import { deslizable, deslizar, reemplazar } from '../shared/reemplazar.mjs';
import { pedirProxiesDeColor } from './acciones';
import { almacen, avisar, cambiar, cambiarSinPaso, crearAlmacen, irA, marcarPaso, medios, reloj, textos } from './estado';
import type { Clip, Medio, Proyecto } from './tipos';

const proy = () => almacen.get().proyecto;
const opDe = (p: Proyecto) => ({ pistas: p.pistas, medios: p.medios, fps: p.fps, enlazados });
const tipoDe = (p: Proyecto, c: Clip) => p.pistas.find((t) => t.id === c.pista)?.tipo;

// ── Reemplazar ────────────────────────────────────────────────────

/** Clips que se reemplazan desde la ventana «Reemplazar…» (null = cerrada). */
export const reemplazando = crearAlmacen<string[] | null>(null);

/** Abre la ventana para los clips seleccionados (vídeo y audio). */
export function abrirReemplazar(ids = almacen.get().seleccion) {
  const p = proy();
  const validos = ids.filter((id) => {
    const c = p.clips.find((x) => x.id === id);
    return !!c && tipoDe(p, c) !== 'texto';
  });
  if (validos.length) reemplazando.set(validos);
}

function avisoDe(r: ReturnType<typeof reemplazar>, m: Medio) {
  if (!r.cambiados.length) return avisar(`«${m.nombre}» no vale para ${r.saltados.length === 1 ? 'ese clip' : 'esos clips'} (un audio no entra en una pista de vídeo, ni un vídeo sin sonido en una de audio).`);
  const partes = [`${r.cambiados.length === 1 ? 'Clip reemplazado' : `${r.cambiados.length} clips reemplazados`} por «${m.nombre}».`];
  if (r.acortados.length) {
    const c = r.clips.find((x) => x.id === r.acortados[0]);
    partes.push(`Es más corto: ${r.acortados.length === 1 ? 'el clip se ha acortado' : 'se han acortado'}${c ? ` a ${c.dur.toFixed(2).replace('.', ',')} s` : ''}.`);
  }
  if (r.sinSonido.length) partes.push('No tiene sonido: el audio enlazado sigue siendo el de antes (bórralo si sobra).');
  partes.push('⌘Z para deshacer.');
  avisar(partes.join(' '));
}

/** Reemplaza los clips `ids` (o los seleccionados) por un medio del proyecto. Un paso de deshacer. */
export function reemplazarCon(medioId: string, ids: string[] = reemplazando.get() || almacen.get().seleccion) {
  const p0 = proy();
  const m = medioDe(p0, medioId) as Medio | undefined;
  if (!m) return;
  let r: ReturnType<typeof reemplazar> | null = null;
  cambiar((p) => {
    p = conMedioDe(p, medioId) as Proyecto;
    r = reemplazar(p.clips, new Set(ids), medioId, opDe(p));
    return r.clips === p.clips ? p : { ...p, clips: r.clips as Clip[] };
  });
  if (r) avisoDe(r, m);
  pedirProxiesDeColor(proy());
  reemplazando.set(null);
}

/** Igual, con un archivo del disco: entra en Medios y reemplaza en el mismo paso de deshacer. */
export async function reemplazarConRuta(ruta: string, ids: string[] = reemplazando.get() || almacen.get().seleccion) {
  const ya = Object.entries(proy().medios).find(([, m]) => m.ruta === ruta);
  if (ya) return reemplazarCon(ya[0], ids);
  let m: Medio;
  try {
    m = (await window.film.analizar(ruta)) as Medio;
  } catch (e) {
    console.error('No se pudo importar', ruta, e);
    avisar('No se ha podido abrir ese archivo.');
    return;
  }
  reemplazarConNuevo(m, ids);
}

/** Igual, con un medio que aún no está en el proyecto. */
export function reemplazarConNuevo(m: Medio, ids: string[]) {
  const id = nuevoId('m');
  let r: ReturnType<typeof reemplazar> | null = null;
  cambiar((p) => {
    const q = { ...p, medios: { ...p.medios, [id]: m } };
    r = reemplazar(q.clips, new Set(ids), id, opDe(q));
    return { ...q, clips: r.clips as Clip[] };
  });
  medios.set((s) => ({ ...s, [id]: { proxyPct: 0 } }));
  window.film.preparar(id, m);
  if (!m.incluido) window.film2.textoCache(m).then((ws) => ws && textos.set((t) => ({ ...t, [m.clave]: ws })));
  if (r) avisoDe(r, m);
  pedirProxiesDeColor(proy());
  reemplazando.set(null);
}

/** «Elegir un archivo…»: el primero que se elija. */
export async function reemplazarDesdeDisco(ids?: string[]) {
  const rutas = await window.film.elegirMedios();
  if (rutas?.[0]) await reemplazarConRuta(rutas[0], ids);
}

// ── Deslizar (slip) ───────────────────────────────────────────────

/** Desliza el contenido de los clips seleccionados `n` fotogramas (⌥, y ⌥.): + = más adelante en el bruto. */
export function deslizarSeleccion(n: number) {
  const p = proy();
  const t = reloj.get().t;
  const ids = new Set(almacen.get().seleccion.filter((id) => {
    const c = p.clips.find((x) => x.id === id);
    return !!c && deslizable(c, p.pistas, p.medios);
  }));
  if (!ids.size) return false;
  // Lo que se mueve el contenido en el montaje, pasado al bruto con la velocidad del clip.
  const c = p.clips.find((x) => ids.has(x.id) && tipoDe(p, x) === 'video') || p.clips.find((x) => ids.has(x.id))!;
  const L = Math.min(c.dur, Math.max(0, t - c.start));
  const d = fuenteEn(c, L + n / p.fps) - fuenteEn(c, L);
  let aplicada = 0;
  cambiar((q) => {
    const r = deslizar(q.clips, ids, d, opDe(q));
    aplicada = r.d;
    return r.d ? { ...q, clips: r.clips as Clip[] } : q;
  });
  if (!aplicada) avisar('No se puede deslizar más: ahí acaba el bruto.');
  return true;
}

/** «Inicio en el original»: pone el `in` del clip (y de su enlazado) sin moverlo. Un paso de deshacer. */
export function ponerInicio(id: string, nuevoIn: number) {
  const c = proy().clips.find((x) => x.id === id);
  if (!c || !Number.isFinite(nuevoIn)) return;
  cambiar((q) => {
    const r = deslizar(q.clips, new Set([id]), nuevoIn - c.in, opDe(q));
    return r.d ? { ...q, clips: r.clips as Clip[] } : q;
  });
}

export interface InfoDeslizar {
  x: number;
  y: number;
  entra: string;
  sale: string;
  delta: string;
  tope: boolean;
}

/**
 * Arrastre de deslizar (⌥ + arrastrar dentro del clip, o la herramienta Deslizar): el contenido
 * sigue al ratón. Mientras, el visor enseña el fotograma bajo el cabezal (si el cabezal no está
 * sobre el clip, se pone donde has pulsado) y `alInfo` recibe el inicio y el final en el bruto.
 * Un solo paso de deshacer por arrastre (y ninguno si no cambia nada).
 */
export function empezarDeslizar(ev: { clientX: number; clientY: number }, clipId: string, tPuntero: number, zoom: number, soloEste: boolean, alInfo: (i: InfoDeslizar | null) => void) {
  const base = proy();
  const c = base.clips.find((x) => x.id === clipId);
  if (!c || !deslizable(c, base.pistas, base.medios)) return false;
  const fps = base.fps;
  const ids = new Set([clipId]);
  const op = { ...opDe(base), conEnlazados: !soloEste };
  const cab = reloj.get().t;
  if (cab < c.start || cab >= fin(c)) irA(aFotograma(Math.min(fin(c) - 1 / fps, Math.max(c.start, tPuntero)), fps));
  const L0 = tPuntero - c.start;
  let marcado = false;
  const cursor = document.body.style.cursor;
  document.body.style.cursor = 'ew-resize';
  const info = (x: number, y: number, n: Clip, d: number, tope: boolean) => {
    const f = Math.round(d * fps);
    alInfo({ x, y, entra: timecode(n.in, fps), sale: timecode(finFuente(n), fps), delta: `${f > 0 ? '+' : ''}${f} f`, tope });
  };
  info(ev.clientX, ev.clientY, c, 0, false);
  const mover = (e: PointerEvent) => {
    const dx = aFotograma((e.clientX - ev.clientX) / zoom, fps);
    const pedida = fuenteEn(c, L0) - fuenteEn(c, L0 + dx);
    const r = deslizar(base.clips, ids, pedida, op);
    if (r.d && !marcado) {
      marcarPaso();
      marcado = true;
    }
    if (marcado) cambiarSinPaso((p) => ({ ...p, clips: r.clips as Clip[] }));
    const n = (r.clips as Clip[]).find((x) => x.id === clipId) || c;
    info(e.clientX, e.clientY, n, r.d, Math.abs(r.d - pedida) > 1e-6);
  };
  const soltar = () => {
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    document.body.style.cursor = cursor;
    alInfo(null);
  };
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', soltar);
  return true;
}
