// Pila de efectos, modo de fusión y capa de ajuste de un clip: qué efectos hay, sus ajustes con sus
// límites y cuánto vale cada uno en cada instante. Es la misma cuenta para la vista previa
// (shared/pila-svg.mjs los pinta con un filtro SVG) y la exportación (electron/pila.mjs, con ffmpeg).
//
// En el clip:
//   pila:    [{ id, tipo, apagado?, v: { ajuste: valor } }], de arriba abajo en el orden en que se aplican
//   mascaras: las que lo recortan o dicen dónde actúa cada efecto (shared/mascaras.mjs)
//   fusion:  modo de fusión con lo que hay debajo (sin poner = normal)
//   claves:  los keyframes de un ajuste van con los demás del clip, con el nombre «fx.tipo.id.ajuste»: así
//            cortar, mover, copiar, cambiar la velocidad y el editor de curvas ya saben tratarlos.
// Los efectos se aplican sobre el lienzo, después de todo lo que el clip ya lleva (color, encuadre, trato,
// desenfoque, ventana, entrada y salida). Las medidas van en px con el lado corto del lienzo a 1080.
import { FORMATOS, dimsGiradas, encuadreEn, fin, fuenteEn, localDeFuente, valorEn } from './modelo.mjs';
import { libre } from './transformar.mjs';
import { translucido } from './incluidos.mjs';
import { seMueve } from './movimiento.mjs';
import { ajustesDe, AJUSTES_MASCARA, hayMascaraClip, mascarasDe, puntosSanos } from './mascaras.mjs';

const pct = (v) => `${Math.round(v * 100)} %`;
const px = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')} px`;
const grados = (v) => `${Math.round(v)}°`;
const mas = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
const num = (k, n, de, min, max, paso, fmt = pct, extra = {}) => ({ k, n, de, min, max, paso, fmt, ...extra });
const color = (k, n, de) => ({ k, n, de, color: true });

/** Cada efecto con sus ajustes: nombre, valor de fábrica, límites y cómo se escribe. `fijo` = sin keyframes. */
export const EFECTOS_PILA = {
  gaussiano: { nombre: 'Desenfoque gaussiano', ajustes: [num('radio', 'Cantidad', 12, 0, 150, 0.5, px)] },
  direccional: { nombre: 'Desenfoque direccional', ajustes: [num('largo', 'Cantidad', 60, 0, 400, 1, px), num('angulo', 'Ángulo', 0, -180, 180, 1, grados)] },
  nitidez: { nombre: 'Nitidez', ajustes: [num('cantidad', 'Cantidad', 0.8, 0, 3, 0.01), num('radio', 'Radio', 1.5, 0.5, 10, 0.1, px)] },
  resplandor: { nombre: 'Resplandor', ajustes: [num('intensidad', 'Intensidad', 0.7, 0, 2, 0.01), num('radio', 'Tamaño', 25, 1, 150, 0.5, px), num('umbral', 'Desde qué luz', 0.5, 0, 0.95, 0.01)] },
  sombra: { nombre: 'Sombra paralela', ajustes: [color('color', 'Color', '#000000'), num('opacidad', 'Opacidad', 0.6, 0, 1, 0.01), num('distancia', 'Distancia', 20, 0, 200, 1, px), num('angulo', 'Ángulo', 45, -180, 180, 1, grados), num('suavidad', 'Suavidad', 20, 0, 100, 0.5, px)], ayuda: 'Se ve alrededor de lo que no llena la pantalla: textos, logos y clips encogidos.' },
  color: { nombre: 'Color', ajustes: [num('exposicion', 'Exposición', 0, -3, 3, 0.01, (v) => `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}`), num('contraste', 'Contraste', 1, 0, 2, 0.01), num('saturacion', 'Saturación', 1, 0, 2, 0.01), num('temperatura', 'Temperatura', 0, -1, 1, 0.01, mas)] },
  tinte: { nombre: 'Blanco y negro o tinte', ajustes: [color('color', 'Tinte (blanco = sin color)', '#FFFFFF'), num('cantidad', 'Cantidad', 1, 0, 1, 0.01)] },
  vineta: { nombre: 'Viñeta', ajustes: [num('cantidad', 'Cantidad', 0.6, 0, 1, 0.01), num('centro', 'Centro limpio', 0.35, 0, 0.9, 0.01)] },
  grano: { nombre: 'Grano', ajustes: [num('cantidad', 'Cantidad', 0.3, 0, 1, 0.01), num('tamano', 'Tamaño', 1.4, 1, 2, 0.05, (v) => `×${v.toFixed(1).replace('.', ',')}`, { fijo: true })] },
  cromatica: { nombre: 'Aberración cromática', ajustes: [num('cantidad', 'Cantidad', 8, 0, 80, 0.5, px), num('angulo', 'Ángulo', 0, -180, 180, 1, grados)] },
  pixelar: { nombre: 'Pixelar', ajustes: [num('tamano', 'Tamaño del bloque', 24, 2, 200, 1, px)] },
};

