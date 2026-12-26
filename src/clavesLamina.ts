// Los keyframes del editor de diseño: elegirlos, arrastrarlos, copiarlos, darles curva y ponerlos desde los campos, y
// las barras de las entradas y salidas. Un gesto, un paso de deshacer. Las cuentas, en shared/pose-lamina.mjs.
import * as L from '../shared/lamina.mjs';
import * as P from '../shared/pose-lamina.mjs';
import { almacen, avisar } from './estado';
import { cambiarDoc, ed, enVivo, finGesto, paso } from './lamina';
import { ahoraL, alFotograma, clavesL, duracionL, fpsL, iniL, relojL, tiempo, tolL, type RefK } from './lineaLamina';
import type { AtajoCurva, Lamina, Nodo, PasoNodo, PropNodo } from './tipos';

const doc = () => ed.get().l;
export const vivas = () => P.clavesVivasL(doc(), clavesL.get()) as RefK[];
export const nombreK = P.nombreClave as (r: RefK) => string;
export const abrirLinea = (si = !tiempo.get().abierta) => tiempo.set((t) => ({ ...t, abierta: si, foco: si && t.foco, graba: si && t.graba, ancla: si && t.ancla }));
/** Poner, quitar o tocar un keyframe despliega la línea de tiempo: si no, no se vería qué ha pasado. */
const alTiempo = () => void (tiempo.get().abierta || abrirLinea(true));
export function grabar(si = !tiempo.get().graba) {
  if (ed.get().reproduce) ed.set((e) => ({ ...e, reproduce: false }));
  tiempo.set((t) => ({ ...t, graba: si, abierta: t.abierta || si }));
}
/** El instante de los campos (en segundos del contenido), aunque la línea de tiempo esté recogida. */
export const ahora = () => ({ ...ahoraL(doc()), T: iniL() + relojL.get(), tol: tolL() });
export const irAL = (s: number) => relojL.set(alFotograma(s));

// ── Desde los campos ──────────────────────────────────────────────────
/** El rombo de un campo: pone un keyframe con lo que se ve, o lo quita si ya lo hay. */
export function alternarRombo(ids: string[], props: PropNodo[]) {
  const en = ahora();
  cambiarDoc((l) => P.alternarClaves(l, ids, props, en) as Lamina);
  alTiempo();
}
/** Una propiedad que solo existe en el tiempo (escala, recorrido del trazado): escribirla pone el keyframe del cabezal. */
export function ponerValor(prop: PropNodo, fn: (v: number) => number) {
  const en = ahora();
  cambiarDoc((l) => P.ponerValorEn(l, ed.get().sel, prop, fn, en) as Lamina, { que: `valor-${prop}` });
  alTiempo();
}
/** Lleva el cabezal al keyframe de antes (-1) o de después (1) de esas propiedades (sin decirlas, de todo lo elegido o de todo). */
export function irAVecina(d: 1 | -1, props: PropNodo[] | null = null) {
  const { l, sel } = ed.get();
  const nodos = (sel.length ? sel.map((id) => L.buscar(l, id)) : [...L.indice(l).values()].map((x) => x.n)).filter(Boolean) as Nodo[];
  const conAlguna = nodos.filter((n) => L.propsConClavesNodo(n).length);
  const suyos = conAlguna.length || props ? conAlguna : ([...L.indice(l).values()].map((x) => x.n) as Nodo[]);
  const t = P.claveVecina(suyos, props, iniL() + relojL.get(), d, tolL()) as number | null;
  if (t === null) return;
  const s = t - iniL();
  if (s >= -1e-6 && s <= duracionL() + 1e-6) irAL(s);
}

