// El editor de diseño por dentro: el documento abierto con su propio deshacer, la selección, la herramienta y la
// vista; y cómo se abre, se guarda en el clip y se cierra. Mientras está abierto, el proyecto se cambia sin dejar
// pasos: al cerrar queda uno solo para todo lo que se haya hecho.
import { soltarClaves } from './claves';
import { aceptarTransformar } from './componentes/CajaTransformar';
import { TIPOS_GRAFICO } from './componentes/Graficos';
import { almacen, avisar, cambiar, cambiarSinPaso, crearAlmacen, marcarPaso, medios, quitarPaso, reloj, reproducir } from './estado';
import { alLlegarFuente } from './fuentes';
import { acabarTiempo, ahoraL, alFotograma, clavesL, empezarTiempo, iniL, instanteL, posada, relojL, type RefK } from './lineaLamina';
import { salirMascara } from './mascaras';
import type { Clip, ElementoGuardado, Lamina, Medio, Nodo, Pintura, Proyecto, PuntoPluma } from './tipos';
import * as L from '../shared/lamina.mjs';
import * as P from '../shared/pose-lamina.mjs';
import { aFotograma, FORMATOS, nuevoId, sobrescribir } from '../shared/modelo.mjs';
import { pistaGraficos } from './acciones';

export type HerramientaL = 'mover' | 'escalar' | 'mano' | 'marco' | 'rect' | 'elipse' | 'poligono' | 'estrella' | 'linea' | 'flecha' | 'pluma' | 'texto';
export interface Doc {
  l: Lamina;
  sel: string[];
  /** Keyframes que había elegidos (vuelven con ⌘Z). */
  k?: RefK[];
}
export interface EstadoL extends Doc {
  herramienta: HerramientaL;
  /** Texto que se escribe en el lienzo. */
  escribe: string | null;
  /** Trazado del que se tocan los puntos, y cuáles hay elegidos («trazo.punto»). */
  puntos: { id: string; sel: string[] } | null;
  /** Relleno con degradado que se ajusta en el lienzo. */
  degradado: { id: string; lista: 'rellenos' | 'bordes'; i: number } | null;
  reproduce: boolean;
  hayPasado: boolean;
  hayFuturo: boolean;
}
export interface Abierta {
  clip: string;
  /** Foto del visor en el fotograma del cabezal (sin el propio diseño), o null si no hay nada. */
  foto: string | null;
  /** El proyecto de antes de abrir, para dejarlo igual si no se hace nada. */
  antes: Proyecto;
  nueva: boolean;
}

export const abierta = crearAlmacen<Abierta | null>(null);
const vacio: EstadoL = { l: L.laminaVacia() as Lamina, sel: [], herramienta: 'mover', escribe: null, puntos: null, degradado: null, reproduce: false, hayPasado: false, hayFuturo: false };
export const ed = crearAlmacen<EstadoL>(vacio);
/** Dónde se mira: el punto (0, 0) del lienzo en la pantalla y el zoom. */
export const vista = crearAlmacen({ x: 0, y: 0, z: 0.4 });
/** Lo que hay debajo del ratón (también desde la lista de capas). */
export const encima = crearAlmacen<string | null>(null);
/** Cómo se ve el fondo (no se guarda en el proyecto: es de quien mira). */
export const fondo = crearAlmacen({ opacidad: 1, visible: true, zona: false });

// ── Medir textos ──────────────────────────────────────────────────────
let regla: HTMLDivElement | null = null;
const medidos = new Map<string, { ancho: number; alto: number }>();
/** Lo que ocupa un texto con su letra (el que se ajusta solo): lo dice el navegador, con el mismo estilo que se pinta. */
export function medir(n: Nodo): { ancho: number; alto: number } {
  const css = L.letraCss(n) as Record<string, any>;
  const ancho = (n.modo ?? 'ancho') === 'ancho' ? 'max-content' : `${n.ancho}px`;
  const clave = JSON.stringify([css, ancho, n.texto]);
  let r = medidos.get(clave);
  if (r) return r;
  if (!regla) {
    regla = document.createElement('div');
    document.body.appendChild(regla);
  }
  regla.removeAttribute('style');
  Object.assign(regla.style, { ...css, fontSize: `${css.fontSize}px`, position: 'fixed', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none', width: ancho });
  const t = n.texto || '';
  regla.textContent = !t || t.endsWith('\n') ? `${t}\u200b` : t;
  const b = regla.getBoundingClientRect();
  r = { ancho: Math.ceil(b.width * 100) / 100, alto: Math.ceil(b.height * 100) / 100 };
  regla.textContent = '';
  if (medidos.size > 3000) medidos.clear();
  medidos.set(clave, r);
  return r;
}
export const enOrden = (l: Lamina) => L.colocar(L.sinGruposVacios(l), medir) as Lamina;
// Al llegar una letra de archivo, los textos medidos con la de repuesto se vuelven a medir.
alLlegarFuente(() => {
  medidos.clear();
  if (abierta.get()) ed.set((e) => ({ ...e, l: enOrden(e.l) }));
});

// ── Deshacer ──────────────────────────────────────────────────────────
let pasado: Doc[] = [];
let futuro: Doc[] = [];
let inicial: Lamina | null = null;
const MAX = 400;
let pulsacion = 0;
let gesto = '';
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => pulsacion++, true);
  window.addEventListener('keydown', (e) => !e.repeat && pulsacion++, true);
}
const hay = () => ({ hayPasado: pasado.length > 0, hayFuturo: futuro.length > 0 });
/** Los que siguen en el documento (la misma lista si están todos: así, en un arrastre, no se vuelve a pintar lo que solo mira la selección). */
const existentes = (l: Lamina, sel: string[]) => {
  const actual = ed.get().sel;
  const q = sel.every((id) => L.indice(l).has(id)) ? sel : sel.filter((id) => L.indice(l).has(id));
  return q.length === actual.length && q.every((id, i) => id === actual[i]) ? actual : q;
};

