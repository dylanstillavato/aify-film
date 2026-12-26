// Abrir y cerrar el mezclador, y los cambios que hace en el proyecto (las cuentas, en shared/mezcla.mjs).
import { conMaster, conMezclaPista } from '../shared/mezcla.mjs';
import { cambiar, cambiarEnGesto, cambiarSinPaso, crearAlmacen, marcarPaso, quitarPaso } from './estado';
import type { Pista, Proyecto } from './tipos';

const leer = (k: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k));
/** `ancho` 0 = el que haga falta para sus pistas. */
export const mezclador = crearAlmacen({ abierto: leer('film.mezclador') === '1', ancho: Number(leer('film.mezclador.ancho')) || 0 });
export function abrirMezclador(si = !mezclador.get().abierto) {
  localStorage.setItem('film.mezclador', si ? '1' : '0');
  mezclador.set((m) => ({ ...m, abierto: si }));
}
export function anchoMezclador(ancho: number) {
  localStorage.setItem('film.mezclador.ancho', String(Math.round(ancho)));
  mezclador.set((m) => ({ ...m, ancho }));
}

type Mezcla = Pick<Pista, 'volumen' | 'pan' | 'solo' | 'muda'>;
/** Lo que cambia en una pista (o en el máster, `id` null: solo su volumen). */
const con = (id: string | null, x: Mezcla) => (p: Proyecto) => (id === null ? conMaster(p, x.volumen ?? 1) : conMezclaPista(p, id, x)) as Proyecto;
export const ponerMezcla = (id: string | null, x: Mezcla) => cambiar(con(id, x));
/** Con las flechas: todo lo que dure la tecla pulsada, un solo paso de deshacer. */
export const ponerConTecla = (id: string | null, x: Mezcla) => cambiarEnGesto(`mezcla-${id}-${Object.keys(x)}`, con(id, x));

/** Un arrastre del ratón en un mando: un solo paso de deshacer, y ninguno si acaba donde empezó. */
export function arrastreMezcla(id: string | null, e: React.PointerEvent, inicio: Mezcla, valor: (dx: number, dy: number, ev: PointerEvent) => Mezcla) {
  if (e.button !== 0) return;
  e.preventDefault(); // que no se lleve el foco: las flechas siguen siendo del montaje
  const [x0, y0] = [e.clientX, e.clientY];
  let movido = false;
  const igual = (x: Mezcla) => (Object.keys(x) as (keyof Mezcla)[]).every((k) => x[k] === inicio[k]);
  let ultimo = inicio;
  const mover = (ev: PointerEvent) => {
    if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 2) return;
    if (!movido) marcarPaso();
    movido = true;
    ultimo = valor(ev.clientX - x0, ev.clientY - y0, ev);
    cambiarSinPaso(con(id, ultimo));
  };
  const soltar = () => {
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    window.removeEventListener('pointercancel', soltar);
    if (movido && igual(ultimo)) quitarPaso();
  };
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', soltar);
  window.addEventListener('pointercancel', soltar);
}
