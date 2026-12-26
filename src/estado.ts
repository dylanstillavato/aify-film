// Estado de la app: un almacén pequeño con deshacer/rehacer y un reloj aparte
// (el reloj cambia 60 veces por segundo y no debe repintar toda la app).

import { useSyncExternalStore } from 'react';
import { incluidosAlFormato } from '../shared/incluidos.mjs';
import { duracionProyecto, proyectoVacio } from '../shared/modelo.mjs';
import { activarSecuencia, alDia, conSecuencias, problemaAnidado } from '../shared/secuencias.mjs';
import { limitarZoom } from '../shared/ventana-linea.mjs';
import type { EstadoMedio, Palabra, Proyecto } from './tipos';

export type Herramienta = 'seleccion' | 'cuchilla' | 'deslizar';

export interface Estado {
  pantalla: 'inicio' | 'editor';
  proyecto: Proyecto;
  seleccion: string[];
  herramienta: Herramienta;
  zoom: number; // px por segundo
  iman: boolean;
  zonaSegura: boolean;
  compactas: boolean; // pistas bajas, solo con el nombre: caben el triple
  ruta: string | null;
  guardado: boolean;
  exportando: boolean;
}

export function crearAlmacen<T>(inicial: T) {
  let valor = inicial;
  const oyentes = new Set<() => void>();
  return {
    get: () => valor,
    set(v: T | ((x: T) => T)) {
      valor = typeof v === 'function' ? (v as (x: T) => T)(valor) : v;
      oyentes.forEach((f) => f());
    },
    suscribir(f: () => void) {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
  };
}

export const almacen = crearAlmacen<Estado>({
  proyecto: proyectoVacio() as Proyecto,
  seleccion: [],
  herramienta: 'seleccion',
  zoom: 60,
  iman: true,
  zonaSegura: true,
  compactas: typeof localStorage !== 'undefined' && localStorage.getItem('film.pistas.compactas') === '1',
  ruta: null,
  guardado: true,
  exportando: false,
  pantalla: 'inicio',
});

export function useEstado<S>(sel: (e: Estado) => S): S {
  return useSyncExternalStore(almacen.suscribir, () => sel(almacen.get()));
}

// ── Deshacer / rehacer ────────────────────────────────────────────
const pasado: Proyecto[] = [];
let futuro: Proyecto[] = [];

/** Cambia el proyecto dejando un paso de deshacer. */
export function cambiar(fn: (p: Proyecto) => Proyecto, extra: Partial<Estado> = {}) {
  const antes = almacen.get().proyecto;
  let despues = fn(antes);
  if (despues.formato !== antes.formato) despues = incluidosAlFormato(despues) as Proyecto;
  if (despues === antes) return;
  // Una secuencia no puede acabar dentro de sí misma, se ponga como se ponga (soltar, pegar, reemplazar…).
  const mal = despues.clips !== antes.clips && !problemaAnidado(antes) ? problemaAnidado(despues) : null;
  if (mal) return avisar(mal);
  pasado.push(antes);
  if (pasado.length > 300) pasado.shift();
  futuro = [];
  poner(despues, { ...extra, guardado: false });
}

// ── Secuencias (shared/secuencias.mjs) ────────────────────────────
// De cada una se recuerda cómo se estaba viendo (zoom, sitio, cabezal y selección), fuera del archivo.
const vistas = new Map<string, { zoom: number; scroll: number; t: number; seleccion: string[] }>();
/** Id que recibió la secuencia del proyecto cuando aún era la única. */
export const laUnica: { id?: string } = {};
const cajaLinea = () => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.linea-scroll'));

/** Pone el proyecto; si con eso se pasa a otra secuencia, también la vista que tenía. */
function poner(proyecto: Proyecto, extra: Partial<Estado> = {}) {
  const e = almacen.get();
  const [de, a] = [e.proyecto.secuencia, proyecto.secuencia];
  if (!de || !a || de === a) return almacen.set((x) => ({ ...x, ...extra, proyecto }));
  const caja = cajaLinea();
  vistas.set(de, { zoom: e.zoom, scroll: caja?.scrollLeft ?? 0, t: reloj.get().t, seleccion: e.seleccion });
  // La primera vez, entera a la vista.
  const v = vistas.get(a) ?? { zoom: limitarZoom(((caja?.clientWidth ?? 1200) - 196) / Math.max(5, duracionProyecto(proyecto))), scroll: 0, t: 0, seleccion: [] };
  vistaMedio.set(null);
  reloj.set({ t: v.t, reproduciendo: false });
  almacen.set((x) => ({ ...x, zoom: v.zoom, ...extra, seleccion: (extra.seleccion ?? v.seleccion).filter((id) => proyecto.clips.some((c) => c.id === id)), proyecto }));
  requestAnimationFrame(() => cajaLinea()?.scrollTo({ left: v.scroll }));
}

/** Pasa a otra secuencia. No es un paso de deshacer: ⌘Z sigue con el último cambio, esté donde esté. */
export function abrirSecuencia(id: string) {
  const e = almacen.get();
  const p = activarSecuencia(e.proyecto, id) as Proyecto;
  if (p !== e.proyecto && !e.exportando) poner(p);
}
/**
 * Para lo que tarda (tu Claude, medir el sonido…): devuelve una función que vuelve a la secuencia en la que se
 * empezó, por si mientras se ha abierto otra. Lo que llegue se aplica donde se pidió, y se ve.
 */
export function anclarSecuencia() {
  const antes = almacen.get().proyecto.secuencia;
  return () => {
    const id = antes ?? laUnica.id;
    if (id) abrirSecuencia(id);
  };
}
/** El proyecto con lista de secuencias, antes de crear la segunda. No es un cambio: se ve y se exporta igual. */
export function conLista(): Proyecto {
  const p = almacen.get().proyecto;
  if (p.secuencias?.length) return p;
  const q = conSecuencias(p) as Proyecto;
  laUnica.id = q.secuencia;
  almacen.set((e) => ({ ...e, proyecto: q }));
  return q;
}

/** Para arrastres: un paso de deshacer al empezar y luego cambios sin paso. */
export function marcarPaso() {
  pasado.push(almacen.get().proyecto);
  if (pasado.length > 300) pasado.shift();
  futuro = [];
}
// Un deslizador o un selector de color cambian el proyecto a cada píxel: con la misma pulsación del
// ratón (o de la tecla) y sobre lo mismo, todo va en un solo paso de deshacer.
let pulsacion = 0;
let ultimoGesto = '';
let trasGesto: Proyecto | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => pulsacion++, true);
  window.addEventListener('keydown', (e) => !e.repeat && pulsacion++, true);
}
/** Como `cambiar`, pero lo que venga del mismo gesto (`que` = qué se está cambiando) no deja más pasos. */
export function cambiarEnGesto(que: string, fn: (p: Proyecto) => Proyecto) {
  const clave = `${pulsacion}|${que}`;
  if (clave === ultimoGesto && almacen.get().proyecto === trasGesto) cambiarSinPaso(fn);
  else cambiar(fn);
  ultimoGesto = clave;
  trasGesto = almacen.get().proyecto;
}
/** Un arrastre que ha acabado donde empezó no deja paso. */
export const quitarPaso = () => void pasado.pop();
export function cambiarSinPaso(fn: (p: Proyecto) => Proyecto) {
  almacen.set((e) => ({ ...e, proyecto: fn(e.proyecto), guardado: false }));
}

