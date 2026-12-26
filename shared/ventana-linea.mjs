// Qué parte de la línea de tiempo se dibuja: los clips que caen en lo que se ve y una pantalla a cada lado.
import { fin } from './modelo.mjs';

/** @typedef {{ a: number, b: number, zoom: number }} VentanaLinea */

/**
 * Ventana nueva (segundos) para lo que se ve ahora (desde `t0`, `ancho` segundos). Devuelve la misma `v`
 * mientras quede al menos un cuarto de pantalla dibujado por delante: desplazarse no redibuja a cada píxel.
 * @param {VentanaLinea} v
 * @returns {VentanaLinea}
 */
export function ventanaDe(v, t0, ancho, zoom) {
  const margen = ancho / 4;
  const vale = v.zoom === zoom && (v.a <= 0 || t0 - margen >= v.a) && t0 + ancho + margen <= v.b && v.b - v.a <= ancho * 4;
  return vale ? v : { a: Math.max(0, t0 - ancho), b: t0 + 2 * ancho, zoom };
}

// Con 2 px por segundo como mínimo, «Ver todo» no enseñaba entero un vídeo de más de diez minutos.
export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 800;
export const limitarZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
/** El deslizador del zoom (0-100) va por pasos iguales de «cuántas veces más grande». */
export const zoomDeslizador = (x) => ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, x / 100);
export const deslizadorZoom = (z) => (100 * Math.log(z / ZOOM_MIN)) / Math.log(ZOOM_MAX / ZOOM_MIN);

const indices = new WeakMap();
/**
 * Los clips de cada pista, por orden de aparición en el proyecto. Se guarda con la lista (que nunca se cambia
 * por dentro: cada edición hace una nueva), porque el visor lo pregunta en cada fotograma.
 * @template {{ pista: string }} C
 * @param {C[]} clips
 * @returns {Map<string, C[]>}
 */
export function porPista(clips) {
  let m = indices.get(clips);
  if (m) return m;
  m = new Map();
  indices.set(clips, m);
  for (const c of clips) {
    const x = m.get(c.pista);
    if (x) x.push(c);
    else m.set(c.pista, [c]);
  }
  return m;
}

/**
 * Los que se cruzan con la ventana.
 * @template {{ start: number, dur: number }} C
 * @param {C[] | undefined} clips
 * @param {VentanaLinea} v
 * @returns {C[]}
 */
export const tramoVisible = (clips, v) => (clips ?? []).filter((c) => c.start <= v.b && fin(c) >= v.a);

/** Trozo del clip que hay que dibujar, en px desde su principio: [desde, hasta]. Entero si cabe en la ventana. @returns {[number, number]} */
export function trozoDeClip(c, v, zoom) {
  const ancho = Math.max(2, c.dur * zoom);
  const desde = Math.max(0, Math.min(ancho, (v.a - c.start) * zoom));
  return [desde, Math.max(desde, Math.min(ancho, (v.b - c.start) * zoom))];
}
