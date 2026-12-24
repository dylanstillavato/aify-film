// Máscaras de un clip (rectángulo, elipse y pluma): qué ajustes tienen, cuánto valen en cada instante y qué
// contorno dibujan en el lienzo. Es la misma cuenta para la vista previa (un SVG dentro del filtro de la
// pila, shared/pila-svg.mjs), la exportación (electron/mascaras.mjs) y la edición en el visor.
//
// En el clip, `mascaras: [{ id, tipo, modo?, invertir?, apagada?, efecto?, v }]`, en el orden en que se juntan:
//   modo:    'sumar' (sin poner), 'restar' o 'intersecar' con las de antes. Si la primera no suma, parte del clip entero
//   efecto:  id de un efecto de la pila: la máscara solo dice dónde actúa ese efecto. Sin él, recorta el clip
//            (y en una capa de ajuste, dónde actúa la capa entera)
//   v:       ajustes (AJUSTES_MASCARA) y, en la pluma, `forma`: los puntos con sus tiradores
// Los keyframes van en `clip.claves` con el nombre «fx.mascara.id.ajuste», como los de los efectos.
//
// Van pegadas al clip: x, y, ancho y alto son partes de lo que mide su contenido llenando el lienzo (como
// está con zoom 100 %), desde su centro. Al mover, girar o hacer zoom al clip, la máscara va con él. Borde
// suave, expansión y radio, en px con el lado corto del lienzo a 1080, y crecen con el zoom.
import { borrosoDe, instantes, obturadorDe, QUIETO_PX } from './borroso.mjs';
import { FORMATOS, encuadreEn, fuenteEn, valorEn } from './modelo.mjs';
import { movimientoMedio, seMueve } from './movimiento.mjs';
import { esAjuste, idLibre, propFx, sinClavesDe } from './pila.mjs';
import { cajaMedio, encadenar, escalado, IDENTIDAD, matrizMedio, rotacion, traslacion } from './transformar.mjs';
import { cfgVentana, estadoVentana, k1080 } from './ventana.mjs';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const coma = (x, d = 0) => String(Math.round(x * 10 ** d) / 10 ** d).replace('.', ',');
const px = (v) => `${coma(v, 1)} px`;
const pct = (v) => `${coma(v * 100, 1)} %`;
const num = (k, n, de, min, max, paso, fmt = pct) => ({ k, n, de, min, max, paso, fmt });

export const TIPOS_MASCARA = { rect: 'Rectángulo', elipse: 'Elipse', pluma: 'Pluma' };
export const MODOS_MASCARA = [
  { id: 'sumar', nombre: 'Sumar' },
  { id: 'restar', nombre: 'Restar' },
  { id: 'intersecar', nombre: 'Intersecar' },
];
export const modoMascara = (m) => (m?.modo === 'restar' || m?.modo === 'intersecar' ? m.modo : 'sumar');

/** Ajustes de una máscara: nombre, valor de fábrica, límites y cómo se escribe. `forma` = los puntos de la pluma. */
export const AJUSTES_MASCARA = [
  num('suave', 'Borde suave', 0, 0, 500, 1, px),
  num('expansion', 'Expansión', 0, -500, 500, 1, px),
  num('opacidad', 'Opacidad', 1, 0, 1, 0.01, (v) => `${Math.round(v * 100)} %`),
  { ...num('radio', 'Esquinas', 0, 0, 540, 1, px), solo: 'rect' },
  num('x', 'Horizontal', 0, -5, 5, 0.001),
  num('y', 'Vertical', 0, -5, 5, 0.001),
  num('ancho', 'Ancho', 0.5, 0.002, 20, 0.001),
  num('alto', 'Alto', 0.5, 0.002, 20, 0.001),
  num('giro', 'Giro', 0, -3600, 3600, 0.1, (v) => `${coma(v, 1)}°`),
  { k: 'forma', n: 'Forma', de: null, forma: true, solo: 'pluma', fmt: () => '' },
];
/** Los ajustes que tiene esa máscara. */
export const ajustesDe = (m) => AJUSTES_MASCARA.filter((a) => !a.solo || a.solo === m.tipo);

