// Montar como en Premiere, desde la interfaz: arrastrar el corte, recortar con ripple, deslizar un
// clip entre sus vecinos, el tramo del monitor de origen y las teclas. Las cuentas están en
// shared/montaje.mjs. Cada gesto es un solo paso de deshacer.
import { aFotograma, enlazados, fin, fuenteEn, nuevaPista, timecode } from '../shared/modelo.mjs';
import { marcarRango } from '../shared/exportacion.mjs';
import { alternarMarcador, corteDe, deslizarEntre, marcadorDesde, marcar, moverCorte, ponerTramo, recortarHastaCabezal, recortarRipple, tramoDe } from '../shared/montaje.mjs';
import { colocar, pedirProxiesDeColor, seleccionar } from './acciones';
import { almacen, avisar, cambiar, cambiarSinPaso, crearAlmacen, irA, marcarPaso, quitarPaso, reloj, reproducir, vistaMedio } from './estado';
import { lanzadera } from './marcha';
import type { Clip, Medio, Pista, Proyecto } from './tipos';

const proy = () => almacen.get().proyecto;
const clipDe = (p: Proyecto, id?: string | null) => p.clips.find((c) => c.id === id) ?? null;

// ── Arrastres en la línea de tiempo ──────────────────────────────────

/** Un lado del corte: el fotograma del bruto que se ve ahí. */
export interface LadoCorte {
  clip: Clip;
  fuente: number;
  tc: string;
}
/** Lo que se enseña mientras se arrastra: los dos fotogramas del corte y cuánto se ha movido. */
export interface VistaCorte {
  x: number;
  y: number;
  titulo: string;
  sale: LadoCorte | null;
  entra: LadoCorte | null;
  delta: string;
  tope: boolean;
}
export const vistaCorte = crearAlmacen<VistaCorte | null>(null);

interface Hecho {
  proyecto: Proyecto;
  d: number;
  tope: boolean;
}
type Vecinos = (p: Proyecto) => [string | null | undefined, string | null | undefined];

/** Fotograma que se ve a `local` segundos del principio del clip. */
const fotograma = (p: Proyecto, c: Clip | null, local: number): LadoCorte | null => {
  if (!c) return null;
  const fuente = fuenteEn(c, local) as number;
  return { clip: c, fuente, tc: timecode(fuente, p.fps) };
};
const ultimo = (p: Proyecto, c: Clip | null) => fotograma(p, c, c ? c.dur - 1 / p.fps : 0);
const primero = (p: Proyecto, c: Clip | null) => fotograma(p, c, 0);

/** Sitios a los que se pega lo que se arrastra: cabezal, marcadores y bordes de los demás clips. */
function imanes(p: Proyecto, fuera: Set<string>) {
  const pts = [0, aFotograma(reloj.get().t, p.fps), ...(p.marcadores ?? []).map((k) => k.t)];
  for (const c of p.clips) if (!fuera.has(c.id)) pts.push(c.start, fin(c));
  return pts;
}
function conIman(dx: number, bordes: number[], pts: number[], zoom: number) {
  if (!almacen.get().iman) return dx;
  let mejor = 8 / zoom;
  let r = dx;
  for (const b of bordes)
    for (const q of pts) {
      const d = Math.abs(q - b - dx);
      if (d < mejor) [mejor, r] = [d, q - b];
    }
  return r;
}

/**
 * Un arrastre sobre el proyecto de cuando empezó. `hacer(d)` da el proyecto con el borde movido `d`
 * segundos; `vecinos`, los dos clips cuyo corte se enseña. Si no se ha movido, es un clic (`clic`).
 */
