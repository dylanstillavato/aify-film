// Los diseños hechos desde cero (gráfico de tipo «diseno»): un documento propio, `grafico.lamina`, con un árbol
// de nodos sobre un lienzo del tamaño del proyecto (1080 en el lado corto). Aquí está todo lo que no pinta:
// buscar y cambiar nodos, cajas y giros, grupos, auto layout, restricciones, alinear, imanes, tiempos de la
// animación y la limpieza de lo que llega de fuera (normalizarLamina).
//
// Cada nodo tiene su caja (x, y, ancho, alto) en el sistema de su padre, y gira y se voltea alrededor de su
// centro. No hay escalas en el árbol: cambiar el tamaño de un grupo cambia el de sus hijos. Así todas las
// matrices son giros y sitios, y pasar un nodo de un padre a otro no lo deforma nunca. Las escalas de los keyframes
// (nodo.claves, shared/claves-lamina.mjs) van aparte, en la pose de un instante (shared/pose-lamina.mjs): un nodo
// «posado» lleva `pose.M`, y todo lo de aquí que mira cajas y ratones vale igual para el diseño y para un instante.
//
// Los cambios no tocan el documento de antes: devuelven otro que comparte los nodos que no han cambiado (deshacer
// no cuesta nada y React solo repinta lo que toca).
import { cfgEntrada, CURVAS, pasoEntrada, QUIETO, TIPOS_ENTRADA } from './entradas.mjs';
import { clavesSanas, escalarClaves, girarSitio } from './claves-lamina.mjs';
import { aD, cajaTrazos, cercaDeTramo, dentroDe, direccion, distancia, ID2, inversa, partirTramo, por, punto, puntosEstrella, puntosPoligono, PUNTAS, recta, redondeado, trazoElipse, trazoRect, trazosPluma, vector } from './trazos.mjs';