/** Modos de fusión, con el nombre de CSS (la vista previa). */
export const FUSIONES = [
  { id: 'normal', nombre: 'Normal', css: 'normal' },
  { id: 'oscurecer', nombre: 'Oscurecer', css: 'darken' },
  { id: 'multiplicar', nombre: 'Multiplicar', css: 'multiply' },
  { id: 'aclarar', nombre: 'Aclarar', css: 'lighten' },
  { id: 'trama', nombre: 'Trama', css: 'screen' },
  { id: 'anadir', nombre: 'Añadir', css: 'plus-lighter' },
  { id: 'superponer', nombre: 'Superponer', css: 'overlay' },
  { id: 'luzsuave', nombre: 'Luz suave', css: 'soft-light' },
];
export const fusionDe = (c) => (c?.fusion && FUSIONES.some((x) => x.id === c.fusion) ? c.fusion : 'normal');
export const hayFusion = (c) => fusionDe(c) !== 'normal';
export const cssFusion = (modo) => FUSIONES.find((x) => x.id === modo)?.css ?? 'normal';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const HEX = /^#[0-9a-f]{6}$/i;
const ajusteDe = (tipo, k) => (tipo === 'mascara' ? AJUSTES_MASCARA : EFECTOS_PILA[tipo]?.ajustes)?.find((x) => x.k === k);

// ── Nombre de los keyframes de un ajuste ──────────────────────────────
export const propFx = (e, k) => `fx.${e.tipo}.${e.id}.${k}`;
/** { tipo, id, k, a (su ficha) } de un «fx.tipo.id.ajuste», o null. (Las máscaras, shared/mascaras.mjs, son «fx.mascara.id.ajuste»). */
export function deProp(prop) {
  if (typeof prop !== 'string' || !prop.startsWith('fx.')) return null;
  const [, tipo, id, k] = prop.split('.');
  const a = ajusteDe(tipo, k);
  return a ? { tipo, id, k, a } : null;
}
export const nombreFx = (prop) => {
  const d = deProp(prop);
  return d ? `${d.a.n} (${d.tipo === 'mascara' ? `máscara ${d.id.slice(1)}` : EFECTOS_PILA[d.tipo].nombre.toLowerCase()})` : prop;
};
export function limitarFx(prop, v) {
  const d = deProp(prop);
  return d ? lim(v, d.a.min, d.a.max) : v;
}
/** En qué lista del clip está lo que nombra un «fx.…». */
const listaDe = (d) => (d.tipo === 'mascara' ? 'mascaras' : 'pila');
/** Lo guardado en el efecto (sin mirar sus keyframes). */
export function baseFx(c, prop) {
  const d = deProp(prop);
  if (!d) return undefined;
  const v = c?.[listaDe(d)]?.find((e) => e.id === d.id)?.v?.[d.k];
  return d.a.forma ? puntosSanos(v) : Number.isFinite(v) ? v : d.a.de;
}
/** El clip con ese ajuste cambiado (sin tocar sus keyframes). */
export function ponerBaseFx(c, prop, v) {
  const d = deProp(prop);
  const l = d && listaDe(d);
  if (!l || !c[l]) return c;
  return { ...c, [l]: c[l].map((e) => (e.id === d.id ? { ...e, v: { ...e.v, [d.k]: v } } : e)) };
}
/** Los ajustes con keyframes posibles de la pila del clip y de sus máscaras. */
export const propsFx = (c) => [...propsPila(c), ...mascarasDe(c).flatMap((m) => ajustesDe(m).map((a) => propFx({ tipo: 'mascara', id: m.id }, a.k)))];
const propsPila = (c) => (c.pila || []).filter((e) => EFECTOS_PILA[e.tipo]).flatMap((e) => EFECTOS_PILA[e.tipo].ajustes.filter((a) => !a.color && !a.fijo).map((a) => propFx(e, a.k)));
/** Los que ya los llevan, en el orden de la pila. */
export const propsFxConClaves = (c) => propsFx(c).filter((k) => c.claves?.[k]?.length);

