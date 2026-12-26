// Textos y gráficos animados, compartido por la vista previa y la exportación (que fotografía la
// misma capa): keyframes de escala, posición, rotación y opacidad, y «Seguir el zoom de la escena».
//
// Los keyframes van en `clip.claves`, como los de vídeo (misma curva, mismo `valorEn`), con
// t = `clip.in` + segundos desde el principio del clip: cortar, recortar por la izquierda, partir o
// mover el clip no los descoloca.
//
// `clip.seguirEscena`: en cada instante, el texto se mueve con el encuadre animado (escala, x, y)
// del clip de vídeo que tiene debajo, relativo a su encuadre final. En el lienzo:
//   p' = C + X(t) + k(t) · (p − C − X final),   k(t) = escala(t) / escala final
// Al acabar el zoom el texto queda justo donde está puesto; antes, pegado a la imagen.
import { clipEn, dimsGiradas, encuadreEn, encuadreFinal, fuenteEn, PROPS_LIBRES_ANIMABLES, PROPS_TEXTO, tamanoEnLienzo, valorEn } from './modelo.mjs';
import { estadoMovimiento, QUIETO, tieneMovimiento } from './entradas.mjs';
import { aplicar, cssMatrix3d, cssTexto, encadenar, escalado, libre, parametrosTexto, matrizLibre, rotacion, traslacion } from './transformar.mjs';

import { esTitulo, pistasDebajo } from './pistas.mjs';

export { encuadreFinal, PROPS_TEXTO };

const con = (c, k) => !!c?.claves?.[k]?.length;
export const tieneClavesTexto = (c) => [...PROPS_TEXTO, ...PROPS_LIBRES_ANIMABLES].some((k) => con(c, k));

/** El texto o gráfico con sus valores en el segundo `local` desde que empieza. */
export function encuadreTexto(c, local) {
  if (!tieneClavesTexto(c)) return c;
  const f = fuenteEn(c, Math.max(0, Math.min(c.dur ?? Infinity, local)));
  const out = { ...c };
  for (const k of [...PROPS_TEXTO, ...PROPS_LIBRES_ANIMABLES]) if (con(c, k)) out[k] = valorEn(c, k, f);
  return out;
}

/**
 * Los textos normales (ni bloques ni gráficos) llevan su escala fija dentro, alrededor de su
 * propio centro. Con keyframes de escala, y en los bloques y los gráficos, la escala la pone la
 * capa del clip.
 */
export function escalaPorDentro(p, c) {
  if (c.grafico) return false;
  const titulo = esTitulo(p, c);
  const e = c.estilo ?? (titulo ? p.estilos?.titulo : p.estilos?.subtitulo) ?? {};
  return titulo || !e.bloques;
}

/** Escala que pone la capa del clip (`v` = el clip en ese instante). */
export const escalaDeCapa = (p, c, v) => (con(c, 'escala') || !escalaPorDentro(p, c) ? v.escala ?? 1 : 1);

/** ¿Algo de este texto lo pone la capa y no sabe hacerlo libass? (la exportación lo fotografía). */
export const textoConCapa = (p, c) => !!c.seguirEscena || tieneMovimiento(c) || tieneClavesTexto(c) || (c.opacidad ?? 1) !== 1 || (c.escala ?? 1) !== 1 || libre(c);

// ── Seguir el zoom de la escena ───────────────────────────────────────
/** Los subtítulos de la cabeza ya van pegados a la persona: seguir la escena los movería dos veces. */
export const puedeSeguirEscena = (c) => c?.grafico?.tipo !== 'cabeza';

/** Con su encuadre final, ¿la imagen llena el lienzo? (si no, es una ventana sobre otra escena). */
function llena(p, c, W, H) {
  if (c.ventana) return false;
  const f = encuadreFinal(c);
  const m = p.medios?.[c.medio];
  let kx = f.escala;
  let ky = f.escala;
  if (m?.ancho && m?.alto) {
    const g = dimsGiradas(m, c);
    ({ kx, ky } = tamanoEnLienzo({}, g.ancho / g.alto, W / H, f.escala));
  }
  return kx / 2 - Math.abs(f.x) >= 0.499 && ky / 2 - Math.abs(f.y) >= 0.499;
}

/**
 * El clip de vídeo o imagen que hace de escena en el segundo `t`: el de más arriba que llena el
 * lienzo; si ninguno lo llena, el de la pista más baja. null si ahí no hay vídeo. `encima` = el clip
 * que la sigue (texto, gráfico, vídeo o imagen): solo cuentan las pistas que tiene debajo.
 * @param {any} [encima]
 */
