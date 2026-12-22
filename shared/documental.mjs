// Efectos «documental» (vlog de cine): los del vídeo 2 de Gonzalo López (SOLD OUT), calcados de
// sus scripts de Python (_build/intro/build_intro2.py y _build/vlog/build_vlog.py) para que
// @Film los haga como efectos normales, editables, y se vean igual en la vista previa y al exportar.
//
// Aquí va solo lo que no depende del navegador ni de ffmpeg:
// - AzarPy: el generador de números de Python (Mersenne Twister) tal cual, para que el glitch y
//   la flecha dibujada a mano salten igual que en el render de Python.
// - Tratamiento por clip (B/N, rojo, oscuro, aberración cromática, viñeta): filtros de ffmpeg y
//   los valores de la vista previa (feColorMatrix / feComponentTransfer en sRGB).
// - Siluetas en negro / parpadeo y flash de corte: qué pasa en cada fotograma.
// - Filtros de audio por clip (paso bajo con barrido, paso alto, medio/lados, canales, al revés).

import { ajusteDe } from './parametros-documental.mjs';

const lim = (x) => Math.max(0, Math.min(1, x));
const n6 = (x) => Number(x).toFixed(6);

/** ease() de los scripts: sale rápido y frena (cúbica). */
export const ease = (x) => 1 - Math.pow(1 - lim(x), 3);

// ── Azar de Python (random.seed(int), random(), choice, randint, uniform) ─────────────────
const N = 624;
const M = 397;
export class AzarPy {
  constructor(semilla = 0) {
    this.mt = new Uint32Array(N);
    this.i = N + 1;
    this.semilla(semilla);
  }
  iniciar(s) {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < N; i++) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (Math.imul(1812433253, p) + i) >>> 0;
    }
    this.i = N;
  }
  /** random.seed(a) con un entero: init_by_array con sus trozos de 32 bits (|a|). */
  semilla(a) {
    let x = BigInt(Math.abs(Math.trunc(Number(a))));
    const clave = [];
    do {
      clave.push(Number(x & 0xffffffffn));
      x >>= 32n;
    } while (x > 0n);
    this.iniciar(19650218);
    const mt = this.mt;
    let i = 1;
    let j = 0;
    for (let k = Math.max(N, clave.length); k > 0; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + clave[j] + j) >>> 0;
      i++;
      j++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
      if (j >= clave.length) j = 0;
    }
    for (let k = N - 1; k > 0; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
    }
    mt[0] = 0x80000000;
    this.i = N;
    return this;
  }
  u32() {
    const mt = this.mt;
    if (this.i >= N) {
      let k = 0;
      for (; k < N - M; k++) {
        const y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff);
        mt[k] = mt[k + M] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      for (; k < N - 1; k++) {
        const y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff);
        mt[k] = mt[k + (M - N)] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      const y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff);
      mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      this.i = 0;
    }
    let y = mt[this.i++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }
  random() {
    const a = this.u32() >>> 5;
    const b = this.u32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }
  bits(k) {
    return this.u32() >>> (32 - k);
  }
  /** _randbelow(n) de Python (por rechazo con getrandbits). */
  bajo(n) {
    const k = Math.max(1, Math.ceil(Math.log2(n + 1)));
    let r = this.bits(k);
    while (r >= n) r = this.bits(k);
    return r;
  }
  elegir(lista) {
    return lista[this.bajo(lista.length)];
  }
  entre(a, b) {
    return a + this.bajo(b - a + 1);
  }
  uniforme(a, b) {
    return a + (b - a) * this.random();
  }
}

/**
 * Semilla del glitch en el fotograma `j` del clip, como `random.seed(int(t * 25))` del script:
 * `reloj` = segundo del reloj de Python en el fotograma 0 del montaje y `f0` = fotograma del
 * montaje en que empieza el clip (las mismas cuentas en coma flotante que Python).
 */
export function semillaFotograma(g, j, fps, start) {
  const reloj = Number(g?.datos?.reloj ?? 0) || 0;
  const f0 = g?.datos?.f0 !== undefined && g.datos.f0 !== '' ? Number(g.datos.f0) : Math.ceil(start * fps - 1e-6);
  return Math.trunc((reloj + (f0 + j) / fps) * fps);
}