export * from './trazos.mjs';
export * from './claves-lamina.mjs';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
export const red = (x, d = 3) => {
  const k = 10 ** d;
  return Math.round(x * k) / k + 0;
};
let serie = 0;
export const idNodo = () => `n${Date.now().toString(36)}${(serie++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export const TIPOS_NODO = ['marco', 'grupo', 'rect', 'elipse', 'poligono', 'estrella', 'linea', 'trazado', 'texto', 'imagen'];
export const NOMBRE_NODO = { marco: 'Marco', grupo: 'Grupo', rect: 'Rectángulo', elipse: 'Elipse', poligono: 'Polígono', estrella: 'Estrella', linea: 'Línea', trazado: 'Trazado', texto: 'Texto', imagen: 'Imagen' };
export const esCaja = (n) => n.tipo === 'marco' || n.tipo === 'grupo';
/** Nombre en la lista de capas: el puesto a mano o, en un texto, lo que dice. */
export const nombreNodo = (n) => n.nombre || (n.tipo === 'texto' && (n.texto || '').trim().replace(/\s+/g, ' ').slice(0, 60)) || (n.tipo === 'linea' && (n.puntaFin || 'ninguna') !== 'ninguna' ? 'Flecha' : NOMBRE_NODO[n.tipo]);

/** Modos de fusión dentro del diseño (nunca con el vídeo: la capa se fotografía sola). */
export const FUSIONES_NODO = [
  ['normal', 'Normal', 'normal'], ['oscurecer', 'Oscurecer', 'darken'], ['multiplicar', 'Multiplicar', 'multiply'], ['subexponer', 'Subexponer color', 'color-burn'],
  ['aclarar', 'Aclarar', 'lighten'], ['trama', 'Trama', 'screen'], ['sobreexponer', 'Sobreexponer color', 'color-dodge'], ['anadir', 'Añadir', 'plus-lighter'],
  ['superponer', 'Superponer', 'overlay'], ['luzsuave', 'Luz suave', 'soft-light'], ['luzfuerte', 'Luz fuerte', 'hard-light'],
  ['diferencia', 'Diferencia', 'difference'], ['exclusion', 'Exclusión', 'exclusion'],
  ['tono', 'Tono', 'hue'], ['saturacion', 'Saturación', 'saturation'], ['color', 'Color', 'color'], ['luminosidad', 'Luminosidad', 'luminosity'],
];
export const cssFusionNodo = (id) => FUSIONES_NODO.find((x) => x[0] === id)?.[2] ?? 'normal';

// ── Crear ─────────────────────────────────────────────────────────────
export const laminaVacia = (ancho = 1080, alto = 1920) => ({ v: 1, ancho, alto, nodos: [] });
export const solido = (color, op = 1) => ({ tipo: 'solido', color, op });
export const FUENTE_DEF = 'Helvetica Neue';
/** Lo de fábrica de cada tipo de nodo. */
export function crearNodo(tipo, cambios = {}) {
  const base = { id: idNodo(), tipo, x: 0, y: 0, ancho: 100, alto: 100 };
  const de = {
    marco: { rellenos: [solido('#FFFFFF')], recorta: true, hijos: [] },
    grupo: { hijos: [] },
    rect: { rellenos: [solido('#D9D9D9')] },
    elipse: { rellenos: [solido('#D9D9D9')] },
    poligono: { rellenos: [solido('#D9D9D9')], lados: 3 },
    estrella: { rellenos: [solido('#D9D9D9')], puntas: 5, interior: 0.382 },
    linea: { alto: 0, bordes: [solido('#FFFFFF')], grosor: 4, lado: 'centro' },
    trazado: { bordes: [solido('#FFFFFF')], grosor: 4, lado: 'centro', remate: 'redondo', union: 'redonda', trazos: [] },
    texto: { texto: '', modo: 'ancho', fuente: FUENTE_DEF, peso: 500, tam: 64, alinear: 'izq', rellenos: [solido('#FFFFFF')] },
    imagen: { rellenos: [] },
  }[tipo];
  return { ...base, ...de, ...cambios };
}

// ── Matrices y cajas ──────────────────────────────────────────────────
/** De la caja del nodo (0 … ancho, 0 … alto) al sistema de su padre. */
export function matrizNodo(n) {
  if (n.pose) return n.pose.M;
  if (!n.giro && !n.espejoX && !n.espejoY) return [1, 0, 0, 1, n.x, n.y];
  const g = ((n.giro || 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(g), Math.sin(g)];
  const [ex, ey] = [n.espejoX ? -1 : 1, n.espejoY ? -1 : 1];
  const [w, h] = [n.ancho / 2, n.alto / 2];
  const m = [c * ex, s * ex, -s * ey, c * ey];
  return [...m, n.x + w - (m[0] * w + m[2] * h), n.y + h - (m[1] * w + m[3] * h)];
}
/** Sitio y giro de un nodo de `ancho`×`alto` para que su matriz sea `m` (giros, espejos y sitios). */
export function deMatriz(m, ancho, alto, espejoY = false) {
  const det = m[0] * m[3] - m[1] * m[2];
  const ey = !!espejoY;
  const ex = det < 0 ? !ey : ey;
  let giro = red((Math.atan2(m[1] * (ex ? -1 : 1), m[0] * (ex ? -1 : 1)) * 180) / Math.PI, 4);
  if (giro <= -180) giro += 360;
  const [cx, cy] = punto(m, ancho / 2, alto / 2);
  return { x: red(cx - ancho / 2, 4), y: red(cy - alto / 2, 4), giro: giro || undefined, espejoX: ex || undefined, espejoY: ey || undefined };
}
export function esquinasNodo(m, n) {
  // La caja de un grupo con hijos que se mueven es, en ese instante, la de sus hijos.
  const k = n.pose?.caja;
  if (k) return [punto(m, k.x, k.y), punto(m, k.x + k.w, k.y), punto(m, k.x + k.w, k.y + k.h), punto(m, k.x, k.y + k.h)];
  return [punto(m, 0, 0), punto(m, n.ancho, 0), punto(m, n.ancho, n.alto), punto(m, 0, n.alto)];
}
export function cajaDePuntos(ps) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ps) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** Lo que ocupa un nodo en el sistema de su padre (la caja recta que rodea a la girada). */
export const cajaEnPadre = (n) => (n.giro || n.pose ? cajaDePuntos(esquinasNodo(matrizNodo(n), n)) : { x: n.x, y: n.y, w: n.ancho, h: n.alto });

// ── Buscar ────────────────────────────────────────────────────────────
const indices = new WeakMap();
/** Cada nodo por su id: { n, padre, i (sitio entre sus hermanos), M (su caja → el lienzo), P (la del padre), ruta }. */
export function indice(l) {
  let r = indices.get(l);
  if (r) return r;
  r = new Map();
  const andar = (nodos, padre, P, ruta) =>
    nodos.forEach((n, i) => {
      const M = por(P, matrizNodo(n));
      const suya = [...ruta, n.id];
      r.set(n.id, { n, padre, i, M, P, ruta: suya });
      if (n.hijos) andar(n.hijos, n.id, M, suya);
    });
  andar(l.nodos, null, ID2, []);
  indices.set(l, r);
  return r;
}
export const buscar = (l, id) => indice(l).get(id)?.n ?? null;
export const hermanos = (l, padre) => (padre ? buscar(l, padre)?.hijos ?? [] : l.nodos);
export const contar = (nodos) => nodos.reduce((a, n) => a + 1 + (n.hijos ? contar(n.hijos) : 0), 0);
export function recorrer(nodos, fn) {
  for (const n of nodos) {
    fn(n);
    if (n.hijos) recorrer(n.hijos, fn);
  }
}
/** Los elegidos sin los que ya van dentro de otro elegido, en el orden en que se pintan. */
export function raices(l, ids) {
  const I = indice(l);
  const S = new Set(ids);
  const out = [];
  for (const [id, x] of I) if (S.has(id) && !x.ruta.slice(0, -1).some((a) => S.has(a))) out.push(id);
  return out;
}
export const cajaMundo = (l, id) => {
  const x = indice(l).get(id);
  return x ? cajaDePuntos(esquinasNodo(x.M, x.n)) : null;
};
export function cajaDe(l, ids) {
  const I = indice(l);
  return cajaDePuntos(ids.flatMap((id) => (I.has(id) ? esquinasNodo(I.get(id).M, I.get(id).n) : [])));
}
/** Medios (imágenes) que lleva un diseño: los que hay que servir al exportar y no se pueden dar por sobrantes. */
export function mediosDeLamina(l) {
  const r = new Set();
  recorrer(Array.isArray(l?.nodos) ? l.nodos : [], (n) => {
    for (const p of [...(n.rellenos || []), ...(n.bordes || [])]) if (p?.tipo === 'imagen' && p.medio) r.add(p.medio);
  });
  return [...r];
}
/** Todos los medios que usa un gráfico (los efectos con imágenes los llevan en `datos.medios`). */
export const mediosDeGrafico = (g) => [...String(g?.datos?.medios || '').split(',').filter(Boolean), ...(g?.lamina ? mediosDeLamina(g.lamina) : [])];
/** Fuentes que usa: [{ fuente, archivoFuente }]. */
export function fuentesDeLamina(l) {
  const r = new Map();
  recorrer(l.nodos, (n) => n.tipo === 'texto' && n.archivoFuente && r.set(`${n.fuente}|${n.archivoFuente}`, { fuente: n.fuente, archivoFuente: n.archivoFuente }));
  return [...r.values()];
}

// ── Cambiar ───────────────────────────────────────────────────────────
/** Cambia unos nodos: `fn(n)` devuelve el nuevo, el mismo (nada) o null (fuera). */
export function cambiarNodos(l, ids, fn) {
  const I = indice(l);
  const S = new Set(ids);
  const camino = new Set(ids.flatMap((id) => I.get(id)?.ruta ?? []));
  const andar = (nodos) => {
    let igual = true;
    const out = [];
    for (const n of nodos) {
      if (!camino.has(n.id)) {
        out.push(n);
        continue;
      }
      let q = n;
      if (n.hijos) {
        const h = andar(n.hijos);
        if (h !== n.hijos) q = { ...n, hijos: h };
      }
      if (S.has(n.id)) q = fn(q);
      if (q) out.push(q);
      if (q !== n) igual = false;
    }
    return igual ? nodos : out;
  };
  const nodos = andar(l.nodos);
  return nodos === l.nodos ? l : { ...l, nodos };
}
/** Pone propiedades (undefined las quita). */
export function poner(n, cambios) {
  const q = { ...n, ...cambios };
  for (const k of Object.keys(cambios)) if (q[k] === undefined) delete q[k];
  return q;
}
export const cambiarProps = (l, ids, cambios) => cambiarNodos(l, ids, (n) => poner(n, typeof cambios === 'function' ? cambios(n) : cambios));
export const quitar = (l, ids) => cambiarNodos(l, ids, () => null);

/** Mete nodos en un padre (null = el lienzo) en el sitio `i` (sin poner, encima de todo). */
export function insertar(l, nodos, padre = null, i = Infinity) {
  const meter = (hs) => [...hs.slice(0, i), ...nodos, ...hs.slice(Number.isFinite(i) ? i : hs.length)];
  if (!padre) return { ...l, nodos: meter(l.nodos) };
  return cambiarNodos(l, [padre], (n) => ({ ...n, hijos: meter(n.hijos || []) }));
}
/** Copia con ids nuevos. */
export const clonar = (n) => ({ ...n, id: idNodo(), ...(n.hijos ? { hijos: n.hijos.map(clonar) } : {}) });
/** Los grupos que se han quedado sin nada, fuera. */
export function sinGruposVacios(l) {
  const andar = (nodos) => {
    let igual = true;
    const out = [];
    for (const n of nodos) {
      if (!n.hijos) {
        out.push(n);
        continue;
      }
      const h = andar(n.hijos);
      if (n.tipo === 'grupo' && !h.length) {
        igual = false;
        continue;
      }
      if (h !== n.hijos) igual = false;
      out.push(h === n.hijos ? n : { ...n, hijos: h });
    }
    return igual ? nodos : out;
  };
  const nodos = andar(l.nodos);
  return nodos === l.nodos ? l : { ...l, nodos };
}

/**
 * Lleva nodos a otro padre (y a otro sitio entre sus hermanos) sin que se muevan en la pantalla. `i` = sitio
 * entre los hermanos que quedan una vez sacados.
 */
export function llevar(l, ids, padre, i = Infinity) {
  const I = indice(l);
  const suyos = raices(l, ids).filter((id) => !(padre && I.get(padre)?.ruta.includes(id)));
  if (!suyos.length || (padre && !I.has(padre))) return l;
  const Pi = inversa(padre ? I.get(padre).M : ID2);
  const nuevos = suyos.map((id) => {
    const { n, padre: antes, M } = I.get(id);
    if (antes === padre) return n;
    return poner(girarSitio(n, por(Pi, I.get(id).P)), { ...deMatriz(por(Pi, M), n.ancho, n.alto, n.espejoY), ...(antes !== padre ? { llenaX: undefined, llenaY: undefined, suelto: undefined, fijaX: undefined, fijaY: undefined } : {}) });
  });
  return insertar(quitar(l, suyos), nuevos, padre, i);
}
/** Lo mismo diciendo encima de qué nodo queda (null = debajo de todo lo del padre). */
export function llevarSobre(l, ids, padre, sobre) {
  const S = new Set(raices(l, ids));
  const hs = hermanos(l, padre).filter((h) => !S.has(h.id));
  return llevar(l, ids, padre, sobre ? hs.findIndex((h) => h.id === sobre) + 1 : 0);
}
/** Adelante, atrás, al frente o al fondo entre sus hermanos. */
export function ordenar(l, ids, donde) {
  const I = indice(l);
  const S = new Set(raices(l, ids));
  const padres = new Set([...S].map((id) => I.get(id).padre));
  const nuevo = (hs) => {
    const si = hs.filter((h) => S.has(h.id));
    const no = hs.filter((h) => !S.has(h.id));
    if (donde === 'frente') return [...no, ...si];
    if (donde === 'fondo') return [...si, ...no];
    const out = [...hs];
    const paso = donde === 'delante' ? 1 : -1;
    for (let k = paso > 0 ? out.length - 1 : 0; k >= 0 && k < out.length; k -= paso) {
      const j = k + paso;
      if (S.has(out[k].id) && out[j] && !S.has(out[j].id)) [out[k], out[j]] = [out[j], out[k]];
    }
    return out;
  };
  for (const p of padres) l = p ? cambiarNodos(l, [p], (n) => ({ ...n, hijos: nuevo(n.hijos) })) : { ...l, nodos: nuevo(l.nodos) };
  return l;
}

// ── Tamaños ───────────────────────────────────────────────────────────
/** Cambia el tamaño dejando quieto en el padre un punto de la caja (`ax`, `ay` en partes). */
export function conTamano(n, w, h, ax = 0, ay = 0, op = {}) {
  if (w === n.ancho && h === n.alto) return n;
  const [px, py] = punto(matrizNodo(n), n.ancho * ax, n.alto * ay);
  const q = redimensionar(n, w, h, op);
  const [qx, qy] = punto(matrizNodo(q), w * ax, h * ay);
  return { ...q, x: q.x + px - qx, y: q.y + py - qy };
}
/** Cuánto crece cada lado de una caja girada cuando su padre se estira kx, ky. */
export function estirones(giro, kx, ky) {
  const g = ((giro || 0) * Math.PI) / 180;
  return [Math.hypot(kx * Math.cos(g), ky * Math.sin(g)), Math.hypot(kx * Math.sin(g), ky * Math.cos(g))];
}
/** Un nodo estirado con su padre (kx, ky desde el origen del padre). */
function estirado(n, kx, ky) {
  const [cx, cy] = [(n.x + n.ancho / 2) * kx, (n.y + n.alto / 2) * ky];
  const [a, b] = estirones(n.giro, kx, ky);
  const [w, h] = [n.ancho * a, n.alto * b];
  // Lo que se mueve va en px del padre, que también se ha estirado.
  const q = escalarClaves(redimensionar(n, w, h), (p) => ({ mx: kx, my: ky, ancho: a, alto: b })[p]);
  return { ...q, x: cx - w / 2, y: cy - h / 2 };
}
/**
 * El nodo con otro tamaño (x, y sin tocar) y lo que eso les hace a sus hijos: un grupo los estira; un marco los
 * coloca según sus restricciones (con auto layout, de eso se encarga `colocar`). Un texto deja de ajustarse solo.
 */
export function redimensionar(n, w, h, { texto = true } = {}) {
  w = Math.max(n.tipo === 'linea' || n.tipo === 'trazado' ? 0 : 0.01, w);
  h = n.tipo === 'linea' ? 0 : Math.max(n.tipo === 'trazado' ? 0 : 0.01, h);
  if (w === n.ancho && h === n.alto) return n;
  const q = { ...n, ancho: w, alto: h };
  if (n.tipo === 'texto' && texto) {
    if (Math.abs(h - n.alto) > 1e-6) q.modo = 'fijo';
    else if ((n.modo ?? 'ancho') === 'ancho') q.modo = 'alto';
  }
  if (n.tipo === 'grupo') q.hijos = n.hijos.map((c) => estirado(c, n.ancho ? w / n.ancho : 1, n.alto ? h / n.alto : 1));
  if (n.tipo === 'marco') q.hijos = n.hijos.map((c) => (n.auto && !c.suelto ? c : pegado(c, n.ancho, n.alto, w, h)));
  return q;
}
function pegado(c, w0, h0, w, h) {
  const [fx, fy] = [c.fijaX ?? 'ini', c.fijaY ?? 'ini'];
  const eje = (modo, x, t, T0, T) => {
    const d = T - T0;
    if (modo === 'fin') return [x + d, t];
    if (modo === 'ambos') return [x, Math.max(0.01, t + d)];
    if (modo === 'centro') return [x + d / 2, t];
    if (modo === 'escala') return [T0 ? (x * T) / T0 : x, T0 ? (t * T) / T0 : t];
    return [x, t];
  };
  const [x, ancho] = eje(fx, c.x, c.ancho, w0, w);
  const [y, alto] = eje(fy, c.y, c.alto, h0, h);
  if (x === c.x && y === c.y && ancho === c.ancho && alto === c.alto) return c;
  return { ...redimensionar(c, ancho, alto), x, y };
}
/** Todo a la vez × k: tamaño, letra, bordes, radios y efectos (la herramienta Escalar). */
export function escalado2(n, k, dentro = false) {
  const q = { ...escalarClaves(n, (p) => (['ancho', 'alto', 'radio', 'grosor'].includes(p) || (dentro && (p === 'mx' || p === 'my')) ? k : 1)), ancho: n.ancho * k, alto: n.alto * k };
  for (const c of ['grosor', 'guion', 'hueco', 'tam']) if (Number.isFinite(q[c])) q[c] *= k;
  if (q.radio) q.radio = Array.isArray(q.radio) ? q.radio.map((x) => x * k) : q.radio * k;
  if (q.efectos) q.efectos = q.efectos.map((e) => ({ ...e, radio: e.radio * k, ...(e.x ? { x: e.x * k } : {}), ...(e.y ? { y: e.y * k } : {}), ...(e.crece ? { crece: e.crece * k } : {}) }));
  if (q.auto) q.auto = { ...q.auto, hueco: q.auto.hueco * k, relleno: q.auto.relleno.map((x) => x * k) };
  if (q.hijos) q.hijos = q.hijos.map((c) => ({ ...escalado2(c, k, true), x: c.x * k, y: c.y * k }));
  return q;
}

// ── Mover, estirar y girar la selección ───────────────────────────────
/** Mueve los nodos `dx`, `dy` del lienzo. */
export function mover(l, ids, dx, dy) {
  if (!dx && !dy) return l;
  const I = indice(l);
  return cambiarNodos(l, raices(l, ids), (n) => {
    const [a, b] = vector(inversa(I.get(n.id).P), dx, dy);
    return { ...n, x: n.x + a, y: n.y + b };
  });
}
/** Gira los nodos `g` grados alrededor de un punto del lienzo (el centro de lo elegido si no se dice). */
export function girar(l, ids, g, centro) {
  const I = indice(l);
  const rs = raices(l, ids);
  if (!rs.length || !g) return l;
  const c = centro ?? centroDe(l, rs);
  const a = (g * Math.PI) / 180;
  const [co, se] = [Math.cos(a), Math.sin(a)];
  const R = [co, se, -se, co, c[0] - co * c[0] + se * c[1], c[1] - se * c[0] - co * c[1]];
  return cambiarNodos(l, rs, (n) => {
    const x = I.get(n.id);
    return poner(n, deMatriz(por(inversa(x.P), por(R, x.M)), n.ancho, n.alto, n.espejoY));
  });
}
/** Centro de lo elegido: el del nodo o el de la caja de todos. */
export function centroDe(l, ids) {
  if (ids.length === 1) {
    const x = indice(l).get(ids[0]);
    if (x) return punto(x.M, x.n.ancho / 2, x.n.alto / 2);
  }
  const k = cajaDe(l, ids);
  return k ? [k.x + k.w / 2, k.y + k.h / 2] : [0, 0];
}
/** Voltea en horizontal o en vertical alrededor del centro de lo elegido. */
export function voltear(l, ids, eje) {
  const I = indice(l);
  const rs = raices(l, ids);
  const [cx, cy] = centroDe(l, rs);
  const F = eje === 'h' ? [-1, 0, 0, 1, 2 * cx, 0] : [1, 0, 0, -1, 0, 2 * cy];
  return cambiarNodos(l, rs, (n) => {
    const x = I.get(n.id);
    return poner(n, deMatriz(por(inversa(x.P), por(F, x.M)), n.ancho, n.alto, false));
  });
}
/**
 * Estira tirando de un asa: `ax`, `ay` = de qué lado (0 izquierda o arriba, 1 derecha o abajo, 0,5 no toca ese
 * eje) y `dx`, `dy` lo que se ha movido en el lienzo. `op`: { proporcion (⇧), centro (⌥), escalar (K) }.
 * Con un nodo, en sus propios ejes aunque esté girado; con varios, en la caja que los rodea.
 */
export function estirar(l, ids, ax, ay, dx, dy, op = {}) {
  const rs = raices(l, ids);
  if (!rs.length) return l;
  const I = indice(l);
  const uno = rs.length === 1 ? I.get(rs[0]) : null;
  const caja = uno ? { x: 0, y: 0, w: uno.n.ancho, h: uno.n.alto } : cajaDe(l, rs);
  const [mx, my] = uno ? vector(inversa(uno.M), dx, dy) : [dx, dy];
  const f = op.centro ? 2 : 1;
  let w = ax === 0.5 ? caja.w : caja.w + (ax ? mx : -mx) * f;
  let h = ay === 0.5 ? caja.h : caja.h + (ay ? my : -my) * f;
  if ((op.proporcion || op.escalar) && caja.w > 0 && caja.h > 0) {
    const [kx, ky] = [w / caja.w, h / caja.h];
    // En una esquina, el lado que más se ha movido manda; en un lado, el otro lo sigue.
    const k = ax === 0.5 ? ky : ay === 0.5 ? kx : Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
    [w, h] = [caja.w * k, caja.h * k];
  }
  const min = uno && (uno.n.tipo === 'linea' || uno.n.tipo === 'trazado') ? 0 : 1;
  w = Math.max(min, w);
  h = Math.max(min, h);
  // El lado contrario se queda quieto (con ⌥, el centro).
  const [qx, qy] = op.centro ? [0.5, 0.5] : [ax === 0.5 ? (op.proporcion || op.escalar ? 0.5 : 0) : 1 - ax, ay === 0.5 ? (op.proporcion || op.escalar ? 0.5 : 0) : 1 - ay];
  if (uno) {
    if (op.escalar) {
      const k = caja.w ? w / caja.w : 1;
      return cambiarNodos(l, rs, (n) => {
        const [px, py] = punto(matrizNodo(n), n.ancho * qx, n.alto * qy);
        const q = escalado2(n, k);
        const [a, b] = punto(matrizNodo(q), q.ancho * qx, q.alto * qy);
        return { ...q, x: q.x + px - a, y: q.y + py - b };
      });
    }
    return cambiarNodos(l, rs, (n) => conTamano(n, w, h, qx, qy));
  }
  const [kx, ky] = [caja.w ? w / caja.w : 1, caja.h ? h / caja.h : 1];
  const [ox, oy] = [caja.x + caja.w * qx, caja.y + caja.h * qy];
  return cambiarNodos(l, rs, (n) => {
    const x = I.get(n.id);
    const [cx, cy] = punto(x.M, n.ancho / 2, n.alto / 2);
    const [a, b] = punto(inversa(x.P), ox + (cx - ox) * kx, oy + (cy - oy) * ky);
    const giro = (Math.atan2(x.M[1], x.M[0]) * 180) / Math.PI;
    const [ka, kb] = estirones(giro, kx, ky);
    const q = op.escalar ? escalado2(n, kx) : redimensionar(n, n.ancho * ka, n.alto * kb);
    return { ...q, x: a - q.ancho / 2, y: b - q.alto / 2 };
  });
}
/** Una línea por sus dos extremos (puntos del lienzo). */
export function ponerExtremos(l, id, a, b) {
  const x = indice(l).get(id);
  if (!x) return l;
  const Pi = inversa(x.P);
  const [[ax, ay], [bx, by]] = [punto(Pi, ...a), punto(Pi, ...b)];
  const L = Math.hypot(bx - ax, by - ay);
  const giro = red((Math.atan2(by - ay, bx - ax) * 180) / Math.PI, 4);
  return cambiarProps(l, [id], { ancho: L, alto: 0, x: (ax + bx) / 2 - L / 2, y: (ay + by) / 2, giro: giro || undefined, espejoX: undefined, espejoY: undefined });
}
export const extremos = (l, id) => {
  const x = indice(l).get(id);
  return x ? [punto(x.M, 0, 0), punto(x.M, x.n.ancho, 0)] : null;
};
/** Lleva la caja que se ve (en el sistema del padre) a un sitio: lo que enseñan los campos X e Y. */
export function ponerSitio(n, { x, y }) {
  const k = cajaEnPadre(n);
  return { ...n, x: n.x + (Number.isFinite(x) ? x - k.x : 0), y: n.y + (Number.isFinite(y) ? y - k.y : 0) };
}

// ── Grupos ────────────────────────────────────────────────────────────
/** La caja de un grupo es la de sus hijos: se ajusta sin mover nada en la pantalla. */
export function ajustarGrupo(g) {
  if (g.tipo !== 'grupo' || !g.hijos.length) return g;
  const k = cajaDePuntos(g.hijos.flatMap((c) => esquinasNodo(matrizNodo(c), c)));
  if (Math.abs(k.x) + Math.abs(k.y) + Math.abs(k.w - g.ancho) + Math.abs(k.h - g.alto) < 1e-3) return g;
  const [cx, cy] = punto(matrizNodo(g), k.x + k.w / 2, k.y + k.h / 2);
  // El punto de anclaje sigue en su sitio aunque la caja cambie: si no, tocar un hijo de un grupo que gira o crece
  // movería a todos los demás.
  const [ax, ay] = g.ancla ?? [0.5, 0.5];
  const ancla = (g.ancla || g.claves) && k.w > 0 && k.h > 0 ? { ancla: [red((ax * g.ancho - k.x) / k.w, 7), red((ay * g.alto - k.y) / k.h, 7)] } : {};
  return { ...g, ...ancla, x: cx - k.w / 2, y: cy - k.h / 2, ancho: k.w, alto: k.h, hijos: k.x || k.y ? g.hijos.map((c) => ({ ...c, x: c.x - k.x, y: c.y - k.y })) : g.hijos };
}
/** Mete los nodos en un grupo o en un marco nuevo, en el sitio del que está más arriba. → [lámina, id] */
export function agrupar(l, ids, tipo = 'grupo', cambios = {}) {
  const rs = raices(l, ids);
  if (!rs.length) return [l, null];
  const I = indice(l);
  const alto = I.get(rs[rs.length - 1]);
  const padre = alto.padre;
  const Pi = inversa(alto.P);
  const k = cajaDePuntos(rs.flatMap((id) => esquinasNodo(por(Pi, I.get(id).M), I.get(id).n)));
  const caja = crearNodo(tipo, { x: k.x, y: k.y, ancho: Math.max(0.01, k.w), alto: Math.max(0.01, k.h), ...(tipo === 'marco' ? { rellenos: [], recorta: false } : {}), ...cambios, hijos: [] });
  l = insertar(l, [caja], padre, alto.i + 1);
  l = llevar(l, rs, caja.id);
  return [sinGruposVacios(l), caja.id];
}
/** Deshace grupos y marcos: sus hijos suben a su sitio. → [lámina, ids que quedan sueltos] */
export function desagrupar(l, ids) {
  const sueltos = [];
  for (const id of raices(l, ids)) {
    const x = indice(l).get(id);
    if (!x || !esCaja(x.n)) {
      sueltos.push(id);
      continue;
    }
    const hijos = x.n.hijos.map((c) => c.id);
    l = quitar(llevar(l, hijos, x.padre, x.i + 1), [id]);
    sueltos.push(...hijos);
  }
  return [l, sueltos];
}

// ── Auto layout ───────────────────────────────────────────────────────
export const AUTO_DEF = { dir: 'h', hueco: 10, relleno: [10, 10, 10, 10], eje: 'ini', cruz: 'ini', ancho: 'contenido', alto: 'contenido' };
const cuentan = (n) => n.hijos.filter((c) => !c.oculto && !c.suelto);
/** Coloca los hijos de un marco con auto layout y lo ajusta a ellos. */
function colocarMarco(n, medir) {
  const a = n.auto;
  const kids = cuentan(n);
  const [ar, de, ab, iz] = a.relleno;
  const h = a.dir === 'h';
  const pad = h ? [iz, de, ar, ab] : [ar, ab, iz, de]; // [eje ini, eje fin, cruz ini, cruz fin]
  const [llenaE, llenaC] = h ? ['llenaX', 'llenaY'] : ['llenaY', 'llenaX'];
  const [ajE, ajC] = h ? [a.ancho, a.alto] : [a.alto, a.ancho];
  const lados = (c) => {
    const k = cajaEnPadre(c);
    return h ? [k.w, k.h] : [k.h, k.w];
  };
  const con = (c, eje, cruz) => {
    // Lo que «llena» toma el sitio que hay (girado no se puede: se queda como está).
    if (c.giro || (eje === null && cruz === null)) return c;
    const w = h ? eje ?? c.ancho : cruz ?? c.ancho;
    const al = h ? cruz ?? c.alto : eje ?? c.alto;
    if (Math.abs(w - c.ancho) < 1e-4 && Math.abs(al - c.alto) < 1e-4) return c;
    if (c.tipo === 'texto') {
      const modo = (h ? cruz : eje) !== null ? 'fijo' : 'alto';
      const q = { ...c, ancho: w, alto: al, modo };
      return modo === 'alto' ? textoMedido(q, medir) : q;
    }
    return redimensionar(c, w, al);
  };
  let tamE = h ? n.ancho : n.alto;
  let tamC = h ? n.alto : n.ancho;
  let hs = kids;
  const suma = () => hs.reduce((s, c) => s + lados(c)[0], 0) + a.hueco * Math.max(0, hs.length - 1);
  if (ajE === 'fijo') {
    const llenan = hs.filter((c) => c[llenaE] && !c.giro);
    if (llenan.length) {
      const fijos = hs.filter((c) => !llenan.includes(c)).reduce((s, c) => s + lados(c)[0], 0);
      const cada = Math.max(1, (tamE - pad[0] - pad[1] - fijos - a.hueco * (hs.length - 1)) / llenan.length);
      hs = hs.map((c) => (llenan.includes(c) ? con(c, cada, null) : c));
    }
  }
  if (ajC === 'contenido' && hs.length) tamC = pad[2] + pad[3] + Math.max(...hs.map((c) => lados(c)[1]));
  hs = hs.map((c) => (c[llenaC] ? con(c, null, Math.max(1, tamC - pad[2] - pad[3])) : c));
  if (ajE === 'contenido' && hs.length) tamE = pad[0] + pad[1] + suma();
  const libre = tamE - pad[0] - pad[1] - suma();
  let hueco = a.hueco;
  let x = pad[0];
  if (a.eje === 'entre' && hs.length > 1) hueco += Math.max(-a.hueco, libre / (hs.length - 1));
  else if (a.eje === 'centro') x += libre / 2;
  else if (a.eje === 'fin') x += libre;
  const puestos = new Map();
  hs.forEach((c, i) => {
    const [e, z] = lados(c);
    const y = a.cruz === 'centro' ? pad[2] + (tamC - pad[2] - pad[3] - z) / 2 : a.cruz === 'fin' ? tamC - pad[3] - z : pad[2];
    const k = cajaEnPadre(c);
    const [X, Y] = h ? [x, y] : [y, x];
    puestos.set(kids[i].id, Math.abs(k.x - X) + Math.abs(k.y - Y) < 1e-4 ? c : { ...c, x: c.x + X - k.x, y: c.y + Y - k.y });
    x += e + hueco;
  });
  const hijos = n.hijos.map((c) => puestos.get(c.id) ?? c);
  const q = hijos.every((c, i) => c === n.hijos[i]) ? n : { ...n, hijos };
  const [w, al] = h ? [tamE, tamC] : [tamC, tamE];
  return Math.abs(w - n.ancho) < 1e-4 && Math.abs(al - n.alto) < 1e-4 ? q : conTamano(q, w, al);
}
/** Ajusta la caja de un texto a lo que mide (el que se ajusta solo), sin mover el lado al que está alineado. */
export function textoMedido(n, medir) {
  const modo = n.modo ?? 'ancho';
  if (n.tipo !== 'texto' || modo === 'fijo' || !medir) return n;
  const m = medir(n);
  if (!m) return n;
  const w = modo === 'ancho' ? Math.max(1, m.ancho) : n.ancho;
  const h = Math.max(1, m.alto);
  if (Math.abs(w - n.ancho) < 1e-3 && Math.abs(h - n.alto) < 1e-3) return n;
  return conTamano(n, w, h, modo === 'ancho' ? { centro: 0.5, der: 1 }[n.alinear] ?? 0 : 0, 0, { texto: false });
}
/**
 * Pone el documento en orden después de un cambio: textos a su medida, grupos a sus hijos y marcos con auto
 * layout colocados, de dentro afuera. `medir(nodo)` → { ancho, alto } de un texto (lo sabe el navegador).
 */
export function colocar(l, medir) {
  const andar = (n) => {
    let q = n.tipo === 'texto' ? textoMedido(n, medir) : n;
    if (n.hijos) {
      const hijos = n.hijos.map(andar);
      if (hijos.some((c, i) => c !== n.hijos[i])) q = { ...n, hijos };
      if (q.tipo === 'grupo') q = ajustarGrupo(q);
      else if (q.auto && cuentan(q).length) q = colocarMarco(q, medir);
    }
    return q;
  };
  // Un marco que llena a otro cambia de tamaño después de colocar a los suyos: otra vuelta.
  for (let i = 0; i < 6; i++) {
    const nodos = l.nodos.map(andar);
    if (nodos.every((n, j) => n === l.nodos[j])) break;
    l = { ...l, nodos };
  }
  return l;
}
/** ⇧A: auto layout en un marco, o en un marco nuevo alrededor de lo elegido. → [lámina, id] */
export function conAuto(l, ids) {
  const rs = raices(l, ids);
  if (!rs.length) return [l, null];
  const x = indice(l).get(rs[0]);
  if (rs.length === 1 && x.n.tipo === 'marco' && !x.n.auto) {
    const n = x.n;
    const { auto, orden } = autoDe(n.hijos, n.ancho, n.alto);
    return [cambiarNodos(l, rs, (m) => ({ ...m, auto, hijos: [...orden, ...m.hijos.filter((c) => !orden.includes(c))] })), n.id];
  }
  const [m, id] = agrupar(l, rs, 'marco');
  const n = buscar(m, id);
  const { auto, orden } = autoDe(n.hijos, n.ancho, n.alto, 0);
  return [cambiarNodos(m, [id], (q) => ({ ...q, auto, hijos: orden })), id];
}
/** Qué auto layout se parece más a cómo están puestos ahora: dirección, hueco y márgenes. */
function autoDe(hijos, w, h, margen) {
  const ks = hijos.filter((c) => !c.oculto).map((c) => ({ c, k: cajaEnPadre(c) }));
  if (!ks.length) return { auto: { ...AUTO_DEF, ancho: 'fijo', alto: 'fijo' }, orden: [] };
  const luz = (e, t) => {
    const o = [...ks].sort((a, b) => a.k[e] - b.k[e]);
    return { o, huecos: o.slice(1).map((x, i) => x.k[e] - o[i].k[e] - o[i].k[t]) };
  };
  const [H, V] = [luz('x', 'w'), luz('y', 'h')];
  const peor = (x) => Math.min(...x.huecos, Infinity);
  const dir = ks.length < 2 || peor(H) >= peor(V) ? 'h' : 'v';
  const { o, huecos } = dir === 'h' ? H : V;
  const hueco = huecos.length ? Math.max(0, Math.round(huecos.reduce((a, b) => a + b, 0) / huecos.length)) : 10;
  const k = cajaDePuntos(ks.flatMap(({ k }) => [[k.x, k.y], [k.x + k.w, k.y + k.h]]));
  const m = (x) => (margen !== undefined ? margen : Math.max(0, Math.round(x)));
  const [e, t] = dir === 'h' ? ['y', 'h'] : ['x', 'w'];
  const cerca = (fn) => Math.max(...ks.map((x) => fn(x.k))) - Math.min(...ks.map((x) => fn(x.k))) < 1;
  const cruz = cerca((q) => q[e]) ? 'ini' : cerca((q) => q[e] + q[t] / 2) ? 'centro' : cerca((q) => q[e] + q[t]) ? 'fin' : 'ini';
  return { auto: { ...AUTO_DEF, dir, hueco, cruz, relleno: [m(k.y), m(w - k.x - k.w), m(h - k.y - k.h), m(k.x)] }, orden: o.map((x) => x.c) };
}
/** Sitio entre sus hermanos de lo que se arrastra dentro de un marco con auto layout (`P` = punto del lienzo). */
export function sitioEnAuto(l, marco, ids, P) {
  const x = indice(l).get(marco);
  const [a, b] = punto(inversa(x.M), ...P);
  const S = new Set(ids);
  const hs = x.n.hijos.filter((c) => !S.has(c.id));
  const i = hs.findIndex((c) => {
    if (c.oculto || c.suelto) return false;
    const k = cajaEnPadre(c);
    return x.n.auto.dir === 'h' ? a < k.x + k.w / 2 : b < k.y + k.h / 2;
  });
  return i < 0 ? hs.length : i;
}

// ── Alinear y distribuir ──────────────────────────────────────────────
/** Lo que hay que mover cada uno para alinearlos: [[id, dx, dy]]. Vale también con el diseño de un instante. */
export function pasosAlinear(l, ids, cual) {
  const rs = raices(l, ids);
  if (!rs.length) return [];
  const I = indice(l);
  const padre = I.get(rs[0]).padre;
  const T = rs.length > 1 ? cajaDe(l, rs) : padre ? cajaMundo(l, padre) : { x: 0, y: 0, w: l.ancho, h: l.alto };
  return rs.map((id) => {
    const k = cajaMundo(l, id);
    const dx = { izq: T.x - k.x, centro: T.x + T.w / 2 - k.x - k.w / 2, der: T.x + T.w - k.x - k.w }[cual] ?? 0;
    const dy = { arriba: T.y - k.y, medio: T.y + T.h / 2 - k.y - k.h / 2, abajo: T.y + T.h - k.y - k.h }[cual] ?? 0;
    return [id, dx, dy];
  });
}
/** Alinea con la caja de todos o, si es uno solo, con su marco (o el lienzo). `cual`: izq, centro, der, arriba, medio, abajo. */
export const alinear = (l, ids, cual) => pasosAlinear(l, ids, cual).reduce((m, [id, dx, dy]) => mover(m, [id], dx, dy), l);
/** Lo mismo para dejar el mismo hueco entre todos (o el que se diga) en un eje: 'h' o 'v'. */
export function pasosDistribuir(l, ids, eje, hueco) {
  const rs = raices(l, ids);
  if (rs.length < (hueco === undefined ? 3 : 2)) return [];
  const [e, t] = eje === 'h' ? ['x', 'w'] : ['y', 'h'];
  const ks = rs.map((id) => ({ id, k: cajaMundo(l, id) })).sort((a, b) => a.k[e] + a.k[t] / 2 - b.k[e] - b.k[t] / 2);
  const u = ks[ks.length - 1].k;
  const g = hueco ?? (u[e] + u[t] - ks[0].k[e] - ks.reduce((s, x) => s + x.k[t], 0)) / (ks.length - 1);
  let pos = ks[0].k[e];
  return ks.map(({ id, k }) => {
    const d = pos - k[e];
    pos += k[t] + g;
    return [id, eje === 'h' ? d : 0, eje === 'h' ? 0 : d];
  });
}
export const distribuir = (l, ids, eje, hueco) => pasosDistribuir(l, ids, eje, hueco).reduce((m, [id, dx, dy]) => mover(m, [id], dx, dy), l);
/** El hueco entre los elegidos en ese eje si es el mismo en todos (px), o null. */
export function huecoEntre(l, ids, eje) {
  const [e, t] = eje === 'h' ? ['x', 'w'] : ['y', 'h'];
  const ks = raices(l, ids).map((id) => cajaMundo(l, id)).sort((a, b) => a[e] - b[e]);
  const g = ks.slice(1).map((k, i) => k[e] - ks[i][e] - ks[i][t]);
  return g.length && g.every((x) => Math.abs(x - g[0]) < 0.6) ? g[0] : null;
}

// ── Imanes ────────────────────────────────────────────────────────────
/**
 * Lo que hay que mover `caja` para que se alinee con lo de alrededor, y las guías que lo enseñan.
 * `ids` = lo que se mueve (no cuenta); `tol` en px del lienzo; `lineas` = qué partes de la caja imantan en
 * cada eje (0 el principio, 0,5 el centro, 1 el final).
 * → { dx, dy, guias: [{ eje: 'x' | 'y', en, de, a }] }
 */
export function imanes(l, ids, caja, tol, { x: lx = [0, 0.5, 1], y: ly = [0, 0.5, 1] } = {}) {
  const I = indice(l);
  const S = new Set(ids);
  const padre = ids.length ? I.get(ids[0])?.padre ?? null : null;
  const otros = [{ x: 0, y: 0, w: l.ancho, h: l.alto }];
  if (padre) otros.push(cajaMundo(l, padre));
  for (const h of hermanos(l, padre)) if (!S.has(h.id) && !h.oculto) otros.push(cajaMundo(l, h.id));
  const eje = (partes, e, t) => {
    let mejor = null;
    for (const f of partes) {
      const p = caja[e] + caja[t] * f;
      for (const o of otros) for (const g of [0, 0.5, 1]) {
        const d = o[e] + o[t] * g - p;
        if (Math.abs(d) <= tol && (!mejor || Math.abs(d) < Math.abs(mejor) - 1e-6)) mejor = d;
      }
    }
    return mejor ?? 0;
  };
  const [dx, dy] = [eje(lx, 'x', 'w'), eje(ly, 'y', 'h')];
  const puesta = { ...caja, x: caja.x + dx, y: caja.y + dy };
  const guias = [];
  const marcar = (partes, e, t, e2, t2, nombre) => {
    for (const f of partes) {
      const p = puesta[e] + puesta[t] * f;
      const con_ = otros.filter((o) => [0, 0.5, 1].some((g) => Math.abs(o[e] + o[t] * g - p) < 0.01));
      if (!con_.length) continue;
      guias.push({ eje: nombre, en: p, de: Math.min(puesta[e2], ...con_.map((o) => o[e2])), a: Math.max(puesta[e2] + puesta[t2], ...con_.map((o) => o[e2] + o[t2])) });
    }
  };
  marcar(lx, 'x', 'w', 'y', 'h', 'x');
  marcar(ly, 'y', 'h', 'x', 'w', 'y');
  return { dx, dy, guias };
}
/** Distancias entre dos cajas (⌥): [{ eje, de, a, en, px }], por los cuatro lados si una está dentro de la otra. */
export function medidas(a, b) {
  const out = [];
  const lado = (e, t, e2, t2, eje) => {
    const [a0, a1, b0, b1] = [a[e], a[e] + a[t], b[e], b[e] + b[t]];
    const en = lim(a[e2] + a[t2] / 2, Math.min(a[e2], b[e2]), Math.max(a[e2] + a[t2], b[e2] + b[t2]));
    const add = (de, h) => Math.abs(h - de) > 0.05 && out.push({ eje, de: Math.min(de, h), a: Math.max(de, h), en, px: Math.abs(h - de) });
    if (b1 <= a0) add(b1, a0);
    else if (b0 >= a1) add(a1, b0);
    else {
      add(b0, a0);
      add(a1, b1);
    }
  };
  lado('x', 'w', 'y', 'h', 'x');
  lado('y', 'h', 'x', 'w', 'y');
  return out;
}

// ── Figuras ───────────────────────────────────────────────────────────
const figuras = new WeakMap();
/** Los trazos de un nodo en su caja (shared/trazos.mjs). Los textos y los grupos, su caja. */
export function figura(n) {
  let r = figuras.get(n);
  if (r) return r;
  const { ancho: w, alto: h } = n;
  if (n.tipo === 'elipse') r = trazoElipse(w, h, n.arco);
  else if (n.tipo === 'poligono') r = redondeado(puntosPoligono(w, h, n.lados ?? 3), radioUnico(n));
  else if (n.tipo === 'estrella') r = redondeado(puntosEstrella(w, h, n.puntas ?? 5, n.interior ?? 0.382), radioUnico(n));
  else if (n.tipo === 'linea') r = [{ cerrado: false, s: [recta(0, 0, w, 0)] }];
  else if (n.tipo === 'trazado') r = trazosPluma(n.trazos || [], w, h);
  else r = trazoRect(w, h, n.tipo === 'grupo' || n.tipo === 'texto' ? 0 : n.radio ?? 0);
  figuras.set(n, r);
  return r;
}
export const radioUnico = (n) => (Array.isArray(n.radio) ? n.radio[0] || 0 : n.radio || 0);
export const conRadio = (n) => ['rect', 'imagen', 'marco', 'poligono', 'estrella'].includes(n.tipo);
export const abierta = (n) => n.tipo === 'linea' || (n.tipo === 'trazado' && (n.trazos || []).some((t) => !t.cerrado));
/** Dónde va el borde: lo abierto solo puede ir en el centro. */
export const ladoBorde = (n) => (abierta(n) ? 'centro' : n.tipo === 'texto' && n.lado === 'dentro' ? 'centro' : n.lado ?? 'dentro');
const seVe = (ps) => (ps || []).some((p) => !p.oculta && (p.op ?? 1) > 0);
export const conRelleno = (n) => seVe(n.rellenos);
export const conBorde = (n) => seVe(n.bordes) && (n.grosor ?? 1) > 0;

/** Pasa una figura a trazado editable con la pluma, igual en la pantalla. */
export function aTrazado(n) {
  if (n.tipo === 'trazado' || esCaja(n) || n.tipo === 'texto') return n;
  const { ancho: w, alto: h } = n;
  const [W, H] = [w || 1, h || 1];
  const trazos = figura(n).map((t) => {
    const puntos = t.s.map((s) => ({ x: s[0] / W, y: s[1] / H, ax: 0, ay: 0, bx: 0, by: 0 }));
    if (!t.cerrado) puntos.push({ x: t.s.at(-1)[6] / W, y: t.s.at(-1)[7] / H, ax: 0, ay: 0, bx: 0, by: 0 });
    t.s.forEach((s, i) => {
      const [a, b] = [puntos[i], puntos[(i + 1) % puntos.length]];
      if (esRecto(s)) return;
      Object.assign(a, { bx: (s[2] - s[0]) / W, by: (s[3] - s[1]) / H });
      Object.assign(b, { ax: (s[4] - s[6]) / W, ay: (s[5] - s[7]) / H });
    });
    return { cerrado: t.cerrado, puntos };
  });
  const { radio: _r, arco: _a, lados: _l, puntas: _p, interior: _i, ...resto } = n;
  const { radio: _cr, ...claves } = n.claves ?? {}; // (las esquinas pasan a ser puntos: no hay radio que animar)
  return poner({ ...resto, tipo: 'trazado', trazos, nombre: n.nombre ?? nombreNodo(n) }, { claves: Object.keys(claves).length ? claves : undefined });
}
const esRecto = (s) => {
  const [dx, dy] = [s[6] - s[0], s[7] - s[1]];
  return Math.abs((s[2] - s[0]) * dy - (s[3] - s[1]) * dx) + Math.abs((s[4] - s[0]) * dy - (s[5] - s[1]) * dx) < 1e-6 * (1 + dx * dx + dy * dy);
};
/**
 * Un trazado con sus puntos cambiados (en px de su caja de ahora): la caja se ajusta a la curva nueva sin que
 * nada se mueva en la pantalla.
 */
export function conPuntos(n, trazos) {
  const px = trazos.filter((t) => t.puntos.length);
  const k = cajaTrazos(trazosPluma(px, 1, 1)) ?? cajaDePuntos(px.flatMap((t) => t.puntos.map((p) => [p.x, p.y]))) ?? { x: 0, y: 0, w: 0, h: 0 };
  const [w, h] = [k.w || 1, k.h || 1];
  const [cx, cy] = punto(matrizNodo(n), k.x + k.w / 2, k.y + k.h / 2);
  return {
    ...n,
    ancho: k.w,
    alto: k.h,
    x: cx - k.w / 2,
    y: cy - k.h / 2,
    trazos: px.map((t) => ({ cerrado: t.cerrado, puntos: t.puntos.map((p) => ({ x: (p.x - k.x) / w, y: (p.y - k.y) / h, ax: p.ax / w, ay: p.ay / h, bx: p.bx / w, by: p.by / h })) })),
  };
}
/** Los puntos de un trazado en px de su caja. */
export const puntosPx = (n) => (n.trazos || []).map((t) => ({ cerrado: t.cerrado, puntos: t.puntos.map((p) => ({ x: p.x * n.ancho, y: p.y * n.alto, ax: p.ax * n.ancho, ay: p.ay * n.alto, bx: p.bx * n.ancho, by: p.by * n.alto })) }));
/** Mete un punto en el tramo `i` sin cambiar el dibujo. `puntos` en px. */
export function meterPunto(t, i, u) {
  const { puntos } = t;
  const j = (i + 1) % puntos.length;
  const s = trazosPluma([{ cerrado: t.cerrado, puntos }], 1, 1)[0].s[i];
  const [a, b] = partirTramo(s, u);
  const out = puntos.map((p) => ({ ...p }));
  if (esRecto(s)) out.splice(i + 1, 0, { x: a[6], y: a[7], ax: 0, ay: 0, bx: 0, by: 0 });
  else {
    Object.assign(out[i], { bx: a[2] - a[0], by: a[3] - a[1] });
    Object.assign(out[j], { ax: b[4] - b[6], ay: b[5] - b[7] });
    out.splice(i + 1, 0, { x: a[6], y: a[7], ax: a[4] - a[6], ay: a[5] - a[7], bx: b[2] - b[0], by: b[3] - b[1] });
  }
  return { ...t, puntos: out };
}
/** De esquina a curva suave y al revés (doble clic en un punto). */
export function alternarPunto(t, i) {
  const { puntos, cerrado } = t;
  const p = puntos[i];
  const n = puntos.length;
  const conTiradores = p.ax || p.ay || p.bx || p.by;
  let q = { ...p, ax: 0, ay: 0, bx: 0, by: 0 };
  if (!conTiradores) {
    const a = puntos[i - 1] ?? (cerrado ? puntos[n - 1] : p);
    const b = puntos[i + 1] ?? (cerrado ? puntos[0] : p);
    const [dx, dy] = [(b.x - a.x) / 4, (b.y - a.y) / 4];
    q = { ...q, ax: -dx, ay: -dy, bx: dx, by: dy };
  }
  return { ...t, puntos: puntos.map((x, j) => (j === i ? q : x)) };
}
/**
 * El tramo de un trazado más cerca de un punto (px de su caja): { t (qué trazo), i, u, d }.
 * @returns {{ t: number, i: number, u: number, d: number } | null}
 */
export function tramoCerca(n, x, y) {
  let mejor = null;
  figura(n).forEach((t, k) => t.s.forEach((s, i) => {
    const r = cercaDeTramo(s, x, y);
    if (!mejor || r.d < mejor.d) mejor = { t: k, i, u: r.t, d: r.d };
  }));
  return mejor;
}

// ── Qué hay debajo del ratón ──────────────────────────────────────────
/** ¿Se toca el nodo en (x, y) de su caja? `tol` = margen para las líneas finas. */
function tocado(n, x, y, tol) {
  const dentro = x >= 0 && y >= 0 && x <= n.ancho && y <= n.alto;
  if (n.tipo === 'texto') return x >= -tol && y >= -tol && x <= n.ancho + tol && y <= n.alto + tol;
  if (n.tipo === 'grupo') return false;
  const f = figura(n);
  const cerrada = !abierta(n);
  if (n.tipo === 'imagen' && !conRelleno(n)) return dentro;
  if (conRelleno(n) && (cerrada || n.tipo === 'trazado') && dentroDe(f, x, y)) return true;
  if (conBorde(n) || n.tipo === 'linea' || n.tipo === 'trazado') {
    const g = n.grosor ?? 1;
    const lado = ladoBorde(n);
    const d = distancia(f, x, y);
    return d <= (lado === 'centro' ? g / 2 : g) + tol && (d <= tol || lado === 'centro' || dentroDe(f, x, y) === (lado === 'dentro'));
  }
  // Sin relleno ni borde no se ve, pero si no se pudiera tocar no habría forma de elegirlo.
  return !conRelleno(n) && n.tipo !== 'marco' && distancia(f, x, y) <= tol;
}
/** Los nodos que hay en un punto del lienzo, de fuera adentro (el de más arriba), o []. */
export function rutaEn(l, x, y, tol = 0, fuera = new Set()) {
  const andar = (nodos, P, X, Y) => {
    for (let i = nodos.length - 1; i >= 0; i--) {
      const n = nodos[i];
      if (n.oculto || n.bloqueado || fuera.has(n.id)) continue;
      const M = por(P, matrizNodo(n));
      const [a, b] = punto(inversa(M), X, Y);
      if (n.hijos) {
        const recortado = n.tipo === 'marco' && n.recorta && !dentroDe(figura(n), a, b);
        const r = recortado ? null : andar(n.hijos, M, X, Y);
        if (r) return [n.id, ...r];
      }
      if (tocado(n, a, b, tol)) return [n.id];
    }
    return null;
  };
  return andar(l.nodos, ID2, x, y) ?? [];
}
/**
 * Qué se elige con un clic: del camino que hay debajo, lo que está al nivel en el que se está trabajando (los
 * hermanos de lo elegido); si no, lo de fuera del todo. `hondo` (⌘) elige lo de más adentro.
 */
export function elegible(l, ruta, seleccion, hondo = false) {
  if (!ruta.length) return null;
  if (hondo) return ruta[ruta.length - 1];
  const I = indice(l);
  let nivel = 0;
  for (const id of seleccion) {
    const r = I.get(id)?.ruta;
    if (!r) continue;
    let k = 0;
    while (k < r.length - 1 && r[k] === ruta[k]) k++;
    nivel = Math.max(nivel, k);
  }
  return ruta[Math.min(nivel, ruta.length - 1)];
}
/** ¿Se cortan dos polígonos convexos? (ejes separadores) */
function seCortan(A, B) {
  for (const P of [A, B])
    for (let i = 0; i < P.length; i++) {
      const [a, b] = [P[i], P[(i + 1) % P.length]];
      const [nx, ny] = [a[1] - b[1], b[0] - a[0]];
      if (Math.abs(nx) + Math.abs(ny) < 1e-9) continue;
      const pr = (Q) => Q.map((q) => q[0] * nx + q[1] * ny);
      const [pa, pb] = [pr(A), pr(B)];
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  return true;
}
/** Lo que coge un marco de selección: los hijos de `dentro` (null = el lienzo) que toca; con `hondo`, las hojas. */
export function enRectangulo(l, r, dentro = null, hondo = false) {
  const Q = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const I = indice(l);
  const out = [];
  const andar = (nodos) => {
    for (const n of nodos) {
      if (n.oculto || n.bloqueado) continue;
      const x = I.get(n.id);
      if (!seCortan(Q, esquinasNodo(x.M, n))) continue;
      if (hondo && n.hijos?.length) andar(n.hijos);
      else if (n.tipo === 'marco' && !hondo && conRelleno(n) && esquinasNodo(x.M, n).every((p) => p[0] < r.x || p[0] > r.x + r.w || p[1] < r.y || p[1] > r.y + r.h)) {
        // Empezar a seleccionar dentro de un marco de fondo no coge el marco: coge lo de dentro.
        andar(n.hijos);
      } else out.push(n.id);
    }
  };
  andar(hermanos(l, dentro));
  return out;
}
/** El marco más hondo que hay en un punto (para meter en él lo que se dibuja o se suelta), o null. */
export function marcoEn(l, x, y, fuera = []) {
  const S = new Set(fuera);
  let r = null;
  const andar = (nodos, P) => {
    for (let i = nodos.length - 1; i >= 0; i--) {
      const n = nodos[i];
      if (n.oculto || n.bloqueado || S.has(n.id) || !n.hijos) continue;
      const M = por(P, matrizNodo(n));
      const [a, b] = punto(inversa(M), x, y);
      if (n.tipo === 'marco') {
        if (!dentroDe(figura(n), a, b)) continue;
        r = n.id;
      } else if (!andar(n.hijos, M)) continue;
      if (n.tipo === 'marco') andar(n.hijos, M);
      return true;
    }
    return false;
  };
  andar(l.nodos, ID2);
  return r;
}

// ── Lo que se ve, para la caja del clip ───────────────────────────────
const cajas = new WeakMap();
/** Recuadro de lo que se ve en el diseño (px del lienzo), sin sombras ni animación; null si no hay nada. */
export function cajaVisible(l) {
  if (cajas.has(l)) return cajas.get(l);
  const ps = [];
  const andar = (nodos, P, corte) => {
    for (const n of nodos) {
      if (n.oculto || !(n.opacidad ?? 1)) continue;
      const M = por(P, matrizNodo(n));
      const propio = n.tipo === 'texto' ? (n.texto || '').trim() : n.tipo !== 'grupo' && (conRelleno(n) || conBorde(n));
      if (propio) {
        const g = conBorde(n) ? { dentro: 0, centro: (n.grosor ?? 1) / 2, fuera: n.grosor ?? 1 }[ladoBorde(n)] : 0;
        const c = n.tipo === 'texto' || n.tipo === 'imagen' || n.tipo === 'marco' || n.tipo === 'rect' ? { x: 0, y: 0, w: n.ancho, h: n.alto } : cajaTrazos(figura(n)) ?? { x: 0, y: 0, w: n.ancho, h: n.alto };
        const k = cajaDePuntos([punto(M, c.x - g, c.y - g), punto(M, c.x + c.w + g, c.y - g), punto(M, c.x + c.w + g, c.y + c.h + g), punto(M, c.x - g, c.y + c.h + g)]);
        const q = corte ? cruce(k, corte) : k;
        if (q) ps.push([q.x, q.y], [q.x + q.w, q.y + q.h]);
      }
      if (n.hijos) andar(n.hijos, M, n.tipo === 'marco' && n.recorta ? cruce(cajaDePuntos(esquinasNodo(M, n)), corte ?? undefined) : corte);
    }
  };
  andar(l.nodos, ID2, null);
  const r = cajaDePuntos(ps);
  cajas.set(l, r);
  return r;
}
function cruce(a, b) {
  if (!b || !a) return a;
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [w, h] = [Math.min(a.x + a.w, b.x + b.w) - x, Math.min(a.y + a.h, b.y + b.h) - y];
  return w > 0 && h > 0 ? { x, y, w, h } : { x, y, w: 0, h: 0 };
}
/** Lo que pinta un nodo con todo lo suyo, en su propia caja (para el tamaño de sus filtros). */
export function cajaPintada(n) {
  const { x: _x, y: _y, giro: _g, espejoX: _a, espejoY: _b, pose: _p, ...q } = n;
  const k = cajaVisible({ nodos: [{ ...q, x: 0, y: 0, opacidad: 1, oculto: false }] });
  const [x, y] = [Math.min(0, k?.x ?? 0), Math.min(0, k?.y ?? 0)];
  return { x, y, w: Math.max(n.ancho, k ? k.x + k.w : 0) - x, h: Math.max(n.alto, k ? k.y + k.h : 0) - y };
}
/** El mismo diseño en un lienzo de otro tamaño (al cambiar el formato del proyecto), centrado: como se ve en el visor. */
export function enLienzo(l, ancho, alto) {
  if (l.ancho === ancho && l.alto === alto) return l;
  const [dx, dy] = [(ancho - l.ancho) / 2, (alto - l.alto) / 2];
  return { ...l, ancho, alto, nodos: l.nodos.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })) };
}

// ── Pintar ────────────────────────────────────────────────────────────
/** Puntos de un degradado en px de la caja (los de fábrica: de arriba abajo; radial y angular, desde el centro). */
export function lineaDegradado(p, w, h) {
  const d = p.tipo === 'lineal' ? [0.5, 0, 0.5, 1] : [0.5, 0.5, 1, 0.5];
  return [(p.x1 ?? d[0]) * w, (p.y1 ?? d[1]) * h, (p.x2 ?? d[2]) * w, (p.y2 ?? d[3]) * h];
}
const rgba = (hex, op = 1) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${red(op, 4)})`;
export { rgba };
/** Las paradas en orden, con sentido. */
export const paradasDe = (p) => [...(p.paradas?.length ? p.paradas : [{ p: 0, color: '#FFFFFF' }, { p: 1, color: '#000000' }])].sort((a, b) => a.p - b.p);
/**
 * Un degradado como fondo de CSS en una caja w×h (para los textos y para el angular): las paradas, en px de la
 * línea de CSS, que pasa por el centro y mide lo que manda su ángulo.
 */
