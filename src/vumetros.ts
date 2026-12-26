// Los vúmetros del mezclador. Un solo bucle lee los picos de la vista previa (src/mezclaPrevia.ts) y avisa a
// los que pintan (el mezclador y el vúmetro pequeño), sin pasar por React. Solo corre mientras suena algo o
// queda una barra bajando: parado no gasta nada.
import { pasoVu, vuParado, vuQuieto } from '../shared/mezcla.mjs';
import { almacen, reloj } from './estado';
import { medir, picosDe, sonoridadMaster } from './mezclaPrevia';

export type Vu = ReturnType<typeof pasoVu>;
export const MASTER = '';
const vus = new Map<string, [Vu, Vu]>();
export const vuDe = (id: string) => vus.get(id) ?? vus.set(id, [vuParado(), vuParado()]).get(id)!;

const pintores = new Set<(lufsNuevos: boolean) => void>();
let pistas = 0; // cuántos quieren también las pistas (el mezclador abierto)
let raf = 0;
let antes = 0;
let sonaba = false;

function tick(ahora: number) {
  raf = 0;
  const suena = reloj.get().reproduciendo;
  const dt = Math.min(0.1, Math.max(0.001, (ahora - antes) / 1000));
  antes = ahora;
  if (suena && !sonaba) sonoridadMaster()?.empezar();
  sonaba = suena;
  // Un poco más de lo que ha pasado: entre dos lecturas no se escapa nada.
  const ids = pistas ? [MASTER, ...almacen.get().proyecto.pistas.filter((t) => t.tipo === 'audio').map((t) => t.id)] : [MASTER];
  let quietos = true;
  for (const id of ids) {
    const [l, r] = suena ? picosDe(id || null, dt + 0.006) : [0, 0];
    const v = vuDe(id);
    const n: [Vu, Vu] = [pasoVu(v[0], l, dt), pasoVu(v[1], r, dt)];
    vus.set(id, n);
    if (!vuQuieto(n[0]) || !vuQuieto(n[1])) quietos = false;
  }
  const lufs = suena && !!sonoridadMaster()?.paso();
  pintores.forEach((f) => f(lufs));
  if (pintores.size && (suena || !quietos)) raf = requestAnimationFrame(tick);
}
function arrancar() {
  if (raf || !pintores.size) return;
  antes = performance.now();
  raf = requestAnimationFrame(tick);
}
reloj.suscribir(() => {
  if (!raf && reloj.get().reproduciendo) arrancar();
});

/** Apunta a alguien que pinta vúmetros mientras se ve. `conPistas`: también los de cada pista y los LUFS. */
export function mirarVus(pintar: (lufsNuevos: boolean) => void, conPistas = false) {
  pintores.add(pintar);
  if (conPistas && ++pistas === 1) medir(true);
  arrancar();
  return () => {
    pintores.delete(pintar);
    if (conPistas && --pistas === 0) medir(false);
  };
}
/** Apaga el piloto de saturación (el de todas, sin `id`). */
export function apagarPiloto(id?: string) {
  for (const [k, v] of vus) if (id === undefined || k === id) v.forEach((x) => (x.satura = false));
  arrancar();
}
if (typeof window !== 'undefined') (window as any).__vus = { vuDe, bucle: () => !!raf };