/** Deja un paso para lo que venga (al empezar un arrastre). */
export function paso() {
  const { l, sel } = ed.get();
  pasado.push({ l, sel, k: clavesL.get() });
  if (pasado.length > MAX) pasado.shift();
  futuro = [];
  gesto = '';
  ed.set((e) => ({ ...e, ...hay() }));
}
/** Cambia el documento sin dejar paso (dentro de un arrastre). */
export function enVivo(l: Lamina, sel?: string[]) {
  const q = enOrden(l);
  ed.set((e) => ({ ...e, l: q, sel: existentes(q, sel ?? e.sel) }));
  guardarLuego();
}
/** Acaba un arrastre: si se ha quedado como estaba, no deja paso. */
export function finGesto() {
  const u = pasado[pasado.length - 1];
  if (u && u.l === ed.get().l) pasado.pop();
  ed.set((e) => ({ ...e, ...hay() }));
}
/**
 * Cambia el documento con su paso de deshacer. `que`: lo que venga del mismo gesto (la misma pulsación del ratón o
 * de la tecla) sobre lo mismo no deja más pasos.
 */
export function cambiarDoc(fn: (l: Lamina) => Lamina, op: { sel?: string[] | ((l: Lamina) => string[]); que?: string } = {}) {
  const e = ed.get();
  const q = enOrden(fn(e.l));
  if (q === e.l) {
    if (op.sel) ed.set((x) => ({ ...x, sel: existentes(q, typeof op.sel === 'function' ? op.sel(q) : op.sel!) }));
    return;
  }
  const clave = op.que ? `${pulsacion}|${op.que}` : '';
  if (!clave || clave !== gesto) {
    pasado.push({ l: e.l, sel: e.sel, k: clavesL.get() });
    if (pasado.length > MAX) pasado.shift();
    futuro = [];
  }
  gesto = clave;
  const sel = op.sel === undefined ? e.sel : typeof op.sel === 'function' ? op.sel(q) : op.sel;
  ed.set((x) => ({ ...x, l: q, sel: existentes(q, sel), ...hay() }));
  guardarLuego();
}
const irADoc = (d: Doc) => {
  gesto = '';
  clavesL.set(P.clavesVivasL(d.l, d.k ?? []) as RefK[]);
  ed.set((e) => ({ ...e, l: d.l, sel: existentes(d.l, d.sel), escribe: null, degradado: null, puntos: e.puntos && L.buscar(d.l, e.puntos.id)?.tipo === 'trazado' ? { ...e.puntos, sel: [] } : null, ...hay() }));
  guardarLuego();
};
export function deshacerL() {
  const d = pasado.pop();
  if (!d) return;
  futuro.push({ l: ed.get().l, sel: ed.get().sel, k: clavesL.get() });
  irADoc(d);
}
export function rehacerL() {
  const d = futuro.pop();
  if (!d) return;
  pasado.push({ l: ed.get().l, sel: ed.get().sel, k: clavesL.get() });
  irADoc(d);
}
export const elegir = (sel: string[]) => ed.set((e) => (sel.length === e.sel.length && sel.every((x, i) => x === e.sel[i]) ? e : { ...e, sel, degradado: null, puntos: e.puntos && sel.includes(e.puntos.id) ? e.puntos : null }));

