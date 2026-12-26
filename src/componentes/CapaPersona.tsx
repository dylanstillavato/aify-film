// La persona por delante de los subtítulos: se dibuja encima del texto el vídeo que se ve,
// recortado con su silueta (Vision de macOS, en caché por medio y giro). No reconoce a nadie.
import { escenaDeTanda, pideSilueta } from '../../shared/capas.mjs';
import type { Tanda } from '../../shared/capas.mjs';
import { intensidadFlash } from './Efectos';
import { useEffect, useRef } from 'react';
import { fin, encuadreEn, colorNeutro, FORMATOS } from '../../shared/modelo.mjs';
import { movido } from '../movimientoVisor';
import { EFECTOS_SILUETA, estiloSilueta, mascaraSiluetaPorDefecto, siluetaClipEn, umbralBordeSilueta } from '../../shared/documental.mjs';
import { almacen, reloj } from '../estado';
import { fuenteVisible } from '../lutVivo';
import { conOpacidad, esAjuste, hayFusion, hayPila, pilaEn } from '../../shared/pila.mjs';
import { hayMascaraClip, mascarasAnimadas } from '../../shared/mascaras.mjs';
import { FiltroPila, fusionVista, opacidadVista, opacoVista } from '../pilaVisor';
import type { Clip, Proyecto } from '../tipos';
import { aplicar, encadenar, escalado, hayRecorte, IDENTIDAD, invertir, matrizGiro, matrizLibre, parametrosMedio, radioEnLienzo, rectVisible, traslacion } from '../../shared/transformar.mjs';

export type Silueta = { data: Uint8Array; w: number; h: number; fps: number; n: number };
const siluetas = new Map<string, Silueta | 'cargando' | 'no'>();
const avisos = new Set<() => void>();
const pendientes = new Set<Promise<unknown>>();
/** Espera a que lleguen las siluetas pedidas (la captura de la exportación, antes de fotografiar). */
/** Algo más que hay que esperar antes de fotografiar la capa (p. ej. las cifras de Didot). */
export function esperarTambien(pr: Promise<unknown>) {
  const q = pr.finally(() => pendientes.delete(q));
  pendientes.add(q);
}

/** Avisa cuando llega una silueta (los subtítulos de detrás de la cabeza se colocan con ella). */
export function alLlegarSilueta(f: () => void) {
  avisos.add(f);
  return () => void avisos.delete(f);
}

// Para las pruebas sin ventana: siluetas que aún no han llegado.
if (typeof window !== 'undefined') (window as any).__siluetasPendientes = () => pendientes.size;

export const haySiluetasPendientes = () => pendientes.size > 0;

export async function esperarSiluetas() {
  while (pendientes.size) await Promise.all([...pendientes]);
}

/** Silueta del medio con ese giro, o null si aún no está (la pide y avisa al llegar). */
export function silueta(p: Proyecto, c: Clip): Silueta | null {
  const m = p.medios[c.medio];
  if (!m || m.tipo !== 'video') return null;
  const rot = ((((c.rot ?? 0) % 360) + 360) % 360);
  const k = `${m.clave}-r${rot}`;
  const s = siluetas.get(k);
  if (s && s !== 'cargando' && s !== 'no') return s;
  if (!s) {
    siluetas.set(k, 'cargando');
    const pr = window.film2
      .silueta(m, rot)
      .then(async (r) => {
        if (!r) return siluetas.set(k, 'no');
        const data = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
        siluetas.set(k, { data, w: r.w, h: r.h, fps: r.fps, n: r.n });
        avisos.forEach((f) => f());
      })
      .catch(() => siluetas.set(k, 'no'))
      .finally(() => pendientes.delete(pr));
    pendientes.add(pr);
  }
  return null;
}

/** El clip de vídeo que se ve arriba del todo en t. */
export function clipArriba(p: Proyecto, t: number) {
  for (const pista of p.pistas) {
    if (pista.tipo !== 'video' || pista.oculta) continue;
    const c = p.clips.find((x) => x.pista === pista.id && t >= x.start && t < fin(x) && p.medios[x.medio]?.tipo === 'video');
    if (c) return c;
  }
  return null;
}

