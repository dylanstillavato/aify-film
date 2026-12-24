// Keyframes elegidos en la línea de tiempo: selección, arrastre, portapapeles y teclado. La cuenta
// de cada cosa está en shared/claves.mjs.
import { atajoClaves, borrarClaves, clavesVisibles, clavesVivas, copiarClaves, idClave, limitarMovimiento, moverClaves, moverTirador, pegarClaves } from '../shared/claves.mjs';
import { aFotograma, fin, localDeFuente } from '../shared/modelo.mjs';
import { seleccionar, ultimaCopia } from './acciones';
import { almacen, avisar, cambiar, cambiarSinPaso, crearAlmacen, irA, marcarPaso, quitarPaso, reloj } from './estado';
import type { AtajoCurva, Clip, PropClave, Proyecto } from './tipos';

export interface RefClave {
  clip: string;
  prop: PropClave;
  t: number; // segundo del bruto
}

/** Keyframes elegidos. Supr, ⌘C y ⌘V van para ellos y no para el clip. */
export const clavesSel = crearAlmacen<RefClave[]>([]);
/** Clips con sus filas de keyframes a la vista, y la propiedad con el editor de curvas abierto. */
export const clavesVista = crearAlmacen<{ abiertos: string[]; curva: { clip: string; prop: PropClave } | null }>({ abiertos: [], curva: null });

const proy = () => almacen.get().proyecto;
/** Los elegidos que siguen existiendo. */
export const elegidas = () => clavesVivas(proy(), clavesSel.get()) as RefClave[];
export { idClave };

// Con ⌘Z y ⇧⌘Z vuelve también lo que estaba elegido en ese momento.
const seleccionDe = new WeakMap<Proyecto, RefClave[]>();
let antes = almacen.get();
almacen.suscribir(() => {
  const e = almacen.get();
  const [p0, s0] = [antes.proyecto, antes.seleccion];
  antes = e;
  if (e.proyecto !== p0 && seleccionDe.has(e.proyecto)) return clavesSel.set(seleccionDe.get(e.proyecto)!);
  // Al elegir otros clips, los keyframes se sueltan (si no, Supr borraría lo que ya no se mira).
  if (e.seleccion !== s0 && clavesSel.get().length && (e.seleccion.length !== s0.length || e.seleccion.some((x, i) => x !== s0[i]))) elegir([]);
});

function elegir(refs: RefClave[]) {
  seleccionDe.set(proy(), refs);
  clavesSel.set(refs);
}
export const soltarClaves = () => void (clavesSel.get().length && elegir([]));
// Pulsar en cualquier otro sitio los suelta (y Supr vuelve a ser del clip). La regla no: se mueve el cabezal para pegar.
window.addEventListener('pointerdown', (e) => !(e.target as HTMLElement).closest?.('.rombo-clave, .filas-claves, .desplegar-claves, .regla') && soltarClaves(), true);

/** Un cambio de los elegidos con su paso de deshacer. */
function hacer(fn: (p: Proyecto) => { proyecto: Proyecto; refs: RefClave[] }) {
  seleccionDe.set(proy(), clavesSel.get());
  const r = fn(proy());
  cambiar(() => r.proyecto);
  elegir(r.refs);
}

/** Pulsar uno (o varios en el mismo sitio): ⇧ o ⌘ suma o quita; si no, se queda solo. Devuelve los elegidos. */
function pulsar(refs: RefClave[], sumar: boolean) {
  const sel = elegidas();
  const ids = new Set(sel.map(idClave));
  const todos = refs.every((r) => ids.has(idClave(r)));
  // El clip queda elegido con ellos (primero el clip: al cambiar de clip se sueltan los de antes).
  for (const id of new Set(refs.map((r) => r.clip))) if (!almacen.get().seleccion.includes(id)) seleccionar(id, sumar);
  if (sumar) {
    const suyas = new Set(refs.map(idClave));
    elegir(todos ? sel.filter((r) => !suyas.has(idClave(r))) : [...sel, ...refs.filter((r) => !ids.has(idClave(r)))]);
  } else if (!todos) elegir(refs);
  return clavesSel.get();
}

/**
 * Un gesto de ratón sobre el proyecto de cuando empezó: `mover` da el proyecto de cada momento (o
 * null = como estaba). Un solo ⌘Z por gesto, y ninguno si al soltar no ha cambiado nada.
 */
