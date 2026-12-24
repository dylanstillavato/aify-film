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
import { ajusteDe, CURVAS, fraseTerminal, girarPunto, tecleoTerminal } from '../../shared/parametros-documental.mjs';
import { anclasCabeza } from './cabeza';
import { alLlegarSilueta, esperarTambien } from './CapaPersona';

const HN = 'Helvetica Neue';

/** #RRGGBB con alfa de 0 a 255 (como el `a` de PIL). */
function colorConAlfa(hex: string, a: number) {
  const h = String(hex || '#FFFFFF').replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, 'F');
  const n = parseInt(v.slice(0, 6), 16) || 0;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(255, a)) / 255})`;
}
const ANCHO_REF = 1920;

/** Proyecto del que se pinta (el de la captura de la exportación o el abierto). */
export function proyectoPintado(): Proyecto {
  return (window as any).__proyectoCaptura || almacen.get().proyecto;
}

type Letra = { familia: string; peso: number; px: number; color?: string };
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
  g.fillStyle = colorConAlfa(l.color || '#FFFFFF', a);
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

/** Centro horizontal de referencia (en px de 1920) para centrar en lienzos de otro ancho. */
const anchoRef = (L: Lienzo) => L.W / L.s;

// ── Cada rótulo ────────────────────────────────────────────────────────────────────────
// Todas las medidas salen de shared/parametros-documental.mjs: sin tocar nada, las de siempre.
type Ctx = { c: Clip; g: Grafico; local: number; dur: number; fps: number; L: Lienzo };

const A = (g: Grafico, k: string) => ajusteDe(g, k) as any;
const N = (g: Grafico, k: string) => Number(ajusteDe(g, k));
/** Letra `p` del rótulo (fuente, grosor, tamaño y color) y su espaciado. */
const letraDe = (g: Grafico, p: string): [Letra, number] => [{ familia: A(g, `${p}Fuente`), peso: N(g, `${p}Peso`), px: N(g, `${p}Tam`), color: A(g, `${p}Color`) }, N(g, `${p}Esp`)];
const sombraDe = (g: Grafico, L: Lienzo) => conSombra(L, N(g, 'sombra'), N(g, 'sombraAlfa'));
/** Curva de la animación del rótulo que se está pintando (la elige cada gráfico). */
let E: (x: number) => number = ease;
/** Recuadro fijo del rótulo (px de 1920) si el pintor lo sabe: el de la cabeza, el de la frase entera. */
let cajaFija: { x: number; y: number; w: number; h: number } | null = null;
const leerCajaFija = () => cajaFija;

function subArriba({ g, L }: Ctx) {
  const [l, tr] = letraDe(g, 'l');
  const t = g.datos.texto || '';
  escribe(L, (anchoRef(L) - anchoTexto(t, l, tr)) / 2, N(g, 'y'), t, l, tr);
  return sombraDe(g, L);
}

function numeroGrande({ g, local, L }: Ctx) {
  const n = g.datos.numero || '';
  const k = g.datos.kicker || '';
  const modo = g.datos.modo || 'vlog';
  const [f, trN] = letraDe(g, 'l');
  const [fk, trK] = letraDe(g, 'k');
  const x0 = N(g, 'x0');
  const y0 = N(g, 'y0');
  const sep = N(g, 'separa');
  if (modo === 'fijo') {
    // Intro v2: Bodoni 72 a 440, centrado en x = 1575, rótulo encima.
    escribe(L, x0 - anchoTexto(n, f, trN) / 2, y0, n, f, trN);
    escribe(L, x0 - anchoTexto(k, fk, trK) / 2, y0 - sep, k, fk, trK);
    return sombraDe(g, L);
  }
  // Vlog (y la intro v1 con modo «intro»): entra desde la derecha.
  const intro = modo === 'intro';
  const p = local / N(g, 'tEntra');
  const wn = anchoTexto(n, f, trN);
  const x = x0 - wn + (1 - E(p)) * N(g, 'desliza');
  const a = Math.trunc(255 * E(p * 1.6));
  escribe(L, x, y0, n, f, trN, a);
  escribe(L, x + (intro ? 8 : 6), y0 + sep, k, fk, trK, a);
  return sombraDe(g, L);
}

function dia({ g, local, L }: Ctx) {
  const d = g.datos.dia || '';
  const fe = g.datos.fecha || '';
  const W = anchoRef(L);
  const [f, tr] = letraDe(g, 'l');
  const [fk, trK] = letraDe(g, 'k');
  escribe(L, (W - anchoTexto(d, f, tr)) / 2, N(g, 'y0'), d, f, tr);
  escribe(L, (W - anchoTexto(fe, fk, trK)) / 2, N(g, 'y1'), fe, fk, trK);
  const S = sombraDe(g, L);
  const z = N(g, 'zoom');
  return escalado(S, 1 + z - z * E((local / 0.6) * 3));
}

function lugar({ c, g, local, dur, fps, L }: Ctx) {
  const [l, tr] = letraDe(g, 'l');
  const ts = N(g, 'tSale');
  const a = Math.trunc(255 * Math.min(1, ts > 0 ? (dur - local) / ts : 1));
  escribe(L, N(g, 'x0'), N(g, 'y0'), g.datos.texto || '', l, tr, Math.max(0, a));
  const S = sombraDe(g, L);
  if (local < N(g, 'glitch')) glitchRgb(S, new AzarPy(semillaFotograma(g, Math.floor(local * fps + 1e-4), fps, c.start)).elegir([-14, -8, 8, 14]));
  return S;
}

function puntos({ g, local, L }: Ctx) {
  const ls = String(g.datos.lineas || '').split('|').filter(Boolean);
  const [l, tr] = letraDe(g, 'l');
  const p = local / N(g, 'tEntra') + ls.length - 1;
  ls.forEach((t, k) => escribe(L, N(g, 'x0'), N(g, 'y0') + k * N(g, 'interlineado'), t, l, tr, k === ls.length - 1 ? Math.trunc(255 * E((p - k) * 3)) : 255));
  return sombraDe(g, L);
}

/** Flecha dibujada a mano (curva de Bézier con temblor, el mismo azar de Python). */
function flecha(L: Lienzo, p0: number[], p1: number[], p2: number[], prog: number, color = '#ffffff', grosor = 4, punta = 26) {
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
  g.strokeStyle = color;
  g.lineWidth = grosor * L.s;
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
      g.lineTo((p2[0] - punta * Math.cos(ang + s * 0.2)) * L.s, (p2[1] - punta * Math.sin(ang + s * 0.2)) * L.s);
      g.stroke();
    }
  }
}

function featuring({ g, local, dur, L }: Ctx) {
  const [fk, trK] = letraDe(g, 'k');
  const [f, tr] = letraDe(g, 'l');
  const x0 = N(g, 'x0');
  const y0 = N(g, 'y0');
  const p = local / N(g, 'tEntra');
  // Fundido del texto (por defecto, la cuarta parte de la entrada, como antes) y de salida (sin él, no se va).
  const tf = N(g, 'tFundido');
  const ts = N(g, 'tFundidoSale');
  const sale = ts > 0 ? Math.max(0, Math.min(1, E((dur - local) / ts))) : 1;
  const a = Math.trunc(255 * (tf > 0 ? E(local / tf) : 1) * sale);
  escribe(L, x0 + 3, y0 - 30, g.datos.kicker ?? 'FEATURING', fk, trK, a);
  escribe(L, x0, y0, g.datos.linea1 || '', f, tr, a);
  escribe(L, x0, y0 + N(g, 'interlineado'), g.datos.linea2 || '', f, tr, a);
  if (A(g, 'flecha') !== 'no') {
    // La flecha va con el nombre y se mueve, gira y escala sola (alrededor de su punto medio).
    const dx = x0 - 452 + N(g, 'flechaX');
    const dy = y0 - 152 + N(g, 'flechaY');
    const k = N(g, 'flechaEscala');
    const centro: [number, number] = [810 + dx, 340 + dy];
    const pt = (x: number, y: number) => girarPunto([x + dx, y + dy] as [number, number], centro, N(g, 'flechaGiro'), k, A(g, 'flechaVolteo') === 'si');
    if (sale < 1) L.g.globalAlpha = sale;
    flecha(L, pt(760, 250), pt(860, 330), pt(800, 430), (p - 0.1) * 2.5, A(g, 'flechaColor'), N(g, 'flechaGrosor') * Math.sqrt(k), 26 * k);
    L.g.globalAlpha = 1;
  }
  return sombraDe(g, L);
}

function episodio({ g, local, L }: Ctx) {
  const [fk, trK] = letraDe(g, 'k');
  const [f, tr] = letraDe(g, 'l');
  const x0 = N(g, 'x0');
  const y0 = N(g, 'y0');
  const r = N(g, 'retraso');
  const a1 = Math.trunc(255 * E(local / N(g, 'tEntra')));
  const a2 = Math.trunc(255 * E((local - r) / 0.5));
  escribe(L, x0 + 6, y0 - 45, g.datos.kicker ?? 'EPISODIO', fk, trK, a2);
  const gg = L.g;
  gg.fillStyle = colorConAlfa(A(g, 'kColor'), a2);
  // d.line de 2 px de grosor bajo el rótulo, que crece con él.
  const largo = N(g, 'raya') * E((local - r) / 0.5);
  gg.fillRect((x0 + 6) * L.s, (y0 - 13) * L.s, (largo + 1) * L.s, 2 * L.s);
  escribe(L, x0, y0, g.datos.numero || '', f, tr, a1);
  return sombraDe(g, L);
}

function maquina({ g, local, dur, L }: Ctx) {
  const [f, tr] = letraDe(g, 'l');
  const [fk, trK] = letraDe(g, 'k');
  const txt = g.datos.texto || '';
  const letras = [...txt];
  // `tiempos` (0.4|0.52|…): cada letra en su segundo, para que vaya con el sonido de las teclas.
  const ts = String(g.datos.tiempos || '').split('|').filter(Boolean).map(Number);
  const n = ts.length ? letras.filter((_, i) => local >= (ts[i] ?? ts[ts.length - 1])).length : Math.min(letras.length, Math.trunc(local / N(g, 'intervalo')) + 1);
  const sale = dur - N(g, 'sale');
  const sal = local > sale ? 1 - E((local - sale) / N(g, 'tSale')) : 1;
  const op = N(g, 'opacidad');
  const a = Math.trunc(op * sal);
  const W = anchoRef(L);
  const x = (W - anchoTexto(txt, f, tr)) / 2;
  const escrito = letras.slice(0, n).join('');
  escribe(L, x, N(g, 'y0'), escrito, f, tr, a);
  // Punto a la izquierda, como el aviso de la terminal. `pips` (0|0.17): se enciende con cada pitido.
  if (A(g, 'punto') === 'si') {
    const pips = String(g.datos.pips || '').split('|').filter(Boolean).map(Number);
    const ultimo = pips.length ? pips[pips.length - 1] : 0;
    const vivo = !pips.length || local >= ultimo ? local >= ultimo : pips.some((t) => local >= t && local < t + 0.1);
    const r = f.px * 0.3;
    const golpe = pips.reduce((m, t) => (local >= t && local < t + 0.24 ? Math.max(m, 1 - (local - t) / 0.24) : m), 0);
    if (vivo) {
      const px = x - f.px * 0.95;
      const py = N(g, 'y0') + ascenso(f) - f.px * 0.35;
      L.g.fillStyle = colorConAlfa(A(g, 'puntoColor'), Math.trunc(255 * sal));
      L.g.beginPath();
      L.g.arc(px * L.s, py * L.s, r * (1 + 0.3 * golpe) * L.s, 0, Math.PI * 2);
      L.g.fill();
    }
  }
  // Cursor detrás de la última letra (Inspector › Cursor): parpadea cada tantos segundos y, si
  // no sigue al acabar, se va con la última letra.
  const periodo = N(g, 'cursorParpadeo');
  const escribiendo = n < letras.length || (!ts.length && local < letras.length * N(g, 'intervalo'));
  if (A(g, 'cursor') === 'si' && (escribiendo || A(g, 'cursorSigue') !== 'no') && (!periodo || escribiendo || Math.floor(local / periodo) % 2 === 0)) {
    const xc = x + (escrito ? anchoTexto(escrito, f, tr) + tr : 0) + f.px * 0.04;
    const base = N(g, 'y0') + ascenso(f);
    const anchoM = avance(f, 'M');
    const forma = A(g, 'cursorForma');
    const [cx, cy, cw, ch] =
      forma === 'bloque' ? [xc, base - f.px * 0.72, anchoM * 0.62, f.px * 0.72] : forma === 'guion' ? [xc, base + f.px * 0.05, anchoM * 0.62, Math.max(2, f.px * 0.07)] : [xc, base - f.px * 0.74, Math.max(2, f.px * 0.07), f.px * 0.86];
    L.g.fillStyle = colorConAlfa(A(g, 'cursorColor'), a);
    L.g.fillRect(cx * L.s, cy * L.s, cw * L.s, ch * L.s);
  }
  const tf = N(g, 'tFecha');
  if (local >= tf) {
    const fe = g.datos.fecha || '';
    escribe(L, (W - anchoTexto(fe, fk, trK)) / 2, N(g, 'y1'), fe, fk, trK, Math.trunc(op * sal * E((local - tf) / 0.2)));
  }
  return sombraDe(g, L);
}

function oficina({ c, g, local, dur, fps, L }: Ctx) {
  const [fl, trL] = letraDe(g, 'k');
  const [fg, trG] = letraDe(g, 'l');
  const x0 = N(g, 'x0');
  const y0 = N(g, 'y0');
  const sale = dur - N(g, 'sale');
  const sal = local > sale ? 1 - E((local - sale) / 0.4) : 1;
  const a = Math.trunc(255 * sal);
  if (local >= 0.065) escribe(L, x0 + 3, y0 - 46, g.datos.etiqueta || '', fl, trL, a);
  if (local >= 0.545 && local < 1.085) {
    const largo = N(g, 'barraAncho');
    let x1 = x0 - 15 + largo * E((local - 0.545) / 0.3);
    if (local > 0.915) x1 = x0 - 15 + largo * (1 - E((local - 0.915) / 0.17));
    L.g.fillStyle = A(g, 'barraColor');
    L.g.fillRect((x0 - 15) * L.s, (y0 + 6) * L.s, (Math.trunc(x1) - (x0 - 15) + 1) * L.s, 73 * L.s);
  }
  if (local >= 1.065) escribe(L, x0, y0, g.datos.frase || '', fg, trG, Math.trunc(a * E((local - 1.065) / 0.12)));
  const S = sombraDe(g, L);
  if (A(g, 'glitch') !== 'no' && (local < 0.415 || (local >= 0.545 && local < 0.715) || (local >= 1.525 && local < 1.665)))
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
  const [f, tr] = letraDe(g, 'l');
  const j = Math.floor(local * fps + 1e-4);
  const an = anclasCabeza(proyectoPintado(), c, fps)?.[Math.max(0, j)];
  if (!an) return null;
  const W = anchoRef(L);
  const [cx, xr, yb] = an;
  const sepX = N(g, 'separaX');
  const esp = N(g, 'espacio');
  const inter = N(g, 'interlineado');
  const tE = N(g, 'tEntra');
  const tF = N(g, 'tFundido');
  const desl = N(g, 'desliza');
  const dir = A(g, 'direccion');
  const desen = N(g, 'desenfoque');
  const deCabeza = A(g, 'detrasCabeza') !== 'no';
  let x = xr + sepX;
  const y = yb - N(g, 'separaY');
  let lin = 0;
  const g2 = L.g;
  // Recuadro de la frase entera en su sitio final (igual en las dos capas y en cada fotograma):
  // con él se gira y escala, y es la caja de ⌘T.
  {
    let xx = xr + sepX;
    let ln = 0;
    let x1 = xx;
    for (const w of ps) {
      const ww = anchoTexto(w, f, tr) + esp;
      if (xx + ww > W - N(g, 'margen')) {
        xx = xr + sepX;
        ln++;
      }
      x1 = Math.max(x1, xx + ww - esp);
      xx += ww;
    }
    cajaFija = { x: xr + sepX, y, w: x1 - (xr + sepX), h: ln * inter + f.px * 1.2 };
  }
  ps.forEach((w, i) => {
    const tw = ts[i] ?? 0;
    const ww = anchoTexto(w, f, tr) + esp;
    if (x + ww > W - N(g, 'margen')) {
      x = xr + sepX;
      lin++;
    }
    if (local >= tw) {
      const u = E((local - tw) / tE);
      const yy0 = y + lin * inter;
      let xx = x;
      let yy = yy0;
      if (i === 0 && deCabeza) xx = cx + (x - cx) * u;
      else if (dir === 'derecha') xx = x + desl * (1 - u);
      else if (dir === 'arriba') yy = yy0 - desl * (1 - u);
      else if (dir === 'abajo') yy = yy0 + desl * (1 - u);
      else xx = x - desl + desl * u;
      const detras = i === 0 && deCabeza && u < 0.999;
      if ((capa === 'detras') === detras || capa === undefined) {
        // palabra_img: texto en (30, 20) de su caja, sombra negra desenfocada, todo desenfocado al entrar.
        const P = lienzoNuevo(L.W, L.H, L.s);
        escribe(P, Math.trunc(xx - 30) + 30, Math.trunc(yy - 20) + 20, w, f, tr);
        const S = sombraDe(g, P);
        const bl = Math.round(desen * (1 - u)); // el script guarda la palabra con el desenfoque redondeado
        g2.save();
        g2.globalAlpha = tF > 0 ? Math.min(1, (local - tw) / tF) : 1;
        g2.filter = bl > 0.3 ? `blur(${bl * L.s}px)` : 'none';
        g2.drawImage(S.cv, 0, 0);
        g2.restore();
      }
    }
    x += ww;
  });
  return L;
}

/**
 * Subtítulos tipo terminal (build_vlog2.py de Gonzalo): caja oscura semitransparente que entra
 * desde la izquierda con «/subtitulos» en naranja y la frase tecleada letra a letra al ritmo de
 * sus palabras, con cursor de bloque que parpadea. Las palabras y sus momentos, como en «cabeza»
 * (se arrastran en la línea de tiempo); `frases` = índices de la primera palabra de cada frase.
 */
function terminal({ c, g, local, dur, L }: Ctx) {
  const [f, tr] = letraDe(g, 'l');
  const [fk, trK] = letraDe(g, 'k');
  const W = anchoRef(L);
  const H = L.H / L.s;
  const pw = N(g, 'cajaAncho');
  const ph = N(g, 'cajaAlto');
  let x = N(g, 'x0');
  let y = N(g, 'y0');
  const te = N(g, 'tEntra');
  const tsal = N(g, 'tSale');
  const ent = te > 0 ? E(local / te) : 1;
  const sal = tsal > 0 && local > dur - tsal ? E((local - (dur - tsal)) / tsal) : 0;
  const k = Math.min(1, 1 - ent + sal);
  let alfa = 1;
  const entrada = A(g, 'entrada');
  if (entrada === 'izquierda') x -= (pw + x + 40) * k;
  else if (entrada === 'derecha') x += (W - x + 40) * k;
  else if (entrada === 'abajo') y += (H - y + 40) * k;
  else if (entrada === 'arriba') y -= (ph + y + 40) * k;
  else if (entrada === 'fundido') alfa = 1 - k;
  if (alfa <= 0) return L;
  const gg = L.g;
  gg.fillStyle = colorConAlfa(A(g, 'cajaColor'), N(g, 'cajaAlfa') * alfa);
  gg.beginPath();
  gg.roundRect(x * L.s, y * L.s, pw * L.s, ph * L.s, N(g, 'cajaRadio') * L.s);
  gg.fill();
  const esc = f.px / 42; // las medidas del script son para la letra de 42
  const pad = 30 * esc;
  escribe(L, x + pad, y + 24 * esc, A(g, 'etiqueta') ?? '/subtitulos', fk, trK, Math.trunc(255 * alfa));
  const acento = A(g, 'acento');
  const cw = avance(f, 'm') + tr;
  const yl = y + 82 * esc;
  const inter = N(g, 'interlineado');
  const tx = x + pad + 2 * cw;
  escribe(L, x + pad, yl, '>', { ...f, color: acento }, tr, Math.trunc(255 * alfa));
  const ps = String(g.datos.palabras || '').split('|');
  const ts = String(g.datos.tiempos || '').split('|').map(Number);
  const frase = fraseTerminal(ps, ts, String(g.datos.frases || ''), local);
  const parpadeo = N(g, 'cursorParpadeo');
  const cursorVisible = A(g, 'cursor') !== 'no' && (!parpadeo || Math.floor((c.start + local) * parpadeo) % 2 === 0);
  let ult = [tx, yl];
  if (frase) {
    const { lineas, visibles } = tecleoTerminal(frase.palabras, frase.tiempos, local, N(g, 'tecleo'), N(g, 'columnas'), N(g, 'maxLineas'));
    let resto = visibles;
    lineas.forEach((l, i) => {
      if (resto < 0) return;
      const cs = [...l];
      const n = Math.min(cs.length, Math.max(0, resto));
      resto -= cs.length + 1;
      escribe(L, tx, yl + i * inter, cs.slice(0, n).join(''), f, tr, Math.trunc(255 * alfa));
      if (n > 0 || i === 0) ult = [tx + cw * n, yl + i * inter];
    });
  }
  if (cursorVisible) {
    gg.fillStyle = colorConAlfa(acento, 230 * alfa);
    gg.fillRect((ult[0] + 3 * esc) * L.s, (ult[1] + 6 * esc) * L.s, cw * 0.8 * L.s, (frase ? 44 : 40) * esc * L.s);
  }
  return sombraDe(g, L);
}

/** Recuadro (px del lienzo) de lo que se ha pintado: se busca en una copia pequeña. */
const muestra = typeof document !== 'undefined' ? document.createElement('canvas') : null;
function cajaPintada(L: Lienzo) {
  const f = 8;
  const w = Math.max(1, Math.ceil(L.W / f));
  const h = Math.max(1, Math.ceil(L.H / f));
  muestra!.width = w;
  muestra!.height = h;
  const g = muestra!.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, w, h);
  g.drawImage(L.cv, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  return { x: x0 * f, y: y0 * f, w: (x1 - x0 + 1) * f, h: (y1 - y0 + 1) * f };
}

// ── Efectos simples (sin letra) ────────────────────────────────────────────────────────
function velo(color: string, a: number) {
  return a > 0 ? <div className="efecto-lleno" style={{ background: color, opacity: a }} /> : null;
}

/** Flash de corte: a pantalla entera (el de siempre) o un círculo, óvalo o franja de luz donde se diga. */
function destello(g: Grafico, a: number, ancho: number) {
  const color = A(g, 'colorFlash');
  const forma = A(g, 'forma');
  if (a <= 0) return null;
  if (forma === 'pantalla' || !forma) return velo(color, a);
  const t = N(g, 'tamano');
  const suave = Math.max(0, Math.min(100, N(g, 'suave'))) / 100;
  const [fx, fy] = [N(g, 'fx'), N(g, 'fy')];
  // Hasta (1 − suave) del radio, lleno; de ahí al borde, se apaga.
  const lleno = `${Math.round((1 - suave) * 1000) / 10}%`;
  let fondo: string;
  if (forma === 'franja') {
    const giro = N(g, 'giroFranja');
    const medio = t / 2;
    fondo = `linear-gradient(${180 + giro}deg, transparent ${fy - medio}%, ${color} ${fy - medio * (1 - suave)}%, ${color} ${fy + medio * (1 - suave)}%, transparent ${fy + medio}%)`;
  } else {
    // Círculo: el tamaño es el diámetro en % del ancho; óvalo: con la forma de la pantalla.
    const r = (t / 200) * ancho;
    const tam = forma === 'circulo' ? `${r}px ${r}px` : `${t / 2}% ${t / 2}%`;
    fondo = `radial-gradient(${tam} at ${fx}% ${fy}%, ${color} ${lleno}, transparent 100%)`;
  }
  return <div className="efecto-lleno" style={{ background: fondo, opacity: a }} />;
}

/** Rótulos de «Vlog documental» que se pintan con letra (se transforman con ⌘T como un texto). */
export const esRotuloDocumental = (g: Grafico | undefined) => !!g && g.tipo in PINTORES_TIPOS;
const PINTORES_TIPOS = { subarriba: 1, numerogrande: 1, dia: 1, lugar: 1, puntos: 1, featuring: 1, episodio: 1, maquina: 1, oficina: 1, cabeza: 1, terminal: 1 } as Record<string, 1>;

export const TIPOS_DOCUMENTAL = ['subarriba', 'numerogrande', 'dia', 'lugar', 'puntos', 'featuring', 'episodio', 'maquina', 'oficina', 'cabeza', 'terminal', 'flashcorte', 'siluetanegro', 'siluetaparpadeo', 'bandas', 'velonegro'] as const;
const PINTORES: Partial<Record<string, (x: Ctx, capa?: 'detras' | 'delante') => Lienzo | null>> = { subarriba: subArriba, numerogrande: numeroGrande, dia, lugar, puntos, featuring, episodio, maquina, oficina, cabeza, terminal };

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
  const marca = useRef<HTMLDivElement>(null);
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
    // Al abrir un proyecto el lienzo aún no tiene tamaño: un lienzo de alto 0 no se puede dibujar.
    if (!cv || !pintor || alto < 1) return;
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
    // Curva y velocidad de la animación (los subtítulos de la cabeza van al ritmo de lo que se dice).
    E = CURVAS[A(g, 'curva') as keyof typeof CURVAS] || ease;
    cajaFija = null;
    const ritmo = g.tipo === 'cabeza' || g.tipo === 'terminal' ? 1 : Number(A(g, 'ritmo')) || 1;
    const r = pintor({ c, g, local: local * ritmo, dur: c.dur * ritmo, fps, L }, capa);
    E = ease;
    const caja = marca.current;
    if (!r) {
      if (caja) caja.style.display = 'none';
      return;
    }
    // Tamaño (Inspector) y transformación libre (⌘T: giro, ancho y alto) del rótulo entero,
    // alrededor del centro de lo pintado en este fotograma: en los subtítulos de la cabeza, el
    // centro sigue a la cabeza. El sitio (x, y) lo pone la capa de textos.
    const k = g.escala ?? 1;
    const sx = k * (c.escalaX ?? 1);
    const sy = k * (c.escalaY ?? 1);
    const giro = c.giro ?? 0;
    const cf = leerCajaFija();
    const bb = cf ? { x: cf.x * L.s, y: cf.y * L.s, w: cf.w * L.s, h: cf.h * L.s } : cajaPintada(r);
    if (bb && (Math.abs(sx - 1) > 1e-6 || Math.abs(sy - 1) > 1e-6 || giro)) {
      const [cx, cy] = [bb.x + bb.w / 2, bb.y + bb.h / 2];
      gg.save();
      gg.translate(cx, cy);
      gg.rotate((giro * Math.PI) / 180);
      gg.scale(sx, sy);
      gg.translate(-cx, -cy);
      gg.imageSmoothingQuality = 'high';
      gg.drawImage(r.cv, 0, 0);
      gg.restore();
    } else gg.drawImage(r.cv, 0, 0);
    // Recuadro de lo pintado (con el tamaño, sin el giro ni el estirado), para la caja de ⌘T.
    if (caja) {
      if (bb) {
        const [cx, cy] = [bb.x + bb.w / 2, bb.y + bb.h / 2];
        Object.assign(caja.style, { display: 'block', left: `${((cx - (bb.w * k) / 2) / W) * 100}%`, top: `${((cy - (bb.h * k) / 2) / alto) * 100}%`, width: `${((bb.w * k) / W) * 100}%`, height: `${((bb.h * k) / alto) * 100}%` });
      } else caja.style.display = 'none';
    }
  });
  if (pintor)
    return (
      <>
        <canvas ref={ref} className="efecto-lleno" data-sin-medida="" style={{ width: '100%', height: '100%' }} />
        {capa !== 'detras' && <div ref={marca} className="caja-rotulo" style={{ position: 'absolute', display: 'none', pointerEvents: 'none' }} />}
      </>
    );
  if (capa === 'detras') return null;
  if (g.tipo === 'flashcorte') return destello(g, alfaFlashCorte(g, local, c.dur, fps), ancho);
  if (g.tipo === 'velonegro') {
    const curva = CURVAS[A(g, 'curva') as keyof typeof CURVAS] || CURVAS.lineal;
    const a = alfaVeloNegro(local, c.dur);
    return velo(A(g, 'colorVelo'), a > 0 ? 1 - curva(1 - a) : 0);
  }
  if (g.tipo === 'bandas') {
    const f = N(g, 'alto') / 1080;
    const color = A(g, 'colorBandas');
    return (
      <div className="efecto-lleno">
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: `${f * 100}%`, background: color }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${f * 100}%`, background: color }} />
      </div>
    );
  }
  // Silueta en negro y parpadeo: los pinta la capa de la persona (vista previa) y ffmpeg.
  return null;
}