export function ajustar(extra: Partial<Estado>) {
  almacen.set((e) => ({ ...e, ...extra }));
}

export function deshacer() {
  const p = pasado.pop();
  if (!p) return;
  volverA(p, futuro, 'Deshecho');
}

/**
 * El historial es uno para todo el proyecto, en el orden en que se han hecho las cosas. Si lo que toca deshacer
 * se hizo en otra secuencia, se abre esa y se dice: nada cambia sin que se vea. Al otro montón (`pila`) va el
 * proyecto de ahora visto desde esa misma secuencia, para que rehacerlo también lleve a ella.
 */
function volverA(p: Proyecto, pila: Proyecto[], verbo: string) {
  const ahora = almacen.get().proyecto;
  pila.push(p.secuencia ? (activarSecuencia(ahora, p.secuencia) as Proyecto) : ahora);
  const q = alDia(p) as Proyecto;
  const otra = q.secuencia && ahora.secuencia && q.secuencia !== ahora.secuencia;
  poner(q, { guardado: false, ...(otra ? {} : { seleccion: almacen.get().seleccion.filter((id) => q.clips.some((c) => c.id === id)) }) });
  if (otra) avisar(`${verbo} en «${q.secuencias?.find((s) => s.id === q.secuencia)?.nombre}».`);
}