// ── Valores ───────────────────────────────────────────────────────────
/** Valor de cada ajuste de un efecto en el segundo `local` del clip, dentro de sus límites. */
export function valoresFx(c, e, local) {
  const out = {};
  let f = null;
  for (const a of EFECTOS_PILA[e.tipo].ajustes) {
    const crudo = e.v?.[a.k];
    if (a.color) out[a.k] = HEX.test(crudo) ? crudo : a.de;
    else {
      const prop = propFx(e, a.k);
      const con = !a.fijo && c.claves?.[prop]?.length;
      out[a.k] = lim(con ? valorEn(c, prop, (f ??= fuenteEn(c, local))) : Number.isFinite(crudo) ? crudo : a.de, a.min, a.max);
    }
  }
  return out;
}

/** Con esos ajustes el efecto no cambia nada. */
function nada(tipo, v) {
  if (tipo === 'gaussiano') return v.radio < 0.05;
  if (tipo === 'direccional') return v.largo < 0.5;
  if (tipo === 'color') return Math.abs(v.exposicion) < 1e-4 && Math.abs(v.contraste - 1) < 1e-4 && Math.abs(v.saturacion - 1) < 1e-4 && Math.abs(v.temperatura) < 1e-4;
  if (tipo === 'resplandor') return v.intensidad < 1e-4;
  if (tipo === 'sombra') return v.opacidad < 1e-4;
  if (tipo === 'pixelar') return v.tamano < 2;
  return v.cantidad < 1e-4;
}

/** Efectos encendidos del clip. */
export const efectosDe = (c) => (Array.isArray(c?.pila) ? c.pila.filter((e) => e && !e.apagado && EFECTOS_PILA[e.tipo]) : []);
/** ¿Lleva efectos o máscaras? (las dos cosas van en el mismo filtro). */
export const hayPila = (c) => efectosDe(c).length > 0 || hayMascaraClip(c);
/** ¿Cambia la pila con el tiempo? (keyframes, o grano, que es otro en cada fotograma). */
export const pilaAnimada = (c) => efectosDe(c).some((e) => e.tipo === 'grano' || EFECTOS_PILA[e.tipo].ajustes.some((a) => c.claves?.[propFx(e, a.k)]?.length));

/**
 * La pila en el segundo `local`: [{ id, tipo, v }] en el orden en que se aplican, sin los que no
 * hacen nada. `opaco` = lo que llega llena el lienzo sin transparencia (una sombra no se vería).
 */
export function pilaEn(c, local, opaco = false) {
  return efectosDe(c)
    .map((e) => ({ id: e.id, tipo: e.tipo, v: valoresFx(c, e, local) }))
    .filter((e) => !nada(e.tipo, e.v) && !(opaco && e.tipo === 'sombra'));
}

/**
 * Lo mismo para `N` fotogramas seguidos desde el fotograma `desdeF` del clip: [{ id, tipo, vs: [valores
 * de cada fotograma], fijo (no cambian), min (lo más bajo de cada ajuste en todo el clip) }]. Es lo que usa la
 * exportación, que lee los clips por tramos: lo que decida con `min` no cambia de un trozo a otro.
 */
