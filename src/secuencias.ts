// Secuencias en la interfaz (la lógica, en shared/secuencias.mjs): crear, sacar un tramo, meter clips en una,
// las pestañas abiertas y la copia ligera de las que están puestas dentro de otra.
import { duracionProyecto, fin, palabrasDelMontaje } from '../shared/modelo.mjs';
import { rangoDe } from '../shared/exportacion.mjs';
import {
  activarSecuencia,
  alDia,
  anidar,
  borrarSecuencia,
  contenidoDe,
  contenidoDelTramo,
  contenidoDeSeleccion,
  duplicarSecuencia,
  enFormato,
  esSecuencia,
  listaSecuencias,
  mediosDe,
  nuevaSecuencia,
  ordenarSecuencia,
  renombrarSecuencia,
  resolverSecuencias,
  usosDe,
} from '../shared/secuencias.mjs';
import { pedirProxiesDeColor } from './acciones';
import { abrirSecuencia, almacen, avisar, cambiar, conLista, crearAlmacen, medios, textos } from './estado';
import { conMedidor } from './medirTextos';
import type { Formato, Palabra, Proyecto } from './tipos';

export { abrirSecuencia };
const proy = () => almacen.get().proyecto;

export interface Resumen {
  id: string;
  nombre: string;
  activa: boolean;
  formato: Formato;
  fps: number;
  duracion: number;
  vacia: boolean;
}
export const secuenciasDe = (p: Proyecto) => listaSecuencias(p) as Resumen[];

// ── Crear ─────────────────────────────────────────────────────────────
export type Origen = 'vacia' | 'seleccion' | 'tramo' | 'copia';
export interface Pedido {
  origen: Origen;
  nombre: string;
  formato: Formato;
  fps: number;
  de?: string; // copia: de cuál (si no, la abierta)
}
/** La ventana de «Secuencia nueva»: con qué se abre, o null. */
export const pidiendo = crearAlmacen<Partial<Pedido> | null>(null);
/** La que se quiere borrar y está puesta en otra. */
export const borrando = crearAlmacen<string | null>(null);

/** Qué se puede copiar a una secuencia nueva, y cuánto dura. */
export function origenes(p: Proyecto, seleccion: string[]): Partial<Record<Origen, number>> {
  const s = contenidoDeSeleccion(p, seleccion);
  const r = rangoDe(p) as { a: number; b: number } | null;
  return { vacia: 0, ...(s ? { seleccion: s.final - s.origen } : {}), ...(r ? { tramo: r.b - r.a } : {}), ...(p.clips.length ? { copia: duracionProyecto(p) } : {}) };
}

/** Crea la secuencia y la abre. Un paso de deshacer. */
export async function crearSecuencia({ origen, nombre, formato, fps, de }: Pedido) {
  const p = conLista();
  const { seleccion } = almacen.get();
  const cambia = formato !== (origen === 'copia' && de ? contenidoDe(p, de)?.formato : p.formato);
  const hacer = (medir: ((q: Proyecto, c: any) => any) | null) => {
    if (origen === 'copia') return duplicarSecuencia(p, de ?? p.secuencia, { nombre, formato, fps, medir });
    if (origen === 'vacia') return nuevaSecuencia(p, { nombre, formato, fps });
    const r = rangoDe(p) as { a: number; b: number } | null;
    const que = origen === 'tramo' ? r && contenidoDelTramo(p, r.a, r.b) : contenidoDeSeleccion(p, seleccion)?.contenido;
    return que ? nuevaSecuencia(p, { ...enFormato(p, que, formato, fps, medir), nombre }) : null;
  };
  if (cambia && origen !== 'vacia') avisar('Colocando los textos en el formato nuevo…');
  const r = cambia && origen !== 'vacia' ? await conMedidor(hacer) : hacer(null);
  if (!r) return avisar('No hay nada que copiar.');
  if (proy().clips !== p.clips || proy().secuencias !== p.secuencias) return avisar('El montaje ha cambiado mientras se preparaba: vuelve a intentarlo.');
  const id = r.id as string;
  cambiar(() => activarSecuencia(r.proyecto as Proyecto, id) as Proyecto);
  avisar(`«${nombre}» creada.${origen === 'vacia' ? '' : ' La de antes sigue igual en su pestaña.'}`);
}
/** «Meter en una secuencia»: lo elegido pasa a una nueva y en su sitio queda ella. */
export function anidarSeleccion() {
  const p = conLista();
  const r = anidar(p, almacen.get().seleccion);
  if (r.error || !r.proyecto) return avisar(r.error ?? 'No se ha podido.');
  const q = r.proyecto as Proyecto;
  cambiar(() => q, { seleccion: r.ids });
  prepararDentro(0);
  const nombre = q.secuencias!.find((s) => s.id === r.id)!.nombre;
  avisar(r.aviso || `Metido en «${nombre}». Doble clic en el clip para abrirla y editarla: lo que cambies se ve aquí.`);
}