export const mascarasDe = (c) => (Array.isArray(c?.mascaras) ? c.mascaras.filter((m) => m && TIPOS_MASCARA[m.tipo]) : []);
/** Las encendidas que recortan el clip (`efecto` sin poner) o que limitan ese efecto. */
export const mascarasPara = (c, efecto) => mascarasDe(c).filter((m) => !m.apagada && (m.efecto || undefined) === efecto);
export const hayMascaraClip = (c) => mascarasPara(c).length > 0;
export const propMascara = (m, k) => propFx({ tipo: 'mascara', id: m.id }, k);
/** ¿Tiene keyframes alguna de sus máscaras? */
export const mascarasAnimadas = (c) => mascarasDe(c).some((m) => ajustesDe(m).some((a) => c.claves?.[propMascara(m, a.k)]?.length));

/** Los puntos de una pluma, completos: { x, y } y sus tiradores (de llegada `a` y de salida `b`, desde el punto). */
export const puntosSanos = (forma) => (Array.isArray(forma) ? forma.map((q) => Object.fromEntries(['x', 'y', 'ax', 'ay', 'bx', 'by'].map((k) => [k, Number(q?.[k]) || 0]))) : []);

/** Valor de cada ajuste de la máscara en el segundo `local` del clip, dentro de sus límites. */
export function valoresMascara(c, m, local) {
  const f = fuenteEn(c, local);
  const out = {};
  for (const a of ajustesDe(m)) {
    const v = valorEn(c, propMascara(m, a.k), f);
    out[a.k] = a.forma ? puntosSanos(v) : lim(Number.isFinite(v) ? v : a.de, a.min, a.max);
  }
  return out;
}

// ── Del clip al lienzo ────────────────────────────────────────────────
/** ¿El clip se coloca como un vídeo o una foto? (los textos y las capas de ajuste ocupan el lienzo entero). */
const visual = (p, c) => {
  const m = p.medios?.[c.medio];
  return m?.ancho && !esAjuste(m) ? m : null;
};
/** Lo que mide el contenido del clip con zoom 100 %, en px del lienzo. */
export function reposoDe(p, c, W, H) {
  const m = visual(p, c);
  return m ? cajaMedio(m, c, W, H) : { bw: W, bh: H };
}
/**
 * Matriz de px del contenido en reposo (con el 0, 0 en su centro) a px del lienzo en el segundo `local`:
 * zoom, posición, giro, perspectiva, entrada, salida, zoom de la escena y ventana flotante. `Mtexto`: la de
 * la capa de un texto o un gráfico (capaTexto(…).M), en px del lienzo.
 * @param {number[] | null} [Mtexto]
 */
export function matrizContenido(p, c, local, W, H, Mtexto = null) {
  const m = visual(p, c);
  if (!m) return encadenar(Mtexto || IDENTIDAD, traslacion(W / 2, H / 2));
  const { bw, bh } = cajaMedio(m, c, W, H);
  const pasos = [matrizMedio(m, encuadreEn(c, local), W, H), traslacion(0.5, 0.5), escalado(1 / bw, 1 / bh)];
  if (seMueve(p, c)) pasos.unshift(movimientoMedio(p, c, m, lim(local, 0, c.dur), W, H).M);
  const v = cfgVentana(c);
  if (v) {
    const e = estadoVentana(local, c.dur, v, W, H);
    pasos.unshift(traslacion(e.contenido.x, e.contenido.y), escalado(e.escala, e.escala));
  }
  return encadenar(...pasos);
}
/** Matriz de la caja de la máscara (0-1 en cada eje) a px del contenido en reposo. */
export const matrizMascara = (v, { bw, bh }) => encadenar(traslacion(v.x * bw, v.y * bh), rotacion(v.giro), escalado(v.ancho * bw, v.alto * bh), traslacion(-0.5, -0.5));