export function pilaPorFotogramas(c, desdeF, N, fps, opaco = false) {
  return efectosDe(c)
    .filter((e) => !(opaco && e.tipo === 'sombra'))
    .map((e) => {
      const con = EFECTOS_PILA[e.tipo].ajustes.some((a) => c.claves?.[propFx(e, a.k)]?.length);
      const vs = Array.from({ length: con ? Math.max(1, N) : 1 }, (_, j) => valoresFx(c, e, (desdeF + j) / fps));
      const fijo = vs.every((v) => Object.keys(v).every((k) => v[k] === vs[0][k]));
      const min = Object.fromEntries(EFECTOS_PILA[e.tipo].ajustes.filter((a) => !a.color).map((a) => [a.k, Math.min(...(c.claves?.[propFx(e, a.k)]?.map((k) => lim(k.v, a.min, a.max)) ?? [vs[0][a.k]]))]));
      return { id: e.id, tipo: e.tipo, vs: fijo ? [vs[0]] : vs, fijo, min };
    })
    .filter((e) => e.vs.some((v) => !nada(e.tipo, v)));
}

/** Opacidad de un clip de vídeo o de una capa de ajuste en el segundo `local` (admite keyframes). */
export const opacidadEn = (c, local) => (c.claves?.opacidad?.length ? lim(valorEn(c, 'opacidad', fuenteEn(c, local)), 0, 1) : lim(c.opacidad ?? 1, 0, 1));
export const conOpacidad = (c) => (c.opacidad ?? 1) < 1 || !!c.claves?.opacidad?.length;

// ── Cuentas de cada efecto (iguales en los dos sitios) ────────────────
export const rgbDe = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const LUZ = [0.2126, 0.7152, 0.0722];
/** «Color»: primero cada canal (x·k + o) y luego la saturación (matriz 3 × 3). */
export function cuentaColor(v) {
  const E = 2 ** v.exposicion;
  const D = [E * (1 + 0.18 * v.temperatura), E, E * (1 - 0.18 * v.temperatura)];
  const s = v.saturacion;
  return { k: D.map((x) => x * v.contraste), o: 0.5 * (1 - v.contraste), m: [0, 1, 2].map((i) => [0, 1, 2].map((j) => (1 - s) * LUZ[j] + (i === j ? s : 0))) };
}
/** «Blanco y negro o tinte»: la luz de cada píxel por el color, mezclada con el original. */
export function matrizTinte(v) {
  const c = rgbDe(v.color);
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => v.cantidad * LUZ[j] * c[i] + (i === j ? 1 - v.cantidad : 0)));
}
/** Desplazamiento en px enteros del lienzo (0° = a la derecha, 90° = abajo). */
export const desplaza = (largo, angulo) => [Math.round(largo * Math.cos((angulo * Math.PI) / 180)), Math.round(largo * Math.sin((angulo * Math.PI) / 180))];
/**
 * Desenfoque direccional: media de 2^n copias repartidas en el largo. Se hace en n pasadas, cada una
 * la media de dos copias separadas la mitad que en la anterior: [[ax, ay, bx, by] px de cada copia].
 */
export const pasadasDireccional = (largo) => lim(Math.ceil(Math.log2(Math.max(2, largo / 2.5))), 1, 8);
export function copiasDireccional(v, K) {
  const n = pasadasDireccional(v.largo * K);
  const L = v.largo * K;
  const salida = [];
  for (let i = 0; i < n; i++) {
    // Separación de las dos copias: L/2, L/4… (la última cubre lo que falta hasta el largo entero).
    const [dx, dy] = desplaza(L / 2 ** (i + 1), v.angulo);
    const [ax, ay] = [-Math.round(dx / 2), -Math.round(dy / 2)];
    salida.push([ax, ay, ax + dx, ay + dy]);
  }
  return salida;
}
/** Viñeta: cuánto negro hay a la distancia `r` del centro (0 centro … 1 esquina). */
export function negroVineta(v, r) {
  const u = lim((r - v.centro) / Math.max(1e-6, 1.05 - v.centro), 0, 1);
  return v.cantidad * u * u * (3 - 2 * u);
}
/** Aberración: lo que se corre el rojo (el azul, al revés). */
export const cromaticaPx = (v, K) => desplaza(v.cantidad * K, v.angulo);
/** Pixelar: lado del bloque en px enteros del lienzo. */
export const bloquePx = (v, K) => Math.max(2, Math.round(v.tamano * K));

