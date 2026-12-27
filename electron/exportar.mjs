// Exportación: traduce la línea de tiempo a un grafo de ffmpeg.
//
// Vídeo: cada pista se monta como una sola tira (concat de clips y huecos al tamaño del
// lienzo) y las pistas se superponen de abajo arriba. Cada clip es una entrada propia
// `-ss in -t dur -i` (reutilizar [0:v] con trim se come GBs de memoria).
// Audio: cada clip de audio es otra entrada con su volumen y su retraso; se mezcla sin
// normalizar. La copia limpia (Biblioteca) sale del mismo render: misma imagen, solo pistas «voz».
//
// Calidad de Instagram (memoria feedback_export_quality_instagram): libx264 a 16 Mbps fijos (faster: a
// esos bitrates, el mismo SSIM que medium con la mitad de CPU), high, bt709 marcado con x264-params, AAC 256k a 48 kHz. Nunca CRF.

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsGrafo, FFMPEG } from './binarios.mjs';
import { prepararFuentes } from './fuentes.mjs';
import { comprobarGrafo, comprobarLook, valorGrafo } from './grafos.mjs';
import { archivoLocal } from './rutas.mjs';
import { esLook, sanearMedio } from '../shared/sanear.mjs';
import { construirAss } from './subtitulos.mjs';
import { filtrosCamara } from '../shared/efectos.mjs';
import { FOTOGRAMAS_SILUETA, blendSilueta, claveMascaraSilueta, comandosPasoBajo, estiloSilueta, expresionCurva, expresionesSilueta, filtrosMascaraSilueta, filtrosTrato, frecuenciaInicial, hayAudioFx, Q_PASO_BAJO, siluetaFotograma } from '../shared/documental.mjs';
import { filtrosColor } from '../shared/modelo.mjs';
import { anclasLocales, libre, matrizLibre, matrizMedio, parametrosMedio, puntosPerspectiva, rectVisible, zonaVisible } from '../shared/transformar.mjs';
import { piezasPista } from '../shared/transiciones.mjs';
import { FORMATOS, duracionProyecto, fin, pistasVideoAbajoArriba, dimsGiradas, encuadreEn, filtrosGiro, fuenteEn, localDeFuente, tieneClaves, tieneClavesLibres, esConstante, esRampa, factorConstante, largoFuente, valorEn } from '../shared/modelo.mjs';

import { esCurvaNueva, limitarValor, MARGEN_SALTO, pesoCurva } from '../shared/curvas.mjs';
import { finFuente, integralCurva, mapaVelocidad, normalizarVelocidad, tiempoDeMapa, velocidadEnFuente, velocidadVariable } from '../shared/modelo.mjs';

import { proyectoCompuesto } from '../shared/compuestos.mjs';
import { cfgVentana, coloresPuntos, esquinasVentana, estadoVentana, geqEsquinas, k1080, radiosContenido } from '../shared/ventana.mjs';
import { desenfoqueTodo, rectSano, zonaAnimada, zonaEn, zonasDe } from '../shared/desenfoque.mjs';
import { encadenar, radioDe, radioEnLienzo, traslacion } from '../shared/transformar.mjs';
import { cortesQuietos, estadosMedio, filtrosMovimiento, margenDesenfoque, reducirAntes } from './movimiento.mjs';
import { camaraDePista, pilaDeCapas, tandasDe } from '../shared/capas.mjs';
import { esTitulo, papelTexto } from '../shared/pistas.mjs';
import { filtroMaster, filtroMatriz, matrizDePista, pistasQueSuenan, vocesQueBajanMusica } from '../shared/mezcla.mjs';
import { translucido } from '../shared/incluidos.mjs';
import { A_BT709, archivoIncluido } from './incluidos.mjs';
import { fondoDeClip, SIN_CLIP } from './fondo.mjs';
import { conChip, esPuntual, fichasDe, lecturaCorta, pasoFijoDe } from './acelerar.mjs';
import { conOpacidad, efectosDe, esAjuste, fusionPista, hayFusion, hayPila, opacidadEn, pilaPorFotogramas, tapaLienzo, SIN_ALFA } from '../shared/pila.mjs';
import { aRgb, aVideo, DE_GRIS_A_TODO, mezclaFusion, opacidadPorFotogramas, ponerPila, recortarCon } from './pila.mjs';
import { hayMascaraClip } from '../shared/mascaras.mjs';
import { mascarasPorFotogramas, ponerMascaras } from './mascaras.mjs';
import { borrosoDe, tramosBorrosos } from '../shared/borroso.mjs';
import { posicionesBorrosas, promediar } from './borroso.mjs';

const n = (x) => Number(x).toFixed(4);
// Nombres únicos de filtros con comandos y de sus archivos (también dentro de los clips unidos).
let UNICO = 0;

/**
 * Velocidad del clip: setpts que lleva cada fotograma del bruto (T, en s desde `desde`, el punto
 * del bruto donde empieza la lectura) a su sitio en el montaje, P(T) = local(desde + T) − local(desde).
 * Constante: T/factor. Con claves de velocidad: tramos de parábola entre los puntos de la curva
 * (error < 0,2 ms), en un árbol de if para no recorrerlos todos en cada fotograma.
 */
export function remapeoVelocidad(c, desde = c.in) {
  if (esConstante(c)) return Math.abs(factorConstante(c) - 1) < 1e-6 ? null : `setpts='(T/${n(factorConstante(c))})/TB'`;
  const m = mapaVelocidad(c);
  if (!m) return null;
  const e = expresionTiempo((T) => localDeFuente(c, desde + T) - localDeFuente(c, desde), {
    hasta: Math.max(1 / 30, finFuente(c) - desde + 0.5),
    cortes: m.s.map((s) => s - desde),
    pendienteFinal: 1 / velocidadEnFuente(c, finFuente(c) + 0.5),
    variable: 'T',
  });
  return `setpts='(${e})/TB'`;
}

const f9 = (x) => Number(x).toFixed(9);
/** «x − a» sin dos signos seguidos («t--0,2»). */
const menos = (x, a) => (a < 0 ? `(${x}+${f9(-a)})` : `(${x}-${f9(a)})`);

/** Lo que la vista previa parada busca de más en el bruto (src/motor.ts, fuenteQuieta). */
export const MARGEN_PREVIA = 0.001;

/**
 * Del bruto al tiempo del clip, con la misma regla que la vista previa: en el fotograma k del clip
 * se ve el último fotograma del bruto que empieza como mucho en fuenteEn(c, k/fps) + 1 ms.
 * `inicio` = segundo del bruto del primer fotograma que llega (con PTS ya desde 0). Cada fotograma
 * va a P = localDeFuente(c, inicio + T − 1 ms) (sin bajar de 0) y `fps` con round=up se queda en
 * k con el último que tenga P ≤ k/fps.
 *
 * Antes se suponía que el primer fotograma leído estaba justo en el `in` (y no en el principio del
 * fotograma que lo contiene) y `fps` redondeaba al más cercano: con velocidad, o con un bruto de
 * otros fps (25 en un montaje de 30), la exportación iba muchas veces un fotograma por delante.
 * `desdeF` = fotograma del clip que sale el primero (al leer solo un tramo del bruto).
 */
export function tiempoVideo(c, inicio, fps, desdeF = 0) {
  // Congelado: el primer fotograma que llega (el que contiene `in`, como la vista previa), repetido.
  if (c.congelado) return `trim=end_frame=1,setpts=PTS-STARTPTS,loop=loop=${Math.max(1, Math.round(c.dur * fps) + 4)}:size=1,settb=1/${fps},setpts=N`;
  const d = inicio - MARGEN_PREVIA;
  let e;
  const m = esConstante(c) ? null : mapaVelocidad(c);
  if (!m) {
    const k = esConstante(c) ? factorConstante(c) : 1;
    const desfase = localDeFuente(c, d);
    e = Math.abs(k - 1) < 1e-9 ? menos('T', -desfase) : `${menos(`T/${f9(k)}`, -desfase)}`;
  } else {
    e = expresionTiempo((T) => localDeFuente(c, d + T), {
      hasta: Math.max(1 / 30, finFuente(c) - d + 0.5),
      cortes: m.s.map((s) => s - d),
      pendienteFinal: 1 / velocidadEnFuente(c, finFuente(c) + 0.5),
      variable: 'T',
      // Por debajo del margen de la vista previa también con la velocidad más alta (×8 → 0,125 ms).
      tol: 2e-5,
    });
  }
  // Desde el fotograma `desdeF` del clip (lecturaCorta): ese pasa a ser el 0.
  if (desdeF) e = `${e}-${f9(desdeF / fps)}`;
  return `settb=AVTB,setpts='max(0,${e})/TB',fps=${fps}:round=up`;
}

/**
 * Expresión de ffmpeg de una función del tiempo f(x) (x ≥ 0) suave a trozos: parábolas por tramos
 * que se parten hasta que el error queda por debajo de `tol` (s), cortando siempre en `cortes`
 * (donde la curva cambia de tramo). Más allá de `hasta`, recta con `pendienteFinal`.
 */
export function expresionTiempo(f, { hasta, cortes = [], pendienteFinal = 1, variable = 't', tol = 2e-4 }) {
  const bordes = [...new Set([0, ...cortes.filter((x) => x > 1e-9 && x < hasta - 1e-9), hasta])].sort((a, b) => a - b);
  const piezas = [];
  const partir = (a, b, prof) => {
    const h = b - a;
    const [fa, fm, fb] = [f(a), f(a + h / 2), f(b)];
    const C = (2 * (fb - fa - 2 * (fm - fa))) / (h * h);
    const B = (fb - fa) / h - C * h;
    const q = (x) => fa + x * (B + x * C);
    const err = Math.max(Math.abs(q(h / 4) - f(a + h / 4)), Math.abs(q((3 * h) / 4) - f(a + (3 * h) / 4)));
    if (err > tol && prof < 16 && h > 1e-4) {
      partir(a, a + h / 2, prof + 1);
      partir(a + h / 2, b, prof + 1);
    } else piezas.push({ a, fa, B, C });
  };
  for (let i = 0; i < bordes.length - 1; i++) partir(bordes[i], bordes[i + 1], 0);
  const x = variable;
  const pieza = (p) => (Math.abs(p.C) < 1e-12 ? `${f9(p.fa)}+${menos(x, p.a)}*(${f9(p.B)})` : `${f9(p.fa)}+${menos(x, p.a)}*(${f9(p.B)}+${menos(x, p.a)}*(${f9(p.C)}))`);
  const ultimo = { a: hasta, fa: f(hasta), B: pendienteFinal, C: 0 };
  const todas = [...piezas, ultimo];
  const arbol = (lo, hi) => {
    if (lo === hi) return pieza(todas[lo]);
    const mid = (lo + hi) >> 1;
    return `if(lt(${x},${f9(todas[mid + 1].a)}),${arbol(lo, mid)},${arbol(mid + 1, hi)})`;
  };
  return arbol(0, todas.length - 1);
}

/**
 * Segundo del bruto (desde el principio del bruto) que se ve en el segundo `t` del clip, como
 * expresión exacta: la integral de la velocidad, un polinomio por cada tramo entre claves.
 */
export function expresionFuente(c, variable = 't') {
  const m = mapaVelocidad(c);
  if (!m) return `(${n(c.in)}+${variable}*${n(factorConstante(c))})`;
  const u0 = tiempoDeMapa(m, c.in);
  const t = m.u.map((u) => u - u0);
  const N = m.s.length - 1;
  const x = variable;
  const tramo = (i) => {
    const D = m.u[i + 1] - m.u[i];
    const w = `(${menos(x, t[i])}/${f9(D)})`;
    if (esCurvaNueva(m.g[i + 1])) return `${f9(m.s[i])}+${menos(x, t[i])}*${f9(m.v[i])}+(${f9((m.v[i + 1] - m.v[i]) * D)})*${enParte(3, w, (u) => integralCurva(m.g[i + 1], u), 1e-6)}`;
    const G = m.g[i + 1] === 'lineal' ? `${w}*${w}/2` : `${w}*${w}*${w}*(1-${w}/2)`;
    return `${f9(m.s[i])}+${menos(x, t[i])}*${f9(m.v[i])}+(${f9((m.v[i + 1] - m.v[i]) * D)})*${G}`;
  };
  const piezas = [`${f9(m.s[0])}+${menos(x, t[0])}*${f9(m.v[0])}`];
  for (let i = 0; i < N; i++) piezas.push(tramo(i));
  piezas.push(`${f9(m.s[N])}+${menos(x, t[N])}*${f9(m.v[N])}`);
  const arbol = (lo, hi) => {
    if (lo === hi) return piezas[lo];
    const mid = (lo + hi) >> 1;
    // La pieza j (j ≥ 1) empieza en t[j − 1].
    return `if(lt(${x},${f9(t[mid])}),${arbol(lo, mid)},${arbol(mid + 1, hi)})`;
  };
  return `(${arbol(0, piezas.length - 1)})`;
}

/**
 * Cadena de atempo para cambiar la velocidad del audio sin cambiar el tono: cada etapa entre
 * 0,5 y 2 (lo que atempo hace sin artefactos). [] si no cambia nada.
 */
export function cadenaAtempo(factor) {
  let k = Number(factor) || 1;
  if (Math.abs(k - 1) < 1e-6) return [];
  const out = [];
  while (k > 2 + 1e-9) {
    out.push(2);
    k /= 2;
  }
  while (k < 0.5 - 1e-9) {
    out.push(0.5);
    k /= 0.5;
  }
  if (Math.abs(k - 1) > 1e-6) out.push(k);
  return out.map((x) => `atempo=${Number(x.toFixed(6))}`);
}

/**
 * Audio con claves de velocidad: el tempo de cada trozo de `paso` s del bruto (desde el `in`) es la
 * velocidad media en ese trozo (Δbruto / Δmontaje), así cada trozo dura en el montaje lo que dice
 * la curva. [{ T, tempo }] solo donde cambia.
 */
export function tempoPorTramos(c, paso = 0.01) {
  const L = largoFuente(c);
  const out = [];
  const nT = Math.max(1, Math.ceil(L / paso - 1e-6));
  let antes = localDeFuente(c, c.in);
  for (let i = 0; i < nT; i++) {
    const a = i * paso;
    const b = Math.min(L, (i + 1) * paso);
    const u = localDeFuente(c, c.in + b);
    const tempo = (b - a) / Math.max(1e-9, u - antes);
    antes = u;
    if (!out.length || Math.abs(tempo / out[out.length - 1].tempo - 1) > 1e-5) out.push({ T: a, tempo });
  }
  return out;
}