export function rehacer() {
  const p = futuro.pop();
  if (!p) return;
  volverA(p, pasado, 'Rehecho');
}

export function reiniciarHistorial() {
  pasado.length = 0;
  futuro = [];
  vistas.clear();
  laUnica.id = undefined;
}

// ── Estado de los medios (proxies, ondas, miniaturas) ─────────────
export const medios = crearAlmacen<Record<string, EstadoMedio>>({});
export function useMedios() {
  return useSyncExternalStore(medios.suscribir, medios.get);
}

// ── Reloj ─────────────────────────────────────────────────────────
export const reloj = crearAlmacen({ t: 0, reproduciendo: false });
export function useReloj() {
  return useSyncExternalStore(reloj.suscribir, reloj.get);
}
export function irA(t: number) {
  reloj.set((r) => ({ ...r, t: Math.max(0, t) }));
}
export function reproducir(si?: boolean) {
  if (vistaMedio.get()) vistaMedio.set(null); // al reproducir, se vuelve al montaje
  reloj.set((r) => ({ ...r, reproduciendo: si ?? !r.reproduciendo }));
}

// ── Transcripciones (por clave de medio) y su progreso ────────────
export const textos = crearAlmacen<Record<string, Palabra[]>>({});
/** Medio que se está mirando en el visor (clic en Medios); null = el montaje. */
/** Aviso corto abajo a la derecha (unir y separar clips). */
export const avisoClips = crearAlmacen<string | null>(null);
let tAviso: ReturnType<typeof setTimeout> | undefined;
export function avisar(texto: string) {
  avisoClips.set(texto);
  clearTimeout(tAviso);
  tAviso = setTimeout(() => avisoClips.set(null), 6000);
}
export const vistaMedio = crearAlmacen<string | null>(null);
/** Palabras seleccionadas de un bloque (en el visor o en su mini línea): se mueven juntas. */
export const palabrasSel = crearAlmacen<{ clip: string; idx: number[] }>({ clip: '', idx: [] });
export const progresoTexto = crearAlmacen<Record<string, number>>({});
export function useTextos() {
  return useSyncExternalStore(textos.suscribir, textos.get);
}
export function useProgresoTexto() {
  return useSyncExternalStore(progresoTexto.suscribir, progresoTexto.get);
}

// ── Propuestas de la IA ───────────────────────────────────────────
export interface Propuestas {
  hooks: string[];
  caption: string;
  destacadas: string[];
  correcciones: Record<string, string>;
  notas: string[];
  cuando: number;
}
export const ia = crearAlmacen<{ propuestas: Propuestas | null; pensando: boolean; error: string | null; auto: boolean; firma: string }>({
  propuestas: null,
  pensando: false,
  error: null,
  auto: false, // la IA automática gasta: se enciende en el panel de IA
  firma: '',
});
export function useIa() {
  return useSyncExternalStore(ia.suscribir, ia.get);
}