/** Lado de la baldosa de grano: dos, aun con el grano más gordo, caben en el lado corto del lienzo (así la vista previa la pone en su sitio sin salirse). */
export const LADO_GRANO = 270;
/** @type {Uint8Array | null} */
let baldosa = null;
/** Baldosa de grano (gris de 8 bits, media 128), siempre la misma: azar con semilla fija. */
export function baldosaGrano() {
  if (baldosa) return baldosa;
  let a = 0x9e3779b9;
  const azar = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const L = LADO_GRANO;
  const g = new Float32Array(L * L);
  for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(-2 * Math.log(1 - azar() * 0.999999)) * Math.cos(2 * Math.PI * azar());
  baldosa = new Uint8Array(L * L);
  for (let i = 0; i < g.length; i++) baldosa[i] = lim(Math.round(128 + 42 * g[i]), 0, 255);
  return baldosa;
}
/** Por dónde empieza la baldosa en el fotograma `f` del montaje (no depende del trozo que se exporta). */
export function sitioGrano(f) {
  const r = (x) => x - Math.floor(x);
  return [Math.floor(LADO_GRANO * r(Math.sin(f * 12.9898 + 4.1414) * 43758.5453)), Math.floor(LADO_GRANO * r(Math.sin(f * 78.233 + 1.6180) * 24634.6345))];
}
/** Cuánto pesa el grano sobre la imagen. */
export const pesoGrano = (v) => 0.6 * v.cantidad;

// ── Capa de ajuste ────────────────────────────────────────────────────
/** Una capa de ajuste es un clip de vídeo cuyo medio no pinta nada: sus efectos van a lo que tiene debajo. */
export const esAjuste = (m) => m?.incluido?.tipo === 'ajuste';

/**
 * ¿Hay algo que se vea debajo de la pista `id` en el segundo `t`? (un vídeo, una foto, un texto o un
 * gráfico). Sin nada debajo, un clip sale como en modo normal: mezclarlo con el negro lo haría desaparecer.
 * `soloVideos`: sin contar los textos (la copia limpia no los lleva).
 */
export function hayDebajo(p, id, t, soloVideos = false) {
  const i = p.pistas.findIndex((x) => x.id === id);
  const debajo = new Map(p.pistas.slice(i + 1).filter((x) => (soloVideos ? x.tipo === 'video' : x.tipo !== 'audio') && !x.oculta).map((x) => [x.id, x.tipo]));
  return p.clips.some((c) => debajo.has(c.pista) && t >= c.start - 1e-6 && t < fin(c) - 1e-6 && (debajo.get(c.pista) === 'video' ? p.medios[c.medio] && !esAjuste(p.medios[c.medio]) : c.texto || c.grafico));
}
/** Modo con el que se mezcla la pista `id` en el segundo `t`: el de su clip (en un encadenado, el del que más se ve). */
export function fusionPista(p, id, t, soloVideos = false) {
  const suyos = p.clips.filter((c) => c.pista === id && t >= c.start - 1e-6 && t < fin(c) - 1e-6);
  const c = suyos[suyos.length - 1];
  const modo = fusionDe(c);
  return modo === 'normal' || esAjuste(p.medios?.[c.medio]) || !hayDebajo(p, id, t, soloVideos) ? 'normal' : modo;
}