function gesto(e: React.PointerEvent, mover: (ev: PointerEvent, base: Proyecto) => { proyecto: Proyecto; refs: RefClave[] } | null, sinMover?: () => void) {
  const base = proy();
  const refs0 = clavesSel.get();
  const [x0, y0] = [e.clientX, e.clientY];
  let movido = false;
  let paso = false;
  const mm = (ev: PointerEvent) => {
    if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
    movido = true;
    const r = mover(ev, base);
    if (!paso) {
      if (!r) return;
      seleccionDe.set(base, refs0);
      marcarPaso();
      paso = true;
    }
    cambiarSinPaso(() => r?.proyecto ?? base);
    elegir(r?.refs ?? refs0);
  };
  const soltar = () => {
    window.removeEventListener('pointermove', mm);
    window.removeEventListener('pointerup', soltar);
    window.removeEventListener('pointercancel', soltar);
    if (paso && proy() === base) quitarPaso();
    if (!movido) sinMover?.();
  };
  window.addEventListener('pointermove', mm);
  window.addEventListener('pointerup', soltar);
  window.addEventListener('pointercancel', soltar);
}

/** Sitios a los que se pega un keyframe: el cabezal, los bordes de su clip y los demás keyframes a la vista. */
function puntosIman(p: Proyecto, sel: RefClave[]) {
  const mias = new Set(sel.map(idClave));
  const suyos = new Set(sel.map((r) => r.clip));
  const ver = new Set([...suyos, ...almacen.get().seleccion, ...clavesVista.get().abiertos]);
  const pts = [aFotograma(reloj.get().t, p.fps)];
  for (const c of p.clips) {
    if (!ver.has(c.id)) continue;
    if (suyos.has(c.id)) pts.push(c.start, fin(c));
    for (const k of clavesVisibles(c)) if (!mias.has(idClave({ clip: c.id, prop: k.prop as PropClave, t: k.t }))) pts.push(c.start + k.local);
  }
  return pts;
}

/**
 * Pulsar un rombo: elige (⇧ suma), y arrastrando mueve todos los elegidos: al fotograma y, con el
 * imán, al cabezal y a otros keyframes. ⌥ deja los de origen y arrastra copias. `valorPorPx`: en el
 * editor de curvas, cuánto cambia el valor por píxel (hacia arriba suma).
 */
export function pulsarClave(e: React.PointerEvent, c: Clip, refs: RefClave[], zoom: number, valorPorPx = 0) {
  if (e.button !== 0 || e.ctrlKey) return;
  e.stopPropagation();
  e.preventDefault();
  if (proy().pistas.find((x) => x.id === c.pista)?.bloqueada) return;
  const sumar = e.shiftKey || e.metaKey;
  const copiar = e.altKey;
  const sel = pulsar(refs, sumar);
  if (!sel.some((r) => idClave(r) === idClave(refs[0]))) return; // ⇧ + clic lo ha quitado
  const p = proy();
  const T0 = c.start + localDeFuente(c, refs[0].t);
  const pts = puntosIman(p, sel);
  const [x0, y0] = [e.clientX, e.clientY];
  let conValor = false;
  gesto(
    e,
    (ev, base) => {
      let T = T0 + (ev.clientX - x0) / zoom;
      const f = aFotograma(T, base.fps);
      let mejor = Infinity;
      if (almacen.get().iman) for (const q of pts) if (Math.abs(q - T) < Math.min(8 / zoom, mejor)) mejor = Math.abs(q - T);
      T = mejor < Infinity ? pts.find((q) => Math.abs(Math.abs(q - T) - mejor) < 1e-9)! : f;
      // Hasta moverse un poco en vertical, el valor no cambia (en el editor de curvas).
      conValor ||= Math.abs(ev.clientY - y0) > 5;
      const dv = valorPorPx && conValor ? (y0 - ev.clientY) * valorPorPx : 0;
      const dt = limitarMovimiento(base, sel, Math.abs(ev.clientX - x0) < 3 ? 0 : T - T0);
      if (Math.abs(dt) < 1e-6 && !dv) return null;
      return moverClaves(base, sel, dt, { copiar, dv }) as { proyecto: Proyecto; refs: RefClave[] };
    },
    // Un clic sin arrastrar: se queda solo él y el cabezal va a su sitio.
    () => {
      if (sumar) return;
      elegir(refs);
      irA(T0);
    },
  );
}

/** Arrastrar un tirador: `punto(ev)` = dónde queda, en partes de su tramo. */
export function pulsarTirador(e: React.PointerEvent, ref: RefClave, lado: 'entra' | 'sale', punto: (ev: PointerEvent) => [number, number]) {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  if (!elegidas().some((r) => idClave(r) === idClave(ref))) pulsar([ref], false);
  const refs = clavesSel.get();
  gesto(e, (ev, base) => ({ proyecto: moverTirador(base, ref, lado, punto(ev)) as Proyecto, refs }));
}