// ── Pestañas ──────────────────────────────────────────────────────────
// Cerrar una pestaña no borra nada ni es un cambio del proyecto: se apunta en este Mac (los ids no se repiten).
const CLAVE_CERRADAS = 'film.secuencias.cerradas';
const leidas = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_CERRADAS) || '[]') as string[];
  } catch {
    return [];
  }
};
export const cerradas = crearAlmacen<string[]>(leidas());
const ponerCerradas = (ids: string[]) => {
  cerradas.set(ids.slice(-500));
  localStorage.setItem(CLAVE_CERRADAS, JSON.stringify(cerradas.get()));
};
/** Al abrirla de cualquier manera (doble clic, ⌘Z…) vuelve su pestaña. */
almacen.suscribir(() => {
  const { secuencia } = proy();
  if (secuencia && cerradas.get().includes(secuencia)) ponerCerradas(cerradas.get().filter((x) => x !== secuencia));
});
export function cerrarPestana(id: string) {
  const vistas = secuenciasDe(proy()).filter((s) => !cerradas.get().includes(s.id));
  if (vistas.length < 2) return avisar('Es la única pestaña abierta.');
  if (id === proy().secuencia) {
    const i = vistas.findIndex((s) => s.id === id);
    abrirSecuencia((vistas[i + 1] ?? vistas[i - 1]).id);
  }
  ponerCerradas([...cerradas.get().filter((x) => x !== id), id]);
}
export const renombrar = (id: string, nombre: string) => cambiar((p) => renombrarSecuencia(p, id, nombre) as Proyecto);
export const ordenar = (id: string, hueco: number) => cambiar((p) => ordenarSecuencia(p, id, hueco) as Proyecto);

/** Borra una secuencia. Si está puesta en otra, primero lo pregunta (la ventana de Secuencias.tsx). */
export function borrar(id: string, seguro = false) {
  const p = proy();
  if ((p.secuencias?.length ?? 0) < 2) return avisar('Es la única secuencia del proyecto.');
  if (!seguro && usosDe(p, id).length) return borrando.set(id);
  const nombre = p.secuencias!.find((s) => s.id === id)?.nombre;
  borrando.set(null);
  cambiar((q) => borrarSecuencia(q, id) as Proyecto);
  avisar(`«${nombre}» borrada. ⌘Z la devuelve.`);
}
export const usos = (id: string) => usosDe(proy(), id) as { id: string; nombre: string; clips: number }[];

/** Abre la secuencia de un clip (doble clic). */
export function abrirDentro(clipId: string) {
  const p = proy();
  const id = p.medios[p.clips.find((c) => c.id === clipId)?.medio ?? '']?.secuencia;
  if (!id || !contenidoDe(p, id)) return avisar('Esa secuencia ya no está en el proyecto.');
  abrirSecuencia(id);
}

// ── La copia ligera de las que están puestas en la abierta ────────────
const pedidas = new Map<string, string>(); // medio (sec-…) → clave que se ha pedido
let espera: ReturnType<typeof setTimeout> | undefined;
export const olvidarSecuencias = () => pedidas.clear();

/**
 * Pone al día las secuencias que se ven en la abierta y pide la copia ligera de las que han cambiado. Se espera
 * a que dejes de tocar: cada copia se hace con los trozos de la exportación (electron/secuencias.mjs).
 */