let rubberband = null;
/** El ffmpeg tiene rubberband (el de ffmpeg-static sí). */
export function hayRubberband() {
  if (rubberband === null) {
    try {
      rubberband = /\brubberband\b/.test(execFileSync(FFMPEG, ['-hide_banner', '-filters'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    } catch {
      rubberband = false;
    }
  }
  return rubberband;
}

/**
 * Expresión (en t = segundos desde el principio del clip) de una propiedad con keyframes. Con la
 * velocidad cambiando, los keyframes se interpolan en el segundo del bruto, como valorEn en la
 * vista previa: el segundo del bruto (expresionFuente) se guarda en la variable 1 (st/ld).
 */
export function expresionClave(c, prop, base) {
  if (velocidadVariable(c) && c.claves?.[prop]?.length) return expresionClaveBruto(c, prop);
  const ks = (c.claves?.[prop] || []).map((k) => ({ t: localDeFuente(c, k.t), v: k.v, curva: k.curva }));
  if (!ks.length) return n(c[prop] ?? base);
  let e = n(ks[ks.length - 1].v);
  for (let i = ks.length - 2; i >= 0; i--) {
    const a = ks[i];
    const b = ks[i + 1];
    const d = Math.max(1e-4, b.t - a.t);
    if (esCurvaNueva(b.curva)) {
      e = `if(lt(t,${f9(finTramo(b))}),${tramoNuevo(prop, a, b, 't')},${e})`;
      continue;
    }
    const u = `clip((t-${n(a.t)})/${n(d)},0,1)`;
    const curva = curvaFf(b.curva, u);
    e = `if(lt(t,${n(b.t)}),${n(a.v)}+(${n(b.v - a.v)})*${curva},${e})`;
  }
  return `if(lt(t,${n(ks[0].t)}),${n(ks[0].v)},${e})`;
}

/** pesoCurva (shared/modelo.mjs) como expresión de ffmpeg. */
const curvaFf = (curva, u) => (curva === 'lineal' ? u : curva === 'frena' ? `(1-(1-${u})*(1-${u})*(1-${u}))` : `(${u})*(${u})*(3-2*(${u}))`);

/** Una función de 0 a 1 (la de shared/, evaluada aquí) como expresión de ffmpeg: `x` se guarda en la variable `v` una sola vez. */
const enParte = (v, x, f, tol) => `if(gte(st(${v},clip(${x},0,1)),0),${expresionTiempo(f, { hasta: 1, pendienteFinal: 0, variable: `ld(${v})`, tol })},0)`;
/** Hasta dónde llega un tramo: el que mantiene salta con el mismo margen que valorEn. */
const finTramo = (b) => (b.curva === 'mantener' ? b.t - MARGEN_SALTO : b.t);
/** Tramo con tiradores o que mantiene: la misma cuenta que valorEn (pesoCurva + limitarValor), no otra. */
function tramoNuevo(prop, a, b, x) {
  if (b.curva === 'mantener' || Math.abs(b.v - a.v) < 1e-9) return f9(a.v);
  const tol = prop === 'giro' ? 1e-3 : 1e-5;
  return enParte(2, `${menos(x, a.t)}/${f9(Math.max(1e-6, b.t - a.t))}`, (u) => limitarValor(prop, a.v + (b.v - a.v) * pesoCurva(b.curva, u)), tol);
}

function expresionClaveBruto(c, prop) {
  const ks = c.claves[prop];
  let e = f9(ks[ks.length - 1].v);
  for (let i = ks.length - 2; i >= 0; i--) {
    const a = ks[i];
    const b = ks[i + 1];
    const d = Math.max(1e-6, b.t - a.t);
    if (esCurvaNueva(b.curva)) {
      e = `if(lt(ld(1),${f9(finTramo(b))}),${tramoNuevo(prop, a, b, 'ld(1)')},${e})`;
      continue;
    }
    const u = `clip(${menos('ld(1)', a.t)}/${f9(d)},0,1)`;
    const curva = curvaFf(b.curva, u);
    e = `if(lt(ld(1),${f9(b.t)}),${f9(a.v)}+(${f9(b.v - a.v)})*${curva},${e})`;
  }
  return `if(lt(st(1,${expresionFuente(c, 't')}),${f9(ks[0].t)}),${f9(ks[0].v)},${e})`;
}

/**
 * El encuadre va fotograma a fotograma: lo pegado a un punto del vídeo (shared/seguimiento.mjs), que con las
 * posiciones a píxeles pares de `overlay` temblaría encima de lo que sigue, y lo que lleva más keyframes de los
 * que admite una expresión de ffmpeg (100 «if» uno dentro de otro).
 */
const porMuestras = (c) => !!c.siguePunto || ['escala', 'x', 'y', 'giro'].some((k) => c.claves?.[k]?.length > 90);

/**
 * Transformación libre (giro libre, estirado, perspectiva, recorte) de un clip de vídeo o imagen:
 * filtros que van detrás del giro y los volteos (filtrosGiro) y dejan un fotograma W×H con
 * transparencia (o gris con negro fuera, `gris`, para la máscara de la persona). Se recorta del
 * bruto lo visible, se estira a W×H con un borde transparente de 2 px y `perspective` (en sentido
 * destino) manda sus esquinas a donde las pone la matriz de la vista previa
 * (shared/transformar.mjs). Con keyframes, las esquinas son expresiones del tiempo (`tiempo` =
 * segundos desde el principio del clip; por defecto in/fps). null = no se ve nada en el lienzo.
 */
export function geometriaLibre(c, m, { W, H, fps, gris = false, tiempo = null, desde = 0 }) {
  if (tieneClavesLibres(c) || porMuestras(c)) return geometriaMuestreada(c, m, { W, H, fps, gris, desde });
  const g = dimsGiradas(m, c);
  const animado = tieneClaves(c);
  const pad = 2;
  const p0 = parametrosMedio(m, c, W, H);
  let rect = rectVisible(c);
  // Sin keyframes, solo la parte del bruto que cae en el lienzo: con zoom no se pierde resolución.
  if (!animado) rect = zonaVisible(matrizLibre(p0), rect, W, H);
  if (!rect) return null;
  const x0 = Math.max(0, Math.min(g.ancho - 2, Math.floor(rect.u0 * g.ancho)));
  const x1 = Math.max(x0 + 2, Math.min(g.ancho, Math.ceil(rect.u1 * g.ancho)));
  const y0 = Math.max(0, Math.min(g.alto - 2, Math.floor(rect.v0 * g.alto)));
  const y1 = Math.max(y0 + 2, Math.min(g.alto, Math.ceil(rect.v1 * g.alto)));
  const r = { u0: x0 / g.ancho, u1: x1 / g.ancho, v0: y0 / g.alto, v1: y1 / g.alto };
  const iw = W - 2 * pad;
  const ih = H - 2 * pad;
  const par = (x) => Math.max(2, Math.round(x / 2) * 2);
  const f = [`crop=${x1 - x0}:${y1 - y0}:${x0}:${y0}`];
  let puntos;
  if (!animado) {
    const pts = puntosPerspectiva(matrizLibre(p0), r, W, H, pad);
    if (!pts) return null;
    // Si sale mucho más pequeño que el lienzo, se reduce antes (perspective no filtra al encoger).
    const qw = Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]));
    const qh = Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1]));
    if (qw < iw * 0.7 || qh < ih * 0.7) f.push(`scale=${par(Math.min(iw, qw))}:${par(Math.min(ih, qh))}:flags=area`);
    puntos = pts.map(([x, y]) => [n(x), n(y)]);
  } else {
    // En perspective, `in` ya vale 1 en el primer fotograma (comprobado con ffmpeg 6.1): (in-1).
    const T = (e) => e.replace(/\bt\b/g, tiempo || `((in-1)/${fps})`);
    const e = T(expresionClave(c, 'escala', 1));
    const ex = T(expresionClave(c, 'x', 0));
    const ey = T(expresionClave(c, 'y', 0));
    const gi = T(expresionClave(c, 'giro', 0));
    const co = `cos((${gi})*PI/180)`;
    const si = `sin((${gi})*PI/180)`;
    const [sx, sy] = [c.escalaX ?? 1, c.escalaY ?? 1];
    puntos = anclasLocales(p0, r, W, H, pad).map(([ax, ay]) => {
      const A = `(${e})*${n(sx * ax)}`;
      const B = `(${e})*${n(sy * ay)}`;
      return [`${n(W / 2)}+(${ex})*${W}+${co}*${A}-${si}*${B}`, `${n(H / 2)}+(${ey})*${H}+${si}*${A}+${co}*${B}`];
    });
  }
  f.push(`scale=${iw}:${ih}:flags=bicubic`, `format=${gris ? 'gray' : 'yuva444p'}`);
  const mk = gris ? null : mascaraEsquinas(c, m, r, { W, H, iw, ih });
  if (mk) f.push(mk);
  f.push(`pad=${W}:${H}:${pad}:${pad}:color=${gris ? 'black' : 'black@0'}`);
  f.push(`perspective=${puntos.map(([x, y], i) => `x${i}='${x}':y${i}='${y}'`).join(':')}:sense=destination:interpolation=cubic${animado ? ':eval=frame' : ''}`);
  return f;
}

/**
 * Esquinas redondeadas (radio del clip, ⌘T): máscara de la parte del contenido `r` estirada a
 * iw×ih, con el radio en px del lienzo pasado a px estirados (elíptico si se estira distinto) y
 * solo en las esquinas de verdad del contenido (no en los bordes que recorta el lienzo). El tamaño
 * de referencia es el del primer fotograma del clip, como la vista previa. null = sin esquinas.
 * Va en la cadena como un objeto { mascara, w, h }: el grafo lo cambia por un alphamerge.
 */
export function mascaraEsquinas(c, m, r, { W, H, iw, ih }) {
  const R = radioEnLienzo(c, W, H);
  if (!(R > 0.25)) return null;
  const p = parametrosMedio(m, encuadreEn(c, 0), W, H);
  const anchoL = Math.max(1, (r.u1 - r.u0) * p.bw * Math.abs(p.sx));
  const altoL = Math.max(1, (r.v1 - r.v0) * p.bh * Math.abs(p.sy));
  const rx = Math.min(iw / 2, (R * iw) / anchoL);
  const ry = Math.min(ih / 2, (R * ih) / altoL);
  const v = rectVisible(c);
  const g = dimsGiradas(m, c);
  const tol = (x) => 1.5 / x;
  const [izq, der, arr, aba] = [Math.abs(r.u0 - v.u0) < tol(g.ancho), Math.abs(r.u1 - v.u1) < tol(g.ancho), Math.abs(r.v0 - v.v0) < tol(g.alto), Math.abs(r.v1 - v.v1) < tol(g.alto)];
  const esq = (si) => (si ? { rx, ry } : { rx: 0, ry: 0 });
  const radios = [esq(izq && arr), esq(der && arr), esq(der && aba), esq(izq && aba)];
  if (radios.every((x) => !x.rx)) return null;
  return { mascara: geqEsquinas(iw, ih, radios), w: iw, h: ih };
}

/**
 * Serie de valores por fotograma (0, 1, 2…) como expresión de ffmpeg de la variable `i`: tramos
 * rectos que se separan de los valores menos de `tol`, en un árbol de if (se evalúa una vez por
 * fotograma, no por píxel). En los fotogramas, el valor exacto.
 */
export function expresionSerie(vals, i, tol = 0.02) {
  const tramos = [];
  let a = 0;
  while (a < vals.length) {
    let b = a + 1;
    // Se alarga el tramo mientras la recta de a a b pase cerca de todos los de en medio.
    while (b < vals.length) {
      const k = (vals[b] - vals[a]) / (b - a);
      let ok = true;
      for (let j = a + 1; j < b && ok; j++) ok = Math.abs(vals[a] + k * (j - a) - vals[j]) <= tol;
      if (!ok) break;
      b++;
    }
    const fin = Math.max(a, b - 1);
    tramos.push({ a, va: vals[a], k: fin > a ? (vals[fin] - vals[a]) / (fin - a) : 0 });
    a = fin + 1 > a ? fin + 1 : a + 1;
  }
  const hoja = (t) => (Math.abs(t.k) < 1e-9 ? n(t.va) : `${n(t.va)}+${menos(i, t.a)}*${f9(t.k)}`);
  const arbol = (lo, hi) => {
    if (lo === hi) return hoja(tramos[lo]);
    const mid = (lo + hi) >> 1;
    return `if(lt(${i},${tramos[mid + 1].a - 0.5}),${arbol(lo, mid)},${arbol(mid + 1, hi)})`;
  };
  return arbol(0, tramos.length - 1);
}

/**
 * Transformación libre con keyframes de recorte o de perspectiva. Se calcula en cada fotograma del
 * clip lo mismo que la vista previa (encuadreEn + matrizMedio de shared/transformar.mjs) y se pasa
 * a ffmpeg como series por fotograma: con el recorte animado, un primer `perspective` (en sentido
 * fuente) estira lo visible del bruto a todo el fotograma; después, como geometriaLibre, borde
 * transparente y `perspective` en sentido destino a las esquinas de cada fotograma. `desde` =
 * segundo del clip del primer fotograma que llega (en la máscara de la persona, el del tramo).
 * `estados` = lo que mueve al clip en cada fotograma ya colocado (electron/movimiento.mjs) y `margen`
 * = px de más alrededor del lienzo: sale un fotograma de W + 2·margen × H + 2·margen.
 * `sub` (desenfoque de movimiento, electron/borroso.mjs) = dónde está el clip al abrirse el obturador en cada
 * fotograma de un tramo: de los `fotogramas` que llegan solo salen esos.
 */
export function geometriaMuestreada(c, m, { W, H, fps, gris = false, desde = 0, estados = null, margen = 0, sub = null, fotogramas = 0 }) {
  const g = dimsGiradas(m, c);
  const pad = 2;
  const nF = sub ? fotogramas : estados ? estados.length + 1 : Math.max(1, Math.ceil(c.dur * fps - desde * fps - 1e-6) + 1);
  const [W2, H2] = [W + 2 * margen, H + 2 * margen];
  const recorteAnimado = !!c.claves?.recorte?.length;
  // Sin recorte animado, el recorte (fijo) se hace con crop como siempre.
  const fijo = recorteAnimado ? { u0: 0, u1: 1, v0: 0, v1: 1 } : rectVisible(c);
  const x0 = Math.max(0, Math.min(g.ancho - 2, Math.floor(fijo.u0 * g.ancho)));
  const x1 = Math.max(x0 + 2, Math.min(g.ancho, Math.ceil(fijo.u1 * g.ancho)));
  const y0 = Math.max(0, Math.min(g.alto - 2, Math.floor(fijo.v0 * g.alto)));
  const y1 = Math.max(y0 + 2, Math.min(g.alto, Math.ceil(fijo.v1 * g.alto)));
  const rFijo = { u0: x0 / g.ancho, u1: x1 / g.ancho, v0: y0 / g.alto, v1: y1 / g.alto };
  const fuente = Array.from({ length: 8 }, () => []); // recorte: esquinas en px del bruto (orden de ffmpeg)
  const destino = Array.from({ length: 8 }, () => []);
  let algo = false;
  const colocar = (M, r) => {
    const pts = puntosPerspectiva(M, r, W2, H2, pad);
    if (pts) algo = true;
    // Detrás del horizonte en este fotograma: fuera del lienzo (no se ve).
    (pts || [[-4 * W, -4 * H], [-4 * W + 2, -4 * H], [-4 * W, -4 * H + 2], [-4 * W + 2, -4 * H + 2]]).forEach(([x, y], j) => {
      destino[2 * j].push(x);
      destino[2 * j + 1].push(y);
    });
  };
  for (let k = 0; k < nF; k++) {
    const e = encuadreEn(c, desde + k / fps);
    const r = recorteAnimado ? rectVisible(e) : rFijo;
    if (recorteAnimado) {
      [[r.u0, r.v0], [r.u1, r.v0], [r.u0, r.v1], [r.u1, r.v1]].forEach(([u, v], j) => {
        fuente[2 * j].push(u * g.ancho);
        fuente[2 * j + 1].push(v * g.alto);
      });
    }
    if (sub) continue;
    const M0 = matrizMedio(m, e, W, H);
    const mov = estados?.[Math.min(k, estados.length - 1)].M;
    colocar(estados ? encadenar(traslacion(margen, margen), mov, M0) : M0, r);
  }
  sub?.Ms.forEach((M, k) => colocar(encadenar(traslacion(margen, margen), M), recorteAnimado ? rectVisible(encuadreEn(c, (sub.desdeF + k) / fps)) : rFijo));
  if (!algo) return null;
  const i = '(in-1)';
  const f = [`crop=${x1 - x0}:${y1 - y0}:${x0}:${y0}`];
  if (recorteAnimado) {
    f.pop();
    f.push(`perspective=${fuente.map((v, j) => `${j % 2 ? 'y' : 'x'}${j >> 1}='${expresionSerie(v, i)}'`).join(':')}:sense=source:interpolation=cubic:eval=frame`);
  }
  if (estados || sub) {
    // Un logo pequeño: se reduce antes a lo más grande que llega a verse (perspective no filtra al encoger).
    const lado = (a, b) => destino[2 * a].map((x, k) => Math.hypot(x - destino[2 * b][k], destino[2 * a + 1][k] - destino[2 * b + 1][k]));
    const antes = reducirAntes([...lado(0, 1), ...lado(2, 3)], [...lado(0, 2), ...lado(1, 3)], W2 - 2 * pad, H2 - 2 * pad);
    if (antes) f.push(antes);
  }
  f.push(`scale=${W2 - 2 * pad}:${H2 - 2 * pad}:flags=bicubic`, `format=${gris ? 'gray' : 'yuva444p'}`);
  const mk = gris ? null : mascaraEsquinas(c, m, recorteAnimado ? rectVisible(encuadreEn(c, 0)) : rFijo, { W, H, iw: W2 - 2 * pad, ih: H2 - 2 * pad });
  if (mk) f.push(mk);
  f.push(`pad=${W2}:${H2}:${pad}:${pad}:color=${gris ? 'black' : 'black@0'}`);
  if (sub) f.push(`trim=start_frame=${sub.desdeF - Math.round(desde * fps)}:end_frame=${sub.desdeF - Math.round(desde * fps) + sub.N}`, `settb=1/${fps}`, 'setpts=N');
  f.push(`perspective=${destino.map((v, j) => `${j % 2 ? 'y' : 'x'}${j >> 1}='${expresionSerie(v, i)}'`).join(':')}:sense=destination:interpolation=cubic:eval=frame`);
  return f;
}

/**
 * Máscara (lum de geq en un fotograma W×H) de una zona de desenfoque fija: el rectángulo `r`
 * (fracciones del lienzo) con esquinas de radio `R` px, suavizado en 1 px; fuera, negro.
 */
export function geqZona(W, H, r, R) {
  const f = (x) => Number(x).toFixed(3);
  const [x0, y0, x1, y1] = [r.x * W, r.y * H, (r.x + r.w) * W, (r.y + r.h) * H];
  const rr = Math.max(0, Math.min(R, (x1 - x0) / 2, (y1 - y0) / 2));
  // Distancia con signo al rectángulo redondeado (negativa dentro), en px.
  const qx = `(abs(X+0.5-${f((x0 + x1) / 2)})-${f((x1 - x0) / 2 - rr)})`;
  const qy = `(abs(Y+0.5-${f((y0 + y1) / 2)})-${f((y1 - y0) / 2 - rr)})`;
  const d = `(hypot(max(${qx},0),max(${qy},0))+min(max(${qx},${qy}),0)-${f(rr)})`;
  return `255*clip(0.5-${d},0,1)`;
}

// Capas RGB sobre el vídeo (YUV bt709) y vuelta, siempre con su matriz: la que pone ffmpeg por su cuenta es la de
// definición estándar y cambia los colores.
const A_VIDEO = aVideo('yuva444p');
const A_VIDEO_OPACO = aVideo('yuv444p');
const DE_VIDEO = aRgb(false, 8);

/**
 * Un recorte (`crop=ancho:alto:x:y`, en números) al píxel. Con el color a la mitad (4:2:0), crop redondea a pares y la
 * imagen se corre una fracción de píxel; con `exact`, desde una columna impar lee el color desalineado: en lo que da el
 * chip (nv12, p010) cambia el azul por el rojo, y en los brutos de 10 bits sale cualquier cosa. Por eso, desde un sitio
 * impar, primero se recorta por el par de antes, se pasa a color entero y ahí se afina.
 */
export function recorteExacto(crop) {
  const [w, h, x, y] = crop.slice('crop='.length).split(':').map(Number);
  if (![w, h, x, y].every(Number.isInteger)) return [crop];
  const [dx, dy] = [x % 2, y % 2];
  if (!dx && !dy) return [`${crop}:exact=1`];
  const par = (n) => n + (n % 2);
  return [`crop=${par(w + dx)}:${par(h + dy)}:${x - dx}:${y - dy}:exact=1`, 'format=yuv444p10le', `crop=${w}:${h}:${dx}:${dy}:exact=1`];
}