// ── Abrir, guardar y cerrar ───────────────────────────────────────────
let espera: ReturnType<typeof setTimeout> | undefined;
let conPaso = false;
/** Se ha cambiado algo del proyecto además del dibujo (la duración): al cerrar no se puede dejar como estaba. */
let otros = false;
/** El diseño se va guardando en el proyecto (así lo coge el autoguardado) un momento después de cada cambio. */
function guardarLuego() {
  clearTimeout(espera);
  espera = setTimeout(volcar, 1200);
}
/** Lleva el documento al clip. Todo lo de esta vez cabe en un solo paso del deshacer del proyecto. */
export function volcar() {
  clearTimeout(espera);
  const a = abierta.get();
  if (!a) return;
  const { l } = ed.get();
  const c0 = almacen.get().proyecto.clips.find((c) => c.id === a.clip);
  if (!c0?.grafico || c0.grafico.lamina === l || (l === inicial && !conPaso)) return;
  if (!conPaso) {
    marcarPaso();
    conPaso = true;
  }
  L.marcarSana(l);
  const enPartes = (k: { x: number; y: number; w: number; h: number } | null) => (k ? { x: k.x / l.ancho, y: k.y / l.alto, w: k.w / l.ancho, h: k.h / l.alto } : null);
  cambiarSinPaso((p) => {
    const { w, h } = FORMATOS[p.formato];
    return {
      ...p,
      clips: p.clips.map((c) => (c.id !== a.clip ? c : (L.recolocarCaja({ ...c, grafico: { ...c.grafico!, lamina: l } }, enPartes(L.cajaVisible(l)), w, h, enPartes(L.cajaVisible(L.enLienzo(L.laminaDe(c.grafico), l.ancho, l.alto)))) as Clip))),
    };
  });
}
export function cerrarLamina() {
  const a = abierta.get();
  if (!a) return;
  if (ed.get().escribe) finEscribir();
  const { l } = ed.get();
  const enTiempo = instanteL(l);
  if (a.nueva ? !l.nodos.length : l === inicial && !otros) {
    // No se ha hecho nada (o se ha deshecho todo): el proyecto, como estaba, y sin paso.
    clearTimeout(espera);
    if (conPaso || a.nueva) {
      almacen.set((e) => ({ ...e, proyecto: a.antes, seleccion: e.seleccion.filter((id) => a.antes.clips.some((c) => c.id === id)) }));
      quitarPaso();
    }
  } else {
    volcar();
    // Si el cabezal cae mientras algo está entrando o saliendo, se lleva a donde ya se ve entero: al cerrar se ve lo hecho.
    const c = almacen.get().proyecto.clips.find((x) => x.id === a.clip);
    const q = c && (L.tramoQuieto({ hijos: l.nodos }, null, c.dur) as [number, number] | null);
    const t = c ? reloj.get().t - c.start : 0;
    // Trabajando en el tiempo, el cabezal del montaje se queda en el instante que se estaba viendo.
    if (c && enTiempo !== null) reloj.set({ t: aFotograma(c.start + enTiempo, almacen.get().proyecto.fps), reproduciendo: false });
    else if (c && q && q[0] < q[1] && (t < q[0] || t > q[1])) {
      const { fps } = almacen.get().proyecto;
      reloj.set({ t: aFotograma(c.start + Math.min(q[1], q[0] + 1 / fps), fps), reproduciendo: false });
    }
  }
  abierta.set(null);
  encima.set(null);
  acabarTiempo();
  ed.set(vacio);
  pasado = [];
  futuro = [];
  inicial = null;
}

