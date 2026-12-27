// Un diseño en un instante: dónde está y cómo se ve cada nodo con sus keyframes, su entrada y su salida puestos. Es la
// misma cuenta para lo que se pinta (src/componentes/lamina/Lamina.tsx, en el visor, el editor y la exportación),
// para lo que se toca en el lienzo del editor y para saber qué fotogramas son iguales al anterior.
//
// Un documento «posado» (posar) es una copia de solo lectura con `pose` en los nodos que se mueven: las funciones de
// lamina.mjs que miran cajas, imanes o qué hay debajo del ratón valen igual con él. Nunca se guarda. Los cambios se
// hacen siempre en el documento de verdad (moverEn, girarEn, estirarEn…), que decide para cada nodo si lo que se ha
// movido es el diseño o un keyframe.
//
// Tiempos: `t` son segundos desde el principio del clip y `ini` su `in`; los keyframes se guardan en `ini + t`.
import { claveCerca, clavesDe, conAbsolutos, conClavesDentro, conLista, indiceSolido, limitarNodo, movimientoNodo, ponerClaveNodo, propsConClavesNodo, puedeAnimar, quitarClavesNodo, ratosDeClaves, tieneClave, valorNodo } from './claves-lamina.mjs';
import { ponerAtajo, ponerLados, recomponer } from './curvas.mjs';
import { buscar, cajaDe, cajaDePuntos, cajaPintada, cambiarNodos, escalado2, esquinasNodo, estadoNodo, estirones, herencia, indice, llevar, matrizNodo, mover, PARADO, pasosDe, poner, raices, red, redimensionar } from './lamina.mjs';
import { inversa, por, punto, vector } from './trazos.mjs';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const RAD = Math.PI / 180;
/** El punto de anclaje de un nodo en px de su caja: alrededor de él crece y gira. */
export const anclaPx = (n) => [(n.ancla?.[0] ?? 0.5) * n.ancho, (n.ancla?.[1] ?? 0.5) * n.alto];

/** La matriz de un nodo con un movimiento (keyframes) y el estado de su entrada o su salida. */
function matrizCon(n, m, e) {
  const [ax, ay] = anclaPx(n);
  let M = matrizNodo(n);
  if (m) {
    const [X, Y] = punto(M, ax, ay);
    if (m.sx !== 1 || m.sy !== 1) M = por(M, [m.sx, 0, 0, m.sy, ax - m.sx * ax, ay - m.sy * ay]);
    if (m.giro) {
      const [c, s] = [Math.cos(m.giro * RAD), Math.sin(m.giro * RAD)];
      M = por([c, s, -s, c, X - c * X + s * Y, Y - s * X - c * Y], M);
    }
    if (m.mx || m.my) M = por([1, 0, 0, 1, m.mx, m.my], M);
  }
  if (e !== PARADO) M = por([1, 0, 0, 1, e.dx, e.dy], por(M, [e.s, 0, 0, e.s, ax - e.s * ax, ay - e.s * ay]));
  return M;
}
/** El nodo con sus valores absolutos del segundo `T`; si cambia de tamaño, su punto de anclaje no se mueve. */
function conCaja(n, T) {
  const q = conAbsolutos(n, T);
  if (q === n || (q.ancho === n.ancho && q.alto === n.alto)) return q;
  const [a, b] = [punto(matrizNodo(n), ...anclaPx(n)), punto(matrizNodo(q), ...anclaPx(q))];
  return { ...q, x: q.x + a[0] - b[0], y: q.y + a[1] - b[1] };
}
/**
 * Cómo está un nodo en el segundo `t` de un clip que dura `dur`: { n (con sus valores), M (su matriz), op, blur,
 * u0, u1 }, o null si está como en el diseño. `W`, `H` = el lienzo.
 */
export function poseDe(n, hereda, t, dur, W, H, ini = 0) {
  if (t === null) return null;
  const e = estadoNodo(pasosDe(n, hereda), t, dur, W, H);
  if (!n.claves) return e === PARADO ? null : { n, M: matrizCon(n, null, e), op: e.op, blur: e.blur, u0: e.u0, u1: e.u1, e };
  const m = movimientoNodo(n, ini + t);
  const q = conCaja(n, ini + t);
  return { n: q, M: matrizCon(q, m, e), op: m.op * e.op, blur: e.blur, u0: Math.max(m.u0, e.u0), u1: Math.min(m.u1, e.u1), e, m };
}
function posarNodo(n, hereda, t, dur, W, H, ini) {
  const p = poseDe(n, hereda, t, dur, W, H, ini);
  let hijos = n.hijos;
  if (hijos?.length) {
    const hs = hijos.map((c, i) => posarNodo(c, herencia(n, hereda, i, hijos.length), t, dur, W, H, ini));
    if (hs.some((c, i) => c !== n.hijos[i])) hijos = hs;
  }
  if (!p && hijos === n.hijos) return n;
  const q = { ...(p?.n ?? n), ...(hijos ? { hijos } : {}) };
  const caja = n.tipo === 'grupo' && hijos !== n.hijos ? cajaDePuntos(hijos.flatMap((c) => esquinasNodo(matrizNodo(c), c))) : null;
  return { ...q, pose: { M: p?.M ?? matrizNodo(n), op: p?.op ?? 1, e: p?.e ?? PARADO, m: p?.m ?? null, ...(caja ? { caja } : {}) } };
}
const posadas = new WeakMap();
/** El documento en el segundo `t`, para mirar cajas y ratones (el mismo si nada se mueve o `t` es null). */
export function posar(l, t, dur, ini = 0) {
  if (t === null) return l;
  const u = posadas.get(l);
  if (u && u.t === t && u.dur === dur && u.ini === ini) return u.r;
  const nodos = l.nodos.map((n) => posarNodo(n, null, t, dur, l.ancho, l.alto, ini));
  const r = nodos.every((n, i) => n === l.nodos[i]) ? l : { ...l, nodos };
  posadas.set(l, { t, dur, ini, r });
  return r;
}
/** Lo que pinta un nodo con lo suyo ya movido, en su propia caja: el tamaño de sus filtros en ese instante. */
export function cajaPintadaEn(n, hereda, t, dur, W, H, ini) {
  if (t === null || !n.hijos || !conClavesDentro(n)) return cajaPintada(n);
  return cajaPintada(posarNodo(n, hereda, t, dur, W, H, ini));
}