function gesto(e: React.PointerEvent, zoom: number, titulo: string, bordes: number[], fuera: Set<string>, hacer: (p: Proyecto, d: number) => Hecho, vecinos: Vecinos, clic: () => void) {
  e.stopPropagation();
  e.preventDefault();
  const base = proy();
  const pts = imanes(base, fuera);
  const x0 = e.clientX;
  let movido = false;
  let paso = false;
  const cursor = document.body.style.cursor;
  const mover = (ev: PointerEvent) => {
    if (!movido && Math.abs(ev.clientX - x0) < 3) return;
    if (!movido) {
      movido = true;
      reproducir(false);
      document.body.style.cursor = 'col-resize';
    }
    const r = hacer(base, conIman((ev.clientX - x0) / zoom, bordes, pts, zoom));
    if (r.d && !paso) {
      marcarPaso();
      paso = true;
    }
    if (paso) cambiarSinPaso(() => r.proyecto);
    const [a, b] = vecinos(base);
    const f = Math.round(r.d * base.fps);
    vistaCorte.set({ x: ev.clientX, y: ev.clientY, titulo, sale: ultimo(base, clipDe(r.proyecto, a)), entra: primero(base, clipDe(r.proyecto, b)), delta: `${f > 0 ? '+' : ''}${f} f · ${f > 0 ? '+' : ''}${r.d.toFixed(2).replace('.', ',')} s`, tope: r.tope });
  };
  const soltar = () => {
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    window.removeEventListener('pointercancel', soltar);
    document.body.style.cursor = cursor;
    vistaCorte.set(null);
    if (paso && proy() === base) quitarPaso(); // ha acabado donde empezó
    if (!movido) clic();
  };
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', soltar);
  window.addEventListener('pointercancel', soltar);
}

/** Un clic sin arrastrar: elige el clip (⇧ o ⌘ suma), como en cualquier otro sitio de él. */
const elegir = (id: string, suma: boolean) => void ((suma || !almacen.get().seleccion.includes(id)) && seleccionar(id, suma));
const sumar = (e: React.PointerEvent) => e.shiftKey || e.metaKey;
/** Con ⌥, solo ese clip: su sonido o vídeo enlazado se queda como está. */
const opDe = (e: React.PointerEvent) => ({ conEnlazados: !e.altKey });
const conSuyos = (p: Proyecto, ids: string[]) => enlazados(p.clips, new Set(ids)) as Set<string>;

/** Arrastrar un borde con ⌘: lo recorta y cierra (o abre) el hueco, con todo lo de detrás. */
export function empezarRipple(e: React.PointerEvent, id: string, lado: 'izq' | 'der', zoom: number) {
  const p = proy();
  const c = clipDe(p, id)!;
  const otro = corteDe(p, id, lado) as { a: Clip; b: Clip } | null;
  const op = opDe(e);
  const suma = sumar(e);
  gesto(
    e,
    zoom,
    'Recorte con ripple',
    [lado === 'izq' ? c.start : fin(c)],
    conSuyos(p, [id]),
    (q, d) => recortarRipple(q, id, lado, d, op) as Hecho,
    () => (lado === 'izq' ? [otro?.a.id, id] : [id, otro?.b.id]),
    () => elegir(id, suma),
  );
}

/** Arrastrar justo sobre un corte: lo mueve. Con ⌘, ripple del lado en que se ha pulsado. */
export function pulsarCorte(e: React.PointerEvent, a: string, b: string, zoom: number) {
  if (e.button !== 0 || e.ctrlKey) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const izquierda = e.clientX < r.left + r.width / 2;
  if (e.metaKey) return empezarRipple(e, izquierda ? a : b, izquierda ? 'der' : 'izq', zoom);
  const p = proy();
  const op = opDe(e);
  const suma = sumar(e);
  gesto(
    e,
    zoom,
    'Mover el corte',
    [clipDe(p, b)!.start],
    conSuyos(p, [a, b]),
    (q, d) => moverCorte(q, a, b, d, op) as Hecho,
    () => [a, b],
    () => elegir(izquierda ? a : b, suma),
  );
}