/** Foto de lo que enseña el visor, sin el clip `sin` ni las cajas de edición. */
async function fotoVisor(sin: string | null): Promise<string | null> {
  const lienzo = document.querySelector<HTMLElement>('.visor .lienzo');
  if (!lienzo) return null;
  const visor = lienzo.closest<HTMLElement>('.visor')!;
  const suyos = sin ? [...lienzo.querySelectorAll<HTMLElement>(`[data-clip="${CSS.escape(sin)}"]`)] : [];
  visor.classList.add('para-foto');
  suyos.forEach((x) => (x.style.visibility = 'hidden'));
  try {
    // Dos fotogramas para esconder las cajas y un momento más para que la ventana los enseñe de verdad.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 70))));
    const b = lienzo.getBoundingClientRect();
    return await window.filmDiseno.fotoVentana({ x: Math.ceil(b.left), y: Math.ceil(b.top), width: Math.floor(b.right) - Math.ceil(b.left) - 1, height: Math.floor(b.bottom) - Math.ceil(b.top) - 1 });
  } catch {
    return null;
  } finally {
    visor.classList.remove('para-foto');
    suyos.forEach((x) => (x.style.visibility = ''));
  }
}
let abriendo = false;
/** Abre el editor con el diseño de un clip. */
export async function abrirLamina(id: string, nueva: Proyecto | null = null) {
  if (abriendo || abierta.get()) return;
  abriendo = true;
  try {
    reproducir(false);
    aceptarTransformar();
    salirMascara();
    soltarClaves();
    (document.activeElement as HTMLElement | null)?.blur?.();
    const p = almacen.get().proyecto;
    const c = p.clips.find((x) => x.id === id);
    if (c?.grafico?.tipo !== 'diseno') return;
    // Si el cabezal no está encima del clip, se va a él: el fondo es lo que habrá detrás.
    const t = reloj.get().t;
    if (t < c.start - 1e-6 || t >= c.start + c.dur - 1e-6) {
      reloj.set({ t: aFotograma(c.start + c.dur / 2, p.fps), reproduciendo: false });
      await new Promise((r) => setTimeout(r, 250));
    }
    const hayFondo = p.clips.some((x) => x.id !== id && x.start <= reloj.get().t && x.start + x.dur > reloj.get().t);
    const foto = hayFondo ? await fotoVisor(id) : null;
    const { w, h } = FORMATOS[p.formato];
    const l = enOrden(L.enLienzo(L.laminaDe(c.grafico), w, h) as Lamina);
    pasado = [];
    futuro = [];
    inicial = l;
    conPaso = !!nueva;
    otros = false;
    empezarTiempo(id, reloj.get().t - c.start, l);
    ed.set({ ...vacio, l });
    abierta.set({ clip: id, foto, antes: nueva ?? p, nueva: !!nueva });
  } finally {
    abriendo = false;
  }
}
/** «Diseño nuevo»: pone un clip en el cabezal y abre el editor. Cerrarlo sin dibujar nada lo quita. */
export function disenoNuevo() {
  const antes = almacen.get().proyecto;
  const id = nuevoId('c');
  cambiar(
    (p0) => {
      const ini = aFotograma(reloj.get().t, p0.fps);
      const d = aFotograma(TIPOS_GRAFICO.diseno.dur, p0.fps);
      const [p, pista] = pistaGraficos(p0, ini, ini + d);
      const { w, h } = FORMATOS[p0.formato];
      return { ...p, clips: [...sobrescribir(p.clips, pista, ini, ini + d), { id, medio: '', pista, start: ini, in: 0, dur: d, grafico: { tipo: 'diseno', datos: {}, lamina: L.marcarSana(L.laminaVacia(w, h)) as Lamina } }] };
    },
    { seleccion: [id] },
  );
  return abrirLamina(id, antes);
}
/** Lo que dura el clip, desde dentro del editor (en el mismo paso que el diseño). */
export function ponerDuracion(s: number) {
  const a = abierta.get();
  if (!a) return;
  if (!conPaso) {
    marcarPaso();
    conPaso = true;
  }
  otros = true;
  cambiarSinPaso((p) => ({ ...p, clips: p.clips.map((c) => (c.id === a.clip ? { ...c, dur: Math.max(1, Math.round(s * p.fps)) / p.fps } : c)) }));
  relojL.set(alFotograma(relojL.get()));
}
/** Lo que pide el menú de la app con el editor abierto. true = ya está hecho (no sigue). */
export function menuEnLamina(id: string) {
  if (!abierta.get()) return false;
  if (id === 'guardar' || id === 'guardarComo') return volcar(), false;
  if (id === 'cerrar') return cerrarLamina(), true;
  if (id === 'rotarIzq' || id === 'rotarDer') return true;
  if (id === 'seleccionarTodo') {
    const el = document.activeElement as HTMLElement | null;
    if (el?.matches('input, textarea')) (el as HTMLInputElement).select();
    else todos();
    return true;
  }
  cerrarLamina();
  return false;
}

/** Pone el diseño en marcha, en bucle, o lo para donde esté. */
export function reproducirL() {
  if (ed.get().escribe) finEscribir();
  ed.set((e) => ({ ...e, reproduce: !e.reproduce, puntos: null, degradado: null }));
}

// ── Acciones ──────────────────────────────────────────────────────────
/**
 * Cambia los nodos elegidos. `fn` recibe cada uno como lo enseñan los campos (en el cabezal, con sus keyframes); lo que
 * cambie va al keyframe de lo que se anima, o al diseño (shared/pose-lamina.mjs, desdeVista).
 */
export const cambiarSel = (fn: (n: Nodo) => Nodo, que?: string) => cambiarDoc((l) => P.cambiarEnVista(l, ed.get().sel, ahoraL(l), fn) as Lamina, { que });
/** Los nodos tal como se ven en el cabezal: lo que enseñan los campos. */
export const comoSeVe = (n: Nodo): Nodo => P.vistaNodo(n, ahoraL(ed.get().l).T) as Nodo;
export const ponerSel = (cambios: Partial<Nodo>, que?: string) => cambiarSel((n) => L.poner(n, cambios) as Nodo, que);

