// El tiempo del editor de diseño: el cabezal, lo que se ve de la línea de tiempo y los keyframes elegidos. Solo el
// estado y lo que se deduce de él; lo que cambia el documento va en src/lamina.ts y src/clavesLamina.ts.
import * as L from '../shared/lamina.mjs';
import * as P from '../shared/pose-lamina.mjs';
import { almacen, crearAlmacen } from './estado';
import type { Clip, Lamina, PropNodo } from './tipos';

/** Un keyframe de un elemento (`t` = segundo del contenido del clip, como se guarda). */
export interface RefK {
  id: string;
  prop: PropNodo;
  t: number;
}
export interface TiempoL {
  /** La línea de tiempo, desplegada. */
  abierta: boolean;
  /** Grabando: lo que se cambia va al keyframe del cabezal. */
  graba: boolean;
  /** Lo último que se ha pulsado es la línea de tiempo: P, S, R, T, U, J, K y el espacio son suyos. */
  foco: boolean;
  /** Moviendo el punto de anclaje con el ratón (Y). */
  ancla: boolean;
  /** Px por segundo, y el segundo que hay en el borde izquierdo. */
  zoom: number;
  x0: number;
  alto: number;
  /** Elementos con sus propiedades recogidas. */
  plegados: string[];
  /** P, S, R, T: solo estas propiedades (null = todas las que tienen keyframes). */
  solo: PropNodo[] | null;
  /** Propiedad con el editor de curvas abierto. */
  curva: { id: string; prop: PropNodo } | null;
}
export const ALTO_TL = { min: 90, max: 520, fab: 220 };
const deFabrica: TiempoL = { abierta: false, graba: false, foco: false, ancla: false, zoom: 0, x0: 0, alto: ALTO_TL.fab, plegados: [], solo: null, curva: null };
export const tiempo = crearAlmacen<TiempoL>(deFabrica);
export const clavesL = crearAlmacen<RefK[]>([]);
/** Cabezal del diseño, en segundos desde el principio del clip. */
export const relojL = crearAlmacen(0);

/** El clip abierto (lo pone src/lamina.ts, que es quien lo abre). */
let clipAbierto: string | null = null;
export function empezarTiempo(id: string, local: number, l: Lamina) {
  clipAbierto = id;
  const alto = tiempo.get().alto;
  clavesL.set([]);
  relojL.set(alFotograma(Math.max(0, local)));
  tiempo.set({ ...deFabrica, alto, abierta: l.nodos.some(L.conClavesDentro) });
}
export function acabarTiempo() {
  clipAbierto = null;
  clavesL.set([]);
  tiempo.set((t) => ({ ...deFabrica, alto: t.alto }));
}
const clip = (): Clip | undefined => almacen.get().proyecto.clips.find((c) => c.id === clipAbierto);
export const fpsL = () => almacen.get().proyecto.fps;
export const duracionL = () => clip()?.dur ?? 4;
/** El `in` del clip: el segundo 0 del editor, en los segundos en que se guardan los keyframes. */
export const iniL = () => clip()?.in ?? 0;
/** Último fotograma que se ve. */
export const ultimoL = () => Math.max(0, duracionL() - 1 / fpsL());
export function alFotograma(s: number) {
  const fps = almacen.get().proyecto.fps;
  return Math.min(Math.max(0, clipAbierto ? ultimoL() : s), Math.max(0, Math.round(s * fps) / fps));
}
/** Medio fotograma: a menos de eso, es el mismo keyframe. */
export const tolL = () => 0.5 / fpsL();

/**
 * El segundo que enseña el lienzo, o null: el diseño tal cual, sin mirar el tiempo. Un diseño sin keyframes y con la
 * línea de tiempo cerrada se edita como siempre.
 */
export function instanteL(l: Lamina): number | null {
  return tiempo.get().abierta || l.nodos.some(L.conClavesDentro) ? relojL.get() : null;
}
/** El documento como está en el cabezal (solo para mirar: cajas, imanes, ratón). */
export const posada = (l: Lamina): Lamina => P.posar(l, instanteL(l), duracionL(), iniL()) as Lamina;
/** Cómo se cambia un nodo ahora: en qué segundo y si se está grabando. */
export function ahoraL(l: Lamina) {
  const t = instanteL(l);
  return { T: t === null ? null : iniL() + t, graba: tiempo.get().graba && t !== null, tol: tolL() };
}
