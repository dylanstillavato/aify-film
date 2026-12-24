// Líneas del centro del visor: salen mientras se arrastra algo y su centro coincide con el del lienzo.
import { crearAlmacen } from './estado';

export const guias = crearAlmacen<{ x: boolean; y: boolean }>({ x: false, y: false });
export const quitarGuias = () => (guias.get().x || guias.get().y) && guias.set({ x: false, y: false });

/**
 * Imán al centro. `centro` = dónde quedaría el centro de lo que se ve (px del proyecto; en un clip
 * recortado, el de la parte visible). Devuelve lo que hay que correrlo para que quede justo en medio.
 */
export function alCentro(centro: number[], W: number, H: number, pantalla: number, suelto: boolean): [number, number] {
  const [dx, dy] = [W / 2 - centro[0], H / 2 - centro[1]];
  const x = !suelto && Math.abs(dx) * pantalla < 12;
  const y = !suelto && Math.abs(dy) * pantalla < 12;
  const g = guias.get();
  if (g.x !== x || g.y !== y) guias.set({ x, y });
  return [x ? dx : 0, y ? dy : 0];
}
