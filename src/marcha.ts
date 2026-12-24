// Marcha de la reproducción (J, K y L): cuántas veces más deprisa, y hacia atrás si es negativa. El
// reloj del visor la multiplica por el tiempo que pasa; al parar vuelve a ×1.
import { crearAlmacen, reloj, reproducir } from './estado';

export const MARCHA_MAX = 8;
export const marcha = crearAlmacen(1);
reloj.suscribir(() => void (!reloj.get().reproduciendo && marcha.get() !== 1 && marcha.set(1)));

/** La marcha que toca al pulsar L (dir = 1) o J (dir = −1): ×1 y, si ya iba hacia ahí, el doble. */
export const siguienteMarcha = (ahora: number, anda: boolean, dir: 1 | -1) => (anda && ahora * dir > 0 ? dir * Math.min(MARCHA_MAX, Math.abs(ahora) * 2) : dir);

export function lanzadera(dir: 1 | -1) {
  const m = siguienteMarcha(marcha.get(), reloj.get().reproduciendo, dir);
  if (!reloj.get().reproduciendo) reproducir(true);
  marcha.set(m);
}

/** Un paso del reloj hacia atrás; se para al llegar al principio. */
export function pasoAtras(dt: number) {
  const t = reloj.get().t + dt * marcha.get();
  reloj.set(t <= 0 ? { t: 0, reproduciendo: false } : { t, reproduciendo: true });
}
export const formatoMarcha = (m: number) => `${m < 0 ? '◀ ' : ''}×${Math.abs(m)}`;