// ── Elegidos ──────────────────────────────────────────────────────────
/** Pulsar unos rombos: ⇧ o ⌘ suma o quita; si no, se quedan solos (salvo que ya estuvieran elegidos). */
function pulsar(refs: RefK[], sumar: boolean) {
  const sel = vivas();
  const ids = new Set(sel.map(nombreK));
  const todos = refs.every((r) => ids.has(nombreK(r)));
  if (sumar) {
    const suyas = new Set(refs.map(nombreK));
    clavesL.set(todos ? sel.filter((r) => !suyas.has(nombreK(r))) : [...sel, ...refs.filter((r) => !ids.has(nombreK(r)))]);
  } else if (!todos) clavesL.set(refs);
  return clavesL.get();
}
/** Sigue el ratón hasta soltarlo sobre el documento de cuando empezó; un paso de deshacer si algo ha cambiado. */
function gesto(e: React.PointerEvent, mover: (m: PointerEvent, base: Lamina) => { l: Lamina; refs?: RefK[] }, quieto?: () => void) {
  const base = doc();
  const [x0, y0] = [e.clientX, e.clientY];
  let movido = false;
  let hecho = false;
  let raf = 0;
  let ultimo: PointerEvent | null = null;
  const dar = () => {
    raf = 0;
    if (!ultimo) return;
    const r = mover(ultimo, base);
    if (!hecho && r.l === base) return;
    if (!hecho) paso();
    hecho = true;
    if (r.refs) clavesL.set(r.refs);
    enVivo(r.l);
  };
  const mm = (m: PointerEvent) => {
    if (!movido && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
    movido = true;
    ultimo = m;
    if (!raf) raf = requestAnimationFrame(dar);
  };
  const fin = () => {
    window.removeEventListener('pointermove', mm);
    window.removeEventListener('pointerup', fin);
    window.removeEventListener('pointercancel', fin);
    if (raf) {
      cancelAnimationFrame(raf);
      dar();
    }
    if (hecho) finGesto();
    if (!movido) quieto?.();
  };
  window.addEventListener('pointermove', mm);
  window.addEventListener('pointerup', fin);
  window.addEventListener('pointercancel', fin);
}
/** Segundos del clip a los que se pega lo que se arrastra: el cabezal, los bordes, los demás keyframes y las barras. */
function imanes(l: Lamina, fuera: RefK[]) {
  const mias = new Set(fuera.map(nombreK));
  const pts = [relojL.get(), 0, duracionL()];
  for (const { n } of L.indice(l).values())
    for (const prop of L.propsConClavesNodo(n) as PropNodo[]) for (const k of L.clavesDe(n, prop)) if (!mias.has(nombreK({ id: n.id, prop, t: k.t }))) pts.push(k.t - iniL());
  return pts;
}
/** `s` pegado a lo más cercano (a menos de 7 px) o al fotograma. */
function pegado(s: number, pts: number[], iman: boolean) {
  let mejor: number | null = null;
  if (iman) for (const q of pts) if (Math.abs(q - s) < 7 / tiempo.get().zoom && (mejor === null || Math.abs(q - s) < Math.abs(mejor - s))) mejor = q;
  return mejor ?? Math.round(s * fpsL()) / fpsL();
}
/**
 * Pulsar un rombo: elige, y arrastrando mueve todos los elegidos, al fotograma y con imán (⌘ lo quita). ⌥ deja los de
 * antes y arrastra copias. `valorPorPx`: en el editor de curvas, cuánto cambia el valor por píxel hacia arriba.
 */
export function pulsarRombo(e: React.PointerEvent, refs: RefK[], valorPorPx = 0) {
  if (e.button !== 0 || e.ctrlKey) return;
  e.stopPropagation();
  e.preventDefault();
  const sumar = e.shiftKey || e.metaKey;
  const sel = pulsar(refs, sumar);
  if (!sel.some((r) => nombreK(r) === nombreK(refs[0]))) return; // ⇧ + clic lo ha quitado
  const { zoom } = tiempo.get();
  const s0 = refs[0].t - iniL();
  const pts = imanes(doc(), sel);
  const [x0, y0] = [e.clientX, e.clientY];
  let conValor = false;
  gesto(
    e,
    (m, base) => {
      conValor ||= Math.abs(m.clientY - y0) > 5;
      const s = pegado(s0 + (m.clientX - x0) / zoom, pts, !m.metaKey && almacen.get().iman);
      const dt = Math.abs(m.clientX - x0) < 3 ? 0 : P.limitarMover(sel, s - s0, iniL(), iniL() + duracionL());
      return P.moverClavesL(base, sel, dt, { copiar: e.altKey || m.altKey, dv: valorPorPx && conValor ? (y0 - m.clientY) * valorPorPx : 0, tol: tolL() }) as { l: Lamina; refs: RefK[] };
    },
    // Un clic sin arrastrar: se quedan solos y el cabezal va a su sitio.
    () => {
      if (sumar) return;
      clavesL.set(refs);
      irAL(s0);
    },
  );
}
/** Arrastrar un tirador: `punto(m)` = dónde queda, en partes de su tramo. */
export function pulsarTiradorL(e: React.PointerEvent, ref: RefK, lado: 'entra' | 'sale', punto: (m: PointerEvent) => [number, number]) {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  if (!vivas().some((r) => nombreK(r) === nombreK(ref))) clavesL.set([ref]);
  gesto(e, (m, base) => ({ l: P.moverTiradorL(base, ref, lado, punto(m)) as Lamina }));
}
export type Recuadro = { x0: number; y0: number; x1: number; y1: number };
/** Recuadro en las filas: elige los rombos que toca (⇧ o ⌘ suma). Un clic sin arrastrar los suelta. */
export function recuadro(e: React.PointerEvent, alCambiar: (r: Recuadro | null) => void) {
  if (e.button !== 0 || e.ctrlKey) return;
  const base = e.shiftKey || e.metaKey ? vivas() : [];
  clavesL.set(base);
  const lista = (e.currentTarget as HTMLElement).closest('.lt-filas')!;
  const mm = (m: PointerEvent) => {
    const r = { x0: Math.min(e.clientX, m.clientX), x1: Math.max(e.clientX, m.clientX), y0: Math.min(e.clientY, m.clientY), y1: Math.max(e.clientY, m.clientY) };
    if (r.x1 - r.x0 < 3 && r.y1 - r.y0 < 3) return;
    alCambiar(r);
    const dentro = new Map(base.map((x) => [nombreK(x), x]));
    lista.querySelectorAll<HTMLElement>('[data-claves]').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.right > r.x0 && b.left < r.x1 && b.bottom > r.y0 && b.top < r.y1) for (const x of JSON.parse(el.dataset.claves!) as RefK[]) dentro.set(nombreK(x), x);
    });
    clavesL.set([...dentro.values()]);
  };
  const fin = () => {
    window.removeEventListener('pointermove', mm);
    window.removeEventListener('pointerup', fin);
    alCambiar(null);
  };
  window.addEventListener('pointermove', mm);
  window.addEventListener('pointerup', fin);
}

