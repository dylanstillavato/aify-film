// Rótulos y efectos de vlog documental (Gráficos → Efectos → «Vlog documental»): calcados de los
// scripts de Python del vídeo 2 de Gonzalo López (SOLD OUT, _build/intro/build_intro2.py y
// _build/vlog/build_vlog.py), con las mismas letras, tamaños, sitios, tiempos y curvas.
//
// Se pintan en un <canvas> como lo hacía PIL: letra a letra con su avance entero (el de PIL),
// sombra = la silueta del rótulo en negro desenfocada y el rótulo encima, glitch RGB moviendo los
// canales del rótulo con el mismo azar de Python (shared/documental.mjs). Las medidas son las del
// script en un lienzo de 1920 de ancho y se escalan al lienzo. Todo depende del segundo local del
// clip, así que la exportación (que fotografía esta capa) sale igual que la vista previa.
import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { Clip, Grafico, Proyecto } from '../tipos';
import { almacen } from '../estado';
import { FORMATOS } from '../../shared/modelo.mjs';
import { alfaFlashCorte, alfaVeloNegro, AzarPy, ease, semillaFotograma } from '../../shared/documental.mjs';
import { anclasCabeza } from './cabeza';
import { alLlegarSilueta, esperarTambien } from './CapaPersona';

const HN = 'Helvetica Neue';
const ANCHO_REF = 1920;

/** Proyecto del que se pinta (el de la captura de la exportación o el abierto). */
export function proyectoPintado(): Proyecto {
  return (window as any).__proyectoCaptura || almacen.get().proyecto;
}

type Letra = { familia: string; peso: number; px: number };
const fuente = (l: Letra, s = 1) => `${l.peso} ${l.px * s}px "${l.familia}"`;

