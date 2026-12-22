// Ventana flotante: el clip de vídeo o imagen encogido dentro de una ventana de navegador (barra
// con los tres puntos y una URL, esquinas redondeadas y sombra) sobre un fondo (grafito, el propio
// plano desenfocado o un color), con entrada y salida animadas. Lo comparten la vista previa
// (src/motor.ts mueve la capa del clip; VentanaFlotante.tsx pinta la barra y la sombra en la capa
// de gráficos) y la exportación (electron/exportar.mjs: perspective con las esquinas de cada
// fotograma, máscara de esquinas y el fondo), así las dos salen iguales.
//
// El contenido de la ventana es el fotograma del clip tal cual se vería a pantalla completa (con
// su encuadre, color y trato), escalado: la ventana tiene la forma del lienzo.

const lim = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - Math.pow(1 - lim(x), 3);
const easeIn = (x) => Math.pow(lim(x), 3);
const suave = (x) => {
  const u = lim(x);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};

export const TIPOS_ENTRADA_VENTANA = ['escala', 'desliza', 'fundido', 'lleno', 'ninguno'];
export const FONDOS_VENTANA = ['grafito', 'desenfoque', 'color', 'ninguno'];
export const PUNTOS_VENTANA = ['gris', 'acento', 'mac'];

/** Lo de fábrica (estilo Mejuto: grafito y acento naranja, nada de rojo). */
export const VENTANA_DEFECTO = {
  tam: 0.74,
  x: 0,
  y: 0,
  radio: 22,
  sombra: 1,
  barra: true,
  url: '',
  puntos: 'gris',
  colorBarra: '#2A2A2E',
  colorTexto: '#C9C9CF',
  acento: '#FF7A1A',
  fondo: 'grafito',
  color: '#1C1C1F',
  desenfoque: 40,
  oscurece: 0.25,
  entra: { tipo: 'escala', dur: 0.45, desde: 'abajo' },
  sale: { tipo: 'escala', dur: 0.35, desde: 'abajo' },
};

/** Colores de los puntos de la barra. */
export function coloresPuntos(v) {
  if (v.puntos === 'mac') return ['#FF5F57', '#FEBC2E', '#28C840'];
  if (v.puntos === 'acento') return [v.acento, '#5A5A60', '#5A5A60'];
  return ['#5A5A60', '#5A5A60', '#5A5A60'];
}

const numero = (x, d) => (Number.isFinite(Number(x)) ? Number(x) : d);

/** La ventana de un clip con lo de fábrica en lo que no tenga (null si no lleva ventana). */
export function cfgVentana(c) {
  const v = c?.ventana;
  if (!v || typeof v !== 'object') return null;
  const d = VENTANA_DEFECTO;
  const anim = (a, b) => ({ tipo: TIPOS_ENTRADA_VENTANA.includes(a?.tipo) ? a.tipo : b.tipo, dur: Math.max(0.04, numero(a?.dur, b.dur)), desde: ['abajo', 'arriba', 'izquierda', 'derecha'].includes(a?.desde) ? a.desde : b.desde });
  return {
    ...d,
    ...v,
    tam: Math.max(0.1, Math.min(1, numero(v.tam, d.tam))),
    x: numero(v.x, d.x),
    y: numero(v.y, d.y),
    radio: Math.max(0, numero(v.radio, d.radio)),
    sombra: Math.max(0, numero(v.sombra, d.sombra)),
    barra: v.barra !== false,
    fondo: FONDOS_VENTANA.includes(v.fondo) ? v.fondo : d.fondo,
    desenfoque: Math.max(0, numero(v.desenfoque, d.desenfoque)),
    oscurece: lim(numero(v.oscurece, d.oscurece)),
    entra: anim(v.entra, d.entra),
    sale: anim(v.sale, d.sale),
  };
}

/** Píxeles del lienzo por píxel «a 1080» (lado corto). */
export const k1080 = (W, H) => Math.min(W, H) / 1080;

/**
 * Geometría de la ventana ya colocada (px del lienzo): el contenido (con la forma del lienzo), la
 * barra encima, el radio y la escala del contenido respecto al lienzo.
 */
export function geometriaVentana(v, W, H) {
  const K = k1080(W, H);
  const cw = v.tam * W;
  const ch = (cw * H) / W;
  const hb = v.barra ? Math.max(22 * K, cw * 0.042) : 0;
  const cx = W / 2 + v.x * W;
  const cy = H / 2 + v.y * H;
  const arriba = cy - (hb + ch) / 2;
  return {
    contenido: { x: cx - cw / 2, y: arriba + hb, w: cw, h: ch },
    hb,
    radio: v.radio * K,
    escala: cw / W,
    centro: { x: cx, y: cy },
  };
}

/** Avance de la entrada o salida ya con su curva: 0 = fuera, 1 = en su sitio. */
function forma(anim, w, W, H) {
  const out = { e: 1, dx: 0, dy: 0, a: 1, lleno: 0 };
  if (anim.tipo === 'ninguno') return out;
  if (anim.tipo === 'escala') return { ...out, e: 0.86 + 0.14 * w, a: lim(w * 1.6) };
  if (anim.tipo === 'fundido') return { ...out, a: w };
  if (anim.tipo === 'lleno') return { ...out, lleno: 1 - w };
  // Desliza: entra desde un borde (lo que recorre: hasta fuera del lienzo).
  const d = anim.desde;
  const r = 1 - w;
  if (d === 'arriba') out.dy = -r * H;
  else if (d === 'izquierda') out.dx = -r * W;
  else if (d === 'derecha') out.dx = r * W;
  else out.dy = r * H;
  out.a = lim(w * 2.5);
  return out;
}