const lienzosMascara = [new WeakMap<Silueta, { cv: HTMLCanvasElement; img: ImageData; ultimo: number }>(), new WeakMap<Silueta, { cv: HTMLCanvasElement; img: ImageData; ultimo: number }>()];
function mascara(s: Silueta, i: number, hueco = 0) {
  let x = lienzosMascara[hueco].get(s);
  if (!x) {
    const cv = document.createElement('canvas');
    cv.width = s.w;
    cv.height = s.h;
    const img = cv.getContext('2d')!.createImageData(s.w, s.h);
    for (let j = 0; j < img.data.length; j += 4) img.data[j] = img.data[j + 1] = img.data[j + 2] = 255;
    x = { cv, img, ultimo: -1 };
    lienzosMascara[hueco].set(s, x);
  }
  if (x.ultimo !== i) {
    const off = i * s.w * s.h;
    const d = x.img.data;
    for (let j = 0, q = 3; j < s.w * s.h; j++, q += 4) d[q] = s.data[off + j];
    x.cv.getContext('2d')!.putImageData(x.img, 0, 0);
    x.ultimo = i;
  }
  return x.cv;
}

/**
 * Lleva `g` a las coordenadas del bruto sin girar centrado en 0 (mide dw × dh), con la misma
 * colocación que el visor (cubrir, giro, espejo, escala, posición, giro libre y estirado). La
 * perspectiva no se puede dibujar en un canvas 2D: aquí se ignora. Con recorte, recorta.
 */
function colocar(g: CanvasRenderingContext2D, W: number, H: number, c: Clip & { _mov?: { M: number[]; W: number }; _ref?: Clip }, vw: number, vh: number) {
  if (c._mov) {
    // Entrada, salida o zoom de la escena del clip (px del proyecto → px de este lienzo).
    const k = W / c._mov.W;
    const E = encadenar(escalado(k, k), c._mov.M, escalado(1 / k, 1 / k));
    g.transform(E[0], E[3], E[1], E[4], E[2], E[5]);
  }
  const m = { ancho: vw, alto: vh };
  const p = parametrosMedio(m, c, W, H);
  const r = ((((c.rot ?? 0) % 360) + 360) % 360);
  const lado = r === 90 || r === 270;
  const dw = lado ? p.bh : p.bw;
  const dh = lado ? p.bw : p.bh;
  const A = encadenar(matrizLibre({ ...p, hom: IDENTIDAD }), matrizGiro(c), escalado(1 / dw, 1 / dh), traslacion(dw / 2, dh / 2));
  g.transform(A[0], A[3], A[1], A[4], A[2], A[5]);
  // Esquinas redondeadas, como cssMedio: el radio va con la escala del primer fotograma del clip.
  const radio = radioEnLienzo(c, W, H);
  if (hayRecorte(c) || radio > 0) {
    const Gi = invertir(matrizGiro(c))!;
    const { u0, u1, v0, v1 } = rectVisible(c);
    const a = aplicar(Gi, u0, v0);
    const b = aplicar(Gi, u1, v1);
    const x0 = Math.min(a[0], b[0]);
    const y0 = Math.min(a[1], b[1]);
    g.beginPath();
    const [ancho, alto] = [Math.abs(b[0] - a[0]) * dw, Math.abs(b[1] - a[1]) * dh];
    if (radio > 0) {
      const e = c._ref ?? c;
      const sx = Math.abs((e.escala ?? 1) * (e.escalaX ?? 1)) || 1;
      const sy = Math.abs((e.escala ?? 1) * (e.escalaY ?? 1)) || 1;
      g.roundRect(-dw / 2 + x0 * dw, -dh / 2 + y0 * dh, ancho, alto, { x: Math.min(ancho / 2, radio / (lado ? sy : sx)), y: Math.min(alto / 2, radio / (lado ? sx : sy)) });
    } else g.rect(-dw / 2 + x0 * dw, -dh / 2 + y0 * dh, ancho, alto);
    g.clip();
  }
  return { dw, dh };
}

