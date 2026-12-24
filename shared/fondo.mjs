// Fondo del clip (`clip.fondo`): lo que rellena el lienzo donde un vídeo o una foto no llega (encogido
// con ⌘T, girado, recortado, con un zoom hacia atrás…): un color, un degradado o el propio plano
// ampliado y desenfocado. Va pegado al clip, siempre a lienzo entero y quieto: el zoom, la posición y
// las entradas mueven el clip, no su fondo. Lo comparten el visor (src/fondoVisor.ts) y la exportación
// (electron/fondo.mjs).
import { dimsGiradas } from './modelo.mjs';
import { rectVisible } from './transformar.mjs';

export const TIPOS_FONDO = ['desenfoque', 'color', 'degradado'];
export const FONDO_DEFECTO = { tipo: 'desenfoque', color: '#1C1C1F', color2: '#4A5568', forma: 'lineal', angulo: 180, desenfoque: 40, oscurece: 0.2, zoom: 1.1 };

/** El fondo del clip con lo de fábrica en lo que no tenga, o null si no lleva. */
export function cfgFondo(c) {
  const f = c?.fondo;
  if (!f || !TIPOS_FONDO.includes(f.tipo)) return null;
  const d = FONDO_DEFECTO;
  const n = (k, min, max) => (Number.isFinite(f[k]) ? Math.max(min, Math.min(max, f[k])) : d[k]);
  const hex = (k) => (/^#[0-9a-f]{6}$/i.test(f[k]) ? f[k].toUpperCase() : d[k]);
  return { tipo: f.tipo, color: hex('color'), color2: hex('color2'), forma: f.forma === 'radial' ? 'radial' : 'lineal', angulo: n('angulo', 0, 360), desenfoque: n('desenfoque', 0, 120), oscurece: n('oscurece', 0, 1), zoom: n('zoom', 1, 3) };
}

/**
 * Fondo desenfocado: qué trozo del contenido (fracciones, ya girado y volteado) llena el lienzo.
 * Sale de lo que se ve del clip: si se le han recortado unas barras negras, el fondo tampoco las lleva.
 */
export function trozoFondo(m, c, W, H, zoom) {
  const g = dimsGiradas(m, c);
  const r = c.claves?.recorte?.length ? { u0: 0, u1: 1, v0: 0, v1: 1 } : rectVisible(c);
  const k = Math.max(W / ((r.u1 - r.u0) * g.ancho), H / ((r.v1 - r.v0) * g.alto)) * zoom;
  const [w, h] = [W / k / g.ancho, H / k / g.alto];
  const [u, v] = [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2];
  return { u0: u - w / 2, u1: u + w / 2, v0: v - h / 2, v1: v + h / 2 };
}

/** A qué tamaño se desenfoca (px pares, desenfoque en px de ese tamaño): muy borroso no necesita más. */
export function lienzoFondo(W, H, desenfoque) {
  const s = (desenfoque * Math.min(W, H)) / 1080;
  const q = s >= 14 ? 4 : s >= 5 ? 2 : 1;
  return { w: Math.round(W / q / 2) * 2, h: Math.round(H / q / 2) * 2, sigma: s / q };
}

/** Escala a la que el clip se ve entero en el lienzo (1 = lo llena). */
export function escalaEntero(m, c, W, H) {
  const g = dimsGiradas(m, c);
  const r = rectVisible(c);
  const [a, b] = [W / g.ancho, H / g.alto];
  return Math.min(a / (r.u1 - r.u0), b / (r.v1 - r.v0)) / Math.max(a, b);
}