// ── Tratamiento por clip (después del encuadre) ─────────────────────────────────────────
// trato = { vineta?: ángulo (PI/5), bn?: { modo: 'luma' | 'eq', contraste, brillo },
//           rojo?: true, oscuro?: factor (0,55), cromatico?: px a 1920 de ancho (14) }
// Orden (el de los scripts): viñeta → B/N → rojo → oscuro → cromático.

export const ROJO = { mul: [1.3, 0.42, 0.38], suma: [18, 0, 0] };
const LUMA = [0.299, 0.587, 0.114];

export const hayTrato = (t) => !!t && !!(t.vineta || t.bn || t.rojo || (t.oscuro && t.oscuro !== 1) || t.cromatico);

/**
 * B/N como recta sobre la luma (0-255): salida = luma·k + d.
 * - 'luma' (build_vlog): (g − 128)·contraste + 128 + brillo.
 * - 'eq' (build_intro): hue=s=0 + eq=contrast:brightness de ffmpeg, que trabaja en la luma de
 *   rango limitado (16-235): Y' = 256·(c·(Y/255 − ½) + ½ + b) y vuelta a 0-255.
 */
export function rectaBN(bn) {
  const c = Number(bn?.contraste ?? 1);
  const b = Number(bn?.brillo ?? 0);
  if (bn?.modo === 'eq') {
    // L → Y = 16 + 219·L/255 → Y' → L' = (Y' − 16)·255/219
    const k = ((256 * c) / 255) * (219 / 255) * (255 / 219);
    const d = (256 * (c * (16 / 255 - 0.5) + 0.5 + b) - 16) * (255 / 219);
    return { k, d };
  }
  return { k: c, d: 128 - 128 * c + b };
}

/** Filtros de ffmpeg del tratamiento (lienzo de W px de ancho). [] si no hay nada. */
export function filtrosTrato(t, { W, id = 'cr', zoom = null }) {
  if (!hayTrato(t)) return [];
  // En RGB empaquetado, como los scripts (después del LUT): la viñeta de ffmpeg en YUV o en RGB
  // planar (gbrp) trata dos canales como croma y oscurece y quita color de más en las esquinas.
  const f = ['format=rgb24'];
  // Viñeta pegada a la imagen: con el empuje (zoom animado) crece con ella, como en los scripts,
  // que la ponían antes de empujar. Agrandar la viñeta k veces = dividir su ángulo entre k.
  if (t.vineta) f.push(t.vinetaPegada && zoom ? `vignette=angle='${n6(t.vineta)}/(${zoom})':eval=frame` : `vignette=angle=${n6(t.vineta)}`);
  if (t.bn) {
    if (t.bn.modo === 'eq') f.push('hue=s=0', `eq=contrast=${n6(t.bn.contraste ?? 1)}:brightness=${n6(t.bn.brillo ?? 0)}`);
    else {
      const { k, d } = rectaBN(t.bn);
      const [r, g, b] = LUMA;
      f.push(`colorchannelmixer=rr=${r}:rg=${g}:rb=${b}:gr=${r}:gg=${g}:gb=${b}:br=${r}:bg=${g}:bb=${b}`);
      const e = `clip(val*${n6(k)}+${n6(d)}\\,0\\,255)`;
      f.push(`lutrgb=r='${e}':g='${e}':b='${e}'`);
    }
  }
  if (t.rojo) {
    const [mr, mg, mb] = ROJO.mul;
    f.push(`lutrgb=r='clip(val*${mr}+${ROJO.suma[0]}\\,0\\,255)':g='val*${mg}':b='val*${mb}'`);
  }
  if (t.oscuro && t.oscuro !== 1) f.push(`lutrgb=r='val*${n6(t.oscuro)}':g='val*${n6(t.oscuro)}':b='val*${n6(t.oscuro)}'`);
  if (t.cromatico) {
    // np.roll del rojo +d y del azul −d, y la media de 5 copias corridas −2p … +2p (p = 12 a 1920).
    const d = Math.round((t.cromatico * W) / 1920);
    const p = Math.round((12 * W) / 1920);
    f.push(cromaticoFfmpeg(d, p, id));
  }
  return f;
}

/** Aberración cromática con rgbashift (borde que da la vuelta, como np.roll) y mix de 5 copias. */
function cromaticoFfmpeg(d, p, id) {
  const ramas = [-2, -1, 0, 1, 2].map((k) => `rgbashift=rh=${d + k * p}:gh=${k * p}:bh=${-d + k * p}:edge=wrap`);
  // Dentro de una cadena: split, cada rama y mix (etiquetas propias `id`, sin chocar con el grafo).
  return `split=5${ramas.map((_, i) => `[${id}${i}]`).join('')};${ramas.map((r, i) => `[${id}${i}]${r}[${id}o${i}]`).join(';')};${ramas.map((_, i) => `[${id}o${i}]`).join('')}mix=inputs=5`;
}