const esCubo = (look) => /\.cube$/i.test(look || '');
/**
 * El color de un clip: su look y lo corregido a mano. El LUT y la corrección se hacen en RGB, y el RGB tiene que
 * ser el del vídeo (bt709), como en el visor: con el que hace ffmpeg por su cuenta, un rojo puro salía con verde y
 * los colores vivos cambiaban solo en el vídeo exportado. Un .ffgraph va tal cual: es suyo decidir en qué trabaja, y
 * su vista previa la hace ffmpeg con la misma cadena. `imagen`: las fotos ya llegan en RGB. `alfa`: con transparencia.
 */
export function filtrosDeColor(c, look, { imagen = false, alfa = false } = {}) {
  const mano = filtrosColor(c.color);
  const enRgb = [...(look && esCubo(c.look) ? [look] : []), ...mano];
  if (imagen || !enRgb.length) return [look, ...mano].filter(Boolean);
  // (el rango, el que diga el bruto: los hay de rango completo)
  const entra = `scale=in_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=gbr${alfa ? 'a' : ''}p10le`;
  return [...(look && !esCubo(c.look) ? [look] : []), entra, ...enRgb, aVideo(alfa ? 'yuva444p10le' : 'yuv444p10le')];
}
/** La cadena de un look para la copia ligera de un vídeo (vista previa). */
export const lookEnVideo = (ruta) => {
  const look = leerLook(ruta);
  return look && filtrosDeColor({ look: ruta }, look).join(',');
};

/** Lee un .ffgraph de resources/looks («[in]…[out]») y devuelve solo la cadena de filtros. */
export function leerLook(ruta) {
  if (!ruta) return null;
  if (!esLook(ruta)) throw new Error('Un look es un archivo .cube o .ffgraph de este Mac.');
  if (/\.cube$/i.test(ruta)) return `lut3d=file=${valorGrafo(ruta)}`;
  const txt = fs.readFileSync(archivoLocal(ruta), 'utf8').trim();
  const m = txt.match(/^\[in\]([\s\S]*)\[out\]$/);
  return comprobarLook((m ? m[1] : txt).trim());
}

/**
 * Construye las entradas, el grafo y los mapas. Función pura salvo leer los looks.
 * @param {object} proyecto
 * @param {{limpia?: boolean, rutaMedio?: (m) => string}} op
 */
/**
 * Capa de la persona (texto detrás del cuerpo): en cada tramo con subtítulos, el clip que se ve
 * arriba, recortado con su silueta y colocado igual que en la capa de vídeo; transparente fuera.
 */
// Los .MTS/.M2TS de cámara (MPEG-TS entrelazado) no se dejan saltar con precisión: con -ss
// ffmpeg da varios fotogramas congelados y ~0,3 s más tarde. Para el vídeo de esos brutos se
// lee desde el principio y se recorta en el grafo (lo mismo que hace el proxy de la vista previa).
const esTS = (ruta) => /\.(mts|m2ts|ts)$/i.test(ruta || '');
/**
 * Dónde empezar a leer el bruto para que el primer fotograma sea el que se ve en `desde`: el que
 * empezó en floor(desde·fps)/fps (como la vista previa, que enseña el fotograma que contiene ese
 * segundo), un cuarto de fotograma antes por el redondeo. Sin esto, con el punto de entrada a mitad
 * de un fotograma del bruto (in = 6,18 a 25 fps), ffmpeg empezaba en el siguiente y la exportación
 * iba un fotograma por delante de la vista previa.
 */
export function inicioFotograma(desde, fpsFuente) {
  if (!(fpsFuente > 0)) return desde;
  const f = Math.floor(desde * fpsFuente + 1e-6);
  return Math.max(0, f / fpsFuente - 0.25 / fpsFuente);
}

/** Entrada de vídeo desde `desde` durante `d`: args de -i y el filtro que va delante en la cadena. */
export function entradaVideo(ruta, desde, d, fpsFuente = 0) {
  const ini = inicioFotograma(desde, fpsFuente);
  const dd = d + (desde - ini);
  // Segundo del bruto del primer fotograma que llega: el que contiene `desde`.
  const inicio = fpsFuente > 0 ? Math.floor(desde * fpsFuente + 1e-6) / fpsFuente : desde;
  if (!esTS(ruta)) return { args: ['-ss', n(ini), '-t', n(dd), '-i', ruta], pre: 'setpts=PTS-STARTPTS', inicio };
  return {
    args: ['-t', n(ini + dd + 0.5), '-i', ruta],
    pre: `setpts=PTS-STARTPTS,trim=start=${n(ini)}:duration=${n(dd + 0.1)},setpts=PTS-STARTPTS`,
    inicio,
  };
}

/**
 * Máscara de la persona (gris, del tamaño del lienzo) para los tramos con texto detrás del cuerpo.
 * Los píxeles de la persona salen del vídeo ya montado, no de otra lectura del bruto: con dos
 * lecturas, el paso de 29,97 a 30 fps elegía a veces fotogramas distintos y la persona salía
 * doble al moverse (fantasma).
 */
function mascaraPersona(proyecto, { tramos, siluetas }, { W, H, fps, total, entradas, filtros, sig, origen = 0, dirTmp }) {
  const par = (x) => Math.round(x / 2) * 2;
  const segs = [];
  // Con `origen` (exportación por trozos) la tira empieza en ese segundo del montaje.
  let t = origen;
  const hueco = (d) => {
    if (d < 0.5 / fps) return;
    const et = `pg${sig()}`;
    filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(d)},format=gray,setsar=1[${et}]`);
    segs.push(et);
  };
  let alguno = false;
  // Bordes de cada tramo en fotogramas exactos: si no, al encadenar los tramos cada uno
  // redondea su duración y la persona se desfasa del vídeo (sale doble al moverse).
  const aF = (x) => Math.round(x * fps) / fps;
  for (const tr of tramos) {
    const c = normalizarVelocidad(tr.clip);
    const a = Math.max(aF(tr.a), t);
    const b = aF(tr.b);
    const m = proyecto.medios[c.medio];
    const s = siluetas[`${m.clave}-r${(((c.rot ?? 0) % 360) + 360) % 360}`];
    // Con velocidad (constante o con claves) y keyframes, la silueta pasa por la misma cadena que el vídeo.
    // Un solo fotograma también vale (b − a puede quedar una milésima por debajo de 1/fps).
    if (!s || b - a < 0.5 / fps) continue;
    hueco(a - t);
    const d = b - a;
    const nf = Math.max(1, Math.round(d * fps));
    // Segundo del bruto en el que empieza el tramo (con velocidad, el que se ve ahí).
    const local0 = a - c.start;
    const desde = fuenteEn(c, local0);
    const remapeo = remapeoVelocidad(c, desde);
    const g = dimsGiradas(m, c);
    const im = entradas.length;
    entradas.push(['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${s.w}x${s.h}`, '-framerate', String(s.fps), '-i', s.ruta]);
    const et = `ps${sig()}`;
    // Con máscaras, la persona solo está donde se ve su clip.
    const poner = () => {
      if (!hayMascaraClip(c)) return segs.push(et);
      const m = ponerMascaras(mascarasPorFotogramas(proyecto, c, Math.round(local0 * fps), nf, fps), { W, H, fps, N: nf, filtros, entradas, sig, dirTmp });
      const [a, b, r] = [`pn${sig()}`, `pn${sig()}`, `pn${sig()}`];
      filtros.push(`[${et}]format=gbrp,settb=1/${fps},setpts=N[${a}];[${m}]format=gbrp,trim=end_frame=${nf}[${b}];[${a}][${b}]blend=all_mode=multiply,extractplanes=g,setsar=1[${r}]`);
      segs.push(r);
    };
    // La silueta es pequeña (256 px): se lleva al tiempo del montaje y se escala al tamaño del bruto.
    const fuente = [
      `[${im}:v]trim=start=${n(desde)}:duration=${n(fuenteEn(c, local0 + d) - desde + 0.2)}`,
      'setpts=PTS-STARTPTS',
      // Congelado: la silueta de ese fotograma, quieta todo el tramo.
      c.congelado ? `trim=end_frame=1,loop=loop=${Math.ceil((nf * s.fps) / fps) + 8}:size=1,setpts=N/(${s.fps}*TB)` : null,
      remapeo,
      `framerate=fps=${fps}:interp_start=0:interp_end=255`,
      `scale=${m.ancho}:${m.alto}:flags=bicubic`,
      ...filtrosGiro(c),
    ].filter(Boolean).join(',');
    const estados = estadosMedio(proyecto, c, m, { W, H, fps, desdeF: Math.round(local0 * fps), N: nf });
    if (libre(c) || estados || c.fondo || porMuestras(c) || dejaHueco(c, m, { W, H, fps })) {
      // Transformación libre, entrada o salida: la silueta pasa por la misma geometría que el vídeo.
      const geo = estados ? geometriaMuestreada(c, m, { W, H, fps, gris: true, desde: local0, estados }) : geometriaLibre(c, m, { W, H, fps, gris: true, tiempo: `((in-1)/${fps}+${n(local0)})`, desde: local0 });
      if (!geo) {
        entradas.pop();
        hueco(d);
        t = b;
        continue;
      }
      const [sc, bg] = [`pl${sig()}`, `pm${sig()}`];
      filtros.push(`${fuente},${geo.join(',')},format=gray,setsar=1[${sc}]`);
      filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n((nf + 2) / fps)},format=gray,setsar=1[${bg}]`);
      filtros.push(`[${bg}][${sc}]overlay=x=0:y=0:eof_action=repeat:format=auto,format=gray,gblur=sigma=1.2,setsar=1,trim=end_frame=${nf},setpts=PTS-STARTPTS[${et}]`);
      poner();
      alguno = true;
      t = b;
      continue;
    }
    if (tieneClaves(c)) {
      // Keyframes (p. ej. «Seguir la cara»): misma colocación que el vídeo en construirGrafo. Las
      // expresiones van en segundos del clip y esta tira empieza en el tramo: t → t + local0.
      const cubrir0 = Math.max(W / g.ancho, H / g.alto);
      const desplazar = (e, x) => e.replace(/\bt\b/g, x);
      const tt = `(t+${n(local0)})`;
      const [sc, bg] = [`pk${sig()}`, `pb${sig()}`];
      filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n((nf + 2) / fps)},format=gray,setsar=1[${bg}]`);
      if (c.claves?.escala?.length > 1) {
        const Sw = par(g.ancho * cubrir0);
        const Sh = par(g.alto * cubrir0);
        const T = (e) => desplazar(e, `(in/${fps}+${n(local0)})`);
        const [e, X, Y] = [T(expresionClave(c, 'escala', 1)), T(expresionClave(c, 'x', 0)), T(expresionClave(c, 'y', 0))];
        const L = `((${Sw}*(${e})-${W})/2-(${X})*${W})/(${e})`;
        const A = `((${Sh}*(${e})-${H})/2-(${Y})*${H})/(${e})`;
        const R = `(${L}+${W}/(${e}))`;
        const B = `(${A}+${H}/(${e}))`;
        filtros.push(
          `${fuente},scale=${Sw}:${Sh}:flags=bicubic,` +
            `perspective=x0='${L}':y0='${A}':x1='${R}':y1='${A}':x2='${L}':y2='${B}':x3='${R}':y3='${B}':sense=source:interpolation=cubic:eval=frame,` +
            `scale=${W}:${H}:flags=bicubic,format=gray,setsar=1[${sc}]`,
        );
        filtros.push(`[${bg}][${sc}]overlay=x=0:y=0:eof_action=repeat:format=auto,format=gray,gblur=sigma=1.2,setsar=1,trim=end_frame=${nf},setpts=PTS-STARTPTS[${et}]`);
      } else {
        const esc = desplazar(expresionClave(c, 'escala', 1), tt);
        const ex = desplazar(expresionClave(c, 'x', 0), tt);
        const ey = desplazar(expresionClave(c, 'y', 0), tt);
        filtros.push(
          `${fuente},scale=w='max(2,trunc(${n(g.ancho * cubrir0)}*(${esc})/2)*2)':h='max(2,trunc(${n(g.alto * cubrir0)}*(${esc})/2)*2)':eval=frame:flags=bicubic,format=gray[${sc}]`,
        );
        filtros.push(
          `[${bg}][${sc}]overlay=x='(W-w)/2+(${ex})*W':y='(H-h)/2+(${ey})*H':eval=frame:eof_action=repeat:format=auto,format=gray,gblur=sigma=1.2,setsar=1,trim=end_frame=${nf},setpts=PTS-STARTPTS[${et}]`,
        );
      }
      poner();
      alguno = true;
      t = b;
      continue;
    }
    const cubrir = Math.max(W / g.ancho, H / g.alto) * (c.escala ?? 1);
    const sw = Math.max(2, par(g.ancho * cubrir));
    const sh = Math.max(2, par(g.alto * cubrir));
    const px = par((W - sw) / 2 + (c.x ?? 0) * W);
    const py = par((H - sh) / 2 + (c.y ?? 0) * H);
    const cx = Math.max(0, -px);
    const cy = Math.max(0, -py);
    const cw = Math.min(sw - cx, W - Math.max(0, px));
    const ch = Math.min(sh - cy, H - Math.max(0, py));
    if (cw < 2 || ch < 2) {
      entradas.pop();
      hueco(d);
      t = b;
      continue;
    }
    const geo = [
      `crop=${Math.max(2, Math.floor(cw / cubrir))}:${Math.max(2, Math.floor(ch / cubrir))}:${Math.floor(cx / cubrir)}:${Math.floor(cy / cubrir)}`,
      `scale=${Math.floor(cw / 2) * 2}:${Math.floor(ch / 2) * 2}:flags=bicubic`,
    ];
    filtros.push(
      `${fuente},${geo.join(',')},gblur=sigma=1.2,format=gray,` +
        `pad=${W}:${H}:${Math.max(0, px)}:${Math.max(0, py)}:color=black,setsar=1,tpad=stop_mode=clone:stop_duration=1,trim=duration=${n(d)},setpts=PTS-STARTPTS[${et}]`,
    );
    poner();
    alguno = true;
    t = b;
  }
  if (!alguno) return null;
  hueco(origen + total - t);
  const tira = `pt${sig()}`;
  filtros.push(`${segs.map((x) => `[${x}]`).join('')}concat=n=${segs.length}:v=1:a=0[${tira}]`);
  return tira;
}

/**
 * Posición del filtro de una geometría que deja la imagen con menos píxeles de los que entran (`area`):
 * el `scale` detrás de su `crop`. −1 si no se reduce: entonces el color sale más barato sobre el bruto.
 */
export function dondeReduce(geo, area) {
  let entra = area;
  for (let i = 0; i < geo.length; i++) {
    const m = typeof geo[i] === 'string' && geo[i].match(/^(crop|scale)=(\d+):(\d+)/);
    if (!m) break;
    if (m[1] === 'crop') entra = m[2] * m[3];
    else return m[2] * m[3] < entra * 0.98 ? i : -1;
  }
  return -1;
}

/**
 * Clip con el zoom animado que en algún momento no llega a tapar el lienzo. El camino del zoom recorta la
 * parte del bruto que se ve, y donde no hay bruto `perspective` estira el borde; estos van por la
 * transformación libre, que fuera de la imagen deja ver lo de debajo (negro en la pista de abajo).
 */
export function dejaHueco(c, m, { W, H, fps }) {
  if (!(c.claves?.escala?.length > 1)) return false;
  const g = dimsGiradas(m, c);
  const cubrir = Math.max(W / g.ancho, H / g.alto);
  const N = Math.max(1, Math.ceil(c.dur * fps - 1e-6));
  for (let k = 0; k < N; k++) {
    const e = encuadreEn(c, k / fps);
    // Lo que sobra por cada lado menos lo que se ha movido (un píxel de margen por el redondeo a pares).
    if ((g.ancho * cubrir * e.escala - W) / 2 - Math.abs(e.x) * W < -1 || (g.alto * cubrir * e.escala - H) / 2 - Math.abs(e.y) * H < -1) return true;
  }
  return false;
}

const CELDA_VINETA = 16;
/**
 * La viñeta de ffmpeg (cos⁴ del ángulo por la distancia al centro) multiplicando por un mapa a 10 bits.
 * El filtro `vignette` va píxel a píxel en un solo hilo y era lo más lento de la cadena. El mapa se
 * calcula en una rejilla de 16 px con una celda de sobra por lado y se amplía: es tan suave que no se
 * nota (error < 0,2 niveles de 255). `escalas` = zoom de cada fotograma si va pegada a la imagen.
 */
export function vinetaDeprisa(angulo, { W, H, fps, id, escalas = null }) {
  const c = CELDA_VINETA;
  const [gw, gh] = [Math.ceil(W / c) + 4, Math.ceil(H / c) + 4];
  const a = escalas ? `${f9(angulo)}/(${expresionSerie(escalas, 'N', 1e-4)})` : f9(angulo);
  // Centro de la celda (X, Y) en px del lienzo: al ampliar, el píxel x cae en (x + 0,5)/16 − 0,5.
  const px = (v, lado) => `((${v}-2)*${c}+${(c - 1) / 2}-${lado / 2})`;
  const lum = `65535*pow(cos(clip(${a},0,PI/2)*min(1,hypot(${px('X', W)},${px('Y', H)})/${f9(Math.hypot(W / 2, H / 2))})),4)`;
  return (
    `format=gbrp10le,setsar=1,settb=1/${fps},setpts=N[${id}v];` +
    `nullsrc=s=${gw}x${gh}:r=${fps}:d=${n((escalas ? escalas.length : 1) / fps)},format=gray16le,geq=lum='${lum}',` +
    `scale=${gw * c}:${gh * c}:flags=bicubic,crop=${W}:${H}:${2 * c}:${2 * c},format=gbrp10le,setsar=1,settb=1/${fps},setpts=N[${id}m];` +
    `[${id}v][${id}m]blend=all_mode=multiply`
  );
}