/** ⌘A: los hermanos de lo elegido (o todo lo del lienzo). */
export function todos() {
  const { l, sel } = ed.get();
  const padre = sel.length ? L.indice(l).get(sel[0])!.padre : null;
  elegir((L.hermanos(l, padre) as Nodo[]).filter((n) => !n.bloqueado && !n.oculto).map((n) => n.id));
}
export function borrarSel() {
  const { l, puntos, sel } = ed.get();
  if (puntos && puntos.sel.length) {
    const n = L.buscar(posada(l), puntos.id) as Nodo;
    const S = new Set(puntos.sel);
    const trazos = L.puntosPx(n).map((t, k) => ({ ...t, puntos: t.puntos.filter((_, i) => !S.has(`${k}.${i}`)) })).filter((t) => t.puntos.length > 1);
    ed.set((e) => ({ ...e, puntos: trazos.length ? { ...puntos, sel: [] } : null }));
    cambiarDoc((x) => (trazos.length ? ponerPuntos(x, puntos.id, trazos as TrazosPx) : (L.quitar(x, [puntos.id]) as Lamina)));
    return;
  }
  if (sel.length) cambiarDoc((x) => L.quitar(x, sel) as Lamina, { sel: [] });
}
export function agruparSel(tipo: 'grupo' | 'marco' = 'grupo') {
  const { l, sel } = ed.get();
  if (!sel.length) return;
  const [q, id] = L.agrupar(l, sel, tipo) as [Lamina, string];
  cambiarDoc(() => q, { sel: [id] });
}
export function desagruparSel() {
  const { l, sel } = ed.get();
  const conClaves = sel.some((id) => { const n = L.buscar(l, id); return n && L.esCaja(n) && L.propsConClavesNodo(n).length; });
  const [q, sueltos] = L.desagrupar(l, sel) as [Lamina, string[]];
  cambiarDoc(() => q, { sel: sueltos });
  if (conClaves) avisar('Los keyframes del grupo se han ido con él.');
}
export function autoSel() {
  const { l, sel } = ed.get();
  if (!sel.length) return;
  const [q, id] = L.conAuto(l, sel) as [Lamina, string];
  cambiarDoc(() => q, { sel: [id] });
}
export const ordenarSel = (donde: 'delante' | 'detras' | 'frente' | 'fondo') => cambiarDoc((l) => L.ordenar(l, ed.get().sel, donde) as Lamina);
const porPasos = (l: Lamina, pasos: [string, number, number][]) => pasos.reduce((m, [id, dx, dy]) => moverA(m, [id], dx, dy), l);
export const alinearSel = (cual: string) => cambiarDoc((l) => porPasos(l, L.pasosAlinear(posada(l), ed.get().sel, cual) as [string, number, number][]));
export const distribuirSel = (eje: 'h' | 'v') => cambiarDoc((l) => porPasos(l, L.pasosDistribuir(posada(l), ed.get().sel, eje) as [string, number, number][]));
// Mover y cambiar de padre donde se ve ahora (shared/pose-lamina.mjs): sin keyframes ni entradas de por medio, lo de siempre.
export const moverA = (l: Lamina, ids: string[], dx: number, dy: number) => P.moverEn(l, posada(l), ids, dx, dy, ahoraL(l)) as Lamina;
export const llevarA = (l: Lamina, ids: string[], padre: string | null, i = Infinity, medida = false) => P.llevarEn(l, posada(l), ids, padre, i, posada, medida) as Lamina;
/** ¿Mover esto ahora pone keyframes? (entonces no cambia de marco ni de orden) */
export const aClaves = (l: Lamina, ids: string[]) => P.mueveClaves(l, ids, ahoraL(l)) as boolean;
export const empujar = (dx: number, dy: number) => {
  const { l, sel, puntos } = ed.get();
  if (puntos?.sel.length) return cambiarDoc((x) => moverPuntos(x, puntos.id, new Set(puntos.sel), dx, dy), { que: 'flechas' });
  // En un marco con auto layout, las flechas cambian de sitio entre los hermanos.
  const x = sel.length === 1 ? L.indice(l).get(sel[0]) : null;
  const marco = x?.padre ? (L.buscar(l, x.padre) as Nodo) : null;
  if (marco?.auto && !x!.n.suelto && !aClaves(l, sel)) {
    const d = marco.auto.dir === 'h' ? dx : dy;
    if (d) cambiarDoc((q) => L.ordenar(q, sel, d > 0 ? 'delante' : 'detras') as Lamina);
    return;
  }
  cambiarDoc((q) => moverA(q, sel, dx, dy), { que: 'flechas' });
};
/** Mueve puntos de un trazado `dx`, `dy` px del lienzo. */
export function moverPuntos(l: Lamina, id: string, S: Set<string>, dx: number, dy: number): Lamina {
  const x = L.indice(posada(l)).get(id)!;
  const [a, b] = L.vector(L.inversa(x.M), dx, dy);
  const trazos = L.puntosPx(x.n).map((t, k) => ({ ...t, puntos: t.puntos.map((p, i) => (S.has(`${k}.${i}`) ? { ...p, x: p.x + a, y: p.y + b } : p)) }));
  return ponerPuntos(l, id, trazos as TrazosPx);
}
export type TrazosPx = { cerrado: boolean; puntos: PuntoPluma[] }[];
/** Un trazado con otros puntos (en px de su caja, como se ve ahora): lo que no se ha tocado no se mueve de donde se ve. */
export function ponerPuntos(l: Lamina, id: string, trazos: TrazosPx): Lamina {
  const x = L.indice(posada(l)).get(id)!;
  return L.cambiarNodos(l, [id], (n: Nodo) => {
    // (con el tamaño animado, los puntos se tocan a su tamaño de ahora y se guardan al del diseño)
    const [kx, ky] = [x.n.ancho ? n.ancho / x.n.ancho : 1, x.n.alto ? n.alto / x.n.alto : 1];
    const suyos = kx === 1 && ky === 1 ? trazos : trazos.map((t) => ({ ...t, puntos: t.puntos.map((p) => ({ x: p.x * kx, y: p.y * ky, ax: p.ax * kx, ay: p.ay * ky, bx: p.bx * kx, by: p.by * ky })) }));
    return P.dibujoQuieto(n, L.conPuntos(n, suyos), x, ahoraL(l));
  }) as Lamina;
}