/** Puntos seguidos de la curva cerrada de una pluma (en su caja). `n(i)` = en cuántos trozos va el tramo i. */
function curvaPluma(forma, n) {
  const out = [];
  forma.forEach((a, i) => {
    const b = forma[(i + 1) % forma.length];
    const recto = !a.bx && !a.by && !b.ax && !b.ay;
    const N = recto ? 1 : n(i);
    for (let j = 0; j < N; j++) out.push(puntoTramo(a, b, j / N));
  });
  return out;
}
/** Punto de la Bézier que va del punto `a` al `b`. */
export function puntoTramo(a, b, u) {
  const w = 1 - u;
  const [k0, k1, k2, k3] = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u];
  return [k0 * a.x + k1 * (a.x + a.bx) + k2 * (b.x + b.ax) + k3 * b.x, k0 * a.y + k1 * (a.y + a.by) + k2 * (b.y + b.ay) + k3 * b.y];
}
/** Un polígono por una matriz con perspectiva, sin lo que queda detrás del horizonte. */
function proyectar(M, pts) {
  const h = pts.map(([x, y]) => [M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5], M[6] * x + M[7] * y + M[8]]);
  const EPS = 1e-4;
  const out = [];
  h.forEach((a, i) => {
    const b = h[(i + 1) % h.length];
    if (a[2] >= EPS) out.push(a);
    if (a[2] >= EPS !== b[2] >= EPS) {
      const u = (EPS - a[2]) / (b[2] - a[2]);
      out.push(a.map((x, j) => x + (b[j] - x) * u));
    }
  });
  return out.map(([x, y, w]) => [x / w, y / w]);
}

/**
 * Lo que dibuja una máscara con los valores `v` y la matriz `A` (matrizContenido), en px del lienzo:
 * { puntos: contorno cerrado, trazo: lo que crece (o encoge) la pluma, sigma: del borde suave }.
 */
export function contornoMascara(m, v, A, base, W, H) {
  const K = k1080(W, H);
  const { bw, bh } = base;
  const E = v.expansion * K;
  // Cuánto crece lo del contenido en el lienzo, medido en el centro de la máscara.
  const [cx, cy] = [v.x * bw, v.y * bh];
  const q = proyectar(A, [[cx, cy], [cx + 1, cy], [cx, cy + 1]]);
  const s = q.length === 3 ? Math.sqrt(Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]))) : 1;
  const G = encadenar(A, traslacion(cx, cy), rotacion(v.giro));
  const sigma = (v.suave * K * s) / 3;
  if (m.tipo === 'pluma') {
    const [w, h] = [v.ancho * bw, v.alto * bh];
    const f = v.forma || [];
    if (f.length < 3) return { puntos: [], trazo: 0, sigma };
    const largo = (i) => {
      const [a, b] = [f[i], f[(i + 1) % f.length]];
      return (Math.hypot(a.bx * w, a.by * h) + Math.hypot((b.x + b.ax - a.x - a.bx) * w, (b.y + b.ay - a.y - a.by) * h) + Math.hypot(b.ax * w, b.ay * h)) * s;
    };
    return { puntos: proyectar(G, curvaPluma(f, (i) => lim(Math.ceil(Math.sqrt(largo(i)) * 1.2), 6, 60)).map(([x, y]) => [x * w, y * h])), trazo: E * s, sigma };
  }
  const [a, b] = [(v.ancho * bw) / 2 + E, (v.alto * bh) / 2 + E];
  if (!(a > 0 && b > 0)) return { puntos: [], trazo: 0, sigma };
  const pts = [];
  if (m.tipo === 'elipse') {
    const N = lim(Math.ceil(Math.sqrt(Math.max(a, b) * s) * 5), 24, 200);
    for (let i = 0; i < N; i++) pts.push([a * Math.cos((2 * Math.PI * i) / N), b * Math.sin((2 * Math.PI * i) / N)]);
  } else {
    const r0 = Math.min(v.radio * K, (v.ancho * bw) / 2, (v.alto * bh) / 2);
    const r = r0 > 0 ? lim(r0 + E, 0, Math.min(a, b)) : 0;
    const n = r > 0.05 ? lim(Math.ceil(Math.sqrt(r * s) * 1.5), 4, 40) : 0;
    [[a - r, -b + r, -90], [a - r, b - r, 0], [-a + r, b - r, 90], [-a + r, -b + r, 180]].forEach(([x, y, g]) => {
      for (let i = 0; i <= n; i++) {
        const t = ((g + (n ? (90 * i) / n : 0)) * Math.PI) / 180;
        pts.push(n ? [x + r * Math.cos(t), y + r * Math.sin(t)] : [x, y]);
      }
    });
  }
  return { puntos: proyectar(G, pts), trazo: 0, sigma };
}