/** Un cambio de los elegidos con su paso de deshacer. */
function hacer(fn: (l: Lamina) => { l: Lamina; refs?: RefK[] }, que?: string) {
  let refs: RefK[] | undefined;
  cambiarDoc((l) => {
    const r = fn(l);
    refs = r.refs;
    return r.l;
  }, { que });
  if (refs) clavesL.set(refs);
}
export function borrarElegidas() {
  const sel = vivas();
  hacer((l) => ({ l: P.borrarClavesL(l, sel, iniL() + relojL.get()) as Lamina, refs: [] }));
}
let copia: ReturnType<typeof P.copiarClavesL> = null;
export function copiarElegidas() {
  copia = P.copiarClavesL(doc(), vivas());
}
/** Pega en los elementos elegidos (o, sin ninguno, en los mismos de los que salieron), con el primero en el cabezal. */
export function pegarCopia() {
  if (!copia) return;
  const { l, sel } = ed.get();
  const ids = sel.length ? sel : (copia.nodos.map((n: { id: string }) => n.id).filter((id: string) => L.buscar(l, id)) as string[]);
  if (!ids.length) return avisar('Elige el elemento en el que pegar los keyframes.');
  const r = P.pegarClavesL(l, copia, ids, iniL() + relojL.get(), iniL() + duracionL(), tolL()) as { l: Lamina; refs: RefK[]; fuera: number };
  if (r.refs.length) hacer(() => r);
  if (r.fuera) avisar(`${r.fuera} keyframe${r.fuera === 1 ? '' : 's'} sin pegar: no cabe${r.fuera === 1 ? '' : 'n'} desde el cabezal o el elemento no admite esa propiedad.`);
}
export const hayCopia = () => !!copia;
/** ⌘D: los elegidos otra vez, justo detrás (un fotograma después del último). */
export function duplicarElegidas() {
  const sel = vivas();
  if (!sel.length) return;
  const [a, b] = [Math.min(...sel.map((r) => r.t)), Math.max(...sel.map((r) => r.t))];
  const dt = P.limitarMover(sel, b - a + 1 / fpsL(), iniL(), iniL() + duracionL()) as number;
  hacer((l) => P.moverClavesL(l, sel, dt, { copiar: true, tol: tolL() }) as { l: Lamina; refs: RefK[] });
}
export function empujarElegidas(d: number) {
  const sel = vivas();
  const dt = P.limitarMover(sel, d / fpsL(), iniL(), iniL() + duracionL()) as number;
  if (sel.length && dt) hacer((l) => P.moverClavesL(l, sel, dt, { tol: tolL() }) as { l: Lamina; refs: RefK[] }, 'empujar-claves');
}
export function curvaElegidas(atajo: AtajoCurva) {
  const sel = vivas();
  if (sel.length) hacer((l) => ({ l: P.atajoClavesL(l, sel, atajo) as Lamina, refs: sel }));
}