// ── Qué fotogramas son iguales ────────────────────────────────────────
const conRatos = new WeakMap();
/** Los ratos [a, b] (segundos del clip, en orden y sin pisarse) en los que cambia algo de un nodo o de lo suyo. */
export function ratosDe(n, hereda, dur, ini = 0) {
  const u = conRatos.get(n);
  if (u && u.hereda === hereda && u.dur === dur && u.ini === ini) return u.r;
  const rs = [];
  const andar = (m, h) => {
    const p = pasosDe(m, h);
    if (p?.entra) rs.push([p.entra.retraso, p.entra.retraso + p.entra.dur]);
    if (p?.sale) rs.push([dur - p.sale.retraso - p.sale.dur, dur - p.sale.retraso]);
    if (m.claves) for (const [a, b] of ratosDeClaves(m)) rs.push([a - ini, b - ini]);
    (m.hijos || []).forEach((c, i) => andar(c, herencia(m, h, i, m.hijos.length)));
  };
  andar(n, hereda);
  rs.sort((a, b) => a[0] - b[0]);
  const r = [];
  for (const [a, b] of rs) {
    if (r.length && a <= r[r.length - 1][1] + 1e-5) r[r.length - 1][1] = Math.max(b, r[r.length - 1][1]);
    else r.push([a, b]);
  }
  conRatos.set(n, { hereda, dur, ini, r });
  return r;
}
/**
 * El segundo con el que pintar un nodo en `t`: el propio `t` mientras algo suyo cambia y, en cada rato quieto, siempre
 * el mismo (así ni React lo vuelve a pintar ni la exportación saca otra foto).
 */
export function instanteDe(n, hereda, t, dur, ini = 0) {
  const rs = ratosDe(n, hereda, dur, ini);
  let antes = null;
  for (const [a, b] of rs) {
    if (t < a - 1e-6) return antes === null ? a - 1e-3 : antes + Math.min(1e-3, (a - antes) / 2);
    if (t <= b + 1e-6) return t;
    antes = b;
  }
  return antes === null ? 0 : antes + 1e-3;
}

// ── Cambiar en un instante ────────────────────────────────────────────
// `en` = { T (segundo de los keyframes, o null = sin mirar el tiempo), graba, tol }. Con `graba`, lo que se cambia va
// al keyframe de `T`; sin él, solo si esa propiedad ya tiene keyframes. Si no, cambia el diseño.
const alClave = (n, prop, en, colocado) => en.T !== null && (tieneClave(n, prop) || (en.graba && puedeAnimar(n, prop, colocado)));
/** ¿Lo coloca un auto layout? (su sitio y su tamaño no son suyos) */
export function colocadoPorAuto(l, id) {
  const x = indice(l).get(id);
  return !!(x?.padre && !x.n.suelto && buscar(l, x.padre)?.auto);
}
/** El nodo como lo enseñan los campos en un instante: su sitio, su giro, su opacidad y lo demás ya con los keyframes. */
export function vistaNodo(n, T) {
  if (T === null || !n.claves) return n;
  const m = movimientoNodo(n, T);
  const q = conCaja(n, T);
  const [op, giro] = [red((n.opacidad ?? 1) * m.op, 4), red((n.giro ?? 0) + m.giro, 4)];
  return poner({ ...q, x: q.x + m.mx, y: q.y + m.my }, { giro: giro || undefined, opacidad: op >= 1 ? undefined : op });
}
const TOL = 1e-4;
/** `mx` y `my` van a la par: si solo hay de uno, el otro recibe los mismos instantes parado en su sitio. */
function enPareja(n) {
  const [X, Y] = [clavesDe(n, 'mx'), clavesDe(n, 'my')];
  if (X.length && !Y.length) return conLista(n, 'my', X.map((k) => ({ ...k, v: 0 })));
  if (Y.length && !X.length) return conLista(n, 'mx', Y.map((k) => ({ ...k, v: 0 })));
  return n;
}
/** Suma `dx`, `dy` (px del padre) al sitio de un nodo: a sus keyframes o a su diseño. */
export function desplazar(n, dx, dy, en) {
  if (Math.abs(dx) + Math.abs(dy) < 1e-9) return n;
  if (!alClave(n, 'mx', en) && !alClave(n, 'my', en)) return { ...n, x: n.x + dx, y: n.y + dy };
  const [a, b] = [valorNodo(n, 'mx', en.T), valorNodo(n, 'my', en.T)];
  // Solo se movía en horizontal y se sigue moviendo en horizontal: sin keyframes de más.
  const solo = (p, q, d) => tieneClave(n, p) && !tieneClave(n, q) && Math.abs(d) < 1e-6;
  if (solo('mx', 'my', dy)) return ponerClaveNodo(n, 'mx', en.T, a + dx, en.tol ?? TOL);
  if (solo('my', 'mx', dx)) return ponerClaveNodo(n, 'my', en.T, b + dy, en.tol ?? TOL);
  return ponerClaveNodo(ponerClaveNodo(enPareja(n), 'mx', en.T, a + dx, en.tol ?? TOL), 'my', en.T, b + dy, en.tol ?? TOL);
}
const mismo = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/**
 * Lo que se ha cambiado en la vista de un nodo (`v` → `r`), llevado a donde toca: a los keyframes de lo que se anima y
 * al diseño lo demás. Así los campos y los atajos no tienen que saber nada de keyframes.
 */