export function escenaDe(p, t, W, H, encima = null) {
  let bajo = null;
  const pistas = p.pistas || [];
  for (const pista of encima && pistas.some((x) => x.id === encima.pista) ? pistasDebajo(p, encima.pista) : pistas) {
    if (pista.tipo !== 'video' || pista.oculta) continue;
    const c = clipEn(p, pista.id, t);
    if (!c || !p.medios?.[c.medio]) continue;
    if (llena(p, c, W, H)) return c;
    bajo = c;
  }
  return bajo;
}

/** Matriz de la escena en el segundo `t` (px del lienzo W×H), o null si no hay nada que seguir. */
export function matrizEscena(p, c, t, W, H) {
  if (!c.seguirEscena || !puedeSeguirEscena(c)) return null;
  const v = escenaDe(p, t, W, H, c);
  if (!v || !(v.escenaFinal || ['escala', 'x', 'y'].some((k) => con(v, k)))) return null;
  const a = encuadreEn(v, Math.max(0, t - v.start));
  const f = encuadreFinal(v);
  const k = (a.escala ?? 1) / (Math.abs(f.escala) > 1e-6 ? f.escala : 1);
  return [k, 0, W / 2 + (a.x ?? 0) * W - k * (W / 2 + f.x * W), 0, k, H / 2 + (a.y ?? 0) * H - k * (H / 2 + f.y * H), 0, 0, 1];
}

// ── La capa del clip ──────────────────────────────────────────────────
/**
 * Parámetros de la matriz de un texto o gráfico en un instante. `v` = encuadreTexto(c, local),
 * `caja` = su recuadro, `s` = la escala de la capa. Sin recuadro guardado, el texto gira y crece
 * alrededor de `pivote` (fracciones del lienzo), como hace capaTexto.
 * @param {{ x: number, y: number } | null} [pivote]
 */
export function parametrosAnimado(c, v, caja, s, W, H, pivote = null) {
  const p = parametrosTexto({ ...v, cajaTexto: caja, escalaX: (v.escalaX ?? 1) * s, escalaY: (v.escalaY ?? 1) * s }, W, H);
  if (!pivote || c.cajaTexto) return p;
  const [px, py] = [(pivote.x + (v.x ?? 0)) * W, (pivote.y + (v.y ?? 0)) * H];
  const [dx, dy] = aplicar(rotacion(p.giro), (p.cx - px) * s, (p.cy - py) * s);
  return { ...p, cx: px + dx, cy: py + dy };
}

/** CSS de una matriz: 2D si se puede (el navegador vuelve a dibujar la letra a su tamaño: nítida). */
function cssMatriz(M) {
  if (Math.abs(M[6]) > 1e-12 || Math.abs(M[7]) > 1e-12) return cssMatrix3d(M);
  const w = M[8];
  // Un giro inapreciable (2e-5 rad): con la matriz recta, el navegador cuadra las líneas de texto al
  // píxel y en un zoom lento la letra iría a saltitos.
  const b = Math.abs(M[1]) + Math.abs(M[3]) < 1e-9 ? 2e-5 : 0;
  return `matrix(${[M[0] / w, M[3] / w + b, M[1] / w - b, M[4] / w, M[2] / w, M[5] / w].map((x) => +x.toFixed(9)).join(',')})`;
}

/**
 * Entrada, salida y «Se queda atrás» de un texto o gráfico en el segundo `t`, alrededor de
 * `centro` (px del lienzo): matriz en px del lienzo, o null si está quieto en su sitio.
 */
export function matrizMovimiento(c, t, [cx, cy], W, H) {
  const e = estadoMovimiento(c, t - c.start, W, H);
  return e === QUIETO ? null : encadenar(traslacion(cx + e.dx * W, cy + e.dy * H), escalado(e.s, e.s), traslacion(-cx, -cy));
}

/**
 * Lo que pone la capa de un texto o gráfico en el segundo `t` del montaje.
 * `op`: { W, H (lienzo), k (px de pantalla por px del lienzo), pivote (sin recuadro guardado, dónde
 * está su centro, en fracciones), porSuCuenta (rótulos que giran y crecen ellos mismos) }.
 * Devuelve { v (el clip que se pinta), transform, clip, opacidad, M (la matriz del transform, en px del
 * lienzo: con ella van sus máscaras), blur (px de pantalla, por fuera de
 * todo lo demás) }. Un clip sin keyframes, sin escala de capa, sin entrada ni salida y sin seguir la
 * escena da exactamente lo de siempre.
 * @returns {{ v: any, transform: string, clip: string, opacidad: number, M: number[], origen?: string, blur?: number }}
 */