const claveDentro = (m, v) => `${m.clave}|${v.fa}|${v.fb}`;
/** Con qué se monta el tramo `v` de una secuencia puesta dentro: las fotos de sus textos y su propia carpeta de temporales. */
function deSecuencia(m, v, op) {
  let dirTmp = op.dirTmp;
  if (dirTmp && !op.limpia) fs.mkdirSync((dirTmp = path.join(dirTmp, `secuencia-${++UNICO}`)), { recursive: true });
  return { dirTmp, extras: op.extras?.dentro?.get(claveDentro(m, v)) ?? null };
}
/**
 * Los tramos de otras secuencias que pide un montaje (o su trozo `ventana`): [{ clave, m, ventana }]. Son
 * exactamente los que montará construirGrafo, porque los dice él; con ellos se fotografían los textos de
 * dentro antes de exportar (electron/secuencias.mjs).
 */
export function ventanasDentro(proyecto, { ventana = null, dirTmp }) {
  const pedidas = new Map();
  construirGrafo(proyecto, { ventana, dirTmp, soloVideo: true, limpia: true, apuntar: (m, v) => pedidas.set(claveDentro(m, v), { clave: claveDentro(m, v), m, ventana: v }) });
  return [...pedidas.values()];
}

export function construirGrafo(proyecto, op = {}) {
  // Las rampas de velocidad de antes, como claves de velocidad (mismo tiempo).
  proyecto = { ...proyecto, clips: proyecto.clips.map(normalizarVelocidad) };
  const { w: W, h: H } = FORMATOS[proyecto.formato];
  const fps = proyecto.fps;
  // Trozo (exportación por trozos): solo [a, b) del montaje, con el segundo `a` en el 0.
  const ventana = op.ventana || null;
  const A = ventana ? ventana.a : 0;
  const total = ventana ? ventana.b - ventana.a : Math.max(duracionProyecto(proyecto), 1 / fps);
  const B = A + total;
  const fr = (x) => Math.round(x * fps + 1e-6);
  const entradas = []; // arrays de args
  const filtros = [];
  // Exportar deprisa (electron/acelerar.mjs): { fichas } de los brutos. Sin él, el grafo de siempre.
  const prisa = op.prisa || null;
  const medio = (c) => proyecto.medios[c.medio];
  // Tratamiento del clip (viñeta, B/N, rojo, oscuro, cromático) como trozo de cadena con su coma.
  const trato = (c, zoom) => {
    const f = filtrosTratoDe(c, zoom);
    return f.length ? `${f.join(',')},` : '';
  };
  // `escalas` = lo que ha crecido la imagen en cada fotograma desde el principio del clip (viñeta pegada);
  // `tam` = [ancho, alto] de la imagen que llega (la viñeta es de la imagen, no del lienzo).
  const filtrosTratoDe = (c, { zoom = null, escalas = null, tam = [W, H] } = {}) => {
    const id = `tr${k++}`;
    if (!prisa || !c.trato?.vineta || (c.trato.vinetaPegada && zoom && !escalas)) return filtrosTrato(c.trato, { W, id, zoom });
    const { vineta, ...resto } = c.trato;
    return [vinetaDeprisa(vineta, { W: tam[0], H: tam[1], fps, id, escalas: c.trato.vinetaPegada ? escalas : null }), ...filtrosTrato(resto, { W, id, zoom })];
  };
  const aColoresDeVideo = (m) => (m.tipo === 'imagen' ? [A_BT709] : []);
  // Color de un clip y su geometría en el orden que toca: al exportar deprisa, si la imagen se reduce,
  // el look y el color van detrás de reducirla (menos píxeles y a 10 bits). Las fotos y los incluidos son RGB:
  // después de su color, a los colores del vídeo (A_BT709).
  // `corte` = lo que saca la copia para el fondo del clip: con él, y con lo que puede llevar transparencia
  // (fotos, incluidos y vídeos con alfa), el orden de siempre.
  // (sin su ficha, por si acaso, cualquier códec que pueda llevar transparencia)
  const conAlfaVideo = (m) => prisa?.fichas.get(m.ruta)?.alfa ?? !(m.compuesto || SIN_ALFA.has(m.codec));
  const colorYGeometria = (c, look, negro, geo, corte = null) => {
    const m = medio(c);
    const alfa = conAlfaVideo(m);
    const conAlfa = m.tipo === 'imagen' || alfa;
    const color = filtrosDeColor(c, look, { imagen: m.tipo === 'imagen', alfa });
    const j = prisa && !corte && !conAlfa && color.length && esPuntual(look) ? dondeReduce(geo, medio(c).ancho * medio(c).alto) : -1;
    if (j < 0) return [...color, ...aColoresDeVideo(m), ...negro, ...filtrosGiro(c), ...(corte ? [corte] : []), ...geo];
    // Un .cube da igual a cuántos bits; un .ffgraph puede llevar números a la escala del bruto.
    const formato = !c.look || esCubo(c.look) || prisa.fichas.get(medio(c).ruta)?.bits > 8 ? 'yuv444p10le' : 'yuv444p';
    const antes = geo.slice(0, j + 1).flatMap((x) => (x.startsWith('crop=') ? recorteExacto(x) : [x]));
    return [...filtrosGiro(c), ...antes, `format=${formato}`, ...color, ...negro, ...geo.slice(j + 1)];
  };

  // Clip unido (compuesto): su montaje de dentro va metido en este grafo (entradas renumeradas y
  // etiquetas con prefijo); de vídeo, solo el tramo [s0, s1) de su montaje que hace falta.
  // Una secuencia puesta dentro (shared/secuencias.mjs) va igual, con sus textos y gráficos: los que se
  // fotografían llegan hechos en `extras.dentro` para el tramo que pide cada clip (ventanasDentro).
  const montarCompuesto = (m, opc) => {
    if (op.apuntar) {
      if (m.compuesto.secuencia) op.apuntar(m, opc.ventana);
      return `cp${k++}_vout`;
    }
    const g = construirGrafo(proyectoCompuesto(m), { ...opc, dirTmp: op.dirTmp, limpia: op.limpia, prisa, ...(m.compuesto.secuencia && opc.ventana ? deSecuencia(m, opc.ventana, op) : {}) });
    const off = entradas.length;
    entradas.push(...g.entradas);
    const pref = `cp${k++}_`;
    filtros.push(
      g.grafo
        .replace(/\[(\d+):([va])\]/g, (_, a, b) => `[${Number(a) + off}:${b}]`)
        .replace(/\[([A-Za-z_][A-Za-z0-9_]*)\]/g, (_, l) => `[${pref}${l}]`),
    );
    return `${pref}${opc.soloAudio ? 'aout' : 'vout'}`;
  };
  /**
   * Vídeo de un clip: { ref (lo que va entre corchetes), pre (lo primero de su cadena) }. `lee` = solo un
   * tramo del bruto, { desde, dura } (lecturaCorta); sin él, el del clip entero.
   */
  const entradaV = (c, lee = null) => {
    const m = medio(c);
    const [desde, dura] = lee ? [lee.desde, lee.dura] : [c.in, largoFuente(c)];
    if (m.compuesto?.secuencia) {
      // Otra secuencia, a sus fps: los fotogramas suyos que hacen falta, en los segundos de ella.
      const fi = m.compuesto.fps;
      const fa = Math.max(0, Math.floor(desde * fi + 1e-6));
      const fb = Math.max(fa, Math.ceil((desde + (c.congelado ? 3 / fi : dura)) * fi - 1e-6)) + 1;
      const sub = montarCompuesto(m, { ventana: { fa, fb, a: fa / fi, b: fb / fi }, soloVideo: true });
      return { ref: sub, pre: 'settb=AVTB,setpts=PTS-STARTPTS', inicio: fa / fi };
    }
    if (m.compuesto) {
      const s0 = Math.max(0, Math.floor(desde * fps + 1e-6) / fps);
      const s1 = Math.max(s0 + 1 / fps, Math.ceil((desde + dura) * fps - 1e-6) / fps + 1 / fps);
      const sub = montarCompuesto(m, { ventana: { a: s0, b: s1 }, soloVideo: true });
      // El montaje de dentro empieza en s0 (el fotograma que contiene el `in`); tiempoVideo lo lleva
      // a su sitio (settb: el montaje de dentro sale en 1/fps y el remapeo necesita más resolución).
      return { ref: sub, pre: 'settb=AVTB,setpts=PTS-STARTPTS', inicio: s0 };
    }
    const ent = entrada(c, true, lee);
    return typeof ent === 'number' ? { ref: `${ent}:v`, pre: 'setpts=PTS-STARTPTS', inicio: c.in } : { ref: `${ent.i}:v`, pre: ent.pre, inicio: ent.inicio };
  };
  /** Sonido de un clip: lo que va entre corchetes. */
  const entradaA = (c) => {
    const m = medio(c);
    if (!m.compuesto) return `${entrada(c)}:a`;
    const sub = montarCompuesto(m, { soloAudio: true });
    const et = `cpa${k++}`;
    filtros.push(`[${sub}]atrim=start=${n(c.in)}:duration=${n(largoFuente(c))},asetpts=PTS-STARTPTS[${et}]`);
    return et;
  };
  const entrada = (c, deVideo = false, lee = null) => {
    const m = medio(c);
    const idx = entradas.length;
    // Con velocidad constante se lee el tramo entero del bruto (dur·factor).
    if (deVideo && m.tipo !== 'imagen') {
      const ev = lee ? entradaVideo(m.ruta, lee.desde, lee.dura, m.fps) : entradaVideo(m.ruta, c.in, c.congelado ? 3 / (m.fps || fps) : largoFuente(c), m.fps);
      entradas.push(ev.args);
      return { i: idx, pre: ev.pre, inicio: ev.inicio };
    }
    if (m.tipo === 'imagen') {
      entradas.push(['-loop', '1', '-framerate', String(fps), '-t', n(c.dur), '-i', m.incluido ? archivoIncluido(m, op.dirTmp) : m.ruta]);
    } else {
      // Audio: la voz limpia con IA si la hay (mismo tiempo que el bruto).
      const fuente = m.vozLimpia && fs.existsSync(m.vozLimpia) ? m.vozLimpia : m.ruta;
      entradas.push(['-ss', n(c.in), '-t', n(largoFuente(c)), '-i', fuente]);
    }
    return idx;
  };

  /**
   * Lo que va encima de la imagen de un clip (W×H, `N` fotogramas desde su fotograma `desdeF`):
   * el desenfoque (entero y por zonas) y la ventana flotante. Devuelve la etiqueta nueva.
   */
  const despuesDeClip = (c, et, N, desdeF, base, pix) => {
    const K = k1080(W, H);
    const todo = desenfoqueTodo(c);
    const zonas = zonasDe(c);
    const v = op.limpia ? null : cfgVentana(c);
    if (!(todo > 0.05) && !zonas.length && !v) return et;
    let cur = `pd${k++}`;
    filtros.push(`[${et}]settb=1/${fps},setpts=N[${cur}]`);
    const paso = (cadena) => {
      const sig = `pd${k++}`;
      filtros.push(`[${cur}]${cadena}[${sig}]`);
      cur = sig;
    };
    if (todo > 0.05) paso(`gblur=sigma=${n(todo * K)}`);
    const largo = N + 8;
    const fuenteDe = (j) => fuenteEn(c, (desdeF + j) / fps);
    for (const z of zonas) {
      const animada = zonaAnimada(z);
      const R = z.radio * K;
      const msk = `zm${k++}`;
      if (!animada) {
        const r = zonaEn(z, fuenteDe(0));
        filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(1 / fps)},format=gray,geq=lum='${geqZona(W, H, r, R)}',loop=loop=${largo}:size=1,settb=1/${fps},setpts=N[${msk}]`);
      } else {
        // Zona que se mueve: la máscara del tamaño de su primer keyframe, llevada en cada fotograma a
        // su rectángulo con perspective (las esquinas crecen con ella, como en la vista previa).
        const pad = 2;
        const [iw, ih] = [W - 2 * pad, H - 2 * pad];
        const r0 = rectSano([...z.claves].sort((a, b) => a.t - b.t)[0]);
        const rx = Math.min(iw / 2, (R * iw) / Math.max(1, r0.w * W));
        const ry = Math.min(ih / 2, (R * ih) / Math.max(1, r0.h * H));
        const esq = Array.from({ length: 8 }, () => []);
        for (let j = 0; j < N; j++) {
          const r = zonaEn(z, fuenteDe(j));
          esquinasVentana({ x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H }, W, H, pad).forEach(([x, y], q) => {
            esq[2 * q].push(x);
            esq[2 * q + 1].push(y);
          });
        }
        filtros.push(
          `color=c=white:s=${iw}x${ih}:r=${fps}:d=${n(1 / fps)},format=gray,geq=lum='${geqEsquinas(iw, ih, [0, 1, 2, 3].map(() => ({ rx, ry })))}',loop=loop=${largo}:size=1,settb=1/${fps},setpts=N,` +
            `pad=${W}:${H}:${pad}:${pad}:color=black,perspective=${esq.map((vals, q) => `${q % 2 ? 'y' : 'x'}${q >> 1}='${expresionSerie(vals, '(in-1)')}'`).join(':')}:sense=destination:interpolation=linear:eval=frame[${msk}]`,
        );
      }
      const [a, b, bl, blm, sig] = [`za${k++}`, `zb${k++}`, `zl${k++}`, `zk${k++}`, `pd${k++}`];
      filtros.push(`[${cur}]split[${a}][${b}]`);
      filtros.push(`[${b}]gblur=sigma=${n(z.fuerza * K)},format=yuva420p[${bl}]`);
      filtros.push(`[${bl}][${msk}]alphamerge[${blm}]`);
      filtros.push(`[${a}][${blm}]overlay=0:0:format=auto:eof_action=repeat,format=${pix}[${sig}]`);
      cur = sig;
    }
    if (v) cur = ventanaFlotante(c, v, cur, N, desdeF, base, pix);
    const fin_ = `pd${k++}`;
    filtros.push(`[${cur}]trim=end_frame=${N},setpts=PTS-STARTPTS[${fin_}]`);
    return fin_;
  };

  /**
   * Ventana flotante: el fotograma del clip (con todo lo suyo) con las esquinas redondeadas,
   * llevado en cada fotograma a su sitio (perspective, sentido destino) y encima de su fondo. La
   * barra y la sombra van en la capa de gráficos (VentanaFlotante.tsx), como en la vista previa.
   * La opacidad de la entrada y la salida, con colorchannelmixer cambiado en cada fotograma.
   */
  const ventanaFlotante = (c, v, cur, N, desdeF, base, pix) => {
    const pad = 2;
    const [iw, ih] = [W - 2 * pad, H - 2 * pad];
    const estados = Array.from({ length: N }, (_, j) => estadoVentana((desdeF + j) / fps, c.dur, v, W, H));
    const g = estados[0].geo;
    // Radio fijo en px del contenido sin encoger (en la vista previa, el clip-path de la capa).
    const Rpre = g.radio / g.escala;
    const radios = radiosContenido(v, Rpre).map((r) => ({ rx: (r * iw) / W, ry: (r * ih) / H }));
    const esq = Array.from({ length: 8 }, () => []);
    for (const e of estados)
      esquinasVentana(e.contenido, W, H, pad).forEach(([x, y], q) => {
        esq[2 * q].push(x);
        esq[2 * q + 1].push(y);
      });
    const [a, b, msk, cont, fondo, sig] = [`va${k++}`, `vb${k++}`, `vm${k++}`, `vc${k++}`, `vf${k++}`, `vs${k++}`];
    const desenf = v.fondo === 'desenfoque';
    if (desenf) filtros.push(`[${cur}]split[${a}][${b}]`);
    else filtros.push(`[${cur}]null[${a}]`);
    filtros.push(`color=c=white:s=${iw}x${ih}:r=${fps}:d=${n(1 / fps)},format=gray,geq=lum='${geqEsquinas(iw, ih, radios)}',loop=loop=${N + 8}:size=1,settb=1/${fps},setpts=N[${msk}]`);
    // Opacidad de cada fotograma (solo si cambia): un archivo de comandos para colorchannelmixer.
    const alfas = estados.map((e) => Math.round(e.a * 1000) / 1000);
    let mezcla = '';
    if (alfas.some((x) => x < 0.999)) {
      const id = `colorchannelmixer@vt${++UNICO}`;
      const lineas = [];
      alfas.forEach((x, j) => {
        if (j === 0 || x !== alfas[j - 1]) lineas.push(`${Math.max(0, (j - 0.25) / fps).toFixed(5)} ${id} aa ${x.toFixed(4)};`);
      });
      const dir = op.dirTmp || os.tmpdir();
      const ruta = path.join(dir, `ventana-${UNICO}.cmd`);
      fs.writeFileSync(ruta, lineas.join('\n') + '\n');
      mezcla = `,format=gbrap,sendcmd=f='${ruta.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}',${id}=aa=${alfas[0].toFixed(4)}`;
    }
    filtros.push(
      `[${a}]format=yuva444p,scale=${iw}:${ih}:flags=bicubic[${a}s];[${a}s][${msk}]alphamerge,pad=${W}:${H}:${pad}:${pad}:color=black@0,` +
        `perspective=${esq.map((vals, q) => `${q % 2 ? 'y' : 'x'}${q >> 1}='${expresionSerie(vals, '(in-1)', 0.01)}'`).join(':')}:sense=destination:interpolation=cubic:eval=frame${mezcla}[${cont}]`,
    );
    // Fondo: grafito, un color, el propio plano desenfocado (y oscurecido) o nada (lo de debajo).
    if (desenf) {
      const o = 1 - v.oscurece;
      filtros.push(`[${b}]format=gbrp,gblur=sigma=${n(v.desenfoque * k1080(W, H))},colorchannelmixer=rr=${n(o)}:gg=${n(o)}:bb=${n(o)},format=${pix}[${fondo}]`);
    } else {
      const col = v.fondo === 'ninguno' ? (base ? 'black' : 'black@0') : `0x${String(v.fondo === 'color' ? v.color : '#1C1C1F').replace('#', '').slice(0, 6)}`;
      filtros.push(`color=c=${col}:s=${W}x${H}:r=${fps}:d=${n((N + 2) / fps)},format=${pix},settb=1/${fps},setpts=N[${fondo}]`);
    }
    filtros.push(`[${fondo}][${cont}]overlay=0:0:format=auto:eof_action=repeat,format=${pix}[${sig}]`);
    return sig;
  };

  // ── Vídeo ─────────────────────────────────────────────
  // La pila de capas, de abajo arriba (shared/capas.mjs): pistas de vídeo y, entre ellas, las tandas
  // de textos y gráficos. La copia limpia, solo los vídeos.
  const extras0 = op.limpia || op.soloAudio || (op.extras?.dentro && !op.extras.pila) ? null : op.extras;
  const pila = op.soloAudio ? [] : (extras0?.pila ?? pilaDeCapas(proyecto)).filter((x) => !op.limpia || x.tipo === 'video');
  // Pistas de vídeo sin ningún texto por debajo.
  const primeraTanda = pila.findIndex((x) => x.tipo === 'tanda');
  const alFondo = new Set(pila.slice(0, primeraTanda < 0 ? pila.length : primeraTanda).map((x) => x.pista));
  const tiras = new Map(); // pista de vídeo → etiqueta de su tira
  let k = 0;
  const dePila = { W, H, fps, filtros, entradas, sig: () => k++, dirTmp: op.dirTmp };
  /** Las máscaras del clip y de cada uno de sus efectos en `N` fotogramas desde su fotograma `desdeF`. */
  const mascarasDeClip = (c, efectos, desdeF, N) => {
    const de = (efecto) => mascarasPorFotogramas(proyecto, c, desdeF, N, fps, efecto);
    return { clip: hayMascaraClip(c) ? de() : null, fx: new Map(efectos.map((e) => [e.id, de(e.id)])) };
  };
  if (!op.soloAudio) pistasVideoAbajoArriba(proyecto).forEach((pista) => {
    if (pista.oculta) return;
    // Los fundidos se resuelven con los clips de la pista enteros (el vecino puede caer fuera del
    // trozo) y luego se queda lo que cae dentro.
    const clips = piezasPista(
      proyecto.clips.filter((c) => c.pista === pista.id && medio(c) && medio(c).tipo !== 'audio' && !esAjuste(medio(c))),
      proyecto.medios,
      fps,
    ).filter((c) => fin(c) > A + 0.5 / fps && c.start < B - 0.5 / fps);
    if (!clips.length) return;
    // La pista de abajo es opaca (negro); las de encima, transparentes donde no hay clip.
    // (con textos por debajo, tampoco es opaca: los taparía donde no hay clip)
    const base = tiras.size === 0 && alFondo.has(pista.id);
    const fondo = base ? 'black' : 'black@0';
    const pix = base ? 'yuv420p' : 'yuva420p';
    const [baseTira, fondoTira, pixTira] = [base, fondo, pix];
    const segs = [];
    // Todo en fotogramas exactos: cada clip y cada hueco ocupan justo sus fotogramas del montaje
    // (con segundos, los redondeos se sumaban y la imagen se iba un fotograma por detrás).
    let tf = fr(A);
    const hueco = (hasta) => {
      const N = hasta - tf;
      if (N <= 0) return;
      const et = `g${k++}`;
      // d a medio fotograma del final: salen justo N (con trim, concat cerraba el hueco un fotograma
      // tarde y el clip siguiente se retrasaba).
      filtros.push(`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n((N - 0.5) / fps)},format=${pix},setsar=1[${et}]`);
      segs.push(et);
      tf = hasta;
    };
    const par = (x) => Math.round(x / 2) * 2;
    // Dependen del fotograma del clip: se montan enteros y se recortan después.
    const enteroSiempre = (c) => esRampa(c) || tieneClaves(c);
    // Una pieza de la pista (un clip, o un lado de un fundido encadenado) en los fotogramas
    // [fIni, fFin) del montaje: devuelve su etiqueta, o null si no se ve nada.
    // Cada pieza con lo que va encima de su imagen: zonas desenfocadas y ventana flotante.
    // Con efectos u opacidad (shared/pila.mjs) se monta suelta, con su transparencia aunque esté en la pista
    // de abajo: una sombra o un desenfoque necesitan saber dónde acaba el clip.
    const pieza = (c0, fIni, fFin) => {
      const N = fFin - fIni;
      const desdeF = fIni - fr(c0.start);
      const suelta = hayPila(c0) || conOpacidad(c0);
      const opaco = suelta && tapaLienzo(proyecto, c0, medio(c0));
      const efectos = suelta ? pilaPorFotogramas(c0, desdeF, N, fps, opaco) : [];
      const op_ = suelta ? opacidadPorFotogramas(c0, desdeF, N, fps, opacidadEn) : null;
      const mascaras = mascarasDeClip(c0, efectos, desdeF, N);
      if (!efectos.length && !op_ && !mascaras.clip) {
        const et = piezaBase(c0, fIni, fFin);
        return et && despuesDeClip(c0, et, N, desdeF, base, pix);
      }
      const [b, f, x] = opaco ? [base, fondo, pix] : [false, 'black@0', 'yuva420p'];
      let et = piezaBase(c0, fIni, fFin, b, f, x);
      if (!et) return et;
      et = despuesDeClip(c0, et, N, desdeF, b, x);
      const [rgb, fin_] = [`pf${k++}`, `pf${k++}`];
      filtros.push(`[${et}]${aRgb(!opaco)}[${rgb}]`);
      const puesta = ponerPila(rgb, efectos, { ...dePila, N, cuadro: fIni, opaco, mascaras });
      const alfa = op_ ? `${opaco ? 'format=gbrap10le,' : ''}${op_.filtro(dePila)},` : '';
      const cierre = `trim=end_frame=${N},setpts=PTS-STARTPTS,setsar=1`;
      if (base && (!opaco || op_)) {
        // La pista de abajo es opaca: lo que el clip deja ver es negro.
        const [capa, negro_] = [`pf${k++}`, `pf${k++}`];
        filtros.push(`[${puesta}]${alfa}${aVideo('yuva420p')}[${capa}]`);
        filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n((N + 2) / fps)},format=yuv420p,settb=1/${fps},setpts=N[${negro_}]`);
        filtros.push(`[${negro_}][${capa}]overlay=0:0:format=auto:eof_action=repeat,format=yuv420p,${cierre}[${fin_}]`);
      } else filtros.push(`[${puesta}]${alfa}${aVideo(pix)},${cierre}[${fin_}]`);
      return fin_;
    };
    const piezaBase = (c0, fIni, fFin, base = baseTira, fondo = fondoTira, pix = pixTira) => {
      // En un trozo, el clip se corta a lo que cae dentro. Los normales se piden ya cortados al
      // bruto; los de rampa, keyframes o fundidos (dependen del fotograma del clip) se montan
      // enteros y se recortan después (`tras`).
      const f0 = fr(c0.start);
      const entero = Math.max(1, fr(fin(c0)) - f0);
      const N = fFin - fIni;
      const corteF = fIni - f0;
      // Fundidos con negro y primer fotograma congelado (shared/transiciones.mjs), contados desde
      // el primer fotograma del clip, después del color (como el brillo de la vista previa).
      const congela = c0._congela ? `tpad=start=${c0._congela}:start_mode=clone` : null;
      const negro = [
        c0._entraNegro ? `fade=t=in:s=0:n=${c0._entraNegro}` : null,
        c0._saleNegro ? `fade=t=out:s=${entero - c0._saleNegro}:n=${c0._saleNegro}` : null,
      ].filter(Boolean);
      let c = c0;
      let tras = '';
      let finalF = N; // fotogramas que salen de la cadena del clip
      let salto = 0;
      let lee = null; // tramo del bruto que se lee (lecturaCorta); sin él, el clip entero
      let desdeF = 0; // fotograma del clip en el primero que sale de la cadena
      const mf = medio(c0);
      const pasoFijo = mf.compuesto ? (mf.compuesto.secuencia ? mf.compuesto.fps : fps) : mf.tipo === 'imagen' ? 0 : pasoFijoDe(prisa?.fichas.get(mf.ruta), mf);
      // (de una secuencia, siempre: sus textos se fotografían solo en ese tramo)
      if ((prisa || mf.compuesto?.secuencia) && pasoFijo > 0 && !c0.congelado && !congela && (corteF > 0 || N < entero)) {
        // Solo lo que se ve en el trozo; los keyframes y los fundidos cuentan desde `desdeF`.
        lee = lecturaCorta({
          corte: corteF, N, entero, fpsFuente: pasoFijo, fps, inicioClip: c0.in,
          entraNegro: c0._entraNegro, saleNegro: c0._saleNegro,
          segundoEn: (q) => fuenteEn(c0, q / fps),
        });
        desdeF = lee.primero;
        negro.length = 0;
        if (c0._entraNegro && desdeF < c0._entraNegro) negro.push(`fade=t=in:s=0:n=${c0._entraNegro}`);
        if (c0._saleNegro) negro.push(`fade=t=out:s=${entero - c0._saleNegro - desdeF}:n=${c0._saleNegro}`);
        finalF = corteF + N - desdeF;
        if (corteF > desdeF) tras = `,trim=start_frame=${corteF - desdeF}:end_frame=${finalF},setpts=PTS-STARTPTS`;
      } else if (corteF > 0 || N < entero) {
        if (enteroSiempre(c0) || negro.length || congela) {
          tras = `,trim=start_frame=${corteF}:end_frame=${corteF + N},setpts=PTS-STARTPTS`;
          finalF = entero;
        } else {
          // Se lee desde el mismo punto del bruto que la exportación entera y se saltan
          // fotogramas después del cambio de fps: así salen justo los mismos (empezar en
          // otro punto de un bruto a 29,97 cambiaba qué fotograma se repetía).
          c = { ...c0, dur: (corteF + N + 1) / fps };
          salto = corteF;
          desdeF = corteF;
        }
      }
      const m = medio(c);
      const look = c.look ? leerLook(c.look) : null;
      const et = `s${k++}`;
      // Cubrir el lienzo (como object-fit: cover), aplicar la escala del clip y colocarlo:
      // se recorta lo que sale del lienzo y se rellena lo que no cubre (más barato que superponer).
      const g = dimsGiradas(m, c); // girado 90°: ancho y alto intercambiados
      // Entrada, salida, «se queda atrás» o zoom de la escena (electron/movimiento.mjs): desde el
      // primer fotograma que sale de la cadena.
      // Con desenfoque de movimiento, solo salen los fotogramas de la pieza: cada uno se pinta varias veces.
      const sub = c0.obturador ? posicionesBorrosas(proyecto, c0, m, { W, H, fps, desdeF: corteF, N }) : null;
      const [llegaF, llegan] = [desdeF, finalF];
      if (sub) [desdeF, finalF, tras] = [corteF, N, ''];
      const estados = estadosMedio(proyecto, c0, m, { W, H, fps, desdeF, N: finalF });
      // Lo que ha crecido la imagen desde el principio del clip, para la viñeta pegada: { zoom, escalas }.
      const crecido = () => {
        const v0 = valorEn(c, 'escala', c.in);
        const t = (lee || sub) && desdeF ? `(n/${fps}+${n(desdeF / fps)})` : `(n/${fps})`;
        return {
          zoom: `(${expresionClave(c, 'escala', 1).replace(/\bt\b/g, t)})/${n(v0)}`,
          escalas: c.trato?.vinetaPegada ? Array.from({ length: finalF }, (_, j) => encuadreEn(c, (desdeF + j) / fps).escala / v0) : null,
        };
      };
      // Fondo del clip (electron/fondo.mjs); los incluidos que dejan ver lo de debajo, tampoco sobre la pista opaca.
      const fondoC = fondoDeClip(c0, m, { W, H, fps, N: finalF, pix, debajo: fondo, negro, estados, formato: proyecto.formato, entradas, sig: () => k++, dirTmp: op.dirTmp });
      const hueco_ = !libre(c) && !estados && (porMuestras(c) || dejaHueco(c, m, { W, H, fps }));
      if (sub || libre(c) || estados || hueco_ || fondoC || (base && translucido(m))) {
        // Transformación libre: la misma matriz que la vista previa, con perspective.
        const margen = Math.max(estados ? margenDesenfoque(estados) : 0, sub?.margen ?? 0);
        const geo = (sub ? geometriaMuestreada(c0, m, { W, H, fps, desde: llegaF / fps, margen, sub, fotogramas: llegan }) : estados ? geometriaMuestreada(c0, m, { W, H, fps, desde: desdeF / fps, estados, margen }) : geometriaLibre(c, m, { W, H, fps, ...(lee ? { tiempo: `((in-1)/${fps}+${n(desdeF / fps)})`, desde: desdeF / fps } : {}) })) || (fondoC && SIN_CLIP);
        if (!geo) {
          return null;
        }
        const { ref: i, pre, inicio } = entradaV(c, lee);
        const [sc, bg] = [`lc${k++}`, `lb${k++}`];
        const cola = [...(estados ? filtrosMovimiento(estados, { W, H, fps, margen, dirTmp: op.dirTmp }) : margen ? [`crop=${W}:${H}:${margen}:${margen}`] : []), 'format=yuva420p'];
        // (desenfocado: la cola va sobre la media de la exposición)
        const suelto = sub ? `mv${k++}` : sc;
        const cadenaLibre = [pre, tiempoVideo(c, inicio, fps, lee ? llegaF : 0), congela, salto ? `trim=start_frame=${salto},setpts=PTS-STARTPTS` : null, ...colorYGeometria(c, look, negro, geo, fondoC?.corte), ...(sub ? [] : cola)].filter(Boolean);
        const marca = cadenaLibre.findIndex((x) => typeof x === 'object');
        if (marca < 0) filtros.push(`[${i}]${cadenaLibre.join(',')}[${suelto}]`);
        else {
          // Esquinas redondeadas: la parte de antes, la máscara (un fotograma repetido) y el resto.
          const mk = cadenaLibre[marca];
          const [a, msk] = [`ra${k++}`, `rm${k++}`];
          filtros.push(`[${i}]${[...cadenaLibre.slice(0, marca), `settb=1/${fps}`, 'setpts=N'].join(',')}[${a}]`);
          filtros.push(`color=c=white:s=${mk.w}x${mk.h}:r=${fps}:d=${n(1 / fps)},format=gray,geq=lum='${mk.mascara}',loop=loop=${llegan + 8}:size=1,settb=1/${fps},setpts=N[${msk}]`);
          filtros.push(`[${a}][${msk}]alphamerge,${cadenaLibre.slice(marca + 1).join(',')}[${suelto}]`);
        }
        if (sub) filtros.push(`[${promediar(suelto, sub, { W: W + 2 * margen, H: H + 2 * margen, fps, margen, serie: expresionSerie, filtros, sig: dePila.sig, dirTmp: op.dirTmp })}]${cola.join(',')}[${sc}]`);
        filtros.push(...(fondoC ? fondoC.filtros(bg) : [`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n((finalF + 2) / fps)},format=${pix},setsar=1[${bg}]`]));
        filtros.push(`[${bg}][${sc}]overlay=x=0:y=0:eof_action=repeat:format=auto,${trato(c, !libre(c) && !estados && c.claves?.escala?.length > 1 ? crecido() : undefined)}format=${pix},setsar=1,trim=end_frame=${finalF},setpts=PTS-STARTPTS${tras}[${et}]`);
        return et;
      }
      const cubrir = Math.max(W / g.ancho, H / g.alto) * (c.escala ?? 1);
      const sw = Math.max(2, par(g.ancho * cubrir));
      const sh = Math.max(2, par(g.alto * cubrir));
      const px = par((W - sw) / 2 + (c.x ?? 0) * W);
      const py = par((H - sh) / 2 + (c.y ?? 0) * H);
      const cx = Math.max(0, -px);
      const cy = Math.max(0, -py);
      const cw = Math.min(sw - cx, W - Math.max(0, px));
      const ch = Math.min(sh - cy, H - Math.max(0, py));
      if (cw < 2 || ch < 2) {
        // Clip fuera del lienzo: no se ve nada.
        return null;
      }
      const { ref: i, pre, inicio } = entradaV(c, lee);
      const remapeo = tiempoVideo(c, inicio, fps, lee ? desdeF : 0);
      if (tieneClaves(c)) {
        // Zoom y posición con keyframes: se escala cada fotograma a su tamaño y se coloca encima
        // de un fondo del lienzo (overlay recorta lo que sale).
        const cubrir0 = Math.max(W / g.ancho, H / g.alto);
        // (los keyframes van en segundos del clip y la cadena puede empezar más tarde: lecturaCorta)
        const dt = lee && desdeF ? n(desdeF / fps) : null;
        const clave = (prop, base) => (dt ? expresionClave(c, prop, base).replace(/\bt\b/g, `(t+${dt})`) : expresionClave(c, prop, base));
        const esc = clave('escala', 1);
        const ex = clave('x', 0);
        const ey = clave('y', 0);
        const [sc, bg] = [`kc${k++}`, `kb${k++}`];
        if (c.claves?.escala?.length > 1) {
          // Zoom animado: overlay no admite que el tamaño cambie a mitad (se quedaba con el del
          // primer fotograma y la posición se iba). Se recorta en cada fotograma la parte del bruto
          // que se ve (perspective, mismo tamaño siempre) y se lleva al lienzo: mismo encuadre que
          // escalar y colocar. `t` = (in − 1) / fps: en perspective, `in` ya vale 1 en el primer
          // fotograma (con in / fps el zoom iba un fotograma por delante de la vista previa).
          const Sw = par(g.ancho * cubrir0);
          const Sh = par(g.alto * cubrir0);
          const T = (e) => e.replace(/\bt\b/g, `((in-1)/${fps})`);
          const [e, X, Y] = [T(esc), T(ex), T(ey)];
          const L = `((${Sw}*(${e})-${W})/2-(${X})*${W})/(${e})`;
          const A = `((${Sh}*(${e})-${H})/2-(${Y})*${H})/(${e})`;
          const R = `(${L}+${W}/(${e}))`;
          const B = `(${A}+${H}/(${e}))`;
          filtros.push(
            `[${i}]` +
              [pre, remapeo, congela,
                ...colorYGeometria(c, look, negro, [`scale=${Sw}:${Sh}:flags=bicubic`]),
                `perspective=x0='${L}':y0='${A}':x1='${R}':y1='${A}':x2='${L}':y2='${B}':x3='${R}':y3='${B}':sense=source:interpolation=cubic:eval=frame`,
                `scale=${W}:${H}:flags=bicubic`,
                ...filtrosTratoDe(c, crecido()),
                `format=${pix}`,
                // Deprisa, sin el fondo de debajo: el fotograma ya sale entero, del tamaño del lienzo.
                ...(prisa ? ['setsar=1', 'tpad=stop_mode=clone:stop_duration=1', `trim=end_frame=${finalF}`, 'setpts=PTS-STARTPTS'] : [])].filter(Boolean).join(',') + (prisa ? `${tras}[${et}]` : `[${sc}]`),
          );
          if (prisa) return et;
          filtros.push(`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n((finalF + 2) / fps)},format=${pix},setsar=1[${bg}]`);
          filtros.push(
            `[${bg}][${sc}]overlay=x=0:y=0:eof_action=repeat:format=auto,format=${pix},setsar=1,trim=end_frame=${finalF},setpts=PTS-STARTPTS${tras}[${et}]`,
          );
          return et;
        }
        filtros.push(
          `[${i}]` +
            [pre, remapeo, congela, ...filtrosDeColor(c, look, { imagen: m.tipo === 'imagen', alfa: conAlfaVideo(m) }), ...aColoresDeVideo(m), ...negro, ...filtrosGiro(c),
              `scale=w='max(2,trunc(${n(g.ancho * cubrir0)}*(${esc})/2)*2)':h='max(2,trunc(${n(g.alto * cubrir0)}*(${esc})/2)*2)':eval=frame:flags=bicubic`,
              `format=${base ? 'yuv420p' : 'yuva420p'}`].filter(Boolean).join(',') + `[${sc}]`,
        );
        filtros.push(`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n((finalF + 2) / fps)},format=${pix},setsar=1[${bg}]`);
        filtros.push(
          `[${bg}][${sc}]overlay=x='(W-w)/2+(${ex})*W':y='(H-h)/2+(${ey})*H':eval=frame:eof_action=repeat:format=auto,${trato(c)}format=${pix},setsar=1,trim=end_frame=${finalF},setpts=PTS-STARTPTS${tras}[${et}]`,
        );
        return et;
      }
      const cadena = [
        pre,
        remapeo,
        congela,
        salto ? `trim=start_frame=${salto},setpts=PTS-STARTPTS` : null,
        ...colorYGeometria(c, look, negro, [
          // Recortar en el bruto lo que se verá y escalar solo eso (un b-roll con zoom no pasa por 4K).
          `crop=${Math.max(2, Math.floor(cw / cubrir))}:${Math.max(2, Math.floor(ch / cubrir))}:${Math.floor(cx / cubrir)}:${Math.floor(cy / cubrir)}`,
          `scale=${Math.floor(cw / 2) * 2}:${Math.floor(ch / 2) * 2}:flags=lanczos`,
        ]),
        ...filtrosTratoDe(c, { tam: [Math.floor(cw / 2) * 2, Math.floor(ch / 2) * 2] }),
        `format=${pix}`,
        `pad=${W}:${H}:${Math.max(0, px)}:${Math.max(0, py)}:color=${fondo}`,
        'setsar=1',
        `tpad=stop_mode=clone:stop_duration=1`,
        `trim=end_frame=${finalF}`,
        'setpts=PTS-STARTPTS',
      ].filter(Boolean).join(',') + tras;
      filtros.push(`[${i}]${cadena}[${et}]`);
      return et;
    };
    // Encadenado: los dos lados enteros (A siguiendo, B empezando antes), xfade lineal y el trozo.
    const encadenado = (x, fIni, fFin) => {
      const f0 = fr(x.start);
      const ff = fr(fin(x));
      const ea = pieza(x.fundido.a, f0, ff);
      const eb = pieza(x.fundido.b, f0, ff);
      if (!ea && !eb) return null;
      const lado = (e) => {
        if (e) return e;
        const v = `fv${k++}`;
        filtros.push(`color=c=${fondo}:s=${W}x${H}:r=${fps}:d=${n((ff - f0 - 0.5) / fps)},format=${pix},setsar=1[${v}]`);
        return v;
      };
      const [a, b, et] = [`xa${k++}`, `xb${k++}`, `x${k++}`];
      filtros.push(`[${lado(ea)}]format=${pix},settb=1/${fps},setpts=N[${a}]`);
      filtros.push(`[${lado(eb)}]format=${pix},settb=1/${fps},setpts=N[${b}]`);
      filtros.push(
        `[${a}][${b}]xfade=transition=fade:duration=${n((ff - f0) / fps)}:offset=0,trim=start_frame=${fIni - f0}:end_frame=${fFin - f0},setpts=PTS-STARTPTS[${et}]`,
      );
      return et;
    };
    for (const c0 of clips) {
      const fIni = Math.max(fr(c0.start), tf);
      const fFin = Math.min(fr(fin(c0)), fr(B));
      if (fFin - fIni <= 0) continue;
      hueco(fIni);
      // Un vídeo que solo se mueve al entrar o al salir, por partes: lo quieto, como siempre.
      const borroso = c0.obturador && !c0.fundido ? borrosoDe(proyecto, c0, medio(c0), W, H) : null;
      const partes = borroso ? tramosBorrosos(borroso, fIni - fr(c0.start), fFin - fr(c0.start)).map((t) => [t.a + fr(c0.start), t.b + fr(c0.start)]) : c0.fundido || enteroSiempre(c0) || c0._entraNegro || c0._saleNegro || c0._congela ? [[fIni, fFin]] : cortesQuietos(proyecto, c0, medio(c0), { W, H, fps, f0: fr(c0.start), fIni, fFin });
      for (const [a, b] of partes) {
        const et = c0.fundido ? encadenado(c0, a, b) : pieza(c0, a, b);
        if (et) {
          segs.push(et);
          tf = b;
        } else hueco(b);
      }
    }
    hueco(fr(B));
    const tira = `t${k++}`;
    // Cada pista en fotogramas enteros (1/fps): con bases de tiempo distintas, overlay cogía el
    // fotograma anterior de la pista de encima y sus clips entraban un fotograma tarde.
    filtros.push(`${segs.map((s) => `[${s}]`).join('')}concat=n=${segs.length}:v=1:a=0,settb=1/${fps},setpts=N[${tira}]`);
    tiras.set(pista.id, tira);
  });

  // Tramos de la persona recortados al trozo (los segundos siguen siendo los del montaje).
  const enVentana = (x) =>
    !x || !ventana
      ? x
      : {
          ...x,
          tramos: x.tramos.map((tr) => ({ ...tr, a: Math.max(tr.a, A), b: Math.min(tr.b, B) })).filter((tr) => tr.b - tr.a > 0.5 / fps),
          clips: x.clips?.map((c) => ({ start: c.start - A, dur: c.dur })),
        };
  const negro = () => {
    const et = tiras.size || pila.some((x) => x.tipo === 'tanda') ? `vnegro${k++}` : 'vnegro';
    filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(total)}[${et}]`);
    return et;
  };
  // Efectos de cámara (zoom de golpe, temblor, latido, glitch): mueven los vídeos que tienen debajo, no
  // los textos; las máscaras de la persona pasan por el mismo movimiento. La copia limpia, sin ellos.
  const filtrosDe = (clips) => (op.limpia ? { geo: null, rgb: [] } : filtrosCamara({ ...proyecto, clips }, { fps, A, B, W }));
  const conCamara = (et, clips, pix) => {
    const cam = filtrosDe(clips);
    if (!cam.geo && !cam.rgb.length) return et;
    const r = `cam${k++}`;
    filtros.push(`[${et}]${[cam.geo, ...cam.rgb].filter(Boolean).join(',')},format=${pix}[${r}]`);
    return r;
  };
  /**
   * Máscara de la persona de unos tramos, con el movimiento de cámara de la pista de cada uno (si unos
   * están en una pista que la cámara mueve y otros no, una máscara por grupo).
   */
  const mascaraMovida = (datos) => {
    const grupos = new Map();
    for (const tr of datos.tramos) {
      const cs = camaraDePista(proyecto, tr.clip.pista);
      const clave = cs.map((c) => c.id).join('|');
      if (!grupos.has(clave)) grupos.set(clave, { cs, tramos: [] });
      grupos.get(clave).tramos.push(tr);
    }
    let out = null;
    for (const { cs, tramos } of grupos.values()) {
      let m = mascaraPersona(proyecto, { ...datos, tramos }, { W, H, fps, total, entradas, filtros, sig: () => k++, origen: A, dirTmp: op.dirTmp });
      if (!m) continue;
      const { geo } = filtrosDe(cs);
      if (geo) {
        const et = `mc${k++}`;
        filtros.push(`[${m}]${geo}[${et}]`);
        m = et;
      }
      if (out) {
        const et = `mj${k++}`;
        filtros.push(`[${out}][${m}]blend=all_mode=lighten[${et}]`);
        m = et;
      }
      out = m;
    }
    return out;
  };
  let vfinal = null; // lo compuesto hasta ahora, de abajo arriba
  // Los vídeos solos, sin los textos que tienen entre medias: de ahí sale la persona que va por delante
  // de los textos de las tandas de más arriba. Solo se monta si alguna lo pide.
  const tandas = tandasDe(pila);
  const extrasDe = (t) => {
    const e = !extras0 ? null : extras0.tandas ? extras0.tandas[tandas.indexOf(t)] : t === tandas[tandas.length - 1] ? extras0 : null;
    return e && { ...e, flash: enVentana(e.flash), persona: enVentana(e.persona) };
  };
  const pidePersona = (t) => !!extrasDe(t)?.persona?.tramos?.length;
  let soloVideos = null;
  const partirVideos = (i) => i >= 0 && tandas.slice(i).some((t, j) => i + j > 0 && pidePersona(t));
  let quemarAlFinal = '';

  /** Una tanda de textos y gráficos, encima de lo compuesto hasta ahora. */
  const ponerTanda = (tanda, ultima) => {
    const modos = tanda.fusion ? tramosFusion(tanda.fusion) : null;
    const extras = extrasDe(tanda);
    // Flash en la persona: su silueta se aclara hasta el blanco con la curva del fogonazo
    // (sube en 0,04 s y se apaga). Solo se calcula dentro de cada flash.
    if (extras?.flash?.tramos?.length) {
      const masc = mascaraMovida(extras.flash);
      if (masc) {
        const curva = extras.flash.clips
          .map(({ start: s, dur: d }) => `between(T,${n(s)},${n(s + d)})*if(lt(T-${n(s)},0.04),(T-${n(s)})/0.04,pow(max(0,1-(T-${n(s)}-0.04)/${n(Math.max(0.05, d - 0.04))}),2))`)
          .join('+');
        const zonas = extras.flash.clips.map(({ start: s, dur: d }) => `between(t,${n(s)},${n(s + d)})`).join('+');
        const [a, b, et] = [`fa${k++}`, `fb${k++}`, `fl${k++}`];
        // Las dos con el mismo reloj: si no, blend lee mal la hora (T) y el fogonazo no salía en el vídeo.
        filtros.push(`[${vfinal}]${DE_VIDEO},settb=1/${fps},setpts=N[${a}]`);
        filtros.push(`[${masc}]format=gbrp,settb=1/${fps},setpts=N[${b}]`);
        filtros.push(`[${a}][${b}]blend=all_expr='A+(255-A)*B/255*min(1,${curva})':enable='${zonas}',${A_VIDEO_OPACO}[${et}]`);
        vfinal = et;
      }
    }
    // Silueta en negro y parpadeo (vlog documental): en cada fotograma, el fondo por su factor,
    // la silueta en blanco 242 encima y el rebote de exposición (shared/documental.mjs).
    // Cada efecto con sus ajustes (Inspector › Silueta): color, opacidad y fondo van en la expresión;
    // los que cambian la forma (borde, suavizado, desplazamiento, la persona delante) van en una
    // pasada aparte con su máscara retocada. Sin tocar nada, una sola pasada como siempre.
    if (extras?.silueta?.efectos?.length) {
      const grupos = new Map();
      for (const c of extras.silueta.efectos) {
        const e = estiloSilueta(c.grafico);
        const clave = claveMascaraSilueta(e);
        if (!grupos.has(clave)) grupos.set(clave, { e, efectos: [] });
        grupos.get(clave).efectos.push(c);
      }
      const pasadas = [...grupos.values()].map((gr) => ({ ...gr, ex: expresionesSilueta(gr.efectos, fps, A) })).filter((gr) => gr.ex.hay);
      if (pasadas.length) {
        const sil = extras.silueta.tramos?.length ? enVentana(extras.silueta) : null;
        let masc = sil?.tramos?.length ? mascaraMovida(sil) : null;
        if (!masc) {
          masc = `sn${k++}`;
          filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(total)},format=gray,setsar=1[${masc}]`);
        }
        // La máscara, una copia por uso (con la persona delante, otra más sin retocar).
        const usos = pasadas.reduce((x, gr) => x + (gr.e.detras ? 2 : 1), 0);
        const mascaras = [masc];
        if (usos > 1) {
          mascaras.length = 0;
          for (let i = 0; i < usos; i++) mascaras.push(`sm${k++}`);
          filtros.push(`[${masc}]split=${usos}${mascaras.map((x) => `[${x}]`).join('')}`);
        }
        const f0 = Math.round(A * fps);
        for (const gr of pasadas) {
          const { e, ex } = gr;
          const zonas = gr.efectos
            .map((c) => `between(n,${Math.round(c.start * fps) - f0},${Math.round(c.start * fps) - f0 + (FOTOGRAMAS_SILUETA[c.grafico.tipo] || 0)})`)
            .join('+');
          let m = mascaras.shift();
          const fm = filtrosMascaraSilueta(e, W, H);
          if (fm.length) {
            const et = `sr${k++}`;
            filtros.push(`[${m}]format=gray,${fm.join(',')}[${et}]`);
            m = et;
          }
          let original = null;
          if (e.detras) {
            const [v1, v2] = [`sv${k++}`, `sv${k++}`];
            filtros.push(`[${vfinal}]split[${v1}][${v2}]`);
            vfinal = v1;
            original = v2;
          }
          const [a, b, et] = [`sa${k++}`, `sb${k++}`, `sl${k++}`];
          // Las dos entradas numeradas igual (un fotograma de cada una por fotograma del trozo): si no,
          // blend empareja mal la silueta (a 15 fps, interpolada) y N se adelanta.
          filtros.push(`[${vfinal}]${DE_VIDEO},settb=1/${fps},setpts=N[${a}]`);
          filtros.push(`[${m}]format=gbrp,settb=1/${fps},setpts=N[${b}]`);
          const S = `${ex.S}*B/255`;
          const expr = ex.porPlano ? [0, 1, 2].map((i) => `c${i}_expr='${blendSilueta(ex, S, i)}'`).join(':') : `all_expr='${blendSilueta(ex, S)}'`;
          filtros.push(`[${a}][${b}]blend=${expr}:enable='${zonas}',${A_VIDEO_OPACO}[${et}]`);
          vfinal = et;
          if (original) {
            // La persona (sin retocar) encima de la silueta en los fotogramas en que hay silueta.
            const conSil = gr.efectos
              .flatMap((c) => Array.from({ length: FOTOGRAMAS_SILUETA[c.grafico.tipo] || 0 }, (_, j) => (siluetaFotograma(c.grafico.tipo, j)?.silueta ? `eq(n,${Math.round(c.start * fps) - f0 + j})` : null)))
              .filter(Boolean)
              .join('+');
            const [o1, o2, pa, et2] = [`so${k++}`, `so${k++}`, `sp${k++}`, `sd${k++}`];
            filtros.push(`[${original}]format=yuva444p,settb=1/${fps},setpts=N[${o1}]`);
            filtros.push(`[${mascaras.shift()}]format=gray,lut=y='if(lte(val\\,16)\\,0\\,val)',settb=1/${fps},setpts=N[${o2}]`);
            filtros.push(`[${o1}][${o2}]alphamerge[${pa}]`);
            filtros.push(`[${vfinal}][${pa}]overlay=0:0:format=yuv444:enable='${conSil || 0}'[${et2}]`);
            vfinal = et2;
          }
        }
      }
    }
    // Copia del vídeo montado (sin textos) de la que sale la persona que va por delante.
    let fuentePersona = null;
    if (extras?.persona?.tramos?.length) {
      const [a, b] = [`vm${k++}`, `vp${k++}`];
      if (soloVideos && tandas.indexOf(tanda) > 0) {
        // Con textos por debajo: la persona, de los vídeos solos (como en la vista previa).
        filtros.push(`[${soloVideos}]split[${a}][${b}]`);
        soloVideos = a;
      } else {
        filtros.push(`[${vfinal}]split[${a}][${b}]`);
        vfinal = a;
      }
      fuentePersona = b;
    }
    // Las capas fotografiadas son RGB: a los colores del vídeo (bt709) antes de ponerlas. Si se deja a ffmpeg, lo
    // junta todo en un RGB hecho con la matriz de definición estándar: un rojo #FF5533 salía #FF612E y el vídeo de
    // debajo, un poco más oscuro.
    const ponerTextos = (mov) => {
      if (!mov) return;
      const i = entradas.length;
      entradas.push(['-i', mov]);
      const capa = `tc${k++}`;
      filtros.push(`[${i}:v]${A_VIDEO}[${capa}]`);
      if (modos) return void (vfinal = poner(vfinal, capa, modos));
      const et = `tx${k++}`;
      filtros.push(`[${vfinal}][${capa}]overlay=0:0:format=yuv444:eof_action=pass[${et}]`);
      vfinal = et;
    };
    // Negativo teñido (igual que la vista previa): dentro de las letras, el vídeo invertido en
    // gris multiplicado por el tinte de cada palabra y el tinte en trama al 55 %. La capa
    // capturada trae las letras ya en su tinte y su alfa.
    const ponerNegativo = (mov) => {
      if (!mov) return;
      const i = entradas.length;
      entradas.push(['-i', mov]);
      const [b1, b2, inv, nm1, nm2, tc, ta, col, cola, et] = ['nb1', 'nb2', 'ninv', 'nm1', 'nm2', 'ntc', 'nta', 'ncol', 'ncola', 'nfin'].map((x) => `${x}${k++}`);
      filtros.push(`[${vfinal}]split[${b1}][${b2}]`);
      filtros.push(`[${b2}]${DE_VIDEO},negate,format=gray,gblur=sigma=1.2,format=gbrp[${inv}]`);
      filtros.push(`[${i}:v]format=rgba,split[${nm1}][${nm2}]`);
      filtros.push(`[${nm1}]format=gbrp[${tc}]`);
      filtros.push(`[${nm2}]alphaextract[${ta}]`);
      filtros.push(`[${inv}][${tc}]blend=all_expr='A*B/255+0.55*(255-(255-A*B/255)*(255-B)/255-A*B/255)':shortest=0[${col}]`);
      filtros.push(`[${col}][${ta}]alphamerge,${A_VIDEO}[${cola}]`);
      filtros.push(`[${b1}][${cola}]overlay=0:0:format=yuv444:eof_action=pass[${et}]`);
      vfinal = et;
    };
    ponerTextos(extras?.textosMov);
    ponerNegativo(extras?.negativoMov);
    if (extras?.persona?.tramos?.length) {
      const mascara = mascaraMovida(extras.persona);
      if (mascara) {
        const [capa, et] = [`pc${k++}`, `pe${k++}`];
        filtros.push(`[${fuentePersona}]format=yuva420p[${capa}x];[${capa}x][${mascara}]alphamerge[${capa}]`);
        filtros.push(`[${vfinal}][${capa}]overlay=0:0:format=auto[${et}]`);
        vfinal = et;
      } else filtros.push(`[${fuentePersona}]nullsink`);
    }
    // Lo marcado «delante de la persona», encima de la silueta.
    ponerTextos(extras?.textosDelanteMov);
    ponerNegativo(extras?.negativoDelanteMov);
    // Textos (subtítulos y títulos) que no se han fotografiado, quemados con libass, de la pista de más
    // abajo a la de más arriba.
    const fotografiada = !!extras?.fotografiada || !!extras?.textosMov;
    const pistasTexto = tanda.pistas;
    const textos = proyecto.clips
      .filter((c) => c.texto && !c.grafico && pistasTexto.includes(c.pista) && !(fotografiada && (!esTitulo(proyecto, c) || extras?.titulos)))
      .map((c) => ({ ...c, rol: papelTexto(proyecto, c) }))
      .sort((x, y) => pistasTexto.indexOf(x.pista) - pistasTexto.indexOf(y.pista));
    if (textos.length && op.dirTmp) {
      const estilos = proyecto.estilos;
      const ass = path.join(op.dirTmp, ultima ? 'textos.ass' : `textos-${tanda.id}.ass`);
      const { dir: fuentes, metricas } = prepararFuentes(estilos, path.join(op.dirTmp, 'fuentes'));
      fs.writeFileSync(ass, construirAss(textos, estilos, W, H, metricas));
      const esc = (x) => x.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
      let quemar = `,ass=filename='${esc(ass)}':fontsdir='${esc(fuentes)}'`;
      // En un trozo, libass ve los segundos del montaje y se vuelve a poner a 0 después.
      if (A > 0) quemar = `,setpts=PTS+${n(A)}/TB${quemar},setpts=PTS-STARTPTS`;
      if (ultima) quemarAlFinal = quemar;
      else {
        const et = `qt${k++}`;
        filtros.push(`[${vfinal}]format=yuv420p${quemar}[${et}]`);
        vfinal = et;
      }
    }
  };

  // De abajo arriba. Los vídeos seguidos del fondo se montan juntos y luego pasan por la cámara; los que
  // van por encima de algún texto, cada uno por la suya (los textos de debajo no se mueven).
  const poner = (abajo, arriba, modos = null) => {
    const et = `o${k++}`;
    if (!modos) {
      filtros.push(`[${abajo}][${arriba}]overlay=0:0:format=auto[${et}]`);
      return et;
    }
    return mezclaFusion(abajo, arriba, modos, dePila);
  };
  /** Con qué modo se mezcla cada tramo de fotogramas de una pista en este trozo; null = todo normal. */
  const tramosFusion = (id) => {
    if (!proyecto.clips.some((c) => c.pista === id && hayFusion(c))) return null;
    const out = [];
    for (let f = fr(A); f < fr(B); f++) {
      const modo = fusionPista(proyecto, id, (f + 0.25) / fps, !!op.limpia);
      if (out.length && out[out.length - 1].modo === modo) out[out.length - 1].b = f + 1 - fr(A);
      else out.push({ a: f - fr(A), b: f + 1 - fr(A), modo });
    }
    return out.some((x) => x.modo !== 'normal') ? out : null;
  };
  let fondoListo = false;
  const cerrarFondo = () => {
    if (fondoListo) return;
    fondoListo = true;
    const primera = pila.find((x) => x.tipo === 'video' && tiras.has(x.pista));
    if (vfinal && primera) vfinal = conCamara(vfinal, camaraDePista(proyecto, primera.pista), 'yuv420p');
    vfinal ??= negro();
    if (partirVideos(0)) {
      const [a, b] = [`sv${k++}`, `sv${k++}`];
      filtros.push(`[${vfinal}]split[${a}][${b}]`);
      vfinal = a;
      soloVideos = b;
    }
  };
  /**
   * Capa de ajuste: sus efectos, sobre todo lo compuesto hasta ahora, solo en sus fotogramas y mezclados
   * con lo de debajo según su opacidad.
   */
  const ajustar = (et, c) => {
    const [fIni, fFin] = [Math.max(fr(c.start), fr(A)), Math.min(fr(fin(c)), fr(B))];
    const N = fFin - fIni;
    if (N <= 0) return et;
    const desdeF = fIni - fr(c.start);
    const efectos = pilaPorFotogramas(c, desdeF, N, fps, true);
    if (!efectos.length) return et;
    const op_ = opacidadPorFotogramas(c, desdeF, N, fps, opacidadEn);
    const [a, b, rgb, capa, r] = [`aj${k++}`, `aj${k++}`, `aj${k++}`, `aj${k++}`, `aj${k++}`];
    const de = fIni - fr(A);
    // (en YUV antes de nada: con un texto por debajo llega en un RGB hecho con otra matriz)
    filtros.push(`[${et}]format=yuv420p,settb=1/${fps},setpts=N,split[${a}][${b}]`);
    filtros.push(`[${b}]trim=start_frame=${de}:end_frame=${de + N},setpts=PTS-STARTPTS,${aRgb(false)}[${rgb}]`);
    // Su máscara dice dónde actúa la capa entera; las de sus efectos, dónde actúa cada uno.
    const { clip: donde, fx } = mascarasDeClip(c, efectos, desdeF, N);
    let puesta = ponerPila(rgb, efectos, { ...dePila, N, cuadro: fIni, opaco: true, mascaras: { fx } });
    if (donde) {
      const [m, x, y] = [`aj${k++}`, `aj${k++}`, `aj${k++}`];
      filtros.push(`[${ponerMascaras(donde, { ...dePila, N })}]${DE_GRIS_A_TODO}[${m}]`);
      filtros.push(`[${puesta}]format=gbrap10le[${x}]`);
      recortarCon(x, m, (ets, cadena) => filtros.push(`${ets.map((q) => `[${q}]`).join('')}${cadena}[${y}]`));
      puesta = y;
    }
    filtros.push(`[${puesta}]${op_ ? `format=gbrap10le,${op_.filtro(dePila)},` : ''}${aVideo(op_ || donde ? 'yuva420p' : 'yuv420p')},trim=end_frame=${N},settb=1/${fps},setpts=N+${de}[${capa}]`);
    filtros.push(`[${a}][${capa}]overlay=0:0:format=auto:eof_action=pass,format=yuv420p[${r}]`);
    return r;
  };
  pila.forEach((x, i) => {
    if (x.tipo === 'tanda') {
      cerrarFondo();
      ponerTanda(x, i === pila.length - 1);
      return;
    }
    const ajustes = proyecto.clips.filter((c) => c.pista === x.pista && esAjuste(medio(c)) && efectosDe(c).length && fin(c) > A + 0.5 / fps && c.start < B - 0.5 / fps);
    const tira = tiras.get(x.pista);
    const modos = tira ? tramosFusion(x.pista) : null;
    if (ajustes.length) {
      // La cámara mueve cada vídeo, no el ajuste: lo de debajo se cierra ya con la suya.
      cerrarFondo();
      const conPersona = soloVideos && partirVideos(tandas.findIndex((t) => t.videos.includes(x.pista)));
      for (const c of ajustes) {
        vfinal = ajustar(vfinal, c);
        if (conPersona) soloVideos = ajustar(soloVideos, c);
      }
    }
    if (!tira) return;
    if (!fondoListo) {
      vfinal = vfinal ? poner(vfinal, tira, modos) : tira;
      return;
    }
    let capa = conCamara(tira, camaraDePista(proyecto, x.pista), 'yuva420p');
    if (soloVideos && partirVideos(tandas.findIndex((t) => t.videos.includes(x.pista)))) {
      const [a, b] = [`sc${k++}`, `sc${k++}`];
      filtros.push(`[${capa}]split[${a}][${b}]`);
      capa = a;
      soloVideos = poner(soloVideos, b, modos);
    }
    vfinal = poner(vfinal, capa, modos);
  });
  if (!op.soloAudio) cerrarFondo();
  if (soloVideos) filtros.push(`[${soloVideos}]nullsink`);
  // Fotogramas numerados uno a uno: con tiempos que no caían justos, el codificador (-r) repetía
  // alguno y desde ahí todo salía un fotograma tarde.
  if (!op.soloAudio) filtros.push(`[${vfinal}]format=yuv420p${quemarAlFinal},setsar=1,settb=1/${fps},setpts=N[vout]`);

  // ── Audio ─────────────────────────────────────────────
  // En la copia limpia solo suenan las pistas de voz (sonido de cámara), sin música ni efectos.
  // (ahí el solo no cuenta: es para trabajar y dejaría la copia muda si no es de la voz)
  const pistasAudio = op.soloVideo ? [] : op.limpia ? proyecto.pistas.filter((p) => p.tipo === 'audio' && !p.muda && p.papel === 'voz') : pistasQueSuenan(proyecto);
  const porPapel = { voz: [], musica: [], sfx: [] };
  // amix (ffmpeg 6) pierde la mezcla entera si todas sus entradas empiezan tarde (adelay de
  // minutos: un tramo del final de un montaje largo salía en silencio). Una base de silencio
  // desde el segundo 0 lo evita y no cambia el volumen (normalize=0).
  const conBase = (lista) => {
    const sil = `sil${k++}`;
    filtros.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${n(total)}[${sil}]`);
    return [sil, ...lista];
  };
  const mezclar = (lista, nombre) => {
    if (lista.length === 1) filtros.push(`[${lista[0]}]anull[${nombre}]`);
    else {
      const todas = conBase(lista);
      filtros.push(`${todas.map((x) => `[${x}]`).join('')}amix=inputs=${todas.length}:normalize=0:duration=longest[${nombre}]`);
    }
    return nombre;
  };
  const suena = (c) => !!medio(c)?.audio;
  const filtroPista = new Map(pistasAudio.map((p) => [p.id, filtroMatriz(matrizDePista(p))]));
  // La música baja con la voz de antes de su fader: subirla o bajarla no cambia cuánto baja. Si ninguna voz
  // está tocada en el mezclador, la llave es la mezcla de voz tal cual (más abajo).
  const bajan = new Set(vocesQueBajanMusica(proyecto).map((p) => p.id));
  const hayMusica = pistasAudio.some((p) => p.papel === 'musica' && proyecto.clips.some((c) => c.pista === p.id && suena(c)));
  const llaveAparte = hayMusica && pistasAudio.some((p) => p.papel === 'voz' && filtroPista.get(p.id));
  const llaves = [];
  for (const pista of pistasAudio) {
    const suyos = [];
    for (const c of proyecto.clips.filter((c) => c.pista === pista.id)) {
      const m = medio(c);
      if (!m || !m.audio) continue;
      const i = entradaA(c);
      const ms = Math.round(c.start * 1000);
      const et = `a${k++}`;
      filtros.push(
        `[${i}]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,` +
          (c.audio?.reverso ? 'areverse,asetpts=PTS-STARTPTS,' : '') +
          // Velocidad constante: el audio al mismo ritmo que su vídeo, sin cambiar el tono.
          (esConstante(c) ? [...cadenaAtempo(factorConstante(c)), `atrim=duration=${n(c.dur)}`, 'asetpts=PTS-STARTPTS'].map((x) => `${x},`).join('') : '') +
          // Con claves de velocidad, el tempo va cambiando con la curva (también sin cambiar el tono).
          (velocidadVariable(c) ? audioVelocidad(c) : '') +
          filtrosAudioFx(c) +
          `${c.claves?.volumen?.length ? `volume='${expresionClave(c, 'volumen', 1)}':eval=frame` : `volume=${n(c.volumen ?? 1)}`}${fundidos(c)},adelay=${ms}:all=1[${et}]`,
      );
      suyos.push(et);
    }
    if (!suyos.length) continue;
    const destino = porPapel[pista.papel] || porPapel.sfx;
    // Volumen y panorámica de la pista (shared/mezcla.mjs), sobre todos sus clips ya mezclados. Sin nada
    // puesto en el mezclador, el grafo es el de siempre.
    const filtro = filtroPista.get(pista.id);
    const esLlave = llaveAparte && bajan.has(pista.id);
    if (!filtro && !esLlave) {
      destino.push(...suyos);
      continue;
    }
    let mp = mezclar(suyos, `mpista${k++}`);
    if (esLlave) {
      const [a, b] = [`mp${k++}`, `mp${k++}`];
      filtros.push(`[${mp}]asplit=2[${a}][${b}]`);
      mp = a;
      llaves.push(b);
    }
    if (filtro) {
      const et = `pista${k++}`;
      filtros.push(`[${mp}]${filtro}[${et}]`);
      mp = et;
    }
    destino.push(mp);
  }
  // Audio que sigue la curva de velocidad sin cambiar el tono: rubberband (hecho para cambiar el
  // tempo sobre la marcha; atempo con cambios cada 10 ms repetía trozos) con el tempo cambiado
  // cada 10 ms del bruto (asendcmd) a la velocidad media de ese trozo, así cada trozo dura en el
  // montaje lo que dice la curva. Al final, la duración exacta del clip. Sin rubberband en el
  // ffmpeg (AIFY_FFMPEG propio), atempo a la velocidad media: dura lo mismo pero no sigue la curva.
  function audioVelocidad(c) {
    const fin_ = [`apad=whole_dur=${n(c.dur)}`, `atrim=duration=${n(c.dur)}`, 'asetpts=PTS-STARTPTS'];
    if (!hayRubberband()) return [...cadenaAtempo(largoFuente(c) / c.dur), ...fin_].map((x) => `${x},`).join('');
    const tp = tempoPorTramos(c);
    const u = ++UNICO;
    const id = `rubberband@vt${u}`;
    const dir = op.dirTmp || os.tmpdir();
    const ruta = path.join(dir, `tempo-${u}.cmd`);
    fs.writeFileSync(ruta, tp.map((x) => `${x.T.toFixed(3)} ${id} tempo ${f9(x.tempo)};`).join('\n') + '\n');
    return [
      'asetnsamples=n=480:p=0',
      `asendcmd=f='${ruta.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}'`,
      `${id}=tempo=${f9(tp[0]?.tempo ?? 1)}`,
      ...fin_,
    ].map((x) => `${x},`).join('');
  }
  // Filtros de audio del clip (vlog documental): paso alto, paso bajo con barrido (tres biquads
  // con Q 0,5, 1 y 1 = |H| 1/(1+(f/fc)^6), cambiados por asendcmd cada 10 ms), medio/lados y canales.
  function filtrosAudioFx(c) {
    const a = c.audio;
    if (!hayAudioFx(a)) return '';
    const f = [];
    if (a.pasoAlto) f.push(`highpass=f=${n(a.pasoAlto)}:p=2`);
    if (a.pasoBajo?.length) {
      const u = ++UNICO; // único también con clips unidos (su grafo va dentro de este)
      const ids = Q_PASO_BAJO.map((_, j) => `lowpass@pb${u}x${j}`);
      const f0 = frecuenciaInicial(a.pasoBajo, c.in);
      const cmds = comandosPasoBajo(a.pasoBajo, c.in, c.dur, ids);
      const cambia = cmds.length > ids.length * 2;
      if (cambia) {
        const dir = op.dirTmp || os.tmpdir();
        const ruta = path.join(dir, `pasobajo-${u}.cmd`);
        fs.writeFileSync(ruta, cmds.join('\n') + '\n');
        f.push(`asendcmd=f='${ruta.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}'`);
      }
      Q_PASO_BAJO.forEach((q, j) => f.push(`lowpass@pb${u}x${j}=f=${n(f0 ?? 20000)}:p=2:t=q:w=${q}:m=${f0 === null ? 0 : 1}`));
      k++;
    }
    if (a.medio?.length || a.lados?.length) {
      const M = expresionCurva(a.medio, c.in, 1);
      const S = expresionCurva(a.lados, c.in, 1);
      f.push(`aeval=exprs='(val(0)+val(1))/2*(${M})+(val(0)-val(1))/2*(${S})|(val(0)+val(1))/2*(${M})-(val(0)-val(1))/2*(${S})':channel_layout=stereo`);
    }
    if (a.canales) f.push(`pan=stereo|c0=${n(a.canales[0])}*c0|c1=${n(a.canales[1])}*c1`);
    return f.map((x) => `${x},`).join('');
  }
  function fundidos(c) {
    const fe = Math.min(c.fundidoEntra || 0, c.dur);
    const fs = Math.min(c.fundidoSale || 0, c.dur);
    return (fe > 0.005 ? `,afade=t=in:st=0:d=${n(fe)}` : '') + (fs > 0.005 ? `,afade=t=out:st=${n(Math.max(0, c.dur - fs))}:d=${n(fs)}` : '');
  }
  const finales = [];
  let voz = porPapel.voz.length ? mezclar(porPapel.voz, `mvoz${k++}`) : null;
  if (porPapel.musica.length) {
    let musica = mezclar(porPapel.musica, `mmus${k++}`);
    if (voz && proyecto.ducking !== false) {
      // La música baja sola mientras hay voz y vuelve en los silencios. Como mucho 6 dB (mix=0.5
      // deja la mitad sin comprimir): con 10-15 dB, en un vídeo hablado de principio a fin la
      // música desaparecía en la exportación aunque en la vista previa se oyera bien.
      let llave = `llave${k++}`;
      const unClip = (llaves.length || porPapel.voz.length) === 1; // las demás mezclas ya duran todo el vídeo
      if (llaves.length) mezclar(llaves, llave);
      else {
        const v2 = `v${k++}`;
        filtros.push(`[${voz}]asplit=2[${v2}][${llave}]`);
        voz = v2;
      }
      if (unClip) {
        // El compresor acaba con la primera de sus dos entradas: con un solo clip de voz más corto que la
        // música, la música se callaba al acabar la voz.
        filtros.push(`[${llave}]apad=whole_dur=${n(total)}[${llave}s]`);
        llave += 's';
      }
      const dk = `duck${k++}`;
      filtros.push(`[${musica}][${llave}]sidechaincompress=threshold=0.03:ratio=4:attack=40:release=400:makeup=1:mix=0.5[${dk}]`);
      musica = dk;
    }
    finales.push(musica);
  }
  if (voz) finales.push(voz);
  if (porPapel.sfx.length) finales.push(mezclar(porPapel.sfx, `msfx${k++}`));
  if (op.soloVideo) {
    // Trozo: sin audio (se mezcla entero al unir).
  } else if (!finales.length) filtros.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${n(total)}[aout]`);
  else {
    // Volumen final como el de Instagram/TikTok: −14 LUFS y nunca por encima de −1,5 dB (sin saturar).
    const todas = finales.length === 1 ? finales : conBase(finales);
    const final = `${todas.length === 1 ? `[${todas[0]}]` : `${todas.map((x) => `[${x}]`).join('')}amix=inputs=${todas.length}:normalize=0:duration=longest,`}`;
    const sonoridad = proyecto.sonoridad === false ? '' : ',loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000';
    // Limitador de picos (el af_lineal de los scripts: ganancia fija y alimiter).
    const limitador = proyecto.limitador ? `,alimiter=limit=${n(proyecto.limitador)}:attack=2:release=60:level=0` : '';
    // El máster va antes de llevar la mezcla a −14 LUFS: con eso puesto cambia lo que entra, no lo fuerte que sale.
    const master = filtroMaster(proyecto);
    filtros.push(`${final}apad,atrim=duration=${n(total)}${master && `,${master}`}${sonoridad}${limitador}[aout]`);
  }

  return { entradas, grafo: filtros.join(';\n'), total, W, H };
}