export function desdeVista(n, v, r, en, colocado = false) {
  if (r === v) return n;
  if (en.T === null || (!n.claves && !en.graba)) return r;
  const tol = en.tol ?? TOL;
  const m = movimientoNodo(n, en.T);
  let q = poner({ ...r, x: n.x, y: n.y }, { giro: n.giro, opacidad: n.opacidad, claves: r.claves });
  const clave = (p, x) => (q = ponerClaveNodo(q, p, en.T, x, tol));
  for (const [p, eje, ahora] of [['mx', 'x', m.mx], ['my', 'y', m.my]]) {
    const d = r[eje] - v[eje];
    if (Math.abs(d) < 1e-9) continue;
    if (alClave(n, p, en)) clave(p, ahora + d);
    else q = { ...q, [eje]: n[eje] + d };
  }
  const dg = (r.giro ?? 0) - (v.giro ?? 0);
  if (Math.abs(dg) > 1e-9) {
    if (alClave(n, 'giro', en)) clave('giro', m.giro + dg);
    else q = poner(q, { giro: red((((((n.giro ?? 0) + dg + 180) % 360) + 360) % 360) - 180, 4) || undefined });
  }
  if ((r.opacidad ?? 1) !== (v.opacidad ?? 1)) {
    const op = r.opacidad ?? 1;
    if (!alClave(n, 'opacidad', en)) q = poner(q, { opacidad: r.opacidad });
    // El primer keyframe se queda con la opacidad del diseño: los números son los que se ven, de 0 a 100.
    else if (!tieneClave(n, 'opacidad')) q = ponerClaveNodo(poner(q, { opacidad: undefined }), 'opacidad', en.T, op, tol);
    else clave('opacidad', n.opacidad ? op / n.opacidad : op);
  }
  for (const p of ['ancho', 'alto', 'radio', 'grosor']) {
    if (mismo(r[p], v[p])) q = poner(q, { [p]: n[p] });
    else if (alClave(n, p, en, colocado)) q = poner(ponerClaveNodo(q, p, en.T, r[p] ?? (p === 'grosor' ? 1 : 0), tol), { [p]: n[p] });
  }
  for (const [p, lista] of [['relleno', 'rellenos'], ['borde', 'bordes']]) {
    const [i, j, k] = [indiceSolido(r[lista]), indiceSolido(v[lista]), indiceSolido(n[lista])];
    if (i < 0) {
      // Sin color liso no hay qué animar.
      if (tieneClave(q, p)) q = conLista(q, p, []);
      continue;
    }
    const nuevo = r[lista][i].color;
    if (j < 0 || k < 0) continue;
    const cambia = nuevo !== v[lista][j].color;
    if (cambia && alClave(n, p, en)) clave(p, nuevo);
    if (tieneClave(q, p)) q = { ...q, [lista]: r[lista].map((x, z) => (z === i ? { ...x, color: n[lista][k].color } : x)) };
  }
  return q;
}
/** Cambia nodos por lo que enseñan en un instante: `fn` recibe la vista y devuelve la vista cambiada. */
export function cambiarEnVista(l, ids, en, fn) {
  return cambiarNodos(l, ids, (n) => {
    const v = vistaNodo(n, en.T);
    return desdeVista(n, v, fn(v), en, colocadoPorAuto(l, n.id));
  });
}
/** ¿Lo que se mueva de estos nodos va a keyframes? (entonces no cambian de marco ni de orden) */
export const mueveClaves = (l, ids, en) => en.T !== null && (en.graba || ids.some((id) => { const n = buscar(l, id); return n && (tieneClave(n, 'mx') || tieneClave(n, 'my')); }));