/** Entrada, salida o zoom de la escena del clip en `t` (null si está quieto). */
function movimientoDe(p: Proyecto, c: Clip, t: number) {
  const { w, h } = FORMATOS[p.formato];
  const m = movido(p, c, p.medios[c.medio], t - c.start, w, h);
  return m ? { ...m, W: w } : null;
}

/** Aplica en `g` la colocación del clip (cubrir, giro, espejo, escala, posición) y llama a `dibujar(dw, dh)`. */
export function conColocacion(g: CanvasRenderingContext2D, W: number, H: number, c: Clip, vw: number, vh: number, dibujar: (dw: number, dh: number) => void) {
  g.save();
  const { dw, dh } = colocar(g, W, H, c, vw, vh);
  dibujar(dw, dh);
  g.restore();
}

export function pintarPersona(g: CanvasRenderingContext2D, W: number, H: number, c: Clip, fuente: CanvasImageSource, vw: number, vh: number, s: Silueta, tFuente: number) {
  g.save();
  const { dw, dh } = colocar(g, W, H, c, vw, vh);
  // La máscara va a 15 fps: entre dos máscaras se mezclan (si no, el borde va a saltos y deja fantasma).
  const pos = Math.max(0, Math.min(s.n - 1, tFuente * s.fps));
  const i0 = Math.floor(pos);
  const i1 = Math.min(s.n - 1, i0 + 1);
  const f = pos - i0;
  g.imageSmoothingQuality = 'medium';
  g.globalAlpha = i1 === i0 ? 1 : 1 - f;
  g.drawImage(mascara(s, i0, 0), -dw / 2, -dh / 2, dw, dh);
  if (i1 !== i0 && f > 0.01) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = f;
    g.drawImage(mascara(s, i1, 1), -dw / 2, -dh / 2, dw, dh);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-in';
  g.drawImage(fuente, -dw / 2, -dh / 2, dw, dh);
  g.restore();
  g.globalCompositeOperation = 'source-over';
}

/**
 * El trato de la pista (B/N, matriz, cromático y viñeta), que el motor pone en la envoltura del
 * vídeo: la capa de la persona va por encima y tiene que salir igual (en la exportación la persona
 * sale del vídeo ya tratado).
 */
