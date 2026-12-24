// El «Fondo del clip» (shared/fondo.mjs) en el visor: un color o un degradado de CSS, o el propio plano
// desenfocado en un lienzo pequeño. Va detrás del reproductor de su clip, dentro de su grupo (en un
// encadenado, cada lado lleva el suyo). Las cuentas son las de la exportación (electron/fondo.mjs).
import { cfgFondo, lienzoFondo, trozoFondo } from '../shared/fondo.mjs';
import { cssDegradado } from '../shared/incluidos.mjs';
import { colorNeutro } from '../shared/modelo.mjs';
import { encadenar, escalado, matrizGiro, traslacion } from '../shared/transformar.mjs';
import type { Clip, Medio } from './tipos';

/** Grupo de un reproductor: su marco y, detrás, el fondo de su clip. */
export function crearGrupo(capa: HTMLElement) {
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  capa.appendChild(d);
  return d;
}

export class FondoVisor {
  private caja: HTMLDivElement | null = null;
  private lienzo: HTMLCanvasElement | null = null;
  private puesto = false;
  constructor(private grupo: HTMLElement) {}

  /**
   * El fondo de `c`, o nada. `fuente` = lo que se ve del clip (vídeo, lienzo del LUT o foto); `op`, la
   * opacidad de su entrada o su salida; `mezcla`, la del encadenado (de todo el grupo); `brillo`, la de
   * sus fundidos con negro; `z`, el nivel del reproductor.
   */
  pintar(c: Clip, m: Medio | undefined, fuente: CanvasImageSource, W: number, H: number, { op = 1, mezcla = 1, brillo = 1, z = '' } = {}) {
    const f = cfgFondo(c);
    if (!f || !m?.ancho) return this.quitar();
    if (!this.caja) {
      this.caja = document.createElement('div');
      this.caja.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
      this.lienzo = document.createElement('canvas');
      this.lienzo.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      this.caja.appendChild(this.lienzo);
      this.grupo.insertBefore(this.caja, this.grupo.firstChild);
    }
    this.puesto = true;
    const poner = (el: HTMLElement, k: 'display' | 'opacity' | 'zIndex' | 'filter' | 'background', v: string) => el.style[k] !== v && (el.style[k] = v);
    poner(this.grupo, 'zIndex', z || '0');
    poner(this.grupo, 'opacity', mezcla < 0.9999 ? String(+mezcla.toFixed(4)) : '');
    poner(this.caja, 'display', 'block');
    poner(this.caja, 'opacity', op < 0.9999 ? String(+op.toFixed(4)) : '');
    poner(this.caja, 'filter', brillo < 1 ? `brightness(${Math.max(0, brillo).toFixed(4)})` : '');
    const propio = f.tipo === 'desenfoque';
    poner(this.lienzo!, 'display', propio ? 'block' : 'none');
    if (!propio) {
      const css = f.tipo === 'color' ? f.color : cssDegradado(f);
      if (this.caja.dataset.fondo !== css) {
        this.caja.dataset.fondo = css;
        this.caja.style.background = css;
      }
      return;
    }
    if (this.caja.dataset.fondo) {
      delete this.caja.dataset.fondo;
      this.caja.style.background = '';
    }
    desenfocar(this.lienzo!, fuente, c, m, W, H, f);
  }

  quitar() {
    if (!this.puesto) return;
    this.puesto = false;
    this.caja!.style.display = 'none';
    this.grupo.style.zIndex = '';
    this.grupo.style.opacity = '';
  }
}

const aux = [0, 1].map(() => (typeof document === 'undefined' ? null : document.createElement('canvas')));
const tam = (cv: HTMLCanvasElement, w: number, h: number) => {
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  return cv.getContext('2d')!;
};

function desenfocar(destino: HTMLCanvasElement, fuente: CanvasImageSource, c: Clip, m: Medio, W: number, H: number, f: NonNullable<ReturnType<typeof cfgFondo>>) {
  const { w, h, sigma } = lienzoFondo(W, H, f.desenfoque);
  const z = trozoFondo(m, c, W, H, f.zoom);
  // 1. El trozo del plano que llena el lienzo, en pequeño.
  const A = tam(aux[0]!, w, h);
  A.imageSmoothingQuality = 'high';
  A.setTransform(1, 0, 0, 1, 0, 0);
  A.clearRect(0, 0, w, h);
  const M = encadenar(escalado(w / (z.u1 - z.u0), h / (z.v1 - z.v0)), traslacion(-z.u0, -z.v0), matrizGiro(c));
  A.setTransform(M[0], M[3], M[1], M[4], M[2], M[5]);
  try {
    A.drawImage(fuente, 0, 0, 1, 1);
  } catch {
    return; // el vídeo aún no tiene fotograma
  }
  // 2. Con los bordes repetidos hacia fuera, como hace gblur: si no, se oscurecen.
  const b = Math.ceil(sigma * 3) + 1;
  const B = tam(aux[1]!, w + 2 * b, h + 2 * b);
  const a = A.canvas;
  B.clearRect(0, 0, w + 2 * b, h + 2 * b);
  B.imageSmoothingEnabled = false;
  for (const [sx, sw, dx, dw] of [[0, 1, 0, b], [w - 1, 1, b + w, b], [0, w, b, w]])
    for (const [sy, sh, dy, dh] of [[0, 1, 0, b], [h - 1, 1, b + h, b], [0, h, b, h]]) B.drawImage(a, sx, sy, sw, sh, dx, dy, dw, dh);
  // 3. Color a mano del clip, desenfoque y oscurecer, en el orden de la exportación.
  const D = tam(destino, w, h);
  D.clearRect(0, 0, w, h);
  D.filter = [colorNeutro(c.color) ? '' : `url(#color-${c.id})`, sigma > 0.05 ? `blur(${sigma.toFixed(2)}px)` : '', f.oscurece > 0.001 ? `brightness(${(1 - f.oscurece).toFixed(3)})` : ''].filter(Boolean).join(' ') || 'none';
  D.drawImage(B.canvas, -b, -b);
  D.filter = 'none';
}