/**
 * La ventana en el segundo `local` de un clip de `dur` s, en px del lienzo: el rectángulo del
 * contenido, la barra encima, el radio, la opacidad del contenido (`a`) y la de la barra y la
 * sombra (`cromo`, que se apagan cuando la ventana se abre a pantalla completa con «lleno»).
 */
export function estadoVentana(local, dur, v, W, H) {
  const g = geometriaVentana(v, W, H);
  let f = { e: 1, dx: 0, dy: 0, a: 1, lleno: 0 };
  const pe = local / v.entra.dur;
  const ps = (local - (dur - v.sale.dur)) / v.sale.dur;
  if (pe < 1) f = forma(v.entra, v.entra.tipo === 'lleno' ? suave(pe) : easeOut(pe), W, H);
  if (ps > 0) {
    const s = forma(v.sale, v.sale.tipo === 'lleno' ? 1 - suave(ps) : 1 - easeIn(ps), W, H);
    f = { e: Math.min(f.e, s.e), dx: f.dx || s.dx, dy: f.dy || s.dy, a: Math.min(f.a, s.a), lleno: Math.max(f.lleno, s.lleno) };
  }
  if (local < 0 || local >= dur) f.a = 0;
  // Escala alrededor del centro de la ventana entera (barra incluida) y desplazamiento.
  const { contenido: C, centro, hb } = g;
  let x = centro.x + (C.x - centro.x) * f.e + f.dx;
  let y = centro.y + (C.y - centro.y) * f.e + f.dy;
  let w = C.w * f.e;
  let h = C.h * f.e;
  if (f.lleno > 0) {
    x += (0 - x) * f.lleno;
    y += (0 - y) * f.lleno;
    w += (W - w) * f.lleno;
    h += (H - h) * f.lleno;
  }
  const z = w / C.w; // cuánto ha crecido o encogido respecto a su sitio
  const hbT = hb * z;
  return {
    contenido: { x, y, w, h },
    barra: { x, y: y - hbT, w, h: hbT },
    radio: g.radio * z,
    a: f.a,
    cromo: f.a * (1 - f.lleno),
    escala: w / W,
    geo: g,
  };
}

/** ¿Hay ventana activa en el clip? */
export const hayVentana = (c) => !!cfgVentana(c);

/**
 * Esquinas (orden de ffmpeg: arriba izq., arriba dcha., abajo izq., abajo dcha.) a las que
 * `perspective` debe llevar un fotograma W×H que lleva el contenido en [pad, W−pad]×[pad, H−pad].
 */
export function esquinasVentana(rect, W, H, pad = 2) {
  const sx = rect.w / (W - 2 * pad);
  const sy = rect.h / (H - 2 * pad);
  const x0 = rect.x - pad * sx;
  const x1 = rect.x + rect.w + pad * sx;
  const y0 = rect.y - pad * sy;
  const y1 = rect.y + rect.h + pad * sy;
  return [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
}

/**
 * Expresión de geq (lum de una máscara gris de w×h) de un rectángulo con esquinas redondeadas que
 * ocupa toda la imagen: radios `rx`/`ry` (px de la máscara, elípticos si la imagen va estirada)
 * de cada esquina [arriba izq., arriba dcha., abajo dcha., abajo izq.] (0 = recta), con 1 px de
 * suavizado. La misma forma que el `inset(… round …)` de la vista previa.
 */
export function geqEsquinas(w, h, radios) {
  const [tl, tr, br, bl] = radios.map((r) => ({ rx: Math.max(0, r.rx), ry: Math.max(0, r.ry) }));
  const f = (x) => Number(x).toFixed(4);
  // Por cada esquina con radio: dentro de su cuadrado, la distancia (normalizada) al centro del arco.
  const esquina = (r, cx, cy, enX, enY) => {
    if (r.rx < 0.5 || r.ry < 0.5) return null;
    const dx = `((X+0.5-${f(cx)})/${f(r.rx)})`;
    const dy = `((Y+0.5-${f(cy)})/${f(r.ry)})`;
    const m = Math.min(r.rx, r.ry);
    return { cond: `${enX}*${enY}`, val: `clip((1-hypot(${dx},${dy}))*${f(m)}+0.5,0,1)` };
  };
  const partes = [
    esquina(tl, tl.rx, tl.ry, `lt(X,${f(tl.rx)})`, `lt(Y,${f(tl.ry)})`),
    esquina(tr, w - tr.rx, tr.ry, `gte(X,${f(w - tr.rx)})`, `lt(Y,${f(tr.ry)})`),
    esquina(br, w - br.rx, h - br.ry, `gte(X,${f(w - br.rx)})`, `gte(Y,${f(h - br.ry)})`),
    esquina(bl, bl.rx, h - bl.ry, `lt(X,${f(bl.rx)})`, `gte(Y,${f(h - bl.ry)})`),
  ].filter(Boolean);
  let e = '1';
  for (const p of partes.reverse()) e = `if(${p.cond},${p.val},${e})`;
  return `255*${e}`;
}

/** Radio (px del lienzo) de cada esquina del contenido: con la barra, las de arriba van rectas. */
export function radiosContenido(v, radio) {
  return v.barra ? [0, 0, radio, radio] : [radio, radio, radio, radio];
}