// ── Las barras de entrada y salida ────────────────────────────────────
/** Arrastrar una barra: por el medio cambia la espera y por el borde de fuera, lo que dura. */
export function pulsarBarra(e: React.PointerEvent, id: string, lado: 'entra' | 'sale', donde: 'todo' | 'borde') {
  if (e.button !== 0 || e.ctrlKey) return;
  e.stopPropagation();
  e.preventDefault();
  const n = L.buscar(doc(), id) as Nodo;
  const c = L.cfgPaso(n.anima?.[lado])!;
  const dur = duracionL();
  const pts = imanes(doc(), []);
  const x0 = e.clientX;
  // El borde de la entrada es su final; el de la salida, su principio.
  const signo = lado === 'entra' ? 1 : -1;
  const borde = lado === 'entra' ? c.retraso + c.dur : dur - c.retraso - c.dur;
  const quieto = lado === 'entra' ? c.retraso : dur - c.retraso;
  ed.set((x) => ({ ...x, sel: [id] }));
  gesto(e, (m, base) => {
    const d = (m.clientX - x0) / tiempo.get().zoom;
    const iman = !m.metaKey && almacen.get().iman;
    const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
    let q: PasoNodo;
    if (donde === 'borde') q = { ...n.anima![lado]!, dur: r6(Math.max(0.05, Math.min(20, (pegado(borde + d, pts, iman) - quieto) * signo))) };
    else q = { ...n.anima![lado]!, retraso: r6(Math.max(0, Math.min(dur - c.dur, (pegado(quieto + d, pts, iman) - (lado === 'entra' ? 0 : dur)) * signo))) || undefined };
    if (!q.retraso) delete q.retraso;
    if (q.dur === n.anima![lado]!.dur && q.retraso === n.anima![lado]!.retraso) return { l: base };
    return { l: L.cambiarProps(base, [id], (x: Nodo) => ({ anima: { ...x.anima, [lado]: q } })) as Lamina };
  });
}