/** ⌥⌘ + arrastrar un clip: se desliza entre sus vecinos sin cambiar lo que se ve en él. */
export function empezarSlide(e: React.PointerEvent, id: string, zoom: number) {
  const p = proy();
  const c = clipDe(p, id)!;
  const antes = corteDe(p, id, 'izq') as { a: Clip } | null;
  const despues = corteDe(p, id, 'der') as { b: Clip } | null;
  gesto(
    e,
    zoom,
    'Deslizar entre sus vecinos',
    [c.start, fin(c)],
    conSuyos(p, [id]),
    (q, d) => deslizarEntre(q, id, d) as Hecho,
    () => [antes?.a.id, despues?.b.id],
    () => elegir(id, true),
  );
}

/** Lo de ⌘ sobre un clip de vídeo o audio: borde = ripple; con ⌥ por dentro = deslizar. false = no es suyo. */
export function pulsarConCmd(e: React.PointerEvent, c: Clip, pista: Pista, lado: 'mover' | 'izq' | 'der', zoom: number): boolean {
  if (!e.metaKey || e.shiftKey || pista.tipo === 'texto' || almacen.get().herramienta !== 'seleccion') return false;
  if (lado !== 'mover') empezarRipple(e, c.id, lado, zoom);
  else if (e.altKey) empezarSlide(e, c.id, zoom);
  else return false;
  return true;
}

// ── Monitor de origen ────────────────────────────────────────────────

export type Marcas = { entra?: number; sale?: number };
/** Entrada y salida marcadas en cada bruto. Duran mientras la app está abierta: no van en el proyecto. */
export const marcasOrigen = crearAlmacen<Record<string, Marcas>>({});
export const quitarMarcas = (id: string) => marcasOrigen.set(({ [id]: _q, ...resto }) => resto);
export function ponerMarca(id: string, lado: 'entra' | 'sale', t: number) {
  const m = proy().medios[id];
  if (m && m.tipo !== 'imagen') marcasOrigen.set((s) => ({ ...s, [id]: marcar(m, s[id], lado, t) as Marcas }));
}

/** De quién son las teclas con el monitor abierto: suyas, o de la línea de tiempo si se ha pulsado en ella. */
export const foco = crearAlmacen<'origen' | 'linea'>('linea');
vistaMedio.suscribir(() => foco.set(vistaMedio.get() ? 'origen' : 'linea'));
window.addEventListener('pointerdown', (e) => vistaMedio.get() && (e.target as HTMLElement).closest?.('.linea') && foco.get() !== 'linea' && foco.set('linea'), true);

/** Lo que el monitor abierto sabe hacer (lo pone VistaMedio). */
export interface Monitor {
  t: () => number;
  ir: (t: number) => void;
  alternar: () => void;
  parar: () => void;
  lanzar: (dir: 1 | -1) => void;
}
export const monitor: { actual: Monitor | null } = { actual: null };

/** Pistas elegidas para el tramo: `undefined` = la que toca; null = sin vídeo o sin sonido. `solo` = la de los medios que son solo audio. */
export interface Destino {
  video?: string | null;
  audio?: string | null;
  solo?: string | null;
}
export const destino = crearAlmacen<Destino>({});

/**
 * Dónde va el tramo. Si no se ha elegido: el vídeo, a la pista principal, con su sonido en la de voz; en
 * una pista de encima (b-roll), sin sonido, para no pisar la voz; un audio, a la de música.
 */