/**
 * Las máscaras que recortan el clip (`efecto` sin poner) o que limitan ese efecto, en el segundo `local`:
 * [{ puntos, trazo, sigma, op, inv, modo, copias? (los contornos de una exposición) }] en px del lienzo. [] = ninguna.
 * @param {string} [efecto]
 * @param {number[] | null} [Mtexto]
 */
export function mascarasEn(p, c, local, efecto, Mtexto = null) {
  const lista = mascarasPara(c, efecto);
  if (!lista.length) return [];
  const { w: W, h: H } = FORMATOS[p.formato];
  const base = reposoDe(p, c, W, H);
  const A = matrizContenido(p, c, local, W, H, Mtexto);
  // Con desenfoque de movimiento, la máscara se emborrona con su clip: un contorno por posición.
  const b = c.obturador && visual(p, c) ? borrosoDe(p, c, visual(p, c), W, H) : null;
  const k = Math.min((b?.px.length ?? 1) - 1, Math.max(0, Math.floor(local * p.fps + 1e-4)));
  const As = b && b.px[k] >= QUIETO_PX ? instantes(b.n, obturadorDe(c)).map((d) => matrizContenido(p, c, local + d / p.fps, W, H)) : null;
  return lista.map((m) => {
    const v = valoresMascara(c, m, local);
    return { ...contornoMascara(m, v, A, base, W, H), ...(As ? { copias: As.map((x) => contornoMascara(m, v, x, base, W, H).puntos) } : {}), op: v.opacidad, inv: !!m.invertir, modo: modoMascara(m) };
  });
}

/**
 * Lo que cubre el contorno (0-1) pasa a ser k·x + o: su opacidad, invertida o no. Al restar, lo que queda
 * de lo de antes. Se juntan así: sumar = a + m − a·m; restar e intersecar = a·m.
 */
export function pendiente({ op, inv, modo }) {
  const [k, o] = inv ? [-op, op] : [op, 0];
  return modo === 'restar' ? [-k, 1 - o] : [k, o];
}

// ── Vista previa (SVG) ────────────────────────────────────────────────
const f2 = (x) => String(Math.round(x * 100) / 100);
const f4 = (x) => String(Math.round(x * 1e4) / 1e4);
/**
 * Las máscaras ya juntas, en un SVG del tamaño del lienzo: su transparencia dice cuánto se ve en cada punto.
 * `lista` = mascarasEn(…).
 */