let copiados: { nodos: Nodo[]; desde: string[] } | null = null;
let aspecto: Partial<Nodo> | null = null;
/** Los nodos elegidos sueltos, en px del lienzo (sin su padre) y con sus keyframes contados desde el principio del clip. */
function sueltos(l: Lamina, ids: string[]): Nodo[] {
  const I = L.indice(l);
  return (L.raices(l, ids) as string[]).map((id) => {
    const { n: n0, M, P: suPadre } = I.get(id)!;
    const n = L.correrClaves(L.girarSitio(n0, suPadre), -iniL()) as Nodo;
    return L.poner(n, { ...L.deMatriz(M, n.ancho, n.alto, n.espejoY), llenaX: undefined, llenaY: undefined, suelto: undefined, fijaX: undefined, fijaY: undefined }) as Nodo;
  });
}
export function copiarSel() {
  const { l, sel } = ed.get();
  if (sel.length) copiados = { nodos: sueltos(l, sel), desde: sel };
  return sel.length > 0;
}
/** Pega en el marco elegido (o en el de lo elegido), o en el lienzo; encima de lo que hay. */
export function pegar(encimaDe = false) {
  if (!copiados) return;
  const { l, sel } = ed.get();
  const I = L.indice(l);
  const uno = sel.length ? I.get(sel[sel.length - 1])! : null;
  const dentro = uno && uno.n.tipo === 'marco' && !copiados.desde.includes(uno.n.id) ? uno.n.id : null;
  const padre = dentro ?? uno?.padre ?? null;
  const nuevos = copiados.nodos.map((n) => L.correrClaves(L.clonar(n), iniL())) as Nodo[];
  if (!encimaDe && !dentro && copiados.desde.some((id) => I.has(id))) nuevos.forEach((n) => ((n.x += 20), (n.y += 20)));
  const ids = nuevos.map((n) => n.id);
  cambiarDoc((x) => L.llevar(L.insertar(x, nuevos), ids, padre, dentro || !uno ? Infinity : uno.i + 1) as Lamina, { sel: ids });
}
export function duplicarSel() {
  const { l, sel } = ed.get();
  const [q, ids] = duplicados(l, sel, 20);
  if (ids.length) cambiarDoc(() => q, { sel: ids });
}
/** Copias de los nodos justo encima de los suyos: [lámina, ids nuevos]. */
export function duplicados(l: Lamina, sel: string[], d = 0): [Lamina, string[]] {
  const ids: string[] = [];
  for (const id of L.raices(l, sel) as string[]) {
    const { n, padre, i } = L.indice(l).get(id)!;
    const c = L.clonar(n) as Nodo;
    const enAuto = padre && (L.buscar(l, padre) as Nodo).auto;
    ids.push(c.id);
    l = L.insertar(l, [enAuto ? c : { ...c, x: c.x + d, y: c.y + d }], padre, i + 1) as Lamina;
  }
  return [l, ids];
}
export function copiarAspecto() {
  const { l, sel } = ed.get();
  if (sel.length) aspecto = L.aspectoDe(L.buscar(l, sel[0])!) as Partial<Nodo>;
}
export const pegarAspecto = () => aspecto && cambiarSel((n) => L.conAspecto(n, aspecto) as Nodo);

/** Intro: a los hijos (o a escribir, o a los puntos). ⇧Intro: al padre. */
export function entrar() {
  const { l, sel } = ed.get();
  if (!sel.length) return;
  const n = L.buscar(l, sel[0]) as Nodo;
  if (sel.length === 1 && n.tipo === 'texto') return escribir(n.id);
  if (sel.length === 1 && n.tipo === 'trazado') return editarPuntos(n.id);
  const hijos = sel.flatMap((id) => (L.buscar(l, id) as Nodo)?.hijos?.filter((c) => !c.oculto && !c.bloqueado).map((c) => c.id) ?? []);
  if (hijos.length) elegir(hijos);
}
export function salirAlPadre() {
  const { l, sel } = ed.get();
  const ps = [...new Set(sel.map((id) => L.indice(l).get(id)?.padre).filter(Boolean))] as string[];
  if (ps.length) elegir(ps);
}
export const editarPuntos = (id: string) => ed.set((e) => ({ ...e, sel: [id], puntos: { id, sel: [] }, degradado: null, herramienta: 'mover' }));