export function pistasDestino(p: Proyecto, m: Medio, d = destino.get()): { video: string | null; audio: string | null } {
  const videos = p.pistas.filter((t) => t.tipo === 'video');
  const audios = p.pistas.filter((t) => t.tipo === 'audio');
  const principal = videos[videos.length - 1]?.id ?? null;
  const vale = (lista: Pista[], id?: string | null) => id === null || lista.some((t) => t.id === id);
  const video = m.tipo === 'audio' ? null : d.video !== undefined && vale(videos, d.video) ? d.video : principal;
  const conSonido = m.tipo === 'audio' || (m.tipo === 'video' && m.audio);
  if (!conSonido) return { video, audio: null };
  const elegida = m.tipo === 'audio' ? d.solo : d.audio;
  if (elegida !== undefined && vale(audios, elegida)) return { video, audio: elegida };
  if (m.tipo === 'audio') return { video, audio: (audios.find((t) => t.papel === 'musica') ?? audios[0])?.id ?? null };
  const voz = (audios.find((t) => t.papel === 'voz') ?? audios[0])?.id ?? null;
  return { video, audio: video === principal || video === null ? voz : null };
}

export function tramoAbierto(id = vistaMedio.get()) {
  const m = id ? proy().medios[id] : null;
  return id && m ? { id, m, ...(tramoDe(m, marcasOrigen.get()[id]) as { entra: number; sale: number }) } : null;
}

function poner(modo: 'insertar' | 'sobrescribir', t: number, a?: { video: string | null; audio: string | null }, tr = tramoAbierto(), base = proy()) {
  if (!tr) return;
  const d = a ?? pistasDestino(base, tr.m);
  const r = ponerTramo(base, { medio: tr.id, entra: tr.entra, sale: tr.sale, t, modo, pista: d.video, pistaAudio: d.audio });
  if (r.error || !r.proyecto) return avisar(r.error ?? 'No se ha podido poner.');
  cambiar(() => r.proyecto as Proyecto);
  pedirProxiesDeColor(proy());
  return r;
}

/** Insertar (,) o sobrescribir (.) el tramo en el cabezal, que se queda al final de lo puesto. */
export function ponerDesdeMonitor(modo: 'insertar' | 'sobrescribir') {
  const r = poner(modo, reloj.get().t);
  if (r?.fin !== undefined) irA(r.fin);
}

// Arrastrar el tramo desde el monitor: como arrastrar un medio, pero solo lo marcado.
let arrastrado: ReturnType<typeof tramoAbierto> = null;
export function empezarArrastreTramo(e: React.DragEvent) {
  arrastrado = tramoAbierto();
  if (!arrastrado) return;
  e.dataTransfer.setData('x-medio', arrastrado.id);
  e.dataTransfer.effectAllowed = 'copy';
  (window as any).__arrastrandoMedio = arrastrado.id;
}
export function acabarArrastreTramo() {
  arrastrado = null;
  (window as any).__arrastrandoMedio = undefined;
}
/** Lo que dura el tramo que se arrastra (null si lo que se arrastra es otra cosa). */
export const durArrastrada = () => (arrastrado && arrastrado.m.tipo !== 'imagen' ? arrastrado.sale - arrastrado.entra : null);

/**
 * Soltar el tramo en la línea de tiempo: nunca pisa (si ahí hay algo, va a una pista libre o nueva, como
 * al soltar un medio). Con ⌘ se inserta y lo de detrás se corre. false = no se arrastraba un tramo.
 */
export function soltarTramo(e: React.DragEvent, pista: Pista | null, t: number): boolean {
  const tr = arrastrado;
  if (!tr) return false;
  acabarArrastreTramo();
  const p = proy();
  const esAudio = tr.m.tipo === 'audio';
  if (!pista) {
    // En la fila de abajo: una pista nueva de su tipo.
    const n = nuevaPista(p, esAudio ? 'audio' : 'video');
    poner('sobrescribir', t, esAudio ? { video: null, audio: n.id } : { video: n.id, audio: null }, tr, n.p as Proyecto);
  } else if (e.metaKey) {
    const suya = pista.tipo === (esAudio ? 'audio' : 'video') ? pista.id : undefined;
    poner('insertar', t, pistasDestino(p, tr.m, esAudio ? { solo: suya } : { video: suya }), tr);
  } else colocar(tr.id, pista.id, t, tr.entra, tr.m.tipo === 'imagen' ? undefined : Math.max(1, Math.floor((tr.sale - tr.entra) * p.fps + 1e-3)) / p.fps, true);
  return true;
}