export function fondoCss(p, w, h) {
  if (p.tipo === 'solido') return `linear-gradient(${rgba(p.color)},${rgba(p.color)})`;
  const [x1, y1, x2, y2] = lineaDegradado(p, w, h);
  const [dx, dy] = [x2 - x1, y2 - y1];
  const L = Math.hypot(dx, dy) || 1;
  const ps = paradasDe(p);
  if (p.tipo === 'lineal') {
    const [ux, uy] = [dx / L, dy / L];
    const ang = (Math.atan2(ux, -uy) * 180) / Math.PI;
    const largoCss = Math.abs(w * ux) + Math.abs(h * uy);
    const de = (x1 - w / 2) * ux + (y1 - h / 2) * uy + largoCss / 2;
    return `linear-gradient(${red(ang, 4)}deg,${ps.map((s) => `${rgba(s.color, s.op)} ${red(de + s.p * L)}px`).join(',')})`;
  }
  if (p.tipo === 'radial') return `radial-gradient(circle ${red(L)}px at ${red(x1)}px ${red(y1)}px,${ps.map((s) => `${rgba(s.color, s.op)} ${red(s.p * 100)}%`).join(',')})`;
  return `conic-gradient(from ${red((Math.atan2(dy, dx) * 180) / Math.PI + 90, 4)}deg at ${red(x1)}px ${red(y1)}px,${ps.map((s) => `${rgba(s.color, s.op)} ${red(s.p * 100)}%`).join(',')})`;
}
/** Dónde cae la imagen de un relleno en una caja w×h: { x, y, w, h }. */
export function cajaImagen(p, w, h) {
  const r = p.razon > 0 ? p.razon : w / (h || 1);
  if (p.ajuste === 'estirar') return { x: 0, y: 0, w, h };
  const ancha = r > w / (h || 1);
  if (p.ajuste === 'encajar') {
    const [a, b] = ancha ? [w, w / r] : [h * r, h];
    return { x: (w - a) / 2, y: (h - b) / 2, w: a, h: b };
  }
  const z = Math.max(1, p.zoom ?? 1);
  const [a, b] = ancha ? [h * r * z, h * z] : [w * z, (w / r) * z];
  return { x: (w - a) * (p.fx ?? 0.5), y: (h - b) * (p.fy ?? 0.5), w: a, h: b };
}
/** Lo que se sale de la caja por los efectos (px por cada lado): el tamaño del filtro. */
export function margenEfectos(n) {
  let m = 0;
  for (const e of n.efectos || []) if (!e.oculto) m = Math.max(m, e.tipo === 'desenfoque' ? e.radio * 1.6 : e.tipo === 'sombra' ? Math.max(Math.abs(e.x || 0), Math.abs(e.y || 0)) + e.radio * 1.6 + Math.max(0, e.crece || 0) : 0);
  return m;
}
/** Estilo CSS de la letra de un texto (sin rellenos). */
export function letraCss(n) {
  return {
    fontFamily: `"${n.fuente || FUENTE_DEF}", "Helvetica Neue", Helvetica, sans-serif`,
    fontSize: n.tam ?? 64,
    fontWeight: n.peso ?? 400,
    fontStyle: n.cursiva ? 'italic' : 'normal',
    lineHeight: n.interlineado ?? 1.2,
    letterSpacing: n.espaciado ? `${n.espaciado}em` : 'normal',
    textAlign: { centro: 'center', der: 'right', justo: 'justify' }[n.alinear] ?? 'left',
    textTransform: { mayusculas: 'uppercase', minusculas: 'lowercase' }[n.letras] ?? 'none',
    textDecoration: n.subrayado ? 'underline' : 'none',
    whiteSpace: (n.modo ?? 'ancho') === 'ancho' ? 'pre' : 'pre-wrap',
    overflowWrap: 'break-word',
    fontKerning: 'normal',
    textRendering: 'geometricPrecision',
  };
}

