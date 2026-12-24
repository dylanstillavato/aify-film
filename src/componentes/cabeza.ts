// Dónde está la cabeza de quien sale (para los subtítulos que salen de detrás de ella): se busca
// en la silueta de la persona (Vision de macOS, la misma de «texto detrás de la persona»), llevada
// al lienzo con el encuadre del clip. Es la función ancla() de build_intro2.py: arriba de la
// silueta, la franja del 26 % del alto; centro = mediana, borde derecho = percentil 97, y la boca
// un 25 % del alto más abajo. Suavizada fotograma a fotograma (0,7 lo de antes + 0,3 lo nuevo),
// empezando de cero al cambiar de plano. No reconoce a nadie: solo mira dónde está la silueta.
import { encuadreEn, fuenteEn, FORMATOS } from '../../shared/modelo.mjs';
import { clipArriba, conColocacion, silueta, type Silueta } from './CapaPersona';
import { pistasDebajo } from '../../shared/pistas.mjs';
import type { Clip, Proyecto } from '../tipos';

const ANCHO = 480; // resolución a la que se mira la silueta en el lienzo
const cache = new Map<string, ([number, number, number] | null)[]>();

function mascaraLienzo(s: Silueta, i0: number, i1: number, f: number) {
  const img = new ImageData(s.w, s.h);
  const d = img.data;
  const a = i0 * s.w * s.h;
  const b = i1 * s.w * s.h;
  for (let j = 0, q = 0; j < s.w * s.h; j++, q += 4) {
    const v = s.data[a + j] * (1 - f) + s.data[b + j] * f;
    d[q] = d[q + 1] = d[q + 2] = 255;
    d[q + 3] = v;
  }
  const cv = document.createElement('canvas');
  cv.width = s.w;
  cv.height = s.h;
  cv.getContext('2d')!.putImageData(img, 0, 0);
  return cv;
}

/** ancla() del script sobre una máscara (0-255) de ancho w × alto h (px del lienzo reducido). */
export function anclaDeMascara(m: Uint8ClampedArray | number[], w: number, h: number, paso = 4): [number, number, number] {
  const k = 1920 / w; // a px del lienzo de 1920
  const minimo = 25 / k;
  let y0 = -1;
  for (let y = 0; y < h && y0 < 0; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if (m[(y * w + x) * paso + (paso - 1)] > 127.5) n++;
    if (n > minimo) y0 = y;
  }
  if (y0 < 0) return [1920 * 0.4, 1920 * 0.5, ((h * k) * 0.45)];
  const xs: number[] = [];
  const hasta = Math.min(h, y0 + Math.trunc(h * 0.26));
  for (let y = y0; y < hasta; y++) for (let x = 0; x < w; x++) if (m[(y * w + x) * paso + (paso - 1)] > 127.5) xs.push(x);
  xs.sort((a, b) => a - b);
  const pct = (q: number) => {
    const pos = (xs.length - 1) * q;
    const i = Math.floor(pos);
    return xs[i] + (xs[Math.min(xs.length - 1, i + 1)] - xs[i]) * (pos - i);
  };
  return [(pct(0.5) + 0.5) * k, (pct(0.97) + 0.5) * k, (y0 + h * 0.25) * k];
}

/**
 * Anclas de la cabeza en cada fotograma del clip `c` (índice = fotograma local), en px de un
 * lienzo de 1920 de ancho. null mientras no esté la silueta.
 */
export function anclasCabeza(p: Proyecto, c: Clip, fps: number): ([number, number, number] | null)[] | null {
  const { w: W, h: H } = FORMATOS[p.formato];
  const f0 = Math.ceil(c.start * fps - 1e-6);
  const f1 = Math.ceil((c.start + c.dur) * fps - 1e-6);
  // La persona de su escena: la del vídeo que se ve por debajo de su pista.
  const debajo = { ...p, pistas: pistasDebajo(p, c.pista) } as Proyecto;
  const planos: (Clip | null)[] = [];
  for (let f = f0; f < f1; f++) planos.push(clipArriba(debajo, f / fps));
  const clave = `${c.id}|${c.start}|${c.dur}|${planos.map((x) => (x ? `${x.id}:${x.start}:${x.in}:${x.escala}:${x.x}:${x.y}:${JSON.stringify(x.claves ?? '')}` : '-')).join(',')}`;
  const hecho = cache.get(clave);
  if (hecho) return hecho;
  const out: ([number, number, number] | null)[] = [];
  const w = ANCHO;
  const h = Math.round((ANCHO * H) / W);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  let antes: [number, number, number] | null = null;
  let planoAntes = '';
  for (let j = 0; j < planos.length; j++) {
    const v = planos[j];
    const t = (f0 + j) / fps;
    if (!v) {
      out.push(null);
      continue;
    }
    const s = silueta(p, v);
    if (!s) return null;
    const local = t - v.start;
    const pos = Math.max(0, Math.min(s.n - 1, fuenteEn(v, local) * s.fps));
    const i0 = Math.floor(pos);
    const i1 = Math.min(s.n - 1, i0 + 1);
    g.clearRect(0, 0, w, h);
    const masc = mascaraLienzo(s, i0, i1, pos - i0);
    conColocacion(g, w, h, encuadreEn(v, local), s.w, s.h, (dw, dh) => g.drawImage(masc, -dw / 2, -dh / 2, dw, dh));
    const nuevo = anclaDeMascara(g.getImageData(0, 0, w, h).data, w, h);
    if (v.id !== planoAntes || !antes) antes = nuevo;
    else antes = [0.7 * antes[0] + 0.3 * nuevo[0], 0.7 * antes[1] + 0.3 * nuevo[1], 0.7 * antes[2] + 0.3 * nuevo[2]];
    planoAntes = v.id;
    out.push(antes);
  }
  cache.set(clave, out);
  return out;
}