// Cifras de Didot: PIL usa el glifo por defecto de la fuente (cifras antiguas, «ɪ5», «3o»), pero
// el navegador aplica las de caja alta. El canvas no deja pedir oldstyle-nums, así que esas cifras
// se miden con un <span> y se pintan desde una imagen SVG (que sí lo admite), guardada por tamaño.
const conCifrasAntiguas = (l: Letra, ch: string) => l.familia === 'Didot' && ch >= '0' && ch <= '9';
let regla: HTMLSpanElement | null = null;
function anchoAntiguo(l: Letra, ch: string) {
  if (!regla) {
    regla = document.createElement('span');
    Object.assign(regla.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', left: '-9999px', top: '0' });
    document.body.appendChild(regla);
  }
  regla.style.font = fuente(l);
  regla.style.fontVariantNumeric = 'oldstyle-nums'; // después de `font`, que lo deja en normal
  regla.textContent = ch;
  return regla.getBoundingClientRect().width;
}
type Glifo = { im: HTMLImageElement; listo: boolean; margen: number; base: number };
const glifos = new Map<string, Glifo>();
const alLlegarGlifo = new Set<() => void>();
function glifoAntiguo(l: Letra, s: number, ch: string): Glifo {
  const k = `${fuente(l, s)}|${ch}`;
  let gl = glifos.get(k);
  if (!gl) {
    const px = l.px * s;
    const margen = Math.ceil(px * 0.3);
    const base = Math.ceil(px * 1.2);
    const w = Math.ceil(px * 1.2) + 2 * margen;
    const h = Math.ceil(px * 1.6);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="${margen}" y="${base}" ` +
      `font-family="${l.familia}" font-weight="${l.peso}" font-size="${px}" fill="white" style="font-variant-numeric: oldstyle-nums">${ch}</text></svg>`;
    const im = new Image();
    gl = { im, listo: false, margen, base };
    const g = gl;
    im.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    const pr = im.decode().then(
      () => {
        g.listo = true;
        alLlegarGlifo.forEach((f) => f());
      },
      () => {},
    );
    esperarTambien(pr);
    glifos.set(k, gl);
  }
  return gl;
}

// Avance de cada letra a tamaño de referencia, redondeado como PIL (layout básico, con hinting).
const medidor = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d')! : null;
const avances = new Map<string, number>();
const ascensos = new Map<string, number>();
function avance(l: Letra, ch: string) {
  const k = `${fuente(l)}|${ch}`;
  let v = avances.get(k);
  if (v === undefined) {
    medidor!.font = fuente(l);
    v = Math.round(conCifrasAntiguas(l, ch) ? anchoAntiguo(l, ch) : medidor!.measureText(ch).width);
    avances.set(k, v);
  }
  return v;
}
/** Ascendente de la fuente (PIL coloca el texto por arriba: y = línea del ascendente). */
function ascenso(l: Letra) {
  const k = fuente(l);
  let v = ascensos.get(k);
  if (v === undefined) {
    medidor!.font = k;
    v = Math.round(medidor!.measureText('H').fontBoundingBoxAscent);
    ascensos.set(k, v);
  }
  return v;
}
const anchoTexto = (t: string, l: Letra, tr: number) => [...t].reduce((a, c) => a + avance(l, c), 0) + tr * ([...t].length - 1);

type Lienzo = { cv: HTMLCanvasElement; g: CanvasRenderingContext2D; s: number; W: number; H: number };
function lienzoNuevo(w: number, h: number, s: number): Lienzo {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, g: cv.getContext('2d', { willReadFrequently: true })!, s, W: w, H: h };
}

/** escribe() del script: letra a letra con su avance y `tr` px de espacio. */
function escribe(L: Lienzo, x: number, y: number, t: string, l: Letra, tr = 0, a = 255) {
  const g = L.g;
  g.font = fuente(l, L.s);
  g.fillStyle = `rgba(255,255,255,${a / 255})`;
  g.textBaseline = 'alphabetic';
  const base = y + ascenso(l);
  for (const c of t) {
    if (conCifrasAntiguas(l, c)) {
      const gl = glifoAntiguo(l, L.s, c);
      if (gl.listo) {
        g.globalAlpha = a / 255;
        g.drawImage(gl.im, x * L.s - gl.margen, base * L.s - gl.base);
        g.globalAlpha = 1;
      }
    } else g.fillText(c, x * L.s, base * L.s);
    x += avance(l, c) + tr;
  }
}

/** sombra() del script: la silueta del rótulo en negro (alfa `a`), desenfocada `r`, y el rótulo encima. */
function conSombra(L: Lienzo, r: number, a: number): Lienzo {
  const S = lienzoNuevo(L.W, L.H, L.s);
  S.g.drawImage(L.cv, 0, 0);
  S.g.globalCompositeOperation = 'source-in';
  S.g.fillStyle = `rgba(0,0,0,${a / 255})`;
  S.g.fillRect(0, 0, L.W, L.H);
  const O = lienzoNuevo(L.W, L.H, L.s);
  O.g.filter = `blur(${r * L.s}px)`;
  O.g.drawImage(S.cv, 0, 0);
  O.g.filter = 'none';
  O.g.drawImage(L.cv, 0, 0);
  return O;
}

/** Glitch RGB del script: rojo corrido dx px, azul −dx, alfa = el mayor de los tres. */
function glitchRgb(L: Lienzo, dxRef: number) {
  const dx = Math.round(dxRef * L.s);
  if (!dx) return;
  const im = L.g.getImageData(0, 0, L.W, L.H);
  const a = im.data;
  const o = new Uint8ClampedArray(a);
  const w = L.W;
  for (let y = 0; y < L.H; y++) {
    const fila = y * w;
    for (let x = 0; x < w; x++) {
      const i = (fila + x) * 4;
      const xr = (((x - dx) % w) + w) % w;
      const xb = (((x + dx) % w) + w) % w;
      const ir = (fila + xr) * 4;
      const ib = (fila + xb) * 4;
      o[i] = a[ir];
      o[i + 2] = a[ib + 2];
      o[i + 3] = Math.max(a[i + 3], a[ir + 3], a[ib + 3]);
    }
  }
  im.data.set(o);
  L.g.putImageData(im, 0, 0);
}

/** Escala de un rótulo entero alrededor del centro (resize + recorte del script). */
function escalado(L: Lienzo, k: number): Lienzo {
  if (Math.abs(k - 1) < 1e-6) return L;
  const O = lienzoNuevo(L.W, L.H, L.s);
  O.g.imageSmoothingQuality = 'high';
  O.g.drawImage(L.cv, (L.W - L.W * k) / 2, (L.H - L.H * k) / 2, L.W * k, L.H * k);
  return O;
}

const num = (g: Grafico, k: string, d: number) => {
  const v = Number(String(g.datos[k] ?? '').replace(',', '.'));
  return Number.isFinite(v) && String(g.datos[k] ?? '') !== '' ? v : d;
};

/** Centro horizontal de referencia (en px de 1920) para centrar en lienzos de otro ancho. */
const anchoRef = (L: Lienzo) => L.W / L.s;

// ── Cada rótulo ────────────────────────────────────────────────────────────────────────
type Ctx = { c: Clip; g: Grafico; local: number; dur: number; fps: number; L: Lienzo };

function subArriba({ g, L }: Ctx) {
  const l = { familia: HN, peso: 500, px: num(g, 'tam', 44) };
  const tr = num(g, 'espaciado', 0.5);
  const t = g.datos.texto || '';
  escribe(L, (anchoRef(L) - anchoTexto(t, l, tr)) / 2, num(g, 'y', 118), t, l, tr);
  return conSombra(L, num(g, 'sombra', 10), num(g, 'sombraAlfa', 150));
}

function numeroGrande({ g, local, L }: Ctx) {
  const n = g.datos.numero || '';
  const k = g.datos.kicker || '';
  const modo = g.datos.modo || 'vlog';
  const W = anchoRef(L);
  if (modo === 'fijo') {
    // Intro v2: Bodoni 72 a 440, centrado en x = 1575, kicker encima.
    const f = { familia: g.fuente || 'Bodoni 72', peso: 400, px: num(g, 'tam', 440) };
    const fk = { familia: HN, peso: 500, px: 23 };
    const xc = W - (1920 - 1575);
    escribe(L, xc - anchoTexto(n, f, -6) / 2, 250, n, f, -6);
    escribe(L, xc - anchoTexto(k, fk, 14) / 2, 222, k, fk, 14);
    return conSombra(L, 16, 90);
  }
  // Vlog (y la intro v1 con modo «intro»): entra desde la derecha.
  const intro = modo === 'intro';
  const f = { familia: g.fuente || 'Didot', peso: 400, px: num(g, 'tam', intro ? 560 : 430) };
  const fk = { familia: HN, peso: 500, px: intro ? 26 : 24 };
  const trN = intro ? -10 : -8;
  const p = local / (intro ? 0.5 : 0.45);
  const wn = anchoTexto(n, f, trN);
  const x = W - (intro ? 140 : 110) - wn + (1 - ease(p)) * (intro ? 120 : 100);
  const a = Math.trunc(255 * ease(p * 1.6));
  escribe(L, x, intro ? 170 : 250, n, f, trN, a);
  escribe(L, x + (intro ? 8 : 6), intro ? 250 : 310, k, fk, 9, a);
  return conSombra(L, 18, 90);
}

function dia({ g, local, L }: Ctx) {
  const d = g.datos.dia || '';
  const fe = g.datos.fecha || '';
  const W = anchoRef(L);
  const f = { familia: HN, peso: 700, px: [...d].length < 8 ? 280 : 230 };
  const fk = { familia: HN, peso: 500, px: 30 };
  escribe(L, (W - anchoTexto(d, f, -6)) / 2, 340, d, f, -6);
  escribe(L, (W - anchoTexto(fe, fk, 12)) / 2, 690, fe, fk, 12);
  const S = conSombra(L, 20, 110);
  return escalado(S, 1.06 - 0.06 * ease((local / 0.6) * 3));
}

function lugar({ c, g, local, dur, fps, L }: Ctx) {
  const l = { familia: HN, peso: 500, px: 30 };
  const a = Math.trunc(255 * Math.min(1, (dur - local) / 0.4));
  escribe(L, 110, 960, g.datos.texto || '', l, 7, Math.max(0, a));
  const S = conSombra(L, 8, 140);
  if (local < 0.35) glitchRgb(S, new AzarPy(semillaFotograma(g, Math.floor(local * fps + 1e-4), fps, c.start)).elegir([-14, -8, 8, 14]));
  return S;
}

function puntos({ g, local, L }: Ctx) {
  const ls = String(g.datos.lineas || '').split('|').filter(Boolean);
  const l = { familia: HN, peso: 500, px: 46 };
  const p = local / 0.4 + ls.length - 1;
  ls.forEach((t, k) => escribe(L, 120, 380 + k * 78, t, l, 0.5, k === ls.length - 1 ? Math.trunc(255 * ease((p - k) * 3)) : 255));
  return conSombra(L, 14, 150);
}

/** Flecha dibujada a mano (curva de Bézier con temblor, el mismo azar de Python). */
function flecha(L: Lienzo, p0: number[], p1: number[], p2: number[], prog: number) {
  const n = 40;
  const az = new AzarPy(3);
  const pts: number[][] = [];
  const hasta = Math.trunc(n * Math.min(1, prog)) + 1;
  for (let k = 0; k < hasta; k++) {
    const u = k / n;
    const x = (1 - u) ** 2 * p0[0] + 2 * (1 - u) * u * p1[0] + u * u * p2[0];
    const y = (1 - u) ** 2 * p0[1] + 2 * (1 - u) * u * p1[1] + u * u * p2[1];
    pts.push([x + az.uniforme(-1.2, 1.2), y + az.uniforme(-1.2, 1.2)]);
  }
  const g = L.g;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4 * L.s;
  g.lineJoin = 'round';
  g.lineCap = 'butt';
  if (pts.length > 1) {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * L.s, y * L.s) : g.moveTo(x * L.s, y * L.s)));
    g.stroke();
  }
  if (prog >= 1) {
    const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
    for (const s of [2.6, -2.6]) {
      g.beginPath();
      g.moveTo(p2[0] * L.s, p2[1] * L.s);
      g.lineTo((p2[0] - 26 * Math.cos(ang + s * 0.2)) * L.s, (p2[1] - 26 * Math.sin(ang + s * 0.2)) * L.s);
      g.stroke();
    }
  }
}

function featuring({ g, local, L }: Ctx) {
  const fk = { familia: HN, peso: 300, px: 21 };
  const f = { familia: g.fuente || 'Didot', peso: 400, px: 62 };
  const p = local / 1.0;
  const a = Math.trunc(255 * ease(p * 4));
  escribe(L, 455, 122, g.datos.kicker ?? 'FEATURING', fk, 12, a);
  escribe(L, 452, 152, g.datos.linea1 || '', f, 15, a);
  escribe(L, 452, 205, g.datos.linea2 || '', f, 15, a);
  if (g.datos.flecha !== 'no') flecha(L, [760, 250], [860, 330], [800, 430], (p - 0.1) * 2.5);
  return conSombra(L, 10, 110);
}

function episodio({ g, local, L }: Ctx) {
  const fk = { familia: HN, peso: 300, px: 21 };
  const f = { familia: g.fuente || 'Bodoni 72', peso: 400, px: 150 };
  const a1 = Math.trunc(255 * ease(local / 0.6));
  const a2 = Math.trunc(255 * ease((local - 0.35) / 0.5));
  escribe(L, 174, 703, g.datos.kicker ?? 'EPISODIO', fk, 17, a2);
  const gg = L.g;
  gg.fillStyle = `rgba(255,255,255,${a2 / 255})`;
  // d.line de 2 px de grosor entre (174, 736) y (174 + 56·u, 736).
  const largo = 56 * ease((local - 0.35) / 0.5);
  gg.fillRect(174 * L.s, 735 * L.s, (largo + 1) * L.s, 2 * L.s);
  escribe(L, 168, 748, g.datos.numero || '', f, 4, a1);
  return conSombra(L, 10, 110);
}

function maquina({ g, local, dur, L }: Ctx) {
  const f = { familia: HN, peso: 700, px: 196 };
  const fk = { familia: HN, peso: 400, px: 36 };
  const txt = g.datos.texto || '';
  const letras = [...txt];
  const n = Math.min(letras.length, Math.trunc(local / 0.07) + 1);
  const sale = dur - num(g, 'sale', 0.485);
  const sal = local > sale ? 1 - ease((local - sale) / 0.4) : 1;
  const a = Math.trunc(235 * sal);
  const W = anchoRef(L);
  escribe(L, (W - anchoTexto(txt, f, 2)) / 2, 430, letras.slice(0, n).join(''), f, 2, a);
  if (local >= 0.248) {
    const fe = g.datos.fecha || '';
    escribe(L, (W - anchoTexto(fe, fk, 9)) / 2, 648, fe, fk, 9, Math.trunc(235 * sal * ease((local - 0.248) / 0.2)));
  }
  return conSombra(L, 18, 90);
}

function oficina({ c, g, local, dur, fps, L }: Ctx) {
  const fl = { familia: HN, peso: 700, px: 26 };
  const fg = { familia: HN, peso: 400, px: 74 };
  const sale = dur - num(g, 'sale', 0.422);
  const sal = local > sale ? 1 - ease((local - sale) / 0.4) : 1;
  const a = Math.trunc(255 * sal);
  if (local >= 0.065) escribe(L, 75, 790, g.datos.etiqueta || '', fl, 1.5, a);
  if (local >= 0.545 && local < 1.085) {
    let x1 = 57 + 1600 * ease((local - 0.545) / 0.3);
    if (local > 0.915) x1 = 57 + 1600 * (1 - ease((local - 0.915) / 0.17));
    L.g.fillStyle = '#ffffff';
    L.g.fillRect(57 * L.s, 842 * L.s, (Math.trunc(x1) - 57 + 1) * L.s, 73 * L.s);
  }
  if (local >= 1.065) escribe(L, 72, 836, g.datos.frase || '', fg, 1, Math.trunc(a * ease((local - 1.065) / 0.12)));
  const S = conSombra(L, 8, 120);
  if (local < 0.415 || (local >= 0.545 && local < 0.715) || (local >= 1.525 && local < 1.665))
    glitchRgb(S, new AzarPy(semillaFotograma(g, Math.floor(local * fps + 1e-4), fps, c.start)).elegir([-12, -7, 7, 12]));
  return S;
}

/**
 * Subtítulos que salen de detrás de la cabeza (subs_cabeza): cada palabra entra cuando se dice,
 * de desenfocada a nítida; la primera sale de detrás de la cabeza (va en la capa de detrás de la
 * persona mientras se mueve) y el resto entra desde la izquierda. La cabeza se busca en la silueta
 * de la persona (no se reconoce a nadie: solo dónde está).
 */
function cabeza({ c, g, local, fps, L }: Ctx, capa?: 'detras' | 'delante') {
  const ps = String(g.datos.palabras || '').split('|');
  const ts = String(g.datos.tiempos || '').split('|').map(Number);
  const f = { familia: HN, peso: 500, px: 60 };
  const j = Math.floor(local * fps + 1e-4);
  const an = anclasCabeza(proyectoPintado(), c, fps)?.[Math.max(0, j)];
  if (!an) return null;
  const W = anchoRef(L);
  const [cx, xr, yb] = an;
  let x = xr + 34;
  const y = yb - 50;
  let lin = 0;
  const g2 = L.g;
  ps.forEach((w, i) => {
    const tw = ts[i] ?? 0;
    const ww = anchoTexto(w, f, 0) + 18;
    if (x + ww > W - 70) {
      x = xr + 34;
      lin++;
    }
    if (local >= tw) {
      const u = ease((local - tw) / 0.3);
      const xDe = i === 0 ? cx : x - 70;
      const xx = xDe + (x - xDe) * u;
      const detras = i === 0 && u < 0.999;
      if ((capa === 'detras') === detras || capa === undefined) {
        // palabra_img: texto en (30, 20) de su caja, sombra negra 120 desenfocada 8, todo desenfocado 14·(1−u).
        const P = lienzoNuevo(L.W, L.H, L.s);
        escribe(P, Math.trunc(xx - 30) + 30, Math.trunc(y + lin * 74 - 20) + 20, w, f, 0);
        const S = conSombra(P, 8, 120);
        const bl = Math.round(14 * (1 - u)); // el script guarda la palabra con el desenfoque redondeado
        g2.save();
        g2.globalAlpha = Math.min(1, (local - tw) / 0.12);
        g2.filter = bl > 0.3 ? `blur(${bl * L.s}px)` : 'none';
        g2.drawImage(S.cv, 0, 0);
        g2.restore();
      }
    }
    x += ww;
  });
  return L;
}

// ── Efectos simples (sin letra) ────────────────────────────────────────────────────────
function velo(color: string, a: number) {
  return a > 0 ? <div className="efecto-lleno" style={{ background: color, opacity: a }} /> : null;
}

export const TIPOS_DOCUMENTAL = ['subarriba', 'numerogrande', 'dia', 'lugar', 'puntos', 'featuring', 'episodio', 'maquina', 'oficina', 'cabeza', 'flashcorte', 'siluetanegro', 'siluetaparpadeo', 'bandas', 'velonegro'] as const;
const PINTORES: Partial<Record<string, (x: Ctx, capa?: 'detras' | 'delante') => Lienzo | null>> = { subarriba: subArriba, numerogrande: numeroGrande, dia, lugar, puntos, featuring, episodio, maquina, oficina, cabeza };

/** El rótulo o efecto a pantalla completa (dentro de .efecto-lleno, como el resto de efectos). */
export function Documental({ c, local: local0, ancho, capa }: { c: Clip; local: number; ancho: number; capa?: 'detras' | 'delante' }) {
  const g = c.grafico!;
  const p = proyectoPintado();
  const { w, h } = FORMATOS[p.formato];
  const fps = p.fps;
  // Al principio de su fotograma, como la exportación (que pinta cada fotograma en N/fps): si no,
  // con el cabezal dentro del fotograma, el velo o la palabra que entra salían a medias.
  const local = Math.floor((local0 + c.start) * fps + 1e-4) / fps - c.start;
  const ref = useRef<HTMLCanvasElement>(null);
  const pintor = PINTORES[g.tipo];
  // Repintar cuando llega una cifra de Didot que aún no estaba.
  const [, repintar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    alLlegarGlifo.add(repintar);
    // Y cuando llega la silueta: sin ella, los subtítulos de detrás de la cabeza no saben dónde ir.
    const quitar = g.tipo === 'cabeza' ? alLlegarSilueta(repintar) : null;
    return () => {
      alLlegarGlifo.delete(repintar);
      quitar?.();
    };
  }, [g.tipo]);
  const alto = Math.round((ancho * h) / w);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv || !pintor) return;
    const W = Math.max(1, Math.round(ancho));
    if (cv.width !== W || cv.height !== alto) {
      cv.width = W;
      cv.height = alto;
    }
    const gg = cv.getContext('2d')!;
    gg.clearRect(0, 0, cv.width, cv.height);
    if (local < 0 || local >= c.dur) return;
    // Los rótulos que no van con la persona, solo en la capa de delante (o sin capas).
    if (g.tipo !== 'cabeza' && capa === 'detras') return;
    const L = lienzoNuevo(W, alto, W / ANCHO_REF);
    const r = pintor({ c, g, local, dur: c.dur, fps, L }, capa);
    if (r) gg.drawImage(r.cv, 0, 0);
  });
  if (pintor) return <canvas ref={ref} className="efecto-lleno" style={{ width: '100%', height: '100%' }} />;
  if (capa === 'detras') return null;
  if (g.tipo === 'flashcorte') return velo(g.acento || '#FFFFFF', alfaFlashCorte(g, local, c.dur, fps));
  if (g.tipo === 'velonegro') return velo('#000000', alfaVeloNegro(local, c.dur));
  if (g.tipo === 'bandas') {
    const f = num(g, 'alto', 138) / 1080;
    return (
      <div className="efecto-lleno">
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: `${f * 100}%`, background: '#000' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${f * 100}%`, background: '#000' }} />
      </div>
    );
  }
  // Silueta en negro y parpadeo: los pinta la capa de la persona (vista previa) y ffmpeg.
  return null;
}
