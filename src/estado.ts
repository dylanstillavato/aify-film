// Estado de la app: un almacén pequeño con deshacer/rehacer y un reloj aparte
// (el reloj cambia 60 veces por segundo y no debe repintar toda la app).

import { useSyncExternalStore } from 'react';
import { incluidosAlFormato } from '../shared/incluidos.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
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
  pasado.push(antes);
  if (pasado.length > 300) pasado.shift();
  futuro = [];
  almacen.set((e) => ({ ...e, ...extra, proyecto: despues, guardado: false }));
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
  futuro.push(almacen.get().proyecto);
  almacen.set((e) => ({ ...e, proyecto: p, guardado: false, seleccion: e.seleccion.filter((id) => p.clips.some((c) => c.id === id)) }));
}

export function rehacer() {
  const p = futuro.pop();
  if (!p) return;
  pasado.push(almacen.get().proyecto);
  almacen.set((e) => ({ ...e, proyecto: p, guardado: false, seleccion: e.seleccion.filter((id) => p.clips.some((c) => c.id === id)) }));
}

export function reiniciarHistorial() {
  pasado.length = 0;
  futuro = [];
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