/** Recuadro en las filas de keyframes: elige los rombos que toca (⇧ o ⌘ suma). `alCambiar` lo pinta. */
export function recuadroClaves(e: React.PointerEvent, alCambiar: (r: { x0: number; y0: number; x1: number; y1: number } | null) => void) {
  if (e.button !== 0 || e.ctrlKey) return;
  e.stopPropagation();
  const base = e.shiftKey || e.metaKey ? elegidas() : [];
  elegir(base);
  const linea = (e.currentTarget as HTMLElement).closest('.linea-contenido')!;
  const mm = (ev: PointerEvent) => {
    const r = { x0: Math.min(e.clientX, ev.clientX), x1: Math.max(e.clientX, ev.clientX), y0: Math.min(e.clientY, ev.clientY), y1: Math.max(e.clientY, ev.clientY) };
    if (r.x1 - r.x0 < 3 && r.y1 - r.y0 < 3) return;
    alCambiar(r);
    const dentro = new Map(base.map((x) => [idClave(x), x]));
    linea.querySelectorAll<HTMLElement>('[data-claves]').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.right > r.x0 && b.left < r.x1 && b.bottom > r.y0 && b.top < r.y1) for (const x of JSON.parse(el.dataset.claves!) as RefClave[]) dentro.set(idClave(x), x);
    });
    elegir([...dentro.values()]);
  };
  const soltar = () => {
    window.removeEventListener('pointermove', mm);
    alCambiar(null);
  };
  window.addEventListener('pointermove', mm);
  window.addEventListener('pointerup', soltar, { once: true });
}

/** Atajo de curva a los elegidos. */
export function ponerCurvaElegidas(atajo: AtajoCurva) {
  const sel = elegidas();
  if (sel.length) hacer((p) => ({ proyecto: atajoClaves(p, sel, atajo) as Proyecto, refs: sel }));
}

let copia: ReturnType<typeof copiarClaves> = null;
function copiar(sel: RefClave[]) {
  copia = copiarClaves(proy(), sel);
  ultimaCopia.que = 'claves';
}
function pegar() {
  const t = reloj.get().t;
  const ids = almacen.get().seleccion;
  if (!ids.length) return avisar('Elige el clip en el que pegar los keyframes.');
  const r = pegarClaves(proy(), copia!, ids, t);
  if (!r.clips) return avisar(r.fuera ? 'Los keyframes no caben en el clip desde el cabezal.' : 'Pon el cabezal dentro del clip elegido (y que admita esas propiedades) para pegar los keyframes.');
  hacer(() => r as { proyecto: Proyecto; refs: RefClave[] });
  if (r.fuera) avisar(`${r.fuera} keyframe${r.fuera === 1 ? '' : 's'} sin pegar: caía${r.fuera === 1 ? '' : 'n'} fuera del clip.`);
}
function borrar(sel: RefClave[]) {
  hacer((p) => ({ proyecto: borrarClaves(p, sel, reloj.get().t) as Proyecto, refs: [] }));
}

/** Enseña u oculta las filas de keyframes de esos clips. */
export function desplegar(ids: string[]) {
  clavesVista.set((v) => {
    const abrir = ids.some((id) => !v.abiertos.includes(id));
    return { ...v, abiertos: abrir ? [...new Set([...v.abiertos, ...ids])] : v.abiertos.filter((x) => !ids.includes(x)) };
  });
}

/** Teclas de los keyframes; false = no es suya (y sigue como siempre). */
export function teclaClaves(e: KeyboardEvent): boolean {
  const cmd = e.metaKey || e.ctrlKey;
  const es = (k: string) => e.key.toLowerCase() === k || e.code === `Key${k.toUpperCase()}`;
  const sel = elegidas();
  if (cmd && !e.altKey && !e.shiftKey && es('v')) {
    // Pega lo último que se copió; con keyframes elegidos, keyframes si los hay copiados.
    if (!copia || !(sel.length || ultimaCopia.que === 'claves')) return false;
    pegar();
    return true;
  }
  if (!cmd && !e.altKey && !e.shiftKey && es('u')) {
    const s = new Set(almacen.get().seleccion);
    const ids = proy().clips.filter((c) => s.has(c.id) && clavesVisibles(c).length).map((c) => c.id);
    if (ids.length) desplegar(ids);
    return ids.length > 0;
  }
  if (!sel.length) return false;
  if (e.key === 'Backspace' || e.key === 'Delete') borrar(sel);
  else if (cmd && !e.altKey && !e.shiftKey && es('c')) copiar(sel);
  else if (cmd && !e.altKey && !e.shiftKey && es('x')) {
    copiar(sel);
    borrar(sel);
  } else if (e.key === 'F9') ponerCurvaElegidas(e.shiftKey && cmd ? 'suaveSalir' : e.shiftKey ? 'suaveEntrar' : 'suave');
  else return false;
  return true;
}
