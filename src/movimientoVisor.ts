// Entrada, salida, «se queda atrás» y «Seguir el zoom de la escena» de un vídeo o una imagen en el
// visor (shared/movimiento.mjs). Cada reproductor va dentro de su propio marco: la matriz se suma a
// la del medio (nítido a su tamaño) y la opacidad y el desenfoque van en el marco, sobre lo ya
// colocado y recortado, como en la exportación (electron/movimiento.mjs).
import { movimientoMedio, seMueve } from '../shared/movimiento.mjs';
import type { Clip, Medio, Proyecto } from './tipos';

export interface Movido {
  M: number[];
  op: number;
  blur: number; // px del lienzo
  cubre: boolean;
}

/** Lo que lleva el clip en el segundo `local`, o null si está quieto. */
export function movido(p: Proyecto, c: Clip, m: Medio | undefined, local: number, W: number, H: number): Movido | null {
  if (!m?.ancho || !m?.alto || !seMueve(p, c)) return null;
  const r = movimientoMedio(p, c, m, Math.max(0, Math.min(c.dur, local)), W, H) as Movido & { quieto: boolean };
  return r.quieto ? null : r;
}

/** Marco de un reproductor (no recorta ni recibe el ratón). */
export function crearMarco(capa: HTMLElement) {
  const d = document.createElement('div');
  d.className = 'marco-medio';
  d.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  capa.appendChild(d);
  return d;
}

const ID_CUBRE = 'marco-cubre';
/**
 * Con el lienzo lleno (un vídeo a pantalla completa), el desenfoque no debe aclarar los bordes: el
 * color ya desenfocado, sin transparencia. Es lo que hace la exportación.
 */
function filtroCubre() {
  if (document.getElementById(ID_CUBRE)) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="${ID_CUBRE}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter>`;
  document.body.appendChild(svg);
}

/** Opacidad y desenfoque del marco (`k` = px de pantalla por px del lienzo). */
export function vestirMarco(marco: HTMLElement | null, mov: Movido | null, k: number, z = '') {
  if (!marco) return;
  const blur = mov && mov.blur * k > 0.05 ? `blur(${(mov.blur * k).toFixed(2)}px)` : '';
  if (blur && mov!.cubre) filtroCubre();
  const filtro = blur && mov!.cubre ? `${blur} url(#${ID_CUBRE})` : blur;
  const op = mov && mov.op < 0.9999 ? String(+mov.op.toFixed(4)) : '';
  if (marco.style.filter !== filtro) marco.style.filter = filtro;
  if (marco.style.opacity !== op) marco.style.opacity = op;
  if (marco.style.zIndex !== z) marco.style.zIndex = z;
}
