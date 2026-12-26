// La pila de efectos (shared/pila.mjs) en el visor: el filtro SVG de cada pista, de cada texto y de cada
// capa de ajuste. Las cuentas están en shared/pila-svg.mjs; aquí solo se pone en el documento.
import { baldosaGrano, esAjuste, fusionPista, conOpacidad, cssFusion, hayFusion, hayPila, LADO_GRANO, opacidadEn, pilaEn, tapaLienzo } from '../shared/pila.mjs';
import { filtroPila, primitivasPila } from '../shared/pila-svg.mjs';
import { mascarasEn, mascarasPara, svgMascaras } from '../shared/mascaras.mjs';
import type { Clip, Medio, Proyecto } from './tipos';

let grano = '';
/** Dirección de la baldosa de grano (se pinta la primera vez que hace falta). */
function urlGrano() {
  if (grano) return grano;
  const cv = document.createElement('canvas');
  cv.width = cv.height = LADO_GRANO;
  const g = cv.getContext('2d')!;
  const im = g.createImageData(LADO_GRANO, LADO_GRANO);
  baldosaGrano()!.forEach((v, i) => im.data.set([v, v, v, 255], 4 * i));
  g.putImageData(im, 0, 0);
  const b = Uint8Array.from(atob(cv.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0));
  return (grano = URL.createObjectURL(new Blob([b], { type: 'image/png' })));
}

/**
 * Pone el filtro en `svg` cambiando solo lo que ha cambiado: rehacerlo entero volvería a cargar sus
 * imágenes (la viñeta, el grano) y parpadearía al reproducir.
 */
export function actualizarFiltro(svg: SVGSVGElement, texto: string) {
  if ((svg as any).__filtro === texto) return;
  (svg as any).__filtro = texto;
  const nuevo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  nuevo.innerHTML = texto;
  const igualar = (a: Element, b: Element): boolean => {
    if (a.tagName !== b.tagName || a.children.length !== b.children.length) return false;
    for (const x of b.attributes) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
    return [...b.children].every((h, i) => igualar(a.children[i], h));
  };
  if (!igualar(svg.firstElementChild ?? nuevo, nuevo.firstElementChild!) || !svg.firstElementChild) svg.replaceChildren(...nuevo.children);
}

export interface PilaVista {
  filtro: string; // el <filter>, o '' si no hay nada que poner
  imagenes: string[]; // las que usa (para esperar a que estén antes de fotografiar)
}
const cuadroDe = (p: Proyecto, t: number) => Math.floor(t * p.fps + 1e-4);
/** Segundo del clip, al fotograma: el mismo que usa la exportación. */
const localDe = (p: Proyecto, c: Clip, t: number) => Math.max(0, cuadroDe(p, t) / p.fps - c.start);

/**
 * El filtro de los efectos y las máscaras de `c` en el segundo `t` del montaje, en un lienzo de `ancho` px.
 * `Mtexto` = la matriz de la capa de un texto o un gráfico (px del lienzo): su máscara va con ella.
 */
export function pilaVista(id: string, p: Proyecto, c: Clip, t: number, ancho: number, W: number, H: number, opaco: boolean, Mtexto: number[] | null = null): PilaVista {
  const efectos = ancho ? pilaEn(c, localDe(p, c, t), opaco) : [];
  // La máscara, en el mismo instante que la imagen (que en marcha no espera al fotograma siguiente).
  const de = (efecto?: string) => (ancho && mascarasPara(c, efecto).length ? svgMascaras(mascarasEn(p, c, Math.max(0, t - c.start), efecto, Mtexto), W, H) : '');
  const propia = de();
  if (!efectos.length && (!propia || esAjuste(p.medios[c.medio]))) return { filtro: '', imagenes: [] };
  const mascaras = { ...(esAjuste(p.medios[c.medio]) ? { capa: propia } : { clip: propia }), fx: Object.fromEntries(efectos.map((e) => [e.id, de(e.id)])) };
  const r = primitivasPila(efectos, {
    mascaras, W, H, k: ancho / W, cuadro: cuadroDe(p, t), opaco, grano: efectos.some((e) => e.tipo === 'grano') ? urlGrano() : '' });
  if (!r.hay) return { filtro: '', imagenes: [] };
  return { filtro: filtroPila(id, r), imagenes: r.imagenes };
}

/** Un filtro suelto del documento, para lo que pinta el motor (sin React). */
export class FiltroPila {
  private svg: SVGSVGElement | null = null;
  constructor(private id: string) {}
  /** Lo deja al día y devuelve el valor de `filter` ('' = nada). */
  poner(p: Proyecto, c: Clip, t: number, ancho: number, W: number, H: number, opaco: boolean) {
    const { filtro } = hayPila(c) ? pilaVista(this.id, p, c, t, ancho, W, H, opaco) : { filtro: '' };
    if (!filtro) return '';
    if (!this.svg) {
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('width', '0');
      this.svg.setAttribute('height', '0');
      this.svg.style.position = 'absolute';
      document.body.appendChild(this.svg);
    }
    actualizarFiltro(this.svg, filtro);
    return `url(#${this.id})`;
  }
  quitar() {
    this.svg?.remove();
    this.svg = null;
  }
}

/** Opacidad con keyframes del clip de vídeo o de la capa de ajuste ('' = toda). */
export function opacidadVista(p: Proyecto, c: Clip, t: number) {
  if (!conOpacidad(c)) return '';
  const o = opacidadEn(c, localDe(p, c, t));
  return o < 0.9999 ? String(+o.toFixed(4)) : '';
}
/** mix-blend-mode de la pista en `t` ('' = normal). */
export function fusionVista(p: Proyecto, id: string, t: number) {
  if (!p.clips.some((c) => c.pista === id && hayFusion(c))) return '';
  const modo = fusionPista(p, id, t);
  return modo === 'normal' ? '' : cssFusion(modo);
}
export const opacoVista = (p: Proyecto, c: Clip, m: Medio | undefined) => tapaLienzo(p, c, m);
export { hayPila };