/** Ángulo de la viñeta en el instante `local` del clip (con «pegada», dividido entre lo que ha crecido el zoom). */
export function anguloVineta(t, escalaAhora, escalaInicio) {
  if (!t?.vineta) return 0;
  if (!t.vinetaPegada || !(escalaInicio > 0)) return t.vineta;
  return t.vineta / (escalaAhora / escalaInicio);
}

/** Desplazamientos de la aberración cromática (px del lienzo de ancho W): rojo, azul y paso de la media. */
export function cromaticoPx(t, W) {
  return { d: Math.round(((t?.cromatico ?? 0) * W) / 1920), p: Math.round((12 * W) / 1920) };
}

/**
 * Matriz 4×5 de feColorMatrix (en sRGB) del B/N + rojo + oscuro juntos (todo es lineal por canal
 * salvo los recortes, que la vista previa hace al final). null si no hay nada de eso.
 */
export function matrizTrato(t) {
  if (!t || !(t.bn || t.rojo || (t.oscuro && t.oscuro !== 1))) return null;
  // filas [r, g, b, offset(0-1)]
  let m = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ];
  const por = (a) => m.map((fila, i) => [0, 1, 2].map((j) => fila[0] * 0 + a[i][0] * m[0][j] + a[i][1] * m[1][j] + a[i][2] * m[2][j]).concat([a[i][0] * m[0][3] + a[i][1] * m[1][3] + a[i][2] * m[2][3] + a[i][3]]));
  if (t.bn) {
    const { k, d } = rectaBN(t.bn);
    const fila = [LUMA[0] * k, LUMA[1] * k, LUMA[2] * k, d / 255];
    m = por([fila, fila, fila]);
  }
  if (t.rojo) m = por([[ROJO.mul[0], 0, 0, ROJO.suma[0] / 255], [0, ROJO.mul[1], 0, 0], [0, 0, ROJO.mul[2], 0]]);
  if (t.oscuro && t.oscuro !== 1) {
    const o = t.oscuro;
    m = por([[o, 0, 0, 0], [0, o, 0, 0], [0, 0, o, 0]]);
  }
  return m;
}

/** Paradas de la viñeta para un degradado radial negro (alfa = 1 − cos⁴(ángulo·d/dmax)). */
export function paradasVineta(angulo, n = 24) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const c = Math.cos(angulo * u);
    out.push([u, 1 - c * c * c * c]);
  }
  return out;
}

// ── Siluetas (flash en la persona en negro y parpadeo) ─────────────────────────────────
// siluetanegro: 3 fotogramas con la silueta blanca sobre negro, otros 3 en que vuelve el fondo
// (25 %, 70 %, 90 %) y 4 de rebote de exposición (×1,35, 1,22, 1,10, 1,03). parpadeo: silueta en
// los fotogramas 0 y 2. La silueta es blanco 242.
export const SILUETA_FONDO = [0, 0, 0, 0.25, 0.7, 0.9];
export const SILUETA_REBOTE = [1.35, 1.22, 1.1, 1.03];
export const BLANCO_SILUETA = 242;
export const EFECTOS_SILUETA = ['siluetanegro', 'siluetaparpadeo'];

/** Qué toca en el fotograma `j` del efecto: fondo (factor), si va la silueta y el brillo (×). */
export function siluetaFotograma(tipo, j) {
  if (tipo === 'siluetanegro') {
    if (j >= 0 && j < 6) return { fondo: SILUETA_FONDO[j], silueta: true, brillo: 1 };
    if (j >= 6 && j < 10) return { fondo: 1, silueta: false, brillo: SILUETA_REBOTE[j - 6] };
  } else if (tipo === 'siluetaparpadeo') {
    if (j === 0 || j === 2) return { fondo: 1, silueta: true, brillo: 1 };
  }
  return null;
}
/** Fotogramas que dura cada uno. */
export const FOTOGRAMAS_SILUETA = { siluetanegro: 10, siluetaparpadeo: 3 };

/** Fotograma local del clip en el segundo `t` del montaje (exacto en los bordes). */
export const fotogramaLocal = (c, t, fps) => Math.floor((t - c.start) * fps + 1e-4);

