// Efectos de cámara (Gráficos → Efectos): zoom de golpe, temblor, latido y glitch. No pintan
// nada encima: mueven el vídeo (y la persona recortada con él), no los textos.
//
// Un solo cálculo para las dos salidas: `camaraEn` lo usa la vista previa (transform y filtro
// SVG en las capas de vídeo) y `filtrosCamara` escribe lo mismo para ffmpeg (perspective con
// la misma fórmula por fotograma y rgbashift por tramos de fotogramas). Los tests comprueban
// que la expresión de ffmpeg da los mismos números que `camaraEn`.
//
// Ideas de partida (skills públicas de Claude para vídeo corto): el punch-in de 100 a 112 % con
// muelle (iart-ai/tiktok-video-skills, short-form-video), todo calculado del fotograma y sin
// azar (remotion-dev/skills): el «temblor» y el glitch son senos y tablas fijas, no Math.random.

export const EFECTOS_CAMARA = ['zoomgolpe', 'temblor', 'latido', 'glitch'];
export const esCamara = (g) => !!g && EFECTOS_CAMARA.includes(g.tipo);

const lim = (x) => Math.max(0, Math.min(1, x));

// Muelle del zoom de golpe: respuesta a un escalón con poco amortiguamiento (pasa un poco y se
// asienta en ~0,25 s). K = decaimiento, Wm = pulsación.
const K = 14;
const Wm = 26;
const KW = K / Wm;
// Glitch: desplazamiento del rojo (y el azul al revés) por pasos de 0,05 s, en fracción del ancho.
const PASO_GLITCH = 0.05;
const GLITCH_RGB = [0.016, -0.011, 0, 0.022, -0.006, 0.013, 0, -0.019, 0.009, 0.004];
const GLITCH_X = [0.008, -0.012, 0.004, 0, -0.007, 0.011, -0.003, 0.006, 0, -0.009];

/** Fuerza del efecto (datos.fuerza 0,5 … 2; 1 por defecto). */
const fuerza = (g) => {
  const f = Number(String(g?.datos?.fuerza ?? '1').replace(',', '.'));
  return Number.isFinite(f) && f > 0 ? Math.min(2, f) : 1;
};

/** Lo que aporta un efecto en su segundo local `u` (0 … dur): zoom extra, desplazamiento y RGB. */
export function camaraClip(tipo, u, dur, f = 1) {
  const r = { z: 0, x: 0, y: 0, rgb: 0 };
  // Tolerancia de 0,1 ms: los bordes caen en fotogramas exactos y no deben bailar por redondeo.
  if (u < -1e-4 || u >= dur - 1e-4) return r;
  u = Math.max(0, u);
  if (tipo === 'zoomgolpe') {
    // De 100 % a 112 % de golpe, con muelle; centrado un poco por encima del medio (la cara).
    const a = 0.12 * f;
    r.z = a * (1 - Math.exp(-K * u) * (Math.cos(Wm * u) + KW * Math.sin(Wm * u)));
    r.y = 0.05 * r.z;
  } else if (tipo === 'temblor') {
    // Sacudida que se apaga: 106 % (para no enseñar bordes) y senos que no se repiten.
    // Entra en 0,03 s (zoom y sacudida a la vez, para no enseñar bordes) y se apaga hasta el final.
    const sube = lim(u / 0.03);
    const env = sube * Math.pow(1 - lim(u / dur), 1.5);
    const a = 0.022 * f;
    r.z = 0.06 * sube * Math.max(1, f);
    r.x = a * env * (0.6 * Math.sin(69 * u) + 0.4 * Math.sin(107 * u + 1.3));
    r.y = a * env * (0.55 * Math.sin(83 * u + 0.7) + 0.45 * Math.sin(131 * u + 2.1));
  } else if (tipo === 'latido') {
    // Pulso al ritmo: sube en 0,06 s y vuelve solo.
    const a = 0.08 * f;
    r.z = a * (u < 0.06 ? Math.sin((u / 0.06) * (Math.PI / 2)) : Math.exp(-(u - 0.06) / 0.09));
    r.y = 0.05 * r.z;
  } else if (tipo === 'glitch') {
    const i = Math.floor(u / PASO_GLITCH + 1e-6) % GLITCH_RGB.length;
    r.rgb = GLITCH_RGB[i] * f;
    r.x = GLITCH_X[i] * f;
    r.z = 0.03 * Math.max(1, f);
  }
  return r;
}

/** Clips de cámara que cuentan (los de pistas ocultas, no). */
export function clipsCamara(p) {
  const ocultas = new Set((p.pistas || []).filter((x) => x.oculta).map((x) => x.id));
  return (p.clips || []).filter((c) => esCamara(c.grafico) && !ocultas.has(c.pista));
}

/**
 * Cámara en el segundo `t` del montaje: zoom `e` (1 = igual) sobre el centro y desplazamiento
 * `x`, `y` en fracción del lienzo (punto del lienzo p → centro + (x, y) + e·(p − centro)).
 * `rgb`: rojo desplazado esa fracción del ancho (y el azul al revés). Varios a la vez se suman.
 */
export function camaraEn(clips, t) {
  const r = { e: 1, x: 0, y: 0, rgb: 0 };
  for (const c of clips) {
    const k = camaraClip(c.grafico.tipo, t - c.start, c.dur, fuerza(c.grafico));
    r.e += k.z;
    r.x += k.x;
    r.y += k.y;
    r.rgb += k.rgb;
  }
  return r;
}

const n = (x) => Number(x).toFixed(6);