/** Mueve nodos `dx`, `dy` del lienzo. `lp` = el documento posado en ese instante. */
export function moverEn(l, lp, ids, dx, dy, en) {
  if (!dx && !dy) return l;
  if (lp === l && !en.graba) return mover(l, ids, dx, dy);
  const I = indice(lp);
  return cambiarNodos(l, raices(l, ids), (n) => desplazar(n, ...vector(inversa(I.get(n.id).P), dx, dy), en));
}
const anclaMundo = (x) => punto(x.M, ...anclaPx(x.n));
/** El centro de giro de lo elegido: el punto de anclaje si es uno; si son varios, el centro de la caja de todos. */
export function centroGiro(lp, ids) {
  const x = ids.length === 1 ? indice(lp).get(ids[0]) : null;
  if (x) return anclaMundo(x);
  const k = cajaDe(lp, ids);
  return k ? [k.x + k.w / 2, k.y + k.h / 2] : [0, 0];
}
/** El diseño de un nodo girado `g` grados más sin mover su punto de anclaje. */
function girarDiseno(n, g) {
  const q = poner(n, { giro: red((((((n.giro ?? 0) + g + 180) % 360) + 360) % 360) - 180, 4) || undefined });
  const [a, b] = [punto(matrizNodo(n), ...anclaPx(n)), punto(matrizNodo(q), ...anclaPx(q))];
  return { ...q, x: q.x + a[0] - b[0], y: q.y + a[1] - b[1] };
}
/** Gira nodos `g` grados alrededor de un punto del lienzo. */
export function girarEn(l, lp, ids, g, c, en) {
  if (!g) return l;
  const I = indice(lp);
  const [co, se] = [Math.cos(g * RAD), Math.sin(g * RAD)];
  return cambiarNodos(l, raices(l, ids), (n) => {
    const x = I.get(n.id);
    const [X, Y] = anclaMundo(x);
    const [ux, uy] = [X - c[0], Y - c[1]];
    const q = desplazar(n, ...vector(inversa(x.P), co * ux - se * uy - ux, se * ux + co * uy - uy), en);
    // Dentro de algo volteado, girar hacia la derecha en la pantalla es girar hacia la izquierda en su sistema.
    const s = x.P[0] * x.P[3] - x.P[1] * x.P[2] < 0 ? -g : g;
    if (!alClave(n, 'giro', en)) return girarDiseno(q, s);
    return ponerClaveNodo(q, 'giro', en.T, red(valorNodo(n, 'giro', en.T) + s, 4), en.tol ?? TOL);
  });
}

/** La matriz (en su padre) de un nodo ya cambiado, en el mismo instante en que estaba `x` (de un documento posado). */
function matrizAhora(n, x, en) {
  const T = en.T;
  if (T === null) return [matrizNodo(n), n];
  const q = n.claves ? conCaja(n, T) : n;
  return [matrizCon(q, n.claves ? movimientoNodo(n, T) : null, x.n.pose?.e ?? PARADO), q];
}
/** Un nodo cambiado, corrido en el diseño para que el punto `p` (de su caja, ahora) caiga en `P` (del lienzo). */
function clavado(n, x, en, p, P) {
  const [M, q] = matrizAhora(n, x, en);
  const [X, Y] = punto(M, ...p(q));
  const [a, b] = punto(inversa(x.P), ...P);
  return Math.abs(a - X) + Math.abs(b - Y) < 1e-9 ? n : { ...n, x: n.x + a - X, y: n.y + b - Y };
}
const cajaPropia = (n) => n.pose?.caja ?? { x: 0, y: 0, w: n.ancho, h: n.alto };
const ESCALAS = ['escala', 'escalaX', 'escalaY'];
/** ¿Tirar de un asa de este nodo cambia sus keyframes de escala? */
const porEscala = (n, en, colocado) => en.T !== null && !tieneClave(n, 'ancho') && !tieneClave(n, 'alto') && (ESCALAS.some((p) => tieneClave(n, p)) || (en.graba && puedeAnimar(n, 'escala', colocado)));
function masEscala(n, kx, ky, junto, en) {
  const tol = en.tol ?? TOL;
  const por_ = (p, k) => (Math.abs(k - 1) < 1e-9 ? n : (n = ponerClaveNodo(n, p, en.T, red(valorNodo(n, p, en.T) * k, 5), tol)));
  if (junto) por_('escala', kx);
  else {
    por_('escalaX', kx);
    por_('escalaY', ky);
  }
  return n;
}
/**
 * Estira tirando de un asa, como `estirar` de lamina.mjs, en un instante. Lo que tiene keyframes de escala (o se está
 * grabando) crece alrededor de su punto de anclaje; lo demás cambia el tamaño del diseño y el lado contrario no se
 * mueve de donde se ve.
 */