// Escribir en el lienzo: todo lo que se escribe de una vez es un solo paso.
let antesDeEscribir: Doc | null = null;
export function escribir(id: string) {
  const { l, sel } = ed.get();
  antesDeEscribir = { l, sel };
  ed.set((e) => ({ ...e, escribe: id, sel: [id], puntos: null, degradado: null, herramienta: 'mover' }));
}
export function alEscribir(texto: string) {
  const { escribe, l } = ed.get();
  if (escribe) ed.set((e) => ({ ...e, l: enOrden(L.cambiarProps(l, [escribe], { texto: texto.slice(0, 5000) }) as Lamina) }));
}
export function finEscribir() {
  const { escribe, l } = ed.get();
  const antes = antesDeEscribir;
  if (!escribe || !antes) return;
  antesDeEscribir = null;
  const n = L.buscar(l, escribe) as Nodo | null;
  const vacia = n && !(n.texto || '').trim();
  const q = vacia ? enOrden(L.quitar(l, [escribe]) as Lamina) : l;
  const era = L.buscar(antes.l, escribe) as Nodo | null;
  if (vacia && !(era?.texto || '').trim()) {
    // Un texto nuevo que se deja vacío: como si no se hubiera puesto (también su paso).
    const u = pasado[pasado.length - 1];
    if (u && !L.buscar(u.l, escribe)) {
      pasado.pop();
      ed.set((e) => ({ ...e, l: u.l, sel: [], escribe: null, ...hay() }));
      return;
    }
  }
  // Escribir un texto recién puesto va en el mismo paso que ponerlo.
  if (era?.texto !== n?.texto && !(!era?.texto && pasado.length && !L.buscar(pasado[pasado.length - 1].l, escribe))) {
    pasado.push(antes);
    futuro = [];
  }
  ed.set((e) => ({ ...e, l: q, sel: vacia ? [] : e.sel, escribe: null, ...hay() }));
  guardarLuego();
}

// ── Imágenes ──────────────────────────────────────────────────────────
/** Imágenes del proyecto que se pueden poner en un diseño. */
export const imagenesDelProyecto = (p: Proyecto) => Object.entries(p.medios).filter(([, m]) => m.tipo === 'imagen' && m.ruta && !m.incluido);
/** Mete en el proyecto unas imágenes de este Mac (sin dejar paso: van con el diseño) y devuelve sus ids. */
export async function traerImagenes(rutas: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const ruta of rutas) {
    const ya = Object.entries(almacen.get().proyecto.medios).find(([, m]) => m.ruta === ruta && m.tipo === 'imagen');
    if (ya) {
      ids.push(ya[0]);
      continue;
    }
    try {
      const m = (await window.film.analizar(ruta)) as Medio;
      if (m.tipo !== 'imagen' || !abierta.get()) continue;
      const id = nuevoId('m');
      if (!conPaso) {
        marcarPaso();
        conPaso = true;
      }
      cambiarSinPaso((p) => ({ ...p, medios: { ...p.medios, [id]: m } }));
      medios.set((s) => ({ ...s, [id]: { proxyPct: 0 } }));
      window.film.preparar(id, m);
      ids.push(id);
    } catch {
      avisar('No se ha podido leer esa imagen.');
    }
  }
  return ids;
}
export const pinturaDe = (id: string): Pintura => {
  const m = almacen.get().proyecto.medios[id];
  return { tipo: 'imagen', medio: id, razon: m?.ancho && m?.alto ? L.red(m.ancho / m.alto, 5) : 1, ajuste: 'llenar', op: 1 };
};
/** Pone imágenes en el lienzo (en el centro o en un punto), a su proporción y sin pasar de media pantalla. */
export function ponerImagenes(ids: string[], en?: [number, number]) {
  if (!ids.length) return;
  const { l } = ed.get();
  const [cx, cy] = en ?? [l.ancho / 2, l.alto / 2];
  const nodos = ids.map((id, i) => {
    const m = almacen.get().proyecto.medios[id];
    const k = Math.min(1, (l.ancho * 0.6) / (m.ancho || 1), (l.alto * 0.6) / (m.alto || 1));
    const [w, h] = [Math.round((m.ancho || 100) * k), Math.round((m.alto || 100) * k)];
    return L.crearNodo('imagen', { nombre: m.nombre.replace(/\.[^.]+$/, ''), x: Math.round(cx - w / 2) + i * 24, y: Math.round(cy - h / 2) + i * 24, ancho: w, alto: h, fijaRazon: true, rellenos: [pinturaDe(id)] }) as Nodo;
  });
  const padre = en ? (L.marcoEn(posada(l), ...en) as string | null) : null;
  cambiarDoc((x) => llevarA(L.insertar(x, nodos) as Lamina, nodos.map((n) => n.id), padre, Infinity, true), { sel: nodos.map((n) => n.id) });
}