/** Expresión de ffmpeg (en la variable `T`, segundo del montaje) de una componente de un clip. */
function expr(c, comp) {
  const tipo = c.grafico.tipo;
  const f = fuerza(c.grafico);
  const s = n(c.start);
  const u = `max(0,T-${s})`;
  const dentro = `gte(T,${n(c.start - 1e-4)})*lt(T,${n(c.start + c.dur - 1e-4)})`;
  let e = null;
  if (tipo === 'zoomgolpe') {
    const z = `${n(0.12 * f)}*(1-exp(-${K}*${u})*(cos(${Wm}*${u})+${n(KW)}*sin(${Wm}*${u})))`;
    e = comp === 'z' ? z : comp === 'y' ? `0.05*${z}` : null;
  } else if (tipo === 'temblor') {
    const env = `min(1,max(0,${u}/0.03))*pow(1-min(1,max(0,${u}/${n(c.dur)})),1.5)`;
    const a = n(0.022 * f);
    if (comp === 'z') e = `${n(0.06 * Math.max(1, f))}*min(1,max(0,${u}/0.03))`;
    if (comp === 'x') e = `${a}*${env}*(0.6*sin(69*${u})+0.4*sin(107*${u}+1.3))`;
    if (comp === 'y') e = `${a}*${env}*(0.55*sin(83*${u}+0.7)+0.45*sin(131*${u}+2.1))`;
  } else if (tipo === 'latido') {
    const z = `${n(0.08 * f)}*if(lt(${u},0.06),sin(${u}/0.06*${n(Math.PI / 2)}),exp(-(${u}-0.06)/0.09))`;
    e = comp === 'z' ? z : comp === 'y' ? `0.05*${z}` : null;
  } else if (tipo === 'glitch') {
    // Tabla por pasos: una suma de tramos (cada paso, su valor).
    if (comp === 'z') e = n(0.03 * Math.max(1, f));
    if (comp === 'x') {
      const pasos = [];
      for (let i = 0; i * PASO_GLITCH < c.dur - 1e-9; i++) {
        const v = GLITCH_X[i % GLITCH_X.length] * f;
        if (v) pasos.push(`${n(v)}*gte(${u},${n(i * PASO_GLITCH - 1e-6)})*lt(${u},${n((i + 1) * PASO_GLITCH - 1e-6)})`);
      }
      e = pasos.length ? pasos.join('+') : null;
    }
  }
  return e ? `${dentro}*(${e})` : null;
}

/** Las tres expresiones (zoom, x, y) de la cámara del montaje, en `T`. */
export function expresionesCamara(clips) {
  const suma = (comp, base) => {
    const partes = clips.map((c) => expr(c, comp)).filter(Boolean);
    return partes.length ? `${base}+${partes.join('+')}` : String(base);
  };
  return { e: suma('z', 1), x: suma('x', 0), y: suma('y', 0) };
}

/**
 * Filtros de ffmpeg para la cámara en [A, B) del montaje (A = principio del trozo; la tira
 * empieza en 0). `geo`: perspective (zoom y desplazamiento) para el vídeo y para las máscaras
 * de la persona; `rgb`: rgbashift por tramos de fotogramas (solo el vídeo). Nulos si no hay nada.
 */
export function filtrosCamara(p, { fps, A = 0, B = Infinity, W }) {
  const clips = clipsCamara(p).filter((c) => c.start < B && c.start + c.dur > A);
  if (!clips.length) return { geo: null, rgb: [] };
  const zonas = clips.map((c) => `between(t,${n(c.start - A - 0.5 / fps)},${n(c.start + c.dur - A - 0.5 / fps)})`).join('+');
  // `in` de perspective empieza en 1 y cuenta todos los fotogramas (también los que no entran).
  const T = `(${n(A)}+(in-1)/${fps})`;
  const ex = expresionesCamara(clips);
  const [E, X, Y] = [ex.e, ex.x, ex.y].map((s) => `(${s.replace(/\bT\b/g, T)})`);
  // Punto de origen de cada esquina del lienzo (sense=source).
  const L = `(W/2-(W/2+${X}*W)/${E})`;
  const R = `(W/2+(W/2-${X}*W)/${E})`;
  const Ar = `(H/2-(H/2+${Y}*H)/${E})`;
  const Ab = `(H/2+(H/2-${Y}*H)/${E})`;
  const geo = `perspective=x0='${L}':y0='${Ar}':x1='${R}':y1='${Ar}':x2='${L}':y2='${Ab}':x3='${R}':y3='${Ab}':sense=source:interpolation=cubic:eval=frame:enable='${zonas}'`;
  // RGB: valor de cada fotograma con camaraEn y tramos seguidos con el mismo valor.
  const rgb = [];
  const f0 = Math.max(0, Math.round((Math.max(A, Math.min(...clips.map((c) => c.start))) - A) * fps));
  const f1 = Math.round((Math.min(B, Math.max(...clips.map((c) => c.start + c.dur))) - A) * fps);
  let tramo = null;
  const cerrar = () => {
    if (tramo && tramo.v) rgb.push(`rgbashift=rh=${tramo.v}:bh=${-tramo.v}:enable='between(t,${n((tramo.a - 0.5) / fps)},${n((tramo.b - 0.5) / fps)})'`);
    tramo = null;
  };
  for (let f = f0; f < f1; f++) {
    const v = Math.round(camaraEn(clips, A + f / fps).rgb * W);
    const vv = Math.max(-255, Math.min(255, v));
    if (tramo && tramo.v === vv) tramo.b = f + 1;
    else {
      cerrar();
      tramo = { a: f, b: f + 1, v: vv };
    }
  }
  cerrar();
  return { geo, rgb };
}