export function estirarEn(l, lp, ids, ax, ay, dx, dy, op, en) {
  const rs = raices(l, ids);
  if (!rs.length) return l;
  const I = indice(lp);
  const junto = op.proporcion || op.escalar;
  if (rs.length === 1) {
    const x = I.get(rs[0]);
    const n0 = buscar(l, rs[0]);
    const k = cajaPropia(x.n);
    const [mx, my] = vector(inversa(x.M), dx, dy);
    const colocado = colocadoPorAuto(l, rs[0]);
    const tamano = alClave(n0, 'ancho', { ...en, graba: false }) || alClave(n0, 'alto', { ...en, graba: false });
    if (tamano || porEscala(n0, en, colocado)) {
      // Lo que se aleja el asa del punto de anclaje.
      const [cx, cy] = anclaPx(x.n);
      const [hx, hy] = [k.x + k.w * ax, k.y + k.h * ay];
      let kx = ax === 0.5 || Math.abs(hx - cx) < 1e-3 ? 1 : Math.max(0, (hx + mx - cx) / (hx - cx));
      let ky = ay === 0.5 || Math.abs(hy - cy) < 1e-3 ? 1 : Math.max(0, (hy + my - cy) / (hy - cy));
      if (junto) kx = ky = ax === 0.5 ? ky : ay === 0.5 ? kx : Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
      return cambiarNodos(l, rs, (n) => {
        if (!tamano) return masEscala(n, kx, ky, junto, en);
        const v = vistaNodo(n, en.T);
        const r = redimensionar(v, x.n.ancho * kx, x.n.alto * ky);
        return desdeVista(n, v, { ...r, x: v.x, y: v.y }, en, colocado);
      });
    }
    const f = op.centro ? 2 : 1;
    let w = ax === 0.5 ? k.w : k.w + (ax ? mx : -mx) * f;
    let h = ay === 0.5 ? k.h : k.h + (ay ? my : -my) * f;
    if (junto && k.w > 0 && k.h > 0) {
      const [kx, ky] = [w / k.w, h / k.h];
      const z = ax === 0.5 ? ky : ay === 0.5 ? kx : Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
      [w, h] = [k.w * z, k.h * z];
    }
    const min = n0.tipo === 'linea' || n0.tipo === 'trazado' ? 0 : 1;
    const [kx, ky] = [k.w ? Math.max(min, w) / k.w : 1, k.h ? Math.max(min, h) / k.h : 1];
    const [qx, qy] = op.centro ? [0.5, 0.5] : [ax === 0.5 ? (junto ? 0.5 : 0) : 1 - ax, ay === 0.5 ? (junto ? 0.5 : 0) : 1 - ay];
    const P = punto(x.M, k.x + k.w * qx, k.y + k.h * qy);
    // El mismo punto, en partes de la caja del diseño (la de un grupo que se mueve no empieza en su esquina).
    const [px, py] = [(k.x + k.w * qx) / (x.n.ancho || 1), (k.y + k.h * qy) / (x.n.alto || 1)];
    return cambiarNodos(l, rs, (n) => clavado(op.escalar ? escalado2(n, kx) : redimensionar(n, n.ancho * kx, n.alto * ky), x, en, (q) => [q.ancho * px, q.alto * py], P));
  }
  const caja = cajaDe(lp, rs);
  const f = op.centro ? 2 : 1;
  let w = ax === 0.5 ? caja.w : caja.w + (ax ? dx : -dx) * f;
  let h = ay === 0.5 ? caja.h : caja.h + (ay ? dy : -dy) * f;
  if (junto && caja.w > 0 && caja.h > 0) {
    const [kx, ky] = [w / caja.w, h / caja.h];
    const z = ax === 0.5 ? ky : ay === 0.5 ? kx : Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
    [w, h] = [caja.w * z, caja.h * z];
  }
  const [kx, ky] = [caja.w ? Math.max(1, w) / caja.w : 1, caja.h ? Math.max(1, h) / caja.h : 1];
  const [qx, qy] = op.centro ? [0.5, 0.5] : [ax === 0.5 ? (junto ? 0.5 : 0) : 1 - ax, ay === 0.5 ? (junto ? 0.5 : 0) : 1 - ay];
  const [ox, oy] = [caja.x + caja.w * qx, caja.y + caja.h * qy];
  return cambiarNodos(l, rs, (n) => {
    const x = I.get(n.id);
    const [X, Y] = anclaMundo(x);
    const P = [ox + (X - ox) * kx, oy + (Y - oy) * ky];
    const [ka, kb] = junto ? [kx, kx] : estirones(Math.atan2(x.M[1], x.M[0]) / RAD, kx, ky);
    if (porEscala(n, en, colocadoPorAuto(l, n.id))) return desplazar(masEscala(n, ka, kb, junto, en), ...vector(inversa(x.P), P[0] - X, P[1] - Y), en);
    return clavado(op.escalar ? escalado2(n, kx) : redimensionar(n, n.ancho * ka, n.alto * kb), x, en, anclaPx, P);
  });
}
/** Una línea por sus dos extremos (puntos del lienzo) en un instante. */
export function ponerExtremosEn(l, lp, id, a, b, en) {
  const x = indice(lp).get(id);
  if (!x) return l;
  const Pi = inversa(x.P);
  const [[ax, ay], [bx, by]] = [punto(Pi, ...a), punto(Pi, ...b)];
  // Lo que ya la estiran sus keyframes y su entrada no se cuenta dos veces.
  const ex = (x.n.pose?.m?.sx ?? 1) * (x.n.pose?.e?.s ?? 1) || 1;
  return cambiarNodos(l, [id], (n) => {
    const v = vistaNodo(n, en.T);
    const giro = red(Math.atan2(by - ay, bx - ax) / RAD, 4);
    // La vuelta más cercana a la que lleva: un giro animado no da un latigazo al pasar de 180°.
    const g = (v.giro ?? 0) + (((giro - (v.giro ?? 0) + 180) % 360) + 360) % 360 - 180;
    const r = poner(v, { ancho: Math.hypot(bx - ax, by - ay) / ex, alto: 0, giro: red(g, 4) || undefined, espejoX: undefined, espejoY: undefined });
    const q = desdeVista(n, v, r, en, colocadoPorAuto(l, id));
    const [M, z] = matrizAhora(q, x, en);
    const [X, Y] = punto(M, z.ancho / 2, 0);
    return desplazar(q, (ax + bx) / 2 - X, (ay + by) / 2 - Y, en);
  });
}
/**
 * Lleva nodos a otro padre sin que se muevan de donde se ven en ese instante. `lp` = posado antes; `posa` = cómo se
 * posa el documento nuevo; `medida` = además conserva el tamaño (lo recién dibujado dentro de algo ampliado).
 */