const BT709 = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const CODIF_VIDEO = (fps, rapido) =>
  rapido
    ? // Codificador por hardware del Mac: 4-5 veces más rápido en este equipo; para largos de YouTube.
      ['-c:v', 'h264_videotoolbox', '-allow_sw', '1', '-profile:v', 'high', '-b:v', '16M', '-maxrate', '20M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', ...BT709, '-r', String(fps)]
    : [
        '-c:v', 'libx264', '-preset', 'faster', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-b:v', '16M', '-maxrate', '20M', '-bufsize', '32M',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
        '-r', String(fps),
      ];
// La copia limpia es de archivo: hardware, 12 Mbps.
const CODIF_LIMPIA = (fps) => ['-c:v', 'h264_videotoolbox', '-allow_sw', '1', '-profile:v', 'high', '-b:v', '12M', '-pix_fmt', 'yuv420p', ...BT709, '-r', String(fps)];
const CODIF_AUDIO = ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'];

/** Argumentos de ffmpeg para una salida (`limpia` = copia de Biblioteca). */
export function argsFfmpeg(proyecto, { salida, scriptGrafo, rapido = false, limpia = false, extras = null, prisa = null }) {
  const g = construirGrafo(proyecto, { limpia, dirTmp: path.dirname(scriptGrafo), extras, prisa });
  fs.writeFileSync(scriptGrafo, comprobarGrafo(g.grafo));
  const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.5'];
  for (const e of prisa ? conChip(g.entradas, prisa.fichas) : g.entradas) args.push(...e);
  args.push(...argsGrafo(scriptGrafo), '-map', '[vout]', '-map', '[aout]');
  args.push(...(limpia ? CODIF_LIMPIA(proyecto.fps) : CODIF_VIDEO(proyecto.fps, rapido)), ...CODIF_AUDIO);
  args.push('-t', n(g.total), '-movflags', '+faststart', salida);
  return { args, total: g.total };
}