// ── Lo que llena el lienzo ────────────────────────────────────────────
export const SIN_ALFA = new Set(['h264', 'hevc', 'av1', 'mjpeg', 'mpeg4', 'mpeg2video', 'dvvideo']);
const tapados = new WeakMap(); // clip → { clave, r }
/**
 * ¿La imagen del clip tapa siempre el lienzo entero, sin transparencia? (un vídeo o una foto JPG a pantalla completa).
 * Entonces la pila no tiene que arrastrar el alfa: va el doble de deprisa y los bordes salen limpios.
 */
export function tapaLienzo(p, c, m) {
  const entero = m?.tipo === 'video' ? m.compuesto || m.secuencia || SIN_ALFA.has(m.codec) : m?.incluido ? !translucido(m) && !esAjuste(m) : /\.jpe?g$/i.test(m?.ruta || '');
  if (!entero || c.ventana || c.fondo || hayFusion(c) || hayMascaraClip(c) || !m.ancho) return false;
  const clave = `${p.formato}|${m.ancho}x${m.alto}|${p.fps}`;
  const ya = tapados.get(c);
  if (ya?.clave === clave) return ya.r && !seMueve(p, c);
  const { w: W, h: H } = FORMATOS[p.formato];
  const g = dimsGiradas(m, c);
  const cubrir = Math.max(W / g.ancho, H / g.alto);
  let r = !libre(c);
  const N = c.claves && ['escala', 'x', 'y'].some((k) => c.claves[k]?.length) ? Math.ceil(c.dur * p.fps) : 1;
  for (let k = 0; r && k < N; k++) {
    const e = encuadreEn(c, k / p.fps);
    r = (g.ancho * cubrir * (e.escala ?? 1) - W) / 2 - Math.abs(e.x ?? 0) * W >= -0.5 && (g.alto * cubrir * (e.escala ?? 1) - H) / 2 - Math.abs(e.y ?? 0) * H >= -0.5;
  }
  tapados.set(c, { clave, r });
  return r && !seMueve(p, c);
}

// ── Editar la pila ────────────────────────────────────────────────────
// (las máscaras de un efecto, `efecto: id`, van con él: al duplicarlo, copiarlo o quitarlo)
const conPila = (c, pila, claves = c.claves, mascaras = c.mascaras) => {
  const { pila: _p, claves: _k, mascaras: _m, ...resto } = c;
  return { ...resto, ...(pila.length ? { pila } : {}), ...(mascaras?.length ? { mascaras } : {}), ...(claves && Object.keys(claves).length ? { claves } : {}) };
};
export const sinClavesDe = (claves, e) => (claves ? Object.fromEntries(Object.entries(claves).filter(([k]) => !k.startsWith(`fx.${e.tipo}.${e.id}.`))) : claves);
/** Un id que no use ningún efecto del clip. */
export const idLibre = (pila, letra = 'e') => {
  let n = pila.length + 1;
  while (pila.some((e) => e.id === `${letra}${n}`)) n++;
  return `${letra}${n}`;
};
const deMascara = (m) => ({ tipo: 'mascara', id: m.id });
/** Las máscaras del efecto `de` copiadas para el efecto `a`, con sus keyframes: { mascaras, claves } del clip entero. */
function copiarMascaras(c, de, a, claves) {
  const mascaras = [...(c.mascaras || [])];
  for (const m of mascarasDe(c).filter((x) => x.efecto === de)) {
    const n = { ...structuredClone(m), id: idLibre(mascaras, 'm'), efecto: a };
    mascaras.push(n);
    for (const x of ajustesDe(m)) if (c.claves?.[propFx(deMascara(m), x.k)]) claves[propFx(deMascara(n), x.k)] = structuredClone(c.claves[propFx(deMascara(m), x.k)]);
  }
  return mascaras;
}
/** El clip con un efecto más, al final (se aplica el último), con sus ajustes de fábrica. */
export function anadirEfecto(c, tipo) {
  if (!EFECTOS_PILA[tipo]) return c;
  const pila = c.pila || [];
  return conPila(c, [...pila, { id: idLibre(pila), tipo, v: Object.fromEntries(EFECTOS_PILA[tipo].ajustes.map((a) => [a.k, a.de])) }]);
}
export function quitarEfecto(c, id) {
  const e = c.pila?.find((x) => x.id === id);
  if (!e) return c;
  const suyas = mascarasDe(c).filter((m) => m.efecto === id);
  return conPila(c, c.pila.filter((x) => x !== e), suyas.reduce((k, m) => sinClavesDe(k, deMascara(m)), sinClavesDe(c.claves, e)), c.mascaras?.filter((m) => !suyas.includes(m)));
}
/** Todos fuera, con sus keyframes. */
export const quitarPila = (c) => (c.pila || []).reduce((x, e) => quitarEfecto(x, e.id), c);
/** El efecto pasa a la posición `a` de la pila. */
export function moverEfecto(c, id, a) {
  const de = (c.pila || []).findIndex((x) => x.id === id);
  if (de < 0 || a === de) return c;
  const pila = [...c.pila];
  const [e] = pila.splice(de, 1);
  pila.splice(Math.max(0, Math.min(pila.length, a)), 0, e);
  return conPila(c, pila);
}
/** Una copia justo debajo, con sus keyframes. */
export function duplicarEfecto(c, id) {
  const i = (c.pila || []).findIndex((x) => x.id === id);
  if (i < 0) return c;
  const e = c.pila[i];
  const n = { ...structuredClone(e), id: idLibre(c.pila) };
  const claves = { ...c.claves };
  for (const a of EFECTOS_PILA[e.tipo].ajustes) if (c.claves?.[propFx(e, a.k)]) claves[propFx(n, a.k)] = structuredClone(c.claves[propFx(e, a.k)]);
  const mascaras = copiarMascaras(c, id, n.id, claves);
  return conPila(c, [...c.pila.slice(0, i + 1), n, ...c.pila.slice(i + 1)], claves, mascaras);
}
/**
 * Lo que se copia de una pila (`ids`: solo esos): cada efecto con sus keyframes en segundos desde el
 * principio del clip.
 * @param {any} c
 * @param {string[] | null} [ids]
 */