export function llevarEn(l, lp, ids, padre, i, posa, medida = false) {
  const l1 = llevar(l, ids, padre, i);
  if (l1 === l) return l;
  if (lp === l && posa(l1) === l1) return l1;
  const enAuto = padre && buscar(l1, padre)?.auto;
  const I0 = indice(lp);
  const I1 = indice(posa(l1));
  return cambiarNodos(l1, raices(l1, ids), (n) => {
    const [x0, x1] = [I0.get(n.id), I1.get(n.id)];
    if (x0.padre === x1.padre || (enAuto && !n.suelto)) return n;
    const ang = (M) => Math.atan2(M[1], M[0]) / RAD;
    let q = girarDiseno(n, (((ang(x0.M) - ang(x1.M) + 180) % 360) + 360) % 360 - 180);
    if (medida && n.tipo !== 'texto') {
      const k = (j) => Math.hypot(x0.M[j], x0.M[j + 1]) / (Math.hypot(x1.M[j], x1.M[j + 1]) || 1);
      const [a, b] = [punto(matrizNodo(q), ...anclaPx(q)), redimensionar(q, q.ancho * k(0), q.alto * k(2))];
      const c = punto(matrizNodo(b), ...anclaPx(b));
      q = { ...b, x: b.x + a[0] - c[0], y: b.y + a[1] - c[1] };
    }
    const [X, Y] = punto(inversa(x1.P), ...anclaMundo(x0));
    const [u, w] = punto(inversa(x1.P), ...anclaMundo(x1));
    return { ...q, x: q.x + X - u, y: q.y + Y - w };
  });
}
/** Un nodo con la figura cambiada (puntos de un trazado): lo que no se ha tocado no se mueve de donde se ve. */
export function dibujoQuieto(antes, n, x, en) {
  if (en.T === null || (!antes.claves && (x.n.pose?.e ?? PARADO) === PARADO)) return n;
  // La esquina de la caja de antes, en la caja de ahora.
  const p = punto(inversa(matrizNodo(n)), ...punto(matrizNodo(antes), 0, 0));
  return clavado(n, x, en, () => p, punto(matrizMundo(antes, x, en), 0, 0));
}
const matrizMundo = (n, x, en) => por(x.P, matrizAhora(n, x, en)[0]);
/**
 * Pone el punto de anclaje en un punto del lienzo (en partes de la caja, con imán a las esquinas, los lados y el centro).
 * En ese instante el elemento no se mueve, aunque esté girado o ampliado: solo cambia alrededor de qué lo hace.
 */
export function ponerAnclaEn(l, lp, id, P, en, iman = 0) {
  const x = indice(lp).get(id);
  if (!x) return l;
  const [a, b] = punto(inversa(x.M), ...P);
  const parte = (u, t, escala) => {
    if (!t) return 0.5;
    const f = [0, 0.5, 1].find((g) => Math.abs(u - g * t) * escala <= iman);
    return f ?? red(u / t, 4);
  };
  const r = [parte(a, x.n.ancho, Math.hypot(x.M[0], x.M[1])), parte(b, x.n.alto, Math.hypot(x.M[2], x.M[3]))];
  return cambiarNodos(l, [id], (n) => {
    const q = poner(n, { ancla: r[0] === 0.5 && r[1] === 0.5 ? undefined : r });
    return clavado(q, x, en, () => [0, 0], punto(x.M, 0, 0));
  });
}