// ── Teclas ───────────────────────────────────────────────────────────

/** Q y W: quita con ripple del corte de antes al cabezal, o del cabezal al corte de después. */
export function recortarAlCabezal(lado: 'izq' | 'der') {
  const { seleccion } = almacen.get();
  const r = recortarHastaCabezal(proy(), lado, reloj.get().t, seleccion) as Hecho & { t: number };
  if (!r.d) return avisar(r.tope ? 'No se puede recortar: algo de detrás se quedaría sin sitio.' : 'Pon el cabezal dentro de un clip para recortarlo.');
  reproducir(false);
  cambiar(() => r.proyecto);
  irA(r.t);
  if (r.tope) avisar('Recortado hasta donde se puede: algo de encima o de detrás se quedaría sin sitio. ⌘Z para deshacer.');
}

export function marcadorEnCabezal() {
  cambiar((p) => alternarMarcador(p, reloj.get().t) as Proyecto);
}
export function irAMarcador(dir: 1 | -1) {
  const k = marcadorDesde(proy(), reloj.get().t, dir);
  if (k) irA(k.t);
}

/** Teclas del monitor de origen mientras es suyo el teclado. */
function teclaMonitor(e: KeyboardEvent, k: string, mon: Monitor): boolean {
  const id = vistaMedio.get()!;
  const m = proy().medios[id];
  const f = m?.fps > 0 ? m.fps : 30;
  if (k === ' ') e.repeat || mon.alternar();
  else if (k === 'j' || k === 'l') e.repeat || mon.lanzar(k === 'l' ? 1 : -1);
  else if (k === 'k') mon.parar();
  else if (k === 'i' || k === 'o') ponerMarca(id, k === 'i' ? 'entra' : 'sale', mon.t());
  else if (k === 'arrowleft' || k === 'arrowright') mon.ir(mon.t() + ((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? f : 1)) / f);
  else if (k === 'home') mon.ir(0);
  else return false;
  return true;
}

/** Teclas de montaje (sin ⌘, ⌥ ni ⌃); false = no es suya y sigue como siempre. */
export function teclaMontaje(e: KeyboardEvent): boolean {
  // ⌥X: fuera el tramo marcado (como Premiere).
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyX') {
    cambiar((p) => (p.rango ? (marcarRango(marcarRango(p, 'a', null), 'b', null) as Proyecto) : p));
    return true;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  const mon = vistaMedio.get() ? monitor.actual : null;
  if (mon && (k === ',' || k === '.')) {
    if (!e.repeat) ponerDesdeMonitor(k === ',' ? 'insertar' : 'sobrescribir');
    return true;
  }
  if (mon && foco.get() === 'origen' && teclaMonitor(e, k, mon)) return true;
  // I y O: entrada y salida del tramo que se exporta. ⇧I y ⇧O: ir a ellas.
  if (k === 'i' || k === 'o') {
    const lado = k === 'i' ? 'a' : 'b';
    const p = almacen.get().proyecto;
    if (e.shiftKey) {
      const t = p.rango?.[lado];
      if (t !== undefined) irA(t);
    } else if (!e.repeat) {
      const t = aFotograma(reloj.get().t, p.fps);
      cambiar((x) => marcarRango(x, lado, t) as Proyecto);
    }
    return true;
  }
  if (k === 'm') {
    if (e.shiftKey) irAMarcador(1);
    else if (!e.repeat) marcadorEnCabezal();
    return true;
  }
  if (k === 'j' || k === 'l') e.repeat || lanzadera(k === 'l' ? 1 : -1);
  else if (k === 'k') reproducir(false);
  else if ((k === 'q' || k === 'w') && !e.shiftKey) e.repeat || recortarAlCabezal(k === 'q' ? 'izq' : 'der');
  else return false;
  return true;
}