export function copiarEfectos(c, ids = null) {
  const clavesDe = (e, ajustes) => Object.fromEntries(ajustes.filter((a) => c.claves?.[propFx(e, a.k)]?.length).map((a) => [a.k, c.claves[propFx(e, a.k)].map((k) => ({ ...structuredClone(k), t: localDeFuente(c, k.t) }))]));
  return (c.pila || [])
    .filter((e) => EFECTOS_PILA[e.tipo] && (!ids || ids.includes(e.id)))
    .map((e) => {
      const mascaras = mascarasDe(c).filter((m) => m.efecto === e.id).map((m) => ({ ...structuredClone(m), claves: clavesDe(deMascara(m), ajustesDe(m)) }));
      return { ...structuredClone(e), claves: clavesDe(e, EFECTOS_PILA[e.tipo].ajustes), ...(mascaras.length ? { mascaras } : {}) };
    });
}
/** Pega efectos copiados al final de la pila del clip; sus keyframes, a la misma distancia del principio. */
export function pegarEfectos(c, copia) {
  const pila = [...(c.pila || [])];
  const mascaras = [...(c.mascaras || [])];
  const claves = { ...c.claves };
  const ponerClaves = (n, ks) => {
    for (const [k, l] of Object.entries(ks || {})) claves[propFx(n, k)] = l.map((x) => ({ ...structuredClone(x), t: Math.round(fuenteEn(c, x.t) * 1e6) / 1e6 }));
  };
  for (const { claves: ks, mascaras: ms = [], ...e } of copia) {
    const n = { ...structuredClone(e), id: idLibre(pila) };
    pila.push(n);
    ponerClaves(n, ks);
    for (const { claves: kms, ...m } of ms) {
      const x = { ...structuredClone(m), id: idLibre(mascaras, 'm'), efecto: n.id };
      mascaras.push(x);
      ponerClaves(deMascara(x), kms);
    }
  }
  return conPila(c, pila, claves, mascaras);
}