// Avisos de ffmpeg cuando el chip no puede con un vídeo a mitad.
const FALLO_CHIP = /hardware accelerator failed|vt decoder cb|Error submitting packet to decoder|Error while decoding/i;

/** Lanza ffmpeg. Al acabar bien devuelve { fotogramas, errores }: los escritos y el final de sus avisos. */
function pasada(args, total, onProgreso, alHijo) {
  const hijo = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  alHijo(hijo);
  let errores = '';
  let fotogramas = 0;
  hijo.stdout.on('data', (b) => {
    const f = String(b).match(/frame=\s*(\d+)/g);
    if (f) fotogramas = Number(f[f.length - 1].split('=')[1]);
    const m = String(b).match(/out_time_us=(\d+)/g);
    if (m && onProgreso) onProgreso(Math.min(1, Number(m[m.length - 1].split('=')[1]) / 1e6 / total));
  });
  hijo.stderr.on('data', (b) => (errores = (errores + String(b)).slice(-6000)));
  return new Promise((res, rej) => {
    hijo.on('close', (codigo, senal) => {
      if (codigo === 0) res({ fotogramas, errores });
      // ffmpeg atrapa SIGTERM y sale con 255: si lo hemos parado nosotros, es una cancelación.
      else if (senal || hijo.killed) rej(Object.assign(new Error('Exportación cancelada'), { senal, errores: errores.slice(-2500) }));
      else rej(new Error(`ffmpeg terminó con código ${codigo}.\n${errores.slice(-2500)}`));
    });
  });
}