// ── La trayectoria ────────────────────────────────────────────────────
/** El camino del punto de anclaje de un nodo por sus keyframes de sitio, en px del lienzo con su padre como está ahora. */
export function trayectoria(l, lp, id, fps) {
  const x = indice(lp).get(id);
  const n = buscar(l, id);
  if (!x || !n) return null;
  const ts = [...new Set([...clavesDe(n, 'mx'), ...clavesDe(n, 'my')].map((k) => k.t))].sort((a, b) => a - b);
  const claves = ts.filter((t, i) => !i || t - ts[i - 1] > 1e-4);
  if (claves.length < 2) return null;
  const [X, Y] = punto(matrizNodo(n), ...anclaPx(n));
  const en = (t) => punto(x.P, X + valorNodo(n, 'mx', t), Y + valorNodo(n, 'my', t));
  const [a, b] = [claves[0], claves[claves.length - 1]];
  // Un punto por fotograma (los que van juntos van despacio), sin pasar de 400.
  const N = Math.max(1, Math.min(400, Math.round((b - a) * fps)));
  const linea = Array.from({ length: N + 1 }, (_, i) => en(a + ((b - a) * i) / N));
  return { linea, porFotograma: N === Math.round((b - a) * fps), claves: claves.map((t) => ({ t, p: en(t) })) };
}
/** Mueve un punto de la trayectoria (el keyframe de sitio de `t`) `dx`, `dy` px del lienzo. */
export function moverTrayectoria(l, lp, id, t, dx, dy, tol = TOL) {
  const x = indice(lp).get(id);
  return cambiarNodos(l, [id], (n) => desplazar(n, ...vector(inversa(x.P), dx, dy), { T: t, graba: true, tol }));
}

// ── Keyframes elegidos en la línea de tiempo ──────────────────────────
// Uno se nombra con { id (del nodo), prop, t }.
export const nombreClave = (r) => `${r.id}|${r.prop}|${Math.round(r.t * 1e5)}`;
const suIndice = (n, r) => claveCerca(clavesDe(n, r.prop), r.t, 1e-5);
export const clavesVivasL = (l, refs) => refs.filter((r) => { const n = buscar(l, r.id); return n && suIndice(n, r) >= 0; });
/** Por nodo y propiedad, los índices nombrados: Map id → Map prop → [i]. */
function porNodo(l, refs) {
  const out = new Map();
  for (const r of refs) {
    const n = buscar(l, r.id);
    const i = n ? suIndice(n, r) : -1;
    if (i < 0) continue;
    if (!out.has(r.id)) out.set(r.id, new Map());
    const props = out.get(r.id);
    props.set(r.prop, [...new Set([...(props.get(r.prop) ?? []), i])].sort((a, b) => a - b));
  }
  return out;
}
/** Cambia listas enteras: `fn(ks, is, prop)` → { ks, puestas: [t] }. */
function conListas(l, refs, fn) {
  const P = porNodo(l, refs);
  const nuevas = [];
  const q = cambiarNodos(l, [...P.keys()], (n) => {
    for (const [prop, is] of P.get(n.id)) {
      const r = fn(clavesDe(n, prop), is, prop, n);
      n = conLista(n, prop, r.ks);
      for (const t of r.puestas ?? []) nuevas.push({ id: n.id, prop, t });
    }
    return n;
  });
  return { l: q, refs: nuevas };
}
const r6 = (x) => Math.round(x * 1e6) / 1e6 + 0;
/** Mete unos keyframes en una lista, encima de lo que haya en su sitio, cada uno con sus tiradores. */
function meter(ks, quitados, puestos, tol) {
  const nuevos = puestos.map((p) => ({ t: r6(p.t), v: p.v, de: p.de }));
  const quedan = ks.map((k, i) => ({ t: k.t, v: k.v, de: { ks, i } })).filter((k, i) => !quitados.includes(i) && !nuevos.some((n) => Math.abs(n.t - k.t) < tol));
  // De dos que caen en el mismo fotograma, el último.
  const unicos = nuevos.filter((n, i) => !nuevos.slice(i + 1).some((m) => Math.abs(m.t - n.t) < tol));
  return recomponer([...quedan, ...unicos].sort((a, b) => a.t - b.t));
}
/** Cuánto se pueden mover (s) sin salirse de [de, a]. */
export function limitarMover(refs, dt, de, a) {
  if (!refs.length) return 0;
  const [x, y] = [Math.min(...refs.map((r) => r.t)), Math.max(...refs.map((r) => r.t))];
  // (los que ya estaban fuera, porque el clip se recortó, no empujan a los demás)
  return lim(dt, Math.min(0, de - x), Math.max(0, a - y));
}
/** Mueve keyframes `dt` s (con `copiar` se quedan los de antes) y, los que son un número, `dv`. */
export function moverClavesL(l, refs, dt, { copiar = false, dv = 0, tol = 1e-3 } = {}) {
  if (Math.abs(dt) < 1e-6 && !dv) return { l, refs };
  return conListas(l, refs, (ks, is, prop) => {
    const puestos = is.map((i) => ({ t: ks[i].t + dt, v: dv && typeof ks[i].v === 'number' ? limitarNodo(prop, r6(ks[i].v + dv)) : ks[i].v, de: { ks, i } }));
    return { ks: meter(ks, copiar ? [] : is, puestos, tol), puestas: puestos.map((p) => r6(p.t)) };
  });
}
export function borrarClavesL(l, refs, T) {
  const P = porNodo(l, refs);
  return cambiarNodos(l, [...P.keys()], (n) => {
    const colocado = colocadoPorAuto(l, n.id);
    for (const [prop, is] of P.get(n.id)) n = quitarClavesNodo(n, prop, is, T, colocado);
    return n;
  });
}
/** Lo que guarda ⌘C: por nodo, sus keyframes con la distancia al primero de todos. null = nada. */
export function copiarClavesL(l, refs) {
  const P = porNodo(l, refs);
  const nodos = [...P].map(([id, props]) => ({ id, items: [...props].flatMap(([prop, is]) => { const ks = JSON.parse(JSON.stringify(clavesDe(buscar(l, id), prop))); return is.map((i) => ({ prop, t: ks[i].t, de: { ks, i } })); }) }));
  if (!nodos.length) return null;
  const t0 = Math.min(...nodos.flatMap((n) => n.items.map((k) => k.t)));
  return { nodos: nodos.map((n) => ({ ...n, items: n.items.map((k) => ({ ...k, t: k.t - t0 })) })), n: nodos.reduce((a, n) => a + n.items.length, 0) };
}
/**
 * Pega lo copiado en los nodos `ids` con el primero en `T`, sin pasar de `fin`. Con varios copiados, cada uno recibe lo
 * suyo si está entre los elegidos; si no, por orden. → { l, refs, fuera (los que no caben o no valen) }
 */