export function prepararDentro(ms = 600) {
  clearTimeout(espera);
  espera = setTimeout(() => {
    const p = proy();
    if (!p.secuencias?.length || almacen.get().pantalla !== 'editor') return;
    const q = alDia(p) as Proyecto;
    // (solo pone al día lo que se sabe de ellas: no es un cambio que haya que guardar ni deshacer)
    if (q !== p) almacen.set((e) => ({ ...e, proyecto: q }));
    const suyas = [...(mediosDe(q.clips) as Set<string>)].filter((k) => esSecuencia(q.medios[k]));
    if (!suyas.length) return;
    palabrasDeSecuencias(q, suyas);
    const listas = resolverSecuencias(q) as Proyecto;
    for (const k of suyas) {
      const m = listas.medios[k];
      if (!m?.compuesto || pedidas.get(k) === m.clave) continue;
      pedidas.set(k, m.clave);
      if (!m.compuesto.clips.length) {
        medios.set((s) => ({ ...s, [k]: { error: 'La secuencia está vacía.' } }));
        continue;
      }
      // La de antes se sigue viendo mientras llega la nueva (AvisoSecuencia lo dice en el visor).
      medios.set((s) => ({ ...s, [k]: { ...s[k], proxyPct: 0, error: undefined, lookUrl: undefined, lookPct: undefined } }));
      void window.film.preparar(k, m);
    }
    pedirProxiesDeColor(q); // (la copia con color de las que lleven un look encima)
  }, ms);
}
{
  // Un cambio de zoom o de selección no toca nada de esto: solo se mira cuando cambia el proyecto.
  let antes: Proyecto | null = null;
  almacen.suscribir(() => {
    const p = proy();
    if (p === antes) return;
    const otra = antes && p.secuencia !== antes.secuencia;
    const toca = !antes || p.clips !== antes.clips || p.secuencias !== antes.secuencias || p.medios !== antes.medios || p.estilos !== antes.estilos;
    antes = p;
    if (!p.secuencias?.length) return;
    if (otra) pedirProxiesDeColor(p);
    if (toca) prepararDentro();
  });
}

/** Lo que se dice en cada secuencia puesta dentro sale de la transcripción de sus brutos: no hay que volver a oírla. */
function palabrasDeSecuencias(p: Proyecto, medioIds: string[], camino: string[] = []) {
  for (const k of medioIds) {
    const m = p.medios[k];
    const s = m?.secuencia && !camino.includes(k) ? (contenidoDe(p, m.secuencia) as Proyecto | null) : null;
    if (!m || !s) continue;
    palabrasDeSecuencias(p, [...(mediosDe(s.clips) as Set<string>)].filter((x) => esSecuencia(p.medios[x])), [...camino, k]);
    const ws = (palabrasDelMontaje({ pistas: s.pistas, clips: s.clips, medios: p.medios }, textos.get()) as (Palabra & { clip: string })[]).map(({ s: a, e, t }) => ({ s: a, e, t }));
    if (ws.length && JSON.stringify(textos.get()[m.clave]) !== JSON.stringify(ws)) textos.set((t) => ({ ...t, [m.clave]: ws }));
  }
}
textos.suscribir(() => proy().secuencias?.length && proy().clips.some((c) => esSecuencia(proy().medios[c.medio])) && prepararDentro());

/** Los medios con voz que hay que transcribir para esos: una secuencia, por los que suenan en su pista de voz. */
export function conVozDentro(p: Proyecto, ids: string[], camino: string[] = []): string[] {
  const out = ids.flatMap((k) => {
    const m = p.medios[k];
    if (!m?.secuencia) return [k];
    const s = camino.includes(k) ? null : (contenidoDe(p, m.secuencia) as Proyecto | null);
    const voz = new Set(s?.pistas.filter((t) => t.papel === 'voz').map((t) => t.id));
    return s ? conVozDentro(p, [...new Set(s.clips.filter((c) => voz.has(c.pista)).map((c) => c.medio))], [...camino, k]) : [];
  });
  return [...new Set(out)];
}

/** La secuencia que se ve en el segundo `t` y aún se está preparando: { nombre, pct, vieja }. */
export function preparandose(p: Proyecto, t: number, est = medios.get()) {
  for (const c of p.clips) {
    const m = p.medios[c.medio];
    if (!m?.secuencia || t < c.start || t >= fin(c)) continue;
    const s = est[c.medio];
    if (s?.error) return { nombre: m.nombre, error: s.error };
    if (!s?.urlProxy || (s.proxyPct ?? 0) < 1) return { nombre: m.nombre, pct: s?.proxyPct ?? 0, vieja: !!s?.urlProxy };
  }
  return null;
}