/**
 * Lanza la exportación: primero el final y, si se pide, la copia limpia en otra pasada
 * (un solo ffmpeg con dos salidas y dos codificadores distintos se atasca a veces en ffmpeg 9).
 * Devuelve { promesa, cancelar }. onProgreso(0..1).
 */
export function exportar(proyecto, { salida, salidaLimpia, onProgreso, rapido = false, capas = null }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-film-'));
  let hijo = null;
  let cancelado = false;
  const peso = !salida ? 0 : salidaLimpia ? 0.8 : 1; // la limpia va por hardware: ~20 % del tiempo
  const promesa = (async () => {
    // Sin `salida`, solo la copia limpia (el final ya salió por trozos).
    if (salida) {
      const extras = capas ? await capas(tmp) : null;
      if (cancelado) throw new Error('Exportación cancelada');
      const a = argsFfmpeg(proyecto, { salida, scriptGrafo: path.join(tmp, 'grafo.txt'), rapido, extras });
      fs.writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(a.args, null, 1));
      await pasada(a.args, a.total, (x) => onProgreso?.(x * peso), (h) => (hijo = h));
    }
    if (salidaLimpia && !cancelado) {
      const limpia = async (prisa) => {
        const b = argsFfmpeg(proyecto, { salida: salidaLimpia, scriptGrafo: path.join(tmp, 'grafo-limpio.txt'), limpia: true, prisa });
        const r = await pasada(b.args, b.total, (x) => onProgreso?.(peso + x * (1 - peso)), (h) => (hijo = h));
        if (prisa && FALLO_CHIP.test(r.errores)) throw new Error(r.errores.slice(-400));
      };
      const deprisa = process.env.AIFY_FILM_DESPACIO === '1' ? null : { fichas: await fichasDe(proyecto) };
      await limpia(deprisa).catch((e) => {
        if (!deprisa || cancelado) throw e;
        console.error('[exportar] la copia limpia se repite por el camino de siempre:', e.message.slice(0, 400));
        return limpia(null);
      });
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    return { salida, salidaLimpia };
  })().catch((e) => {
    throw new Error(`${e.message}${e.message.includes('cancelada') ? '' : `\nGrafo en ${tmp}`}`);
  });
  return {
    promesa,
    cancelar: () => {
      cancelado = true;
      hijo?.kill('SIGTERM');
    },
  };
}