export function pegarClavesL(l, copia, ids, T, fin, tol = 1e-3) {
  const refs = [];
  let fuera = 0;
  const q = cambiarNodos(l, ids, (n) => {
    const j = ids.indexOf(n.id);
    const suyo = copia.nodos.length === 1 ? copia.nodos[0] : copia.nodos.find((x) => x.id === n.id) ?? (ids.some((id) => copia.nodos.some((x) => x.id === id)) ? null : copia.nodos[j]);
    if (!suyo) return n;
    const colocado = colocadoPorAuto(l, n.id);
    const por_ = new Map();
    for (const k of suyo.items) {
      if (!puedeAnimar(n, k.prop, colocado) || T + k.t > fin + 1e-6) fuera++;
      else (por_.get(k.prop) || por_.set(k.prop, []).get(k.prop)).push({ t: T + k.t, v: k.de.ks[k.de.i].v, de: k.de });
    }
    for (const [prop, puestos] of por_) {
      n = conLista(n, prop, meter(clavesDe(n, prop), [], puestos, tol));
      for (const p of puestos) refs.push({ id: n.id, prop, t: r6(p.t) });
    }
    return n;
  });
  return { l: q, refs, fuera };
}
export const atajoClavesL = (l, refs, atajo) => conListas(l, refs, (ks, is) => ({ ks: is.reduce((a, i) => ponerAtajo(a, i, atajo), ks) })).l;
export const moverTiradorL = (l, ref, lado, p) => conListas(l, [ref], (ks, is) => ({ ks: is.reduce((a, i) => ponerLados(a, i, { [lado]: p }), ks) })).l;
/** El rombo de un campo: si todos tienen ahí un keyframe se quitan; si no, se ponen con lo que se ve. */
export function alternarClaves(l, ids, props, en) {
  const I = indice(l);
  const suyos = ids.filter((id) => I.has(id)).map((id) => [id, props.filter((p) => tieneClave(I.get(id).n, p) || puedeAnimar(I.get(id).n, p, colocadoPorAuto(l, id)))]);
  const hay = (n, p) => claveCerca(clavesDe(n, p), en.T, en.tol) >= 0;
  const todos = suyos.every(([id, ps]) => ps.every((p) => hay(I.get(id).n, p))) && suyos.some(([, ps]) => ps.length);
  return cambiarNodos(l, suyos.map((x) => x[0]), (n) => {
    const colocado = colocadoPorAuto(l, n.id);
    for (const p of suyos.find((x) => x[0] === n.id)[1]) {
      if (todos) n = quitarClavesNodo(n, p, [claveCerca(clavesDe(n, p), en.T, en.tol)], en.T, colocado);
      else if (p === 'opacidad' && !tieneClave(n, p)) n = ponerClaveNodo(poner(n, { opacidad: undefined }), p, en.T, n.opacidad ?? 1, en.tol);
      else if (!hay(n, p)) n = ponerClaveNodo(n, p, en.T, valorNodo(n, p, en.T), en.tol);
    }
    return n;
  });
}
/** Pone el valor de una propiedad que solo existe como keyframe (escala, trazado) o que se escribe a mano. `fn(ahora)`. */
export const ponerValorEn = (l, ids, prop, fn, en) => cambiarNodos(l, ids, (n) => (puedeAnimar(n, prop) || tieneClave(n, prop) ? ponerClaveNodo(n, prop, en.T, fn(valorNodo(n, prop, en.T)), en.tol) : n));
/** El keyframe anterior (-1) o el siguiente (1) a `T` entre esas propiedades de esos nodos, o null. */
export function claveVecina(nodos, props, T, d, tol = 1e-4) {
  let r = null;
  for (const n of nodos) for (const p of props ?? propsConClavesNodo(n)) for (const k of clavesDe(n, p)) if ((k.t - T) * d > tol && (r === null || (k.t - r) * d < 0)) r = k.t;
  return r;
}