export function svgMascaras(lista, W, H) {
  const defs = [];
  let n = 0;
  // Lo que se difumina o se invierte cuenta también lo que queda fuera del lienzo.
  const G = Math.ceil(Math.max(0, ...lista.map((x) => x.sigma)) * 3) + 8;
  const zona = `x="${-G}" y="${-G}" width="${W + 2 * G}" height="${H + 2 * G}"`;
  const todo = `<rect ${zona} fill="#fff"/>`;
  const dibujo = (x) => {
    const { puntos, trazo, sigma } = x;
    const [k, o] = pendiente(x);
    if (puntos.length < 3 && !x.copias) return o > 0 ? `<rect ${zona} fill="#fff" fill-opacity="${f4(o)}"/>` : '';
    const t = Math.abs(trazo) > 0.05 ? `stroke-width="${f2(2 * Math.abs(trazo))}" stroke-linejoin="round"` : '';
    const forma = (pts) => {
      const d = `M${pts.map(([a, b]) => `${f2(a)} ${f2(b)}`).join('L')}Z`;
      const relleno = `<path d="${d}" fill="#fff"${t && trazo > 0 ? ` stroke="#fff" ${t}` : ''}/>`;
      if (!t || trazo > 0) return relleno;
      defs.push(`<mask id="e${++n}" maskUnits="userSpaceOnUse" ${zona}>${todo}<path d="${d}" fill="none" stroke="#000" ${t}/></mask>`);
      return `<g mask="url(#e${n})">${relleno}</g>`;
    };
    const r = x.copias ? `<g style="isolation:isolate">${x.copias.filter((c) => c.length > 2).map((c) => `<g opacity="${1 / x.copias.length}" style="mix-blend-mode:plus-lighter">${forma(c)}</g>`).join('')}</g>` : forma(puntos);
    const pasos = [sigma > 0.05 ? `<feGaussianBlur stdDeviation="${f2(sigma)}"/>` : '', k !== 1 || o ? `<feComponentTransfer><feFuncA type="linear" slope="${f4(k)}" intercept="${f4(o)}"/></feComponentTransfer>` : ''].join('');
    if (!pasos) return r;
    // (invertida, lo que estaba vacío es negro: se vuelve a poner blanco)
    defs.push(`<filter id="f${++n}" filterUnits="userSpaceOnUse" ${zona} color-interpolation-filters="sRGB">${pasos}<feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>`);
    return `<g filter="url(#f${n})">${r}</g>`;
  };
  const cortado = (dentro, corte) => {
    defs.push(`<mask id="k${++n}" style="mask-type:alpha" maskUnits="userSpaceOnUse" ${zona}>${corte}</mask>`);
    return `<g mask="url(#k${n})">${dentro}</g>`;
  };
  const cuerpo = lista.reduce((ya, x, i) => {
    if (x.modo === 'sumar') return ya + dibujo(x);
    return cortado(i ? ya : todo, dibujo(x));
  }, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join('')}</defs>${cuerpo}</svg>`;
}

// ── Editar ────────────────────────────────────────────────────────────
const conMascaras = (c, mascaras, claves = c.claves) => {
  const { mascaras: _m, claves: _k, ...resto } = c;
  return { ...resto, ...(mascaras.length ? { mascaras } : {}), ...(claves && Object.keys(claves).length ? { claves } : {}) };
};
/** El clip con una máscara más (la última de su lista): { clip, id }. `v` = sus ajustes distintos de los de fábrica. */
export function anadirMascara(c, tipo, v = {}, efecto = '') {
  const lista = c.mascaras || [];
  const id = idLibre(lista, 'm');
  const deFabrica = Object.fromEntries(ajustesDe({ tipo }).filter((a) => !a.forma).map((a) => [a.k, a.de]));
  return { clip: conMascaras(c, [...lista, { id, tipo, ...(efecto ? { efecto } : {}), v: { ...deFabrica, ...v } }]), id };
}
export function quitarMascara(c, id) {
  return c.mascaras?.some((m) => m.id === id) ? conMascaras(c, c.mascaras.filter((m) => m.id !== id), sinClavesDe(c.claves, { tipo: 'mascara', id })) : c;
}
/** Una copia justo detrás, con sus keyframes: { clip, id }. */
export function duplicarMascara(c, id) {
  const i = (c.mascaras || []).findIndex((m) => m.id === id);
  if (i < 0) return { clip: c, id };
  const m = c.mascaras[i];
  const n = { ...structuredClone(m), id: idLibre(c.mascaras, 'm') };
  const claves = { ...c.claves };
  for (const a of ajustesDe(m)) if (c.claves?.[propMascara(m, a.k)]) claves[propMascara(n, a.k)] = structuredClone(c.claves[propMascara(m, a.k)]);
  return { clip: conMascaras(c, [...c.mascaras.slice(0, i + 1), n, ...c.mascaras.slice(i + 1)], claves), id: n.id };
}
/** Cambia el modo, si está invertida o si está apagada (lo que quede como de fábrica no se guarda). */
export function cambiarMascara(c, id, cambios) {
  if (!c.mascaras?.some((m) => m.id === id)) return c;
  const limpia = ({ modo, invertir, apagada, ...m }) => ({ ...m, ...(modo && modo !== 'sumar' ? { modo } : {}), ...(invertir ? { invertir: true } : {}), ...(apagada ? { apagada: true } : {}) });
  return { ...c, mascaras: c.mascaras.map((m) => (m.id === id ? limpia({ ...m, ...cambios }) : m)) };
}

/** Cambia la forma de una pluma en todas partes (la guardada y la de cada keyframe): así todas tienen los mismos puntos. */
function enFormas(c, m, fn) {
  const prop = propMascara(m, 'forma');
  const ks = c.claves?.[prop];
  return {
    ...c,
    mascaras: c.mascaras.map((x) => (x === m ? { ...x, v: { ...x.v, forma: fn(puntosSanos(x.v.forma)) } } : x)),
    ...(ks?.length ? { claves: { ...c.claves, [prop]: ks.map((k) => ({ ...k, v: fn(puntosSanos(k.v)) })) } } : {}),
  };
}
const plumaDe = (c, id) => c.mascaras?.find((m) => m.id === id && m.tipo === 'pluma');
/** Un punto más en el tramo que sale del punto `i`, en su parte `u`: la curva no cambia. */
export function insertarPunto(c, id, i, u) {
  const m = plumaDe(c, id);
  if (!m) return c;
  return enFormas(c, m, (f) => {
    const [a, b] = [f[i], f[(i + 1) % f.length]];
    const mez = (p, q) => p + (q - p) * u;
    const recto = !a.bx && !a.by && !b.ax && !b.ay;
    const eje = (k) => {
      const [p0, p1, p2, p3] = [a[k], a[k] + a[`b${k}`], b[k] + b[`a${k}`], b[k]];
      if (recto) return { q: 0, l: 0, z: mez(p0, p3), r: 0, s: 0 };
      const [q, w, s] = [mez(p0, p1), mez(p1, p2), mez(p2, p3)];
      const [l, r] = [mez(q, w), mez(w, s)];
      const z = mez(l, r);
      return { q: q - p0, l: l - z, z, r: r - z, s: s - p3 };
    };
    const [X, Y] = [eje('x'), eje('y')];
    const out = f.map((p) => ({ ...p }));
    Object.assign(out[i], { bx: X.q, by: Y.q });
    Object.assign(out[(i + 1) % f.length], { ax: X.s, ay: Y.s });
    out.splice(i + 1, 0, { x: X.z, y: Y.z, ax: X.l, ay: Y.l, bx: X.r, by: Y.r });
    return out;
  });
}
/** Quita un punto (siempre quedan tres). */
export function quitarPunto(c, id, i) {
  const m = plumaDe(c, id);
  return m && puntosSanos(m.v.forma).length > 3 ? enFormas(c, m, (f) => f.filter((_, j) => j !== i)) : c;
}
/** De esquina a curva y al revés: sin tiradores, le pone los que siguen a sus vecinos. `v` = valoresMascara (la caja puede ir estirada). */
export function alternarPunto(c, id, i, { ancho, alto }, { bw, bh }) {
  const m = plumaDe(c, id);
  if (!m) return c;
  const curva = puntosSanos(m.v.forma)[i];
  const quitar = !!curva && [curva.ax, curva.ay, curva.bx, curva.by].some((x) => Math.abs(x) > 1e-9);
  const [w, h] = [ancho * bw, alto * bh];
  return enFormas(c, m, (f) =>
    f.map((p, j) => {
      if (j !== i) return p;
      if (quitar) return { ...p, ax: 0, ay: 0, bx: 0, by: 0 };
      const [a, b] = [f[(i + f.length - 1) % f.length], f[(i + 1) % f.length]];
      const [dx, dy] = [(b.x - a.x) * w, (b.y - a.y) * h];
      const l = Math.hypot(dx, dy) || 1;
      const [da, db] = [a, b].map((q) => Math.hypot((q.x - p.x) * w, (q.y - p.y) * h) / 3);
      return { ...p, ax: (-dx / l) * da / w, ay: (-dy / l) * da / h, bx: (dx / l) * db / w, by: (dy / l) * db / h };
    }),
  );
}
/** Recuadro de los puntos de una pluma, en su caja: { u0, u1, v0, v1 } (0-1 = la caja). Con las curvas, no con los tiradores. */
export function rectPluma(forma) {
  const pts = curvaPluma(forma, () => 24);
  const [xs, ys] = [pts.map((q) => q[0]), pts.map((q) => q[1])];
  return { u0: Math.min(...xs) + 0.5, u1: Math.max(...xs) + 0.5, v0: Math.min(...ys) + 0.5, v1: Math.max(...ys) + 0.5 };
}
/** Una pluma recién dibujada (puntos en px del contenido en reposo, con el 0, 0 en su centro) → sus ajustes. */
export function plumaDePuntos(pts, { bw, bh }) {
  const r = rectPluma(pts);
  const [w, h] = [Math.max(1e-3, r.u1 - r.u0), Math.max(1e-3, r.v1 - r.v0)];
  const [cx, cy] = [(r.u0 + r.u1) / 2 - 0.5, (r.v0 + r.v1) / 2 - 0.5];
  return { x: cx / bw, y: cy / bh, ancho: w / bw, alto: h / bh, forma: pts.map((q) => ({ x: (q.x - cx) / w, y: (q.y - cy) / h, ax: q.ax / w, ay: q.ay / h, bx: q.bx / w, by: q.by / h })) };
}