export function capaTexto(p, c, t, { W, H, k, pivote = { x: 0.5, y: 0.5 }, porSuCuenta = false }) {
  const v = encuadreTexto(c, t - c.start);
  const s = escalaDeCapa(p, c, v);
  const E = matrizEscena(p, c, t, W, H);
  const opacidad = Math.max(0, Math.min(1, v.opacidad ?? 1));
  let pinta = con(c, 'escala') ? { ...v, escala: 1 } : v;
  if (porSuCuenta) {
    if (s !== 1) pinta = { ...pinta, escalaX: (v.escalaX ?? 1) * s, escalaY: (v.escalaY ?? 1) * s };
  }
  const mueveCapa = tieneMovimiento(c);
  const animado = !!c.seguirEscena || mueveCapa || tieneClavesTexto(c) || (!porSuCuenta && s !== 1);
  const mueve = traslacion((v.x ?? 0) * W * k, (v.y ?? 0) * H * k);
  const enLienzo = (M) => encadenar(escalado(1 / k, 1 / k), M, escalado(k, k));
  if (!animado) {
    const css = !porSuCuenta && c.cajaTexto && libre(c) ? cssTexto(c, W, H, k) : null;
    if (css) return { v: pinta, transform: css.transform, clip: css.clip, opacidad, origen: '0 0', M: enLienzo(css.M) };
    return { v: pinta, transform: c.x || c.y ? `translate(${(c.x ?? 0) * W * k}px, ${(c.y ?? 0) * H * k}px)` : '', clip: '', opacidad, M: traslacion((c.x ?? 0) * W, (c.y ?? 0) * H) };
  }
  let M = mueve;
  let clip = '';
  if (!porSuCuenta) {
    if (c.cajaTexto) {
      const q = { ...v, escalaX: (v.escalaX ?? 1) * s, escalaY: (v.escalaY ?? 1) * s };
      const caja = c.cajaTexto;
      const pt = parametrosTexto(q, W, H);
      M = encadenar(escalado(k, k), matrizLibre(pt), escalado(1 / pt.bw, 1 / pt.bh), traslacion(-caja.x * W, -caja.y * H), escalado(1 / k, 1 / k));
      clip = cssTexto(q, W, H, k).clip;
    } else if (s !== 1 || con(c, 'giro')) {
      const [px, py] = [pivote.x * W * k, pivote.y * H * k];
      M = encadenar(mueve, traslacion(px, py), rotacion(con(c, 'giro') ? v.giro ?? 0 : 0), escalado(s, s), traslacion(-px, -py));
    }
  }
  let blur = 0;
  let op = opacidad;
  if (mueveCapa) {
    const caja = c.cajaTexto;
    // Alrededor del centro del texto como está puesto (los rótulos que giran solos: su pivote).
    const [px, py] = caja && !porSuCuenta ? [caja.x + caja.w / 2, caja.y + caja.h / 2] : [pivote.x, pivote.y];
    const [cx, cy] = aplicar(M, px * W * k, py * H * k);
    const e = estadoMovimiento(c, t - c.start, W, H);
    const Mov = matrizMovimiento(c, t, [cx / k, cy / k], W, H);
    if (Mov) M = encadenar(escalado(k, k), Mov, escalado(1 / k, 1 / k), M);
    blur = e.blur * k * (E ? E[0] : 1);
    op *= e.op;
  }
  if (E) M = encadenar(escalado(k, k), E, escalado(1 / k, 1 / k), M);
  return { v: pinta, transform: cssMatriz(M), clip, opacidad: op, origen: '0 0', M: enLienzo(M), ...(blur > 0.05 ? { blur } : {}) };
}

// ── Edición ───────────────────────────────────────────────────────────
const encoger = (k, f) => ({ x: k.x + (k.w * (1 - f)) / 2, y: k.y + (k.h * (1 - f)) / 2, w: k.w * f, h: k.h * f });
/**
 * El recuadro guardado de un texto normal lleva dentro su escala fija. Al empezar a animar la
 * escala (o al dejarlo), la escala cambia de sitio y el recuadro con ella: se ve igual.
 * `antes` y `despues` = el clip antes y después del cambio de keyframes.
 */
export function ajustarCaja(p, antes, despues) {
  if (!despues.cajaTexto || !escalaPorDentro(p, despues)) return despues;
  const dentro = (c) => (con(c, 'escala') ? 1 : c.escala ?? 1);
  const f = dentro(despues) / dentro(antes);
  return Math.abs(f - 1) < 1e-9 || !(f > 0) ? despues : { ...despues, cajaTexto: encoger(despues.cajaTexto, f) };
}