/** Silueta en `t`: lo que toca (el primero que pinte algo) y su clip, o null. */
export function siluetaClipEn(clips, t, fps) {
  for (const c of clips) {
    if (t < c.start - 1e-4 || t >= c.start + c.dur - 1e-4) continue;
    const r = siluetaFotograma(c.grafico.tipo, fotogramaLocal(c, t, fps));
    if (r) return { r, c };
  }
  return null;
}

/** Silueta en `t`: lo que toca (el primero que pinte algo) o null. */
export const siluetaEn = (clips, t, fps) => siluetaClipEn(clips, t, fps)?.r ?? null;

/** #RRGGBB → [r, g, b]. */
export function rgbDe(hex, d = [0, 0, 0]) {
  const h = String(hex || '').replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  if (!/^[0-9a-fA-F]{6}$/.test(v)) return d;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Ajustes de la silueta de un gráfico (Inspector › Silueta y Fondo; shared/parametros-documental.mjs).
 * borde, suave, dx y dy en px de un lienzo de 1920 de ancho.
 */
export function estiloSilueta(g) {
  const N = (k) => Number(ajusteDe(g, k)) || 0;
  return {
    color: rgbDe(ajusteDe(g, 'silColor'), [BLANCO_SILUETA, BLANCO_SILUETA, BLANCO_SILUETA]),
    opacidad: lim(Number(ajusteDe(g, 'silOpacidad') ?? 1)),
    borde: N('silBorde'),
    suave: Math.max(0, N('silSuave')),
    dx: N('silX'),
    dy: N('silY'),
    detras: ajusteDe(g, 'silDetras') === 'si',
    fondoColor: rgbDe(ajusteDe(g, 'fondoColor'), [0, 0, 0]),
  };
}

/** ¿La forma de la silueta es la de la persona tal cual (sin borde, suavizado, desplazamiento ni la persona delante)? */
export const mascaraSiluetaPorDefecto = (e) => !e.borde && !e.suave && !e.dx && !e.dy && !e.detras;

/**
 * Crecer (borde > 0) o encoger (< 0) la silueta `|borde|` px: desenfoque y umbral en el 12 %
 * (o el 88 %) del blanco, que en un borde recto queda a 1,19 sigmas (sigma = 0,84·|borde|), con
 * una rampa de ~10 niveles para que siga suave. El 12 % deja fuera el negro de 16 de ffmpeg. Lo
 * mismo en la vista previa y en ffmpeg.
 */
export function umbralBordeSilueta(borde) {
  return { sigma: Math.abs(borde) * 0.84, umbral: borde > 0 ? 30 : 225, ganancia: 25.5 };
}

/** Filtros de ffmpeg (sobre la máscara gris de W × H) con la forma de la silueta. [] si es la de siempre. */
export function filtrosMascaraSilueta(e, W, H) {
  const k = W / 1920;
  const f = [];
  if (e.borde) {
    const u = umbralBordeSilueta(e.borde);
    f.push(`gblur=sigma=${n6(u.sigma * k)}`, `lut=y='clip((val-${u.umbral})*${u.ganancia}+127.5\\,0\\,255)'`);
  }
  if (e.suave) f.push(`gblur=sigma=${n6(e.suave * k)}`);
  const dx = Math.round(e.dx * k);
  const dy = Math.round(e.dy * k);
  // Lo que entra por el borde, a 0 (el negro de pad en gris es 16).
  if (dx || dy) f.push(`pad=${W + Math.abs(dx)}:${H + Math.abs(dy)}:${Math.max(dx, 0)}:${Math.max(dy, 0)}:black`, `crop=${W}:${H}:${dx < 0 ? -dx : 0}:${dy < 0 ? -dy : 0}`, `lut=y='if(lte(val\\,16)\\,0\\,val)'`);
  return f;
}

/** Clave de la forma de la silueta (los efectos con la misma forma comparten máscara al exportar). */
export const claveMascaraSilueta = (e) => (mascaraSiluetaPorDefecto(e) ? '' : [e.borde, e.suave, e.dx, e.dy, e.detras ? 1 : 0].join(':'));

/**
 * Expresiones de ffmpeg del factor del fondo F, de la silueta S (0/1) y del brillo K, fotograma a
 * fotograma, en N (número de fotograma del trozo; `A` = segundo del montaje en que empieza). En
 * blend se usa N y no T: con entradas de distinta base de tiempo, T no da el segundo del trozo.
 */
export function expresionesSilueta(clips, fps, A = 0) {
  const F = [];
  const S = [];
  const K = [];
  // Por plano de gbrp (0 = verde, 1 = azul, 2 = rojo): color de la silueta y del fondo, si no son los de siempre.
  const C = [[], [], []];
  const FC = [[], [], []];
  const fA = Math.round(A * fps);
  const plano = [2, 0, 1]; // [r, g, b] → plano de gbrp
  for (const c of clips) {
    const nf = FOTOGRAMAS_SILUETA[c.grafico.tipo] || 0;
    const e = estiloSilueta(c.grafico);
    for (let j = 0; j < nf; j++) {
      const r = siluetaFotograma(c.grafico.tipo, j);
      if (!r) continue;
      // En blend, N empieza en 1 (comprobado con ffmpeg 6.1).
      const en = `eq(N,${Math.round(c.start * fps + j) - fA + 1})`;
      if (r.fondo !== 1) {
        F.push(`${en}*${n6(r.fondo - 1)}`);
        e.fondoColor.forEach((v, i) => v && FC[plano[i]].push(`${en}*${v}`));
      }
      if (r.silueta) {
        S.push(e.opacidad === 1 ? en : `${en}*${n6(e.opacidad)}`);
        e.color.forEach((v, i) => v !== BLANCO_SILUETA && C[plano[i]].push(`${en}*${v - BLANCO_SILUETA}`));
      }
      if (r.brillo !== 1) K.push(`${en}*${n6(r.brillo - 1)}`);
    }
  }
  const Fx = `(1${F.map((x) => `+${x}`).join('')})`;
  const Sx = S.length ? `min(1,${S.join('+')})` : '0';
  const Kx = `(1${K.map((x) => `+${x}`).join('')})`;
  const color = C.map((l) => (l.length ? `(${BLANCO_SILUETA}+${l.join('+')})` : String(BLANCO_SILUETA)));
  const fondo = FC.map((l) => (l.length ? `(${l.join('+')})` : null));
  const porPlano = C.some((l) => l.length) || FC.some((l) => l.length);
  return { F: Fx, S: Sx, K: Kx, color, fondo, porPlano, hay: !!(F.length || S.length || K.length) };
}

/**
 * Expresión de blend de la silueta para el plano `i` de gbrp (o la de todos con `i` = null):
 * fondo por su factor (hacia su color), la silueta encima con su color y el rebote de brillo.
 * `Sm` = expresión de la silueta en el píxel (0-1). Con todo por defecto, la de siempre.
 */
export function blendSilueta(ex, Sm, i = null) {
  const col = i === null ? String(BLANCO_SILUETA) : ex.color[i];
  const fc = i === null ? null : ex.fondo[i];
  const fondo = fc ? `(A*${ex.F}+${fc}*(1-${ex.F}))` : `A*${ex.F}`;
  return `min(255,(${fondo}*(1-${Sm})+${col}*${Sm})*${ex.K})`;
}

// ── Flash de corte y velos ─────────────────────────────────────────────────────────────
/**
 * Alfa del blanco del flash de corte en el segundo `local`:
 * - 'corte': fotograma 0 al 85 %, fotograma 1 al 35 % (build_intro2 FLASH).
 * - 'lineal': 85 % que baja en recta hasta 0 en la duración (destello del rótulo de día).
 */
export function alfaFlashCorte(g, local, dur, fps) {
  const fz = Number(String(g?.datos?.fuerza ?? '1').replace(',', '.'));
  const fuerza = g?.datos?.fuerza === '' || !Number.isFinite(fz) ? 1 : Math.max(0, fz);
  if (local < -1e-4 || local >= dur - 1e-4) return 0;
  // Intensidad del primer y del segundo fotograma (Gráficos › Destello; por defecto 85 % y 35 %).
  const alfa = (k, d) => {
    const v = Number(String(g?.datos?.[k] ?? '').replace(',', '.'));
    return g?.datos?.[k] === undefined || g?.datos?.[k] === '' || !Number.isFinite(v) ? d : Math.max(0, Math.min(1, v));
  };
  const a1 = alfa('alfa1', 0.85);
  if ((g?.datos?.modo || 'corte') === 'lineal') return Math.min(1, a1 * fuerza * (1 - Math.max(0, local) / dur));
  // Cada paso (85 %, 35 %) dura `pasos` fotogramas (Gráficos › Destello; por defecto, uno).
  const pasos = Math.max(1, Math.round(Number(String(g?.datos?.pasos ?? '1').replace(',', '.')) || 1));
  const j = Math.floor(Math.floor(local * fps + 1e-4) / pasos);
  return Math.min(1, fuerza * (j === 0 ? a1 : j === 1 ? alfa('alfa2', 0.35) : 0));
}

/** Velo negro del principio (entra desde negro): alfa 1 − local/dur. */
export const alfaVeloNegro = (local, dur) => (local < -1e-4 || local >= dur - 1e-4 ? 0 : 1 - lim(Math.max(0, local) / dur));

// ── Audio por clip ─────────────────────────────────────────────────────────────────────
// audio = { pasoBajo?: [{t, v}] (Hz; t = segundo del bruto; ≥ 20000 = sin filtro),
//           pasoAlto?: Hz, medio?: [{t, v}], lados?: [{t, v}] (ganancias, 1 = igual),
//           canales?: [izq, dcha], reverso?: true }
// El paso bajo es el de filtro_var de los scripts: |H| = 1/(1 + (f/fc)^6), que es justo un
// biquad con Q 0,5 y dos con Q 1 en cadena (el mismo filtro en la vista previa con Web Audio).
export const SIN_FILTRO = 20000;
export const Q_PASO_BAJO = [0.5, 1, 1];

export const hayAudioFx = (a) => !!a && !!(a.pasoBajo?.length || a.pasoAlto || a.medio?.length || a.lados?.length || a.canales || a.reverso);

/** Valor de una curva en el segundo del bruto `s`: lineal o (frecuencias) en escala logarítmica. */
export function valorCurva(claves, s, base, log = false) {
  if (!claves?.length) return base;
  if (s <= claves[0].t) return claves[0].v;
  const u = claves[claves.length - 1];
  if (s >= u.t) return u.v;
  for (let i = 0; i + 1 < claves.length; i++) {
    const a = claves[i];
    const b = claves[i + 1];
    if (s >= a.t && s < b.t) {
      const k = (s - a.t) / Math.max(1e-9, b.t - a.t);
      // Frecuencias: barrido exponencial (el de los scripts); al llegar a 20000 se quita el filtro.
      if (log && a.v > 0 && b.v > 0) return a.v * Math.pow(b.v / a.v, k);
      return a.v + (b.v - a.v) * k;
    }
  }
  return u.v;
}

/** Expresión de ffmpeg (en `t` = segundo desde el principio del clip) de una curva lineal. */
export function expresionCurva(claves, inicio, base) {
  if (!claves?.length) return n6(base);
  const ks = claves.map((k) => ({ t: k.t - inicio, v: k.v }));
  let e = n6(ks[ks.length - 1].v);
  for (let i = ks.length - 2; i >= 0; i--) {
    const a = ks[i];
    const b = ks[i + 1];
    const d = Math.max(1e-6, b.t - a.t);
    e = `if(lt(t,${n6(b.t)}),${n6(a.v)}+(${n6(b.v - a.v)})*clip((t-${n6(a.t)})/${n6(d)},0,1),${e})`;
  }
  return `if(lt(t,${n6(ks[0].t)}),${n6(ks[0].v)},${e})`;
}

/**
 * Comandos de asendcmd para el barrido del paso bajo (t desde el principio del clip, cada 10 ms
 * en los tramos que cambian). Cada línea: «t lp@id f HZ» o mix 0 / 1 para quitarlo.
 */
export function comandosPasoBajo(claves, inicio, dur, ids) {
  const lineas = [];
  let antes = null;
  for (let t = 0; t <= dur + 1e-9; t += 0.01) {
    const v = valorCurva(claves, inicio + t, SIN_FILTRO, true);
    const clave = v >= SIN_FILTRO ? 'off' : v.toFixed(1);
    if (clave === antes) continue;
    for (const id of ids) {
      if (clave === 'off') lineas.push(`${t.toFixed(3)} ${id} mix 0;`);
      else {
        if (antes === 'off' || antes === null) lineas.push(`${t.toFixed(3)} ${id} mix 1;`);
        lineas.push(`${t.toFixed(3)} ${id} frequency ${clave};`);
      }
    }
    antes = clave;
  }
  return lineas;
}

/** Primera frecuencia del barrido (para arrancar el filtro ya en su sitio). */
export const frecuenciaInicial = (claves, inicio) => {
  const v = valorCurva(claves, inicio, SIN_FILTRO, true);
  return v >= SIN_FILTRO ? null : v;
};