// ── Animación ─────────────────────────────────────────────────────────
export const TIPOS_ANIMA = [...TIPOS_ENTRADA, 'dibuja'];
export const puedeDibujarse = (n) => !esCaja(n) && n.tipo !== 'texto' && n.tipo !== 'imagen' && conBorde(n);
/** Una entrada o salida completa y dentro de sus límites, o null. */
export function cfgPaso(e) {
  if (!e) return null;
  const retraso = Number.isFinite(e.retraso) ? lim(e.retraso, 0, 600) : 0;
  if (e.tipo === 'dibuja') return { tipo: 'dibuja', dur: Number.isFinite(e.dur) ? lim(e.dur, 0.05, 20) : 0.8, fuerza: 1, curva: CURVAS.includes(e.curva) ? e.curva : 'suave', retraso };
  const c = cfgEntrada({ movimiento: { entra: e } }, 'entra');
  return c && { ...c, retraso };
}
/** Lo que un marco escalonado les pasa a sus hijos: { entra, sale, espera, esperaSale } del hijo `i` de `n`. */
export function herencia(padre, hereda, i, total) {
  const e = padre.escalona;
  if (!e) return hereda ?? null;
  const k = e.inverso ? total - 1 - i : i;
  const paso = lim(Number(e.paso) || 0, 0, 10);
  return { entra: e.entra, sale: e.sale, espera: (hereda?.espera ?? 0) + (e.entra?.retraso ?? 0) + (padre.anima?.entra?.retraso ?? 0) + k * paso, esperaSale: (hereda?.esperaSale ?? 0) + (e.sale?.retraso ?? 0) + (padre.anima?.sale?.retraso ?? 0) + (total - 1 - k) * paso };
}
/** La entrada y la salida de un nodo con lo que hereda: { entra, sale } (retraso ya sumado), o null. */
export function pasosDe(n, hereda) {
  const uno = (lado, espera) => {
    const propio = n.anima?.[lado];
    const c = cfgPaso(propio ?? hereda?.[lado]);
    if (!c || (c.tipo === 'dibuja' && !puedeDibujarse(n))) return c && propio === undefined ? { ...c, tipo: 'fundido', curva: 'subtitulos', retraso: espera } : null;
    return { ...c, retraso: (propio ? c.retraso : 0) + espera };
  };
  const entra = uno('entra', hereda?.espera ?? 0);
  const sale = uno('sale', hereda?.esperaSale ?? 0);
  return entra || sale ? { entra, sale } : null;
}
export const PARADO = Object.freeze({ s: 1, dx: 0, dy: 0, op: 1, blur: 0, u0: 0, u1: 1 });
/** Cómo está un nodo en el segundo `t` de un diseño que dura `dur` (dx, dy y blur en px del lienzo). */
export function estadoNodo(pasos, t, dur, W, H) {
  if (!pasos || t === null) return PARADO;
  let r = PARADO;
  const sumar = (p, corte) => (r = { s: r.s * p.s, dx: r.dx + p.dx * W, dy: r.dy + p.dy * H, op: r.op * p.op, blur: Math.hypot(r.blur, p.blur), u0: corte ? Math.max(r.u0, corte[0]) : r.u0, u1: corte ? Math.min(r.u1, corte[1]) : r.u1 });
  const lado = (e, a, sale) => {
    if (a >= 1) return;
    if (e.tipo !== 'dibuja') return sumar(pasoEntrada(e, Math.max(0, a), sale));
    const u = a <= 0 ? 0 : 1 - pasoEntrada({ tipo: 'sube', fuerza: 1, curva: e.curva }, a).dy / 0.08;
    sumar(u <= 0 ? { ...QUIETO, op: 0 } : QUIETO, sale ? [1 - u, 1] : [0, u]);
  };
  // (1e-6: los redondeos de los segundos de cada fotograma)
  if (pasos.entra) lado(pasos.entra, (t - pasos.entra.retraso + 1e-6) / pasos.entra.dur, false);
  if (pasos.sale) lado(pasos.sale, (dur - pasos.sale.retraso - t + 1e-6) / pasos.sale.dur, true);
  return r;
}
/** Segundos [a, b] entre los que un nodo y todo lo suyo están quietos en su sitio (null = nada se mueve). */
export function tramoQuieto(n, hereda, dur) {
  let [a, b, hay] = [0, dur, false];
  const andar = (m, h) => {
    const p = pasosDe(m, h);
    // Con keyframes nunca está «en su sitio»: hay que mirar cada instante (ratosDe, en shared/pose-lamina.mjs).
    if (m.claves) [a, hay] = [Infinity, true];
    if (p) {
      hay = true;
      if (p.entra) a = Math.max(a, p.entra.retraso + p.entra.dur);
      if (p.sale) b = Math.min(b, dur - p.sale.retraso - p.sale.dur);
    }
    (m.hijos || []).forEach((c, i) => andar(c, herencia(m, h, i, m.hijos.length)));
  };
  andar(n, hereda);
  return hay ? [a, b] : null;
}
/** ¿Se mueve algo en el diseño? */
export const tieneAnima = (l) => l.nodos.some((n) => !!tramoQuieto(n, null, 1e9));