function tratoDe(capa: HTMLElement | undefined) {
  const env = capa?.querySelector('.capa-trato') as HTMLElement | null;
  const filtro = env?.style.filter || '';
  const vin = env?.querySelector(':scope > [data-vineta]') as HTMLElement | null;
  const paradas: [number, number][] | null = vin && vin.style.display !== 'none' && vin.dataset.paradas ? JSON.parse(vin.dataset.paradas) : null;
  return { filtro, paradas, clave: filtro + (vin?.dataset.paradas && paradas ? vin.dataset.paradas : '') };
}
const unirFiltros = (...fs: string[]) => fs.filter((f) => f && f !== 'none').join(' ') || 'none';
/** La viñeta encima de lo pintado (solo donde ya hay algo: source-atop). */
function pintarVineta(g: CanvasRenderingContext2D, W: number, H: number, paradas: [number, number][] | null) {
  if (!paradas?.length) return;
  g.save();
  g.filter = 'none';
  g.globalCompositeOperation = 'source-atop';
  const R = Math.hypot(W / 2, H / 2); // circle farthest-corner
  const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R);
  for (const [u, a] of paradas) gr.addColorStop(Math.min(1, Math.max(0, u)), `rgba(0,0,0,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.restore();
}

/** La persona ya pintada en `g`, solo donde la dejan ver las máscaras de su clip (como en la exportación). */
function conSuMascara(g: CanvasRenderingContext2D, p: Proyecto, c: Clip, t: number, W: number, H: number) {
  if (!hayMascaraClip(c)) return;
  const id = `${c.id}-m`;
  if (!filtrosPersona.has(id)) filtrosPersona.set(id, new FiltroPila(`persona-${id}`));
  const { w, h } = FORMATOS[p.formato];
  const f = filtrosPersona.get(id)!.poner(p, { ...c, pila: undefined }, t, W, w, h, false);
  if (!f) return;
  const m = trabajo(3, W, H);
  m.fillStyle = '#fff';
  m.filter = f;
  m.fillRect(0, 0, W, H);
  g.save();
  g.filter = 'none';
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(m.canvas, 0, 0);
  g.restore();
}

/** Lo que hay encima del vídeo de la persona: una foto (o un incluido) o una capa de ajuste. */
interface Encima {
  c: Clip & { _mov?: { M: number[]; W: number }; _ref?: Clip };
  op: number;
  modo: string; // globalCompositeOperation
  pila: FiltroPila | null;
  foto: { el: CanvasImageSource; m: Proyecto['medios'][string]; filtro: string; src: string } | null; // null = capa de ajuste
}
const deCanvas = (css: string) => (css === 'plus-lighter' ? 'lighter' : css || 'source-over');
const filtrosPersona = new Map<string, FiltroPila>();
/** El filtro de los efectos de un clip para pintarlo en estos lienzos (px propios: no vale el del visor). */
function filtroDe(c: Clip) {
  if (!hayPila(c)) return null;
  if (!filtrosPersona.has(c.id)) filtrosPersona.set(c.id, new FiltroPila(`persona-${c.id}`));
  return filtrosPersona.get(c.id)!;
}

/** Las fotos, los incluidos y las capas de ajuste que se ven en `t` en las pistas de encima del clip `c`, de abajo arriba. */
function loDeEncima(p: Proyecto, c: Clip, t: number, capas: Map<string, HTMLDivElement>): Encima[] {
  const out: Encima[] = [];
  for (const pista of p.pistas.slice(0, p.pistas.findIndex((q) => q.id === c.pista)).reverse()) {
    if (pista.tipo !== 'video' || pista.oculta) continue;
    const x = p.clips.find((q) => q.pista === pista.id && t >= q.start && t < fin(q));
    const m = x && p.medios[x.medio];
    if (!x || m?.tipo !== 'imagen') continue;
    const op = Number(opacidadVista(p, x, t) || 1);
    if (esAjuste(m)) {
      if (hayPila(x)) out.push({ c: x, op, modo: 'source-over', pila: filtroDe(x), foto: null });
      continue;
    }
    // La foto o, con un LUT en directo, su lienzo: lo que el motor tiene a la vista.
    const capa = capas.get(pista.id);
    const el = [...(capa?.querySelectorAll<HTMLCanvasElement | HTMLImageElement>('canvas.capa-medio, img.capa-medio') ?? [])].find((e) => e.style.opacity === '1' && (e instanceof HTMLCanvasElement ? e.width : e.complete && e.naturalWidth));
    if (!el) continue;
    const mov = movimientoDe(p, x, t);
    out.push({
      c: { ...encuadreEn(x, t - x.start), ...(mov ? { _mov: mov } : {}), ...(x.radio ? { _ref: encuadreEn(x, 0) } : {}) },
      op: op * (mov?.op ?? 1),
      modo: deCanvas(fusionVista(p, pista.id, t)),
      pila: filtroDe(x),
      foto: { el, m: m!, filtro: unirFiltros(el.style.filter, tratoDe(capa).filtro), src: el instanceof HTMLImageElement ? el.src : x.look || '' },
    });
  }
  return out;
}
/** Pone las fotos sobre lo ya pintado (solo donde lo hay): la persona recortada sale con ellas, como en la exportación. */
function ponerFotos(g: CanvasRenderingContext2D, W: number, H: number, lista: Encima[]) {
  for (const { c: x, op, foto } of lista) {
    if (!foto) continue;
    g.save();
    g.filter = foto.filtro;
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = op;
    conColocacion(g, W, H, x, foto.m.ancho, foto.m.alto, (dw, dh) => g.drawImage(foto.el, -dw / 2, -dh / 2, dw, dh));
    g.restore();
  }
}

const deTrabajo: CanvasRenderingContext2D[] = [];
/** Lienzo de trabajo `i`, limpio. */
function trabajo(i: number, W: number, H: number) {
  const g = (deTrabajo[i] ??= document.createElement('canvas').getContext('2d')!);
  if (g.canvas.width !== W || g.canvas.height !== H) {
    g.canvas.width = W;
    g.canvas.height = H;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = 'none';
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, W, H);
  return g;
}
/**
 * El montaje de los vídeos con sus efectos, modos de fusión y capas de ajuste (lo que la exportación tiene
 * debajo de los textos), para recortar de ahí a la persona. `base` pinta el clip de la persona sin su pila.
 */
function montajeEntero(p: Proyecto, c: Clip, t: number, W: number, H: number, base: (g: CanvasRenderingContext2D) => void, lista: Encima[]) {
  const { w, h } = FORMATOS[p.formato];
  const conPila = (i: number, x: Clip, pila: FiltroPila | null, origen: HTMLCanvasElement, opaco: boolean) => {
    const f = pila?.poner(p, x, t, W, w, h, opaco);
    if (!f) return origen;
    const g = trabajo(i, W, H);
    g.filter = f;
    g.drawImage(origen, 0, 0);
    g.filter = 'none';
    return g.canvas;
  };
  const C = trabajo(0, W, H);
  C.fillStyle = '#000';
  C.fillRect(0, 0, W, H);
  const solo = trabajo(1, W, H);
  base(solo);
  C.globalAlpha = Number(opacidadVista(p, c, t) || 1);
  C.drawImage(conPila(2, c, filtroDe(c), solo.canvas, opacoVista(p, c, p.medios[c.medio])), 0, 0);
  for (const x of lista) {
    let capa: HTMLCanvasElement;
    if (x.foto) {
      const g = trabajo(1, W, H);
      g.filter = x.foto.filtro;
      conColocacion(g, W, H, x.c, x.foto.m.ancho, x.foto.m.alto, (dw, dh) => g.drawImage(x.foto!.el, -dw / 2, -dh / 2, dw, dh));
      g.filter = 'none';
      capa = conPila(2, x.c, x.pila, g.canvas, opacoVista(p, x.c, x.foto.m));
    } else capa = conPila(2, x.c, x.pila, C.canvas, true);
    if (capa === C.canvas) continue;
    C.globalAlpha = x.op;
    C.globalCompositeOperation = x.modo as GlobalCompositeOperation;
    C.drawImage(capa, 0, 0);
    C.globalCompositeOperation = 'source-over';
  }
  return C.canvas;
}

/**
 * En el visor: la persona de la escena de una tanda (el vídeo de arriba de los que tiene debajo), por
 * delante de lo que va detrás de ella. `z` = nivel de la persona. `conFondo`: su plano entero, repintado con
 * su mismo fotograma, justo encima de su pista (las fotos y los ajustes de más arriba siguen por encima);
 * solo en la tanda de abajo.
 */
export function CapaPersona({ capas, tanda, z, conFondo }: { capas: React.MutableRefObject<Map<string, HTMLDivElement>>; tanda: Tanda; z: number; conFondo?: boolean }) {
  const suya = useRef(tanda);
  suya.current = tanda;
  const lienzo = useRef<HTMLCanvasElement>(null);
  const fondo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let vivo = true;
    let pintado = false;
    let ultimo = '';
    const paso = () => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      const cv = lienzo.current;
      if (!cv) return;
      const p = almacen.get().proyecto;
      const t = reloj.get().t;
      const mia = suya.current;
      // Solo hace falta recortar a la persona si en este momento hay un bloque con alguna parte
      // detrás de ella (las palabras sueltas y lo marcado «delante» no la necesitan).
      const hayTexto = p.clips.some((x) => t >= x.start && t < fin(x) && pideSilueta(p, mia, x));
      const c0 = hayTexto ? clipArriba(escenaDeTanda(p, mia), t) : null;
      // Con keyframes, el encuadre de este instante.
      const mov = c0 ? movimientoDe(p, c0, t) : null;
      const c = c0 ? { ...encuadreEn(c0, t - c0.start), ...(mov ? { _mov: mov } : {}), ...(c0.radio ? { _ref: encuadreEn(c0, 0) } : {}) } : null;
      const s = c ? silueta(p, c) : null;
      const v = c ? fuenteVisible(capas.current.get(c.pista)) : null;
      // Resolución de pantalla, como mucho 1,5x (es la capa que más cuesta pintar).
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const W = Math.round(cv.clientWidth * dpr);
      const H = Math.round(cv.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const g = cv.getContext('2d')!;
      const fc = fondo.current;
      if (fc && (fc.width !== W || fc.height !== H)) {
        fc.width = W;
        fc.height = H;
      }
      const gf = fc?.getContext('2d') ?? null;
      if (!c || !s || !v) {
        if (pintado) {
          g.clearRect(0, 0, W, H);
          gf?.clearRect(0, 0, W, H);
        }
        pintado = false;
        ultimo = '';
        return;
      }
      // La cámara (CamaraVisor) la mueve con la pista de su plano.
      cv.dataset.camara = c.pista;
      if (fc) fc.dataset.camara = c.pista;
      // Solo se repinta si hay fotograma nuevo o cambia el clip o su encuadre.
      const tr = tratoDe(capas.current.get(c.pista));
      const encima = loDeEncima(escenaDeTanda(p, mia), c, t, capas.current);
      if (fc) fc.style.zIndex = capas.current.get(c.pista)?.style.zIndex ?? '0';
      // Con efectos, modos de fusión, opacidad o capas de ajuste, la persona sale del montaje de los vídeos.
      const { fps } = p;
      const conPila = [c as Clip, ...encima.map((e) => e.c)].some((x) => hayPila(x) || hayFusion(x) || conOpacidad(x));
      const cuadro = Math.floor(t * fps + 1e-4);
      const suPila = conPila ? JSON.stringify([c as Clip, ...encima.map((e) => e.c)].map((x) => [pilaEn(x, Math.max(0, cuadro / fps - x.start)), x.pila?.some((e) => e.tipo === 'grano') || mascarasAnimadas(x) ? cuadro : 0, x.mascaras, opacidadVista(p, x, t)])) : '';
      const clave = `${suPila}${encima.map((e) => `${e.foto?.src}${e.foto?.filtro}${e.modo}${e.op}${JSON.stringify(e.c)}`).join()}${tr.clave}|${c.id}|${JSON.stringify(c.color ?? '')}|${v.t}|${W}x${H}|${c.x}|${c.y}|${c.escala}|${c.rot}|${c.espejoH}|${c.espejoV}|${c.giro}|${c.escalaX}|${c.escalaY}|${JSON.stringify(c.recorte ?? '')}|${c.radio ?? 0}${mov ? JSON.stringify(mov) : ''}`;
      if (clave === ultimo) return;
      ultimo = clave;
      // El fondo (el mismo clip entero) se pinta aquí con el mismo fotograma que la persona:
      // así los dos van a la vez y no se ve la persona doble cuando se mueve.
      // Con el mismo color manual que el vídeo de debajo.
      // Y con el trato de la pista encima (B/N, viñeta…), como la envoltura del motor.
      // Mientras el clip entra o sale (borroso o transparente) no se pinta otra vez el fondo encima.
      const filtro = unirFiltros(colorNeutro(c.color) ? '' : `url(#color-${c.id})`, tr.filtro, mov && mov.blur > 0.05 ? `blur(${((mov.blur * W) / mov.W).toFixed(2)}px)` : '');
      g.filter = filtro;
      if (gf) {
        gf.clearRect(0, 0, W, H);
        gf.filter = filtro;
        if (!hayPila(c) && !hayFusion(c) && !conOpacidad(c) && (!mov || (mov.op > 0.999 && mov.blur <= 0.05))) {
          conColocacion(gf, W, H, c, v.vw, v.vh, (dw, dh) => gf.drawImage(v.el, -dw / 2, -dh / 2, dw, dh));
          pintarVineta(gf, W, H, tr.paradas);
        }
      }
      cv.style.opacity = mov && mov.op < 0.999 ? String(mov.op) : '';
      g.clearRect(0, 0, W, H);
      pintarPersona(g, W, H, c, v.el, v.vw, v.vh, s, v.t);
      conSuMascara(g, p, c, t, W, H);
      if (conPila) {
        g.filter = 'none';
        g.globalCompositeOperation = 'source-in';
        const base = (q: CanvasRenderingContext2D) => {
          q.filter = filtro;
          conColocacion(q, W, H, c, v.vw, v.vh, (dw, dh) => q.drawImage(v.el, -dw / 2, -dh / 2, dw, dh));
          pintarVineta(q, W, H, tr.paradas);
        };
        g.drawImage(montajeEntero(escenaDeTanda(p, mia), c, t, W, H, base, encima), 0, 0);
        g.globalCompositeOperation = 'source-over';
      } else {
        pintarVineta(g, W, H, tr.paradas);
        ponerFotos(g, W, H, encima);
      }
      pintado = true;
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [capas]);
  return (
    <>
      {conFondo && <canvas ref={fondo} data-camara="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />}
      <canvas ref={lienzo} data-camara="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: z, pointerEvents: 'none' }} />
    </>
  );
}

const auxiliares: CanvasRenderingContext2D[] = [];
/** Lienzo de trabajo `i` de W × H (se reutiliza). */
function lienzoAux(i: number, W: number, H: number) {
  let g = auxiliares[i];
  if (!g) {
    const cv = document.createElement('canvas');
    g = auxiliares[i] = cv.getContext('2d', { willReadFrequently: true })!;
  }
  if (g.canvas.width !== W || g.canvas.height !== H) {
    g.canvas.width = W;
    g.canvas.height = H;
  }
  return g;
}

/**
 * Forma de la silueta a partir de la persona recortada (su alfa): el borde crece o encoge
 * (desenfoque + umbral, la misma receta que la exportación), se suaviza y se desplaza. Las
 * medidas van en px de un lienzo de 1920 de ancho.
 */
function formaSilueta(persona: HTMLCanvasElement, W: number, H: number, est: ReturnType<typeof estiloSilueta>) {
  const k = W / 1920;
  let cur: HTMLCanvasElement = persona;
  if (est.borde) {
    const u = umbralBordeSilueta(est.borde);
    const A = lienzoAux(1, W, H);
    A.clearRect(0, 0, W, H);
    A.filter = `blur(${u.sigma * k}px)`;
    A.drawImage(cur, 0, 0);
    A.filter = 'none';
    const im = A.getImageData(0, 0, W, H);
    const d = im.data;
    for (let q = 0; q < d.length; q += 4) {
      d[q] = d[q + 1] = d[q + 2] = 255;
      d[q + 3] = Math.max(0, Math.min(255, (d[q + 3] - u.umbral) * u.ganancia + 127.5));
    }
    A.putImageData(im, 0, 0);
    cur = A.canvas;
  }
  const B = lienzoAux(2, W, H);
  B.clearRect(0, 0, W, H);
  B.filter = est.suave ? `blur(${est.suave * k}px)` : 'none';
  B.drawImage(cur, Math.round(est.dx * k), Math.round(est.dy * k));
  B.filter = 'none';
  return B.canvas;
}

/** Flash en la persona y siluetas de una tanda: la silueta de quien sale en su escena, en blanco, con la intensidad del fogonazo. */
export function FlashPersona({ capas, tanda, z }: { capas: React.MutableRefObject<Map<string, HTMLDivElement>>; tanda: Tanda; z: number }) {
  const suya = useRef(tanda);
  suya.current = tanda;
  const lienzo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let vivo = true;
    let pintado = false;
    const paso = () => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      const cv = lienzo.current;
      if (!cv) return;
      const p = almacen.get().proyecto;
      const t = reloj.get().t;
      const mia = suya.current;
      const suyos = p.clips.filter((x) => x.grafico && mia.pistas.includes(x.pista));
      let a = 0;
      for (const x of suyos) if (x.grafico!.tipo === 'flashpersona') a = Math.max(a, intensidadFlash(t - x.start, x.dur));
      // Silueta en negro / parpadeo (vlog documental): fondo a negro por su factor y silueta en blanco 242.
      const enSil = siluetaClipEn(suyos.filter((x) => EFECTOS_SILUETA.includes(x.grafico!.tipo)), t, p.fps);
      const sil = enSil?.r ?? null;
      const conSil = !!sil && (sil.silueta || sil.fondo < 1);
      const c0 = a > 0.01 || conSil ? clipArriba(escenaDeTanda(p, mia), t) : null;
      const mov = c0 ? movimientoDe(p, c0, t) : null;
      const c = c0 ? { ...encuadreEn(c0, t - c0.start), ...(mov ? { _mov: mov } : {}), ...(c0.radio ? { _ref: encuadreEn(c0, 0) } : {}) } : null;
      const s = c ? silueta(p, c) : null;
      const v = c ? fuenteVisible(capas.current.get(c.pista)) : null;
      const g = cv.getContext('2d')!;
      if (!c || !s || !v) {
        if (pintado) g.clearRect(0, 0, cv.width, cv.height);
        pintado = false;
        return;
      }
      cv.dataset.camara = c.pista;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const W = Math.round(cv.clientWidth * dpr);
      const H = Math.round(cv.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      g.clearRect(0, 0, W, H);
      // Silueta (Inspector › Silueta): color, opacidad, borde, suavizado, desplazamiento y la
      // persona por delante; el fondo, de su color. Sin tocar nada, blanco 242 sobre negro.
      const est = conSil ? estiloSilueta(enSil!.c.grafico) : null;
      if (est && !mascaraSiluetaPorDefecto(est)) {
        const P = lienzoAux(0, W, H);
        P.clearRect(0, 0, W, H);
        pintarPersona(P, W, H, c, v.el, v.vw, v.vh, s, v.t);
        conSuMascara(P, p, c, t, W, H);
        if (sil!.silueta) {
          g.drawImage(formaSilueta(P.canvas, W, H, est), 0, 0);
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = `rgba(${est.color.join(',')},${est.opacidad})`;
          g.fillRect(0, 0, W, H);
          g.globalCompositeOperation = 'source-over';
          if (est.detras) g.drawImage(P.canvas, 0, 0);
        }
      } else {
        pintarPersona(g, W, H, c, v.el, v.vw, v.vh, s, v.t);
        conSuMascara(g, p, c, t, W, H);
        // source-in: el color con el alfa de la persona × la opacidad (con menos de 100 %, se ve
        // el fondo oscurecido de debajo, como en la exportación).
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = est ? `rgba(${est.color.join(',')},${est.opacidad})` : 'rgb(255,255,255)';
        g.fillRect(0, 0, W, H);
      }
      if (conSil) {
        // Sin la silueta (parpadeo apagado / rebote), solo el fondo oscurecido.
        if (!sil!.silueta) g.clearRect(0, 0, W, H);
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = `rgba(${est!.fondoColor.join(',')},${(1 - sil!.fondo).toFixed(4)})`;
        g.fillRect(0, 0, W, H);
      }
      g.globalCompositeOperation = 'source-over';
      cv.style.opacity = String(conSil ? 1 : Math.min(1, a));
      pintado = true;
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [capas]);
  return <canvas ref={lienzo} data-camara="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: z, pointerEvents: 'none' }} />;
}