// ── Exportación por trozos ──────────────────────────────
// Cada trozo es [a, b) del montaje, solo vídeo, con el mismo codificador que el final: se
// pegan sin recodificar (concat con -c copy) y el audio se mezcla entero aparte.

/**
 * Exporta el vídeo (sin audio) de un trozo a `salida`. Devuelve { promesa, cancelar }.
 * Primero deprisa (electron/acelerar.mjs: el chip descodifica, se lee solo lo que se ve y el color va
 * después de reducir). Si algo falla o no salen todos los fotogramas, se repite por el camino de
 * siempre sin que haya que hacer nada. AIFY_FILM_DESPACIO=1 va directo al de siempre.
 */
export function exportarTrozo(proyecto, { ventana, salida, rapido = false, limpia = false, foto = false, extras = null, dirTmp, onProgreso, prioridadBaja = false }) {
  const script = path.join(dirTmp, `grafo-${ventana.fa}.txt`);
  const total = ventana.b - ventana.a;
  const N = ventana.fb - ventana.fa;
  let hijo = null;
  let cancelado = false;
  const pasadaTrozo = async (prisa) => {
    const g = construirGrafo(proyecto, { dirTmp, extras, ventana, soloVideo: true, limpia, prisa });
    fs.writeFileSync(script, comprobarGrafo(g.grafo));
    const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.5'];
    const entradas = prisa ? conChip(g.entradas, prisa.fichas) : g.entradas;
    // (para probar la vuelta atrás: AIFY_FILM_ROMPER=1 estropea solo el camino rápido)
    if (prisa && process.env.AIFY_FILM_ROMPER === '1') args.push('-hwaccel_de_mentira', '1');
    for (const e of entradas) args.push(...e);
    if (foto) {
      // Un fotograma en PNG, sin pasar por el códec: para miniaturas y capturas.
      fs.writeFileSync(script, `${g.grafo};\n[vout]scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb24[vfoto]`);
      args.push(...argsGrafo(script), '-map', '[vfoto]', '-an', '-frames:v', '1', '-update', '1', salida);
    } else {
      args.push(...argsGrafo(script), '-map', '[vout]', '-an', ...CODIF_VIDEO(proyecto.fps, rapido));
      args.push('-frames:v', String(N), '-video_track_timescale', String(proyecto.fps * 1000), salida);
    }
    const r = await pasada(args, total, onProgreso, (h) => {
      hijo = h;
      if (cancelado) h.kill('SIGTERM');
      if (prioridadBaja) {
        try {
          os.setPriority(h.pid, 15);
        } catch {}
      }
    });
    // El chip puede fallar a mitad y ffmpeg acabar «bien» con fotogramas de menos o rotos.
    if (prisa && (r.fotogramas !== N || (entradas.some((e) => e.includes('-hwaccel')) && FALLO_CHIP.test(r.errores)))) throw new Error(`${r.fotogramas} de ${N} fotogramas. ${r.errores.slice(-400)}`);
  };
  const promesa = (async () => {
    if (process.env.AIFY_FILM_DESPACIO !== '1') {
      try {
        const prisa = { fichas: await fichasDe(proyecto) };
        if (cancelado) throw new Error('Exportación cancelada');
        return await pasadaTrozo(prisa);
      } catch (e) {
        if (cancelado) throw e; // (si ffmpeg se ha caído solo, no es una cancelación)
        console.error(`[trozos] ${ventana.a}-${ventana.b} s: deprisa ha fallado y se repite por el camino de siempre. ${e.message.slice(0, 400)}`);
      }
    }
    await pasadaTrozo(null);
  })();
  return {
    promesa,
    cancelar: () => {
      cancelado = true;
      hijo?.kill('SIGTERM');
    },
  };
}

/** Mezcla de audio del montaje entero (AAC) en `salida`. */
export function exportarAudio(proyecto, { salida, dirTmp, limpia = false, rango = null, wav = false, onProgreso, alHijo }) {
  const g = construirGrafo(proyecto, { dirTmp, soloAudio: true, limpia });
  const script = path.join(dirTmp, 'grafo-audio.txt');
  fs.writeFileSync(script, comprobarGrafo(g.grafo));
  const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.5'];
  for (const e of g.entradas) args.push(...e);
  // Un tramo: se mezcla entero (la sonoridad y la música que baja con la voz son las del vídeo) y se guarda solo eso.
  const [desde, dura] = rango ? [rango.a, rango.b - rango.a] : [0, g.total];
  args.push(...argsGrafo(script), '-map', '[aout]', '-vn', ...(wav ? ['-c:a', 'pcm_s24le', '-ar', '48000'] : CODIF_AUDIO), ...(desde ? ['-ss', n(desde)] : []), '-t', n(dura), salida);
  return pasada(args, dura, onProgreso, alHijo || (() => {}));
}

/** Pega los trozos (sin recodificar) con el audio y deja el final listo para Instagram. */
export function unirTrozos(trozos, audio, { salida, total, dirTmp, alHijo }) {
  const lista = path.join(dirTmp, 'trozos.txt');
  fs.writeFileSync(lista, trozos.map((t) => `file '${t.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-f', 'concat', '-safe', '0', '-i', lista, '-i', audio,
    '-map', '0:v', '-map', '1:a', '-c', 'copy', '-t', n(total), '-movflags', '+faststart', salida];
  return pasada(args, total, null, alHijo || (() => {}));
}

// ── Clips unidos (compuestos) ───────────────────────────
// La vista previa ve el montaje de dentro pintado a un archivo intermedio del tamaño de los proxies
// (720 en el lado corto), con el mismo grafo que la exportación. Al exportar no se usa: el montaje
// de dentro va a calidad completa en el propio grafo (construirGrafo → montarCompuesto).

/** Pinta el compuesto `medio` a `salida` (mp4 del tamaño de un proxy). Devuelve la ruta. */
export async function pintarCompuesto(recibido, salida, onProgreso) {
  const medio = sanearMedio(recibido);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-film-unidos-'));
  try {
    const pv = proyectoCompuesto(medio);
    const g = construirGrafo(pv, { dirTmp: tmp });
    const escala = medio.ancho >= medio.alto ? 'scale=-2:720' : 'scale=720:-2';
    const script = path.join(tmp, 'grafo.txt');
    fs.writeFileSync(script, `${comprobarGrafo(g.grafo)};\n[vout]${escala}:flags=bicubic,format=yuv420p[vproxy]`);
    const args = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.5'];
    for (const e of g.entradas) args.push(...e);
    const parcial = path.join(tmp, 'unidos.mp4');
    args.push(...argsGrafo(script), '-map', '[vproxy]', '-map', '[aout]');
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-g', String(Math.max(1, Math.round(pv.fps / 2))), '-r', String(pv.fps));
    args.push('-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-t', n(g.total), '-movflags', '+faststart', parcial);
    await pasada(args, g.total, onProgreso, () => {});
    fs.renameSync(parcial, salida);
    return salida;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