// ── Limpiar lo que llega de fuera ─────────────────────────────────────
const MAX_NODOS = 3000;
const MAX_HONDO = 24;
const MAX_PUNTOS = 4000;
const MAX_CLAVES = 40000;
const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[\w-]{1,60}$/;
const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? lim(v, a, b) : d);
const uno = (v, lista, d) => (lista.includes(v) ? v : d);
const cadena = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const color = (v) => {
  if (typeof v !== 'string') return '#000000';
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`.toUpperCase();
  return HEX.test(v) ? v : '#000000';
};
/** Solo una ruta de este Mac a un archivo de letra: nunca una dirección de fuera. */
const archivoLetra = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && v.length < 1000 && /\.(ttf|otf|woff2?|ttc)$/i.test(v) ? v : undefined);
const limpio = (o) => {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
};
function pinturaSana(p) {
  if (!p || typeof p !== 'object') return null;
  const tipo = uno(p.tipo, ['solido', 'lineal', 'radial', 'angular', 'imagen'], null);
  if (!tipo) return null;
  const r = { tipo, op: num(p.op, 0, 1, 1), oculta: p.oculta === true || undefined };
  if (tipo === 'solido') r.color = color(p.color);
  else if (tipo === 'imagen') {
    if (typeof p.medio !== 'string' || !ID.test(p.medio)) return null;
    Object.assign(r, { medio: p.medio, razon: num(p.razon, 0.001, 1000, undefined), ajuste: uno(p.ajuste, ['llenar', 'encajar', 'estirar'], 'llenar'), zoom: num(p.zoom, 1, 20, undefined), fx: num(p.fx, 0, 1, undefined), fy: num(p.fy, 0, 1, undefined) });
  } else {
    const ps = (Array.isArray(p.paradas) ? p.paradas : []).filter((x) => x && typeof x === 'object').slice(0, 32).map((x) => limpio({ p: num(x.p, 0, 1, 0), color: color(x.color), op: num(x.op, 0, 1, undefined) }));
    Object.assign(r, { paradas: ps.length ? ps : [{ p: 0, color: '#FFFFFF' }, { p: 1, color: '#000000' }] });
    for (const k of ['x1', 'y1', 'x2', 'y2']) r[k] = num(p[k], -20, 20, undefined);
  }
  return limpio(r);
}
const pinturas = (v) => (Array.isArray(v) ? v.slice(0, 32).map(pinturaSana).filter(Boolean) : undefined);
function pasoSano(e) {
  if (!e || typeof e !== 'object' || !TIPOS_ANIMA.includes(e.tipo)) return undefined;
  return limpio({ tipo: e.tipo, dur: num(e.dur, 0.05, 20, undefined), fuerza: num(e.fuerza, 0, 2, undefined), curva: uno(e.curva, CURVAS, undefined), retraso: num(e.retraso, 0, 600, undefined) });
}
const pasosSanos = (o) => {
  if (!o || typeof o !== 'object') return undefined;
  const r = limpio({ entra: pasoSano(o.entra), sale: pasoSano(o.sale) });
  return Object.keys(r).length ? r : undefined;
};
/** Punto de anclaje en partes de la caja; el centro es el de fábrica y no se guarda. */
const anclaSana = (a) => {
  if (!Array.isArray(a) || a.length !== 2 || !a.every((x) => typeof x === 'number' && Number.isFinite(x))) return undefined;
  const r = a.map((x) => lim(x, -100, 100));
  return r[0] === 0.5 && r[1] === 0.5 ? undefined : r;
};
const SIN_PUNTO = { x: 0, y: 0, ax: 0, ay: 0, bx: 0, by: 0 };
const sanas = new WeakSet();
/** Marca un documento hecho aquí dentro como ya limpio (el del editor, que se cambia nodo a nodo). */
export const marcarSana = (l) => (sanas.add(l), l);
/**
 * El documento con solo lo que se conoce y dentro de sus límites: un proyecto roto o hecho con mala idea no
 * puede tirar la app, meter HTML ni pedir nada fuera. Lo que no se entiende se quita; nunca lanza.
 */
export function normalizarLamina(l) {
  if (l && typeof l === 'object' && sanas.has(l)) return l;
  let quedan = MAX_NODOS;
  let puntos = MAX_PUNTOS;
  const cupo = { n: MAX_CLAVES };
  const ids = new Set();
  const C = 1e5;
  const nodo = (n, hondo) => {
    if (!n || typeof n !== 'object' || !TIPOS_NODO.includes(n.tipo) || hondo > MAX_HONDO || quedan-- <= 0) return null;
    let id = typeof n.id === 'string' && ID.test(n.id) && !ids.has(n.id) ? n.id : idNodo();
    ids.add(id);
    const r = { id, tipo: n.tipo, x: num(n.x, -C, C, 0), y: num(n.y, -C, C, 0), ancho: num(n.ancho, 0, C, 100), alto: n.tipo === 'linea' ? 0 : num(n.alto, 0, C, 100) };
    Object.assign(r, {
      nombre: cadena(n.nombre, 200) || undefined,
      giro: num(n.giro, -36000, 36000, undefined) || undefined,
      espejoX: n.espejoX === true || undefined,
      espejoY: n.espejoY === true || undefined,
      opacidad: num(n.opacidad, 0, 1, undefined),
      fusion: uno(n.fusion, FUSIONES_NODO.map((x) => x[0]).slice(1), undefined),
      oculto: n.oculto === true || undefined,
      bloqueado: n.bloqueado === true || undefined,
      rellenos: pinturas(n.rellenos),
      bordes: pinturas(n.bordes),
      grosor: num(n.grosor, 0, 2000, undefined),
      lado: uno(n.lado, ['dentro', 'centro', 'fuera'], undefined),
      guion: num(n.guion, 0, 5000, undefined) || undefined,
      hueco: num(n.hueco, 0, 5000, undefined),
      remate: uno(n.remate, ['plano', 'redondo', 'cuadrado'], undefined),
      union: uno(n.union, ['pico', 'redonda', 'bisel'], undefined),
      radio: Array.isArray(n.radio) && n.radio.length === 4 ? n.radio.map((x) => num(x, 0, C, 0)) : num(n.radio, 0, C, undefined) || undefined,
      fijaX: uno(n.fijaX, ['fin', 'ambos', 'centro', 'escala'], undefined),
      fijaY: uno(n.fijaY, ['fin', 'ambos', 'centro', 'escala'], undefined),
      llenaX: n.llenaX === true || undefined,
      llenaY: n.llenaY === true || undefined,
      suelto: n.suelto === true || undefined,
      fijaRazon: n.fijaRazon === true || undefined,
      anima: pasosSanos(n.anima),
      claves: clavesSanas(n.claves, n.tipo, cupo, color),
      ancla: anclaSana(n.ancla),
      efectos: Array.isArray(n.efectos)
        ? n.efectos.slice(0, 16).filter((e) => e && ['sombra', 'interior', 'desenfoque'].includes(e.tipo)).map((e) => limpio({ tipo: e.tipo, oculto: e.oculto === true || undefined, radio: num(e.radio, 0, 500, 0), ...(e.tipo === 'desenfoque' ? {} : { color: color(e.color), op: num(e.op, 0, 1, 1), x: num(e.x, -2000, 2000, 0), y: num(e.y, -2000, 2000, 0), crece: num(e.crece, -200, 200, undefined) || undefined }) }))
        : undefined,
    });
    if (esCaja(n)) {
      r.hijos = (Array.isArray(n.hijos) ? n.hijos : []).map((c) => nodo(c, hondo + 1)).filter(Boolean);
      if (n.escalona && typeof n.escalona === 'object') r.escalona = limpio({ paso: num(n.escalona.paso, 0, 10, 0.1), inverso: n.escalona.inverso === true || undefined, entra: pasoSano(n.escalona.entra), sale: pasoSano(n.escalona.sale) });
    }
    if (n.tipo === 'marco') {
      r.recorta = n.recorta === true || undefined;
      const a = n.auto;
      if (a && typeof a === 'object')
        r.auto = {
          dir: uno(a.dir, ['h', 'v'], 'h'),
          hueco: num(a.hueco, -5000, 5000, 0),
          relleno: [0, 1, 2, 3].map((i) => num(a.relleno?.[i], 0, 5000, 0)),
          eje: uno(a.eje, ['ini', 'centro', 'fin', 'entre'], 'ini'),
          cruz: uno(a.cruz, ['ini', 'centro', 'fin'], 'ini'),
          ancho: uno(a.ancho, ['fijo', 'contenido'], 'contenido'),
          alto: uno(a.alto, ['fijo', 'contenido'], 'contenido'),
        };
    }
    if (n.tipo === 'elipse' && n.arco && typeof n.arco === 'object') r.arco = { ini: num(n.arco.ini, -720, 720, 0), barre: num(n.arco.barre, -360, 360, 360), hueco: num(n.arco.hueco, 0, 0.999, 0) };
    if (n.tipo === 'poligono') r.lados = Math.round(num(n.lados, 3, 60, 3));
    if (n.tipo === 'estrella') Object.assign(r, { puntas: Math.round(num(n.puntas, 3, 60, 5)), interior: num(n.interior, 0.01, 1, 0.382) });
    if (n.tipo === 'linea' || n.tipo === 'trazado') Object.assign(r, { puntaIni: uno(n.puntaIni, PUNTAS.slice(1), undefined), puntaFin: uno(n.puntaFin, PUNTAS.slice(1), undefined) });
    if (n.tipo === 'trazado') {
      r.trazos = (Array.isArray(n.trazos) ? n.trazos : [])
        .slice(0, 200)
        .map((t) => ({ cerrado: t?.cerrado === true, puntos: (Array.isArray(t?.puntos) ? t.puntos : []).filter((p) => p && typeof p === 'object' && puntos-- > 0).map((p) => Object.fromEntries(Object.keys(SIN_PUNTO).map((k) => [k, num(p[k], -1e4, 1e4, 0)]))) }))
        .filter((t) => t.puntos.length > 1);
    }
    if (n.tipo === 'texto')
      Object.assign(r, {
        texto: cadena(n.texto, 5000) ?? '',
        modo: uno(n.modo, ['ancho', 'alto', 'fijo'], 'ancho'),
        fuente: (cadena(n.fuente, 120) || FUENTE_DEF).replace(/["'\\;:{}()<>]/g, '') || FUENTE_DEF,
        archivoFuente: archivoLetra(n.archivoFuente),
        peso: num(n.peso, 1, 1000, undefined),
        cursiva: n.cursiva === true || undefined,
        tam: num(n.tam, 1, 2000, 64),
        interlineado: num(n.interlineado, 0.1, 10, undefined),
        espaciado: num(n.espaciado, -1, 5, undefined),
        alinear: uno(n.alinear, ['izq', 'centro', 'der', 'justo'], undefined),
        alinearV: uno(n.alinearV, ['arriba', 'medio', 'abajo'], undefined),
        letras: uno(n.letras, ['mayusculas', 'minusculas'], undefined),
        subrayado: n.subrayado === true || undefined,
      });
    return limpio(r);
  };
  const bruto = l && typeof l === 'object' ? l : {};
  const r = { v: 1, ancho: num(bruto.ancho, 16, 8192, 1080), alto: num(bruto.alto, 16, 8192, 1920), nodos: (Array.isArray(bruto.nodos) ? bruto.nodos : []).map((n) => nodo(n, 0)).filter(Boolean) };
  return marcarSana(r);
}
const limpias = new WeakMap();
let vacia = null;
/** El documento de un gráfico listo para pintar (el mismo objeto cada vez para el mismo documento). */
export function laminaDe(g) {
  const l = g?.lamina;
  if (!l || typeof l !== 'object') return (vacia ??= normalizarLamina(null));
  if (sanas.has(l)) return l;
  let r = limpias.get(l);
  if (!r) limpias.set(l, (r = normalizarLamina(l)));
  return r;
}

// ── El clip ───────────────────────────────────────────────────────────
/**
 * Un clip transformado (⌘T) guarda el recuadro de su contenido. Si el diseño cambia de tamaño al editarlo, el
 * recuadro nuevo con el sitio corregido para que lo que no se ha tocado siga donde estaba. Con recorte,
 * perspectiva o keyframes se deja el de antes: moverlo cambiaría lo que se ve.
 */
/** @param {{ x: number, y: number, w: number, h: number } | null} [antes] */
export function recolocarCaja(c, caja, W, H, antes = null) {
  // Sin recuadro guardado crece y gira alrededor del centro de lo que hay: se guarda el de antes.
  if (!c.cajaTexto && antes && ((c.escala ?? 1) !== 1 || Object.keys(c.claves || {}).length)) c = { ...c, cajaTexto: antes };
  const k = c.cajaTexto;
  if (!k || !caja) return c;
  if (Object.keys(c.claves || {}).length || c.recorte || c.esquinas) return c;
  const g = ((c.giro || 0) * Math.PI) / 180;
  const [sx, sy] = [(c.escala ?? 1) * (c.escalaX ?? 1), (c.escala ?? 1) * (c.escalaY ?? 1)];
  const [a, b] = [[(k.x + k.w / 2) * W, (k.y + k.h / 2) * H], [(caja.x + caja.w / 2) * W, (caja.y + caja.h / 2) * H]];
  const [dx, dy] = [(b[0] - a[0]) * sx, (b[1] - a[1]) * sy];
  const [rx, ry] = [Math.cos(g) * dx - Math.sin(g) * dy, Math.sin(g) * dx + Math.cos(g) * dy];
  return { ...c, cajaTexto: caja, x: (c.x ?? 0) + (a[0] + rx - b[0]) / W, y: (c.y ?? 0) + (a[1] + ry - b[1]) / H };
}

// ── Cuentas en los campos ─────────────────────────────────────────────
/**
 * Lo que se escribe en un campo de número: un número («12,5»), una cuenta («100/2», «(3+4)*2») o un cambio sobre
 * lo que había («+10», «*2», «/3»; un «-10» suelto es menos diez). null si no se entiende.
 */
export function cuenta(texto, antes = 0) {
  const t = String(texto).trim().replace(/,/g, '.').replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/(px|°|%|s)$/i, '').trim();
  if (!t || !/^[\d.+\-*/() ]+$/.test(t)) return null;
  const s = /^[+*/]/.test(t) ? `${antes < 0 ? `(0${antes})` : antes}${t}` : t;
  let i = 0;
  const esp = () => {
    while (s[i] === ' ') i++;
  };
  const factor = () => {
    esp();
    if (s[i] === '-') return i++, -factor();
    if (s[i] === '+') return i++, factor();
    if (s[i] === '(') {
      i++;
      const v = suma();
      esp();
      if (s[i++] !== ')') return NaN;
      return v;
    }
    const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  const producto = () => {
    let v = factor();
    for (esp(); s[i] === '*' || s[i] === '/'; esp()) v = s[i++] === '*' ? v * factor() : v / factor();
    return v;
  };
  function suma() {
    let v = producto();
    for (esp(); s[i] === '+' || s[i] === '-'; esp()) v = s[i++] === '+' ? v + producto() : v - producto();
    return v;
  }
  const v = suma();
  esp();
  return i === s.length && Number.isFinite(v) ? v : null;
}

/** Lo que se copia con ⌥⌘C: el aspecto, sin sitio ni tamaño ni contenido. */
const PROPS_ASPECTO = ['rellenos', 'bordes', 'grosor', 'lado', 'guion', 'hueco', 'remate', 'union', 'radio', 'efectos', 'opacidad', 'fusion'];
const PROPS_LETRA = ['fuente', 'archivoFuente', 'peso', 'cursiva', 'tam', 'interlineado', 'espaciado', 'alinear', 'letras', 'subrayado'];
export const aspectoDe = (n) => Object.fromEntries([...PROPS_ASPECTO, ...(n.tipo === 'texto' ? PROPS_LETRA : [])].map((k) => [k, n[k]]));
export function conAspecto(n, a) {
  const vale = (k) => k in a && (n.tipo === 'texto' || !PROPS_LETRA.includes(k)) && !(n.tipo === 'grupo' && !['opacidad', 'fusion', 'efectos'].includes(k));
  return poner(n, Object.fromEntries(Object.keys(a).filter(vale).map((k) => [k, a[k]])));
}