// ── Elementos y plantillas ────────────────────────────────────────────
export const elementos = crearAlmacen<ElementoGuardado[] | null>(null);
export const cargarElementos = () => window.filmDiseno.elementos().then((x) => elementos.set(x), () => elementos.set([]));
/** Guarda lo elegido en «Mis elementos» (una copia: lo que cambie aquí no la cambia). */
export async function guardarElemento(nombre?: string) {
  const { l, sel } = ed.get();
  if (!sel.length) return;
  const nodos = sueltos(l, sel);
  const usados = L.mediosDeLamina({ nodos }) as string[];
  const p = almacen.get().proyecto;
  try {
    await window.filmDiseno.guardarElemento({ nombre: nombre || (L.nombreNodo(nodos[nodos.length - 1]) as string), ancho: l.ancho, alto: l.alto, nodos, medios: Object.fromEntries(usados.filter((id) => p.medios[id]).map((id) => [id, p.medios[id]])) });
    await cargarElementos();
    avisar('Guardado en «Mis elementos».');
  } catch (e: any) {
    avisar(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
  }
}
/** Pone una copia de unos nodos en el centro del lienzo (o en `sitio`, en partes: x e y del borde o del centro). */
export function ponerNodos(nodos: Nodo[], sitio?: { x: number; y: number }) {
  // (sus keyframes van contados desde el principio del clip)
  const nuevos = nodos.map((n) => L.correrClaves(L.clonar(n), iniL())) as Nodo[];
  const { l } = ed.get();
  // Con los textos ya medidos, para centrarlo bien.
  const q = enOrden({ v: 1, ancho: l.ancho, alto: l.alto, nodos: nuevos });
  const k = L.cajaDe(q, q.nodos.map((n) => n.id))!;
  const s = sitio ?? { x: 0.5, y: 0.5 };
  const dx = Math.round(s.x < 0.4 ? s.x * l.ancho - k.x : s.x * l.ancho - k.x - k.w / 2);
  const dy = Math.round(s.x < 0.4 ? s.y * l.alto - k.y : s.y * l.alto - k.y - k.h / 2);
  cambiarDoc((x) => L.insertar(x, q.nodos.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }))) as Lamina, { sel: q.nodos.map((n) => n.id) });
}
/** Pone un elemento guardado. Sus imágenes entran en el proyecto; las que ya no están en el disco se quitan. */
export async function ponerElemento(e: ElementoGuardado) {
  const cambio = new Map<string, string>();
  let faltan = 0;
  for (const [id, m] of Object.entries(e.medios)) {
    const [nuevo] = await traerImagenes([m.ruta]);
    if (nuevo) cambio.set(id, nuevo);
    else faltan++;
  }
  const conMedios = (n: Nodo): Nodo => {
    const lista = (ps?: Pintura[]) => ps?.filter((p) => p.tipo !== 'imagen' || cambio.has(p.medio!)).map((p) => (p.tipo === 'imagen' ? { ...p, medio: cambio.get(p.medio!) } : p));
    return L.poner(n, { rellenos: lista(n.rellenos), bordes: lista(n.bordes), ...(n.hijos ? { hijos: n.hijos.map(conMedios) } : {}) }) as Nodo;
  };
  ponerNodos(e.nodos.map(conMedios));
  if (faltan) avisar(faltan === 1 ? 'Una imagen de este elemento ya no está en el disco.' : `${faltan} imágenes de este elemento ya no están en el disco.`);
}

// ── Vista ─────────────────────────────────────────────────────────────
export const ZOOM = { min: 0.02, max: 64 };
const hueco = () => document.querySelector('.lm-lienzo')?.getBoundingClientRect() ?? { width: 800, height: 600 };
/** Zoom dejando quieto un punto de la pantalla (px dentro del lienzo del editor; sin él, el centro). */
export function zoomEn(z: number, px?: [number, number]) {
  const b = hueco();
  const [x, y] = px ?? [b.width / 2, b.height / 2];
  vista.set((v) => {
    const q = Math.min(ZOOM.max, Math.max(ZOOM.min, z));
    return { z: q, x: x - ((x - v.x) / v.z) * q, y: y - ((y - v.y) / v.z) * q };
  });
}
/** Encaja en la pantalla el lienzo (⇧1) o lo elegido (⇧2). */
export function encajar(que: 'todo' | 'seleccion' = 'todo') {
  const { l, sel } = ed.get();
  const k = (que === 'seleccion' && sel.length ? L.cajaDe(posada(l), sel) : null) ?? { x: 0, y: 0, w: l.ancho, h: l.alto };
  const b = hueco();
  const z = Math.min(ZOOM.max, Math.max(ZOOM.min, Math.min((b.width - 80) / Math.max(1, k.w), (b.height - 130) / Math.max(1, k.h), que === 'todo' ? 4 : 8)));
  vista.set({ z, x: b.width / 2 - (k.x + k.w / 2) * z, y: (b.height - 50) / 2 - (k.y + k.h / 2) * z });
  entera = que === 'todo' ? vista.get() : null;
}
let entera: { x: number; y: number; z: number } | null = null;
/** El hueco ha cambiado (se abre la línea de tiempo, se agranda la ventana): si se veía el lienzo entero, se sigue viendo entero. */
export const alCambiarHueco = () => void (entera && vista.get() === entera && encajar('todo'));
