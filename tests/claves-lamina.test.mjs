// Keyframes de los elementos de un diseño (shared/claves-lamina.mjs y shared/pose-lamina.mjs): cuánto vale cada cosa,
// dónde cae cada nodo, qué fotogramas son iguales, cambiar en un instante y lo que pasa al cortar el clip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../shared/lamina.mjs';
import * as P from '../shared/pose-lamina.mjs';
import { aplicarVelocidad, fuenteEn, normalizarProyecto, partir, proyectoVacio, quitarRangos, sobrescribir, textosSiguen } from '../shared/modelo.mjs';
import { moverFuente } from '../shared/reemplazar.mjs';

const cerca = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const cercaP = (a, b, e = 1e-3) => a.forEach((x, i) => cerca(x, b[i], e));
const rect = (id, x, y, ancho, alto, mas = {}) => L.crearNodo('rect', { id, x, y, ancho, alto, ...mas });
const con = (...nodos) => ({ v: 1, ancho: 1000, alto: 1000, nodos });
const k = (t, v, curva) => ({ t, v, ...(curva ? { curva } : {}) });
const en = (T, graba = false) => ({ T, graba, tol: 0.5 / 30 });
const DUR = 4;
const sitio = (l, id, t = null, ini = 0) => {
  const x = L.indice(P.posar(l, t, DUR, ini)).get(id);
  return L.esquinasNodo(x.M, x.n);
};
const suma = (p, dx, dy) => p.map(([x, y]) => [x + dx, y + dy]);
const iguales = (a, b, e) => a.forEach((p, i) => cercaP(p, b[i], e));

test('valores: antes del primero, entre dos con cada curva y después del último', () => {
  const ks = [k(1, 0), k(2, 100, 'lineal'), k(3, 50, 'mantener'), k(4, 150, [0.2, 0, 0.8, 1])];
  assert.deepEqual([0, 1, 1.25, 2, 2.9, 3, 9].map((t) => L.valorClaves(ks, 'mx', t)), [0, 0, 25, 100, 100, 50, 150]);
  cerca(L.valorClaves(ks, 'mx', 3.5), 100);
  assert.equal(L.valorClaves([k(0, '#000000'), k(1, '#FF8000', 'lineal')], 'relleno', 0.5), '#804000');
  assert.deepEqual(L.valorClaves([k(0, 10), k(1, [10, 20, 30, 40], 'lineal')], 'radio', 0.5), [10, 15, 20, 25]);
  assert.ok(L.valorClaves([k(0, 0), k(1, 1, [0.5, 3, 0.5, 3])], 'opacidad', 0.5) <= 1, 'los tiradores no se salen de lo posible');
  assert.equal(L.valorNodo(rect('a', 0, 0, 10, 10), 'escala', 1), 1);
});

test('la pose: se suma al diseño, gira y crece alrededor de su ancla, y los hijos van con su grupo', () => {
  const l = con(L.crearNodo('grupo', { id: 'g', x: 100, y: 100, ancho: 200, alto: 100, giro: 90, claves: { giro: [k(0, 0), k(2, 90, 'lineal')] }, hijos: [rect('a', 0, 0, 200, 100, { claves: { mx: [k(0, 0), k(2, 50, 'lineal')], escala: [k(0, 1), k(2, 2, 'lineal')] } })] }));
  assert.equal(P.posar(l, null, DUR), l, 'sin instante, el diseño');
  iguales(sitio(l, 'a', 0), sitio(l, 'a'));
  // En 2 s: el grupo a 180° y el hijo el doble de grande y 50 px hacia su derecha (que ahora es la izquierda).
  iguales(sitio(l, 'a', 2), [[350, 250], [-50, 250], [-50, 50], [350, 50]]);
  const c = con(rect('a', 100, 100, 100, 50, { ancla: [0, 0], claves: { escalaX: [k(0, 3)], giro: [k(0, 90)] } }));
  iguales(sitio(c, 'a', 1), [[100, 100], [100, 400], [50, 400], [50, 100]]);
  // La caja del grupo es, en ese instante, la de sus hijos.
  const g = P.posar(con(L.crearNodo('grupo', { id: 'g', ancho: 10, alto: 10, hijos: [rect('a', 0, 0, 10, 10, { claves: { mx: [k(0, 40)] } })] })), 1, DUR);
  cercaP(sitioDe(g, 'g')[0], [40, 0]);
  assert.equal(L.rutaEn(g, 45, 5)[1], 'a', 'el ratón toca donde se ve');
  assert.deepEqual(L.rutaEn(g, 5, 5), []);
});
const sitioDe = (l, id) => L.esquinasNodo(L.indice(l).get(id).M, L.indice(l).get(id).n);

test('el tamaño animado deja quieto el punto de anclaje; colores, radio y trazado', () => {
  const n = rect('a', 100, 100, 100, 50, { giro: 30, ancla: [0, 0.5], rellenos: [L.solido('#112233')], claves: { ancho: [k(0, 100), k(1, 300, 'lineal')], relleno: [k(0, '#FF0000')], u1: [k(0, 0), k(1, 1, 'lineal')] } });
  const l = con(n);
  const medio = (t) => { const e = sitio(l, 'a', t); return [(e[0][0] + e[3][0]) / 2, (e[0][1] + e[3][1]) / 2]; };
  cercaP(medio(0), medio(1));
  const p = P.poseDe(n, null, 0.5, DUR, 1000, 1000, 0);
  assert.deepEqual([p.n.ancho, p.n.rellenos[0].color, p.u0, p.u1], [200, '#FF0000', 0, 0.5]);
  // Con una entrada que también dibuja, manda lo que menos enseña.
  const b = P.poseDe({ ...n, bordes: [L.solido('#FFFFFF')], anima: { entra: { tipo: 'dibuja', dur: 1, curva: 'lineal' } } }, null, 0.25, DUR, 1000, 1000, 0);
  cerca(b.u1, 0.25, 1e-3);
});

test('sin keyframes, la entrada y la salida dan los números de siempre', () => {
  const n = rect('a', 10, 20, 100, 50, { giro: 20, anima: { entra: { tipo: 'pop', dur: 0.5 } } });
  const e = L.estadoNodo(L.pasosDe(n, null), 0.2, DUR, 1000, 1000);
  const M = L.por([1, 0, 0, 1, e.dx, e.dy], L.por(L.matrizNodo(n), [e.s, 0, 0, e.s, 50 - e.s * 50, 25 - e.s * 25]));
  assert.deepEqual(P.poseDe(n, null, 0.2, DUR, 1000, 1000).M, M);
  assert.equal(P.poseDe(n, null, 2, DUR, 1000, 1000), null);
});

test('fotogramas iguales: en los ratos quietos el instante no cambia y se ve lo mismo que en el suyo', () => {
  const ini = 0.7;
  const n = L.crearNodo('grupo', {
    id: 'g', ancho: 100, alto: 100, escalona: { paso: 0.2, entra: { tipo: 'sube', dur: 0.3 }, sale: { tipo: 'fundido', dur: 0.4 } },
    hijos: [rect('a', 0, 0, 50, 50, { claves: { mx: [k(1.7, 0), k(2.2, 100), k(2.8, 100), k(3, 20, 'mantener')], relleno: [k(1, '#000000'), k(1.5, '#FFFFFF')] } }), rect('b', 50, 50, 50, 50)],
  });
  const l = con(n);
  const de = (t) => JSON.stringify(P.posar(l, t, DUR, ini));
  let quietos = 0;
  for (let f = 0; f < 240; f++) {
    const t = f / 60;
    const q = P.instanteDe(n, null, t, DUR, ini);
    assert.equal(de(q), de(t), `a los ${t} s`);
    if (q !== t) quietos++;
  }
  assert.ok(quietos > 100, `${quietos} fotogramas repetidos`);
  assert.deepEqual(L.tramoQuieto(n, null, DUR)[0], Infinity, 'con keyframes nunca se da por «en su sitio»');
  assert.equal(L.tieneAnima(con(rect('z', 0, 0, 1, 1, { claves: { mx: [k(0, 5)] } }))), true);
});

test('mover, girar y estirar: al diseño si no se anima, al keyframe si sí, y siempre donde se ve', () => {
  // Un grupo girado que además gira y crece, con un hijo que ya se mueve y otro que no.
  const l = con(L.crearNodo('grupo', { id: 'g', x: 200, y: 200, ancho: 300, alto: 200, giro: 25, claves: { giro: [k(0, 0), k(2, 40)], escala: [k(0, 1), k(2, 1.5)] }, hijos: [rect('a', 0, 0, 100, 60, { claves: { mx: [k(0, 0), k(2, 80)], my: [k(0, 0), k(2, 10)] } }), rect('b', 200, 100, 100, 100, { giro: 10 })] }));
  const t = 1.3;
  const lp = P.posar(l, t, DUR);
  for (const [graba, ids] of [[false, ['a']], [false, ['b']], [true, ['b']], [false, ['a', 'b']]]) {
    const q = P.moverEn(l, lp, ids, 37, -12, en(t, graba));
    for (const id of ids) iguales(sitio(q, id, t), suma(sitio(l, id, t), 37, -12), 1e-2);
    assert.equal(L.buscar(q, 'g'), L.buscar(q, 'g'));
    assert.equal(!!L.buscar(q, 'b').claves, graba);
    if (ids[0] === 'a') {
      assert.equal(L.buscar(q, 'a').x, 0, 'el diseño no se toca');
      assert.equal(L.buscar(q, 'a').claves.mx.length, 3);
      iguales(sitio(q, 'a', 0), sitio(l, 'a', 0));
    }
  }
  // Girar alrededor de su ancla: no se mueve de sitio.
  for (const graba of [false, true]) {
    const c = P.centroGiro(lp, ['b']);
    const q = P.girarEn(l, lp, ['b'], 30, c, en(t, graba));
    cercaP(P.centroGiro(P.posar(q, t, DUR), ['b']), c, 1e-2);
    assert.deepEqual([L.buscar(q, 'b').giro, L.buscar(q, 'b').claves?.giro?.[0].v], graba ? [10, 30] : [40, undefined]);
  }
  // Estirar sin keyframes de escala: la esquina contraria, quieta en la pantalla, y la que se tira sigue al ratón.
  const antes = sitio(l, 'b', t);
  const q = P.estirarEn(l, lp, ['b'], 1, 1, 30, 20, {}, en(t));
  cercaP(sitio(q, 'b', t)[0], antes[0], 1e-2);
  cercaP(sitio(q, 'b', t)[2], [antes[2][0] + 30, antes[2][1] + 20], 1e-2);
  assert.ok(L.buscar(q, 'b').ancho !== 100 && !L.buscar(q, 'b').claves);
  // Grabando: crece alrededor del ancla y el asa sigue al ratón igual.
  const r = P.estirarEn(l, lp, ['b'], 1, 1, 30, 20, {}, en(t, true));
  cercaP(sitio(r, 'b', t)[2], [antes[2][0] + 30, antes[2][1] + 20], 2e-2);
  assert.deepEqual([L.buscar(r, 'b').ancho, Object.keys(L.buscar(r, 'b').claves)], [100, ['escalaX', 'escalaY']]);
  // El grupo que se mueve, por una esquina de su caja de ahora.
  const e0 = sitio(l, 'g', t);
  const g = P.estirarEn(l, lp, ['g'], 0, 0, -25, 10, {}, en(t));
  assert.deepEqual(Object.keys(L.buscar(g, 'g').claves).sort(), ['escala', 'escalaX', 'escalaY', 'giro']);
  cercaP(sitio(g, 'g', t)[0], [e0[0][0] - 25, e0[0][1] + 10], 0.1);
  // Varios a la vez: la caja de todos.
  const m = P.estirarEn(l, lp, ['a', 'b'], 1, 0.5, 40, 0, { proporcion: true }, en(t));
  assert.ok(L.cajaDe(P.posar(m, t, DUR), ['a', 'b']).w > L.cajaDe(lp, ['a', 'b']).w + 20);
});

test('un grupo cuyos hijos se mueven se estira por su caja de ahora y su lado contrario no se mueve', () => {
  const l = con(L.crearNodo('grupo', { id: 'g', x: 100, y: 100, ancho: 200, alto: 100, hijos: [rect('a', 0, 0, 100, 100, { claves: { mx: [k(0, 0), k(2, 300, 'lineal')] } }), rect('b', 100, 0, 100, 100)] }));
  const lp = P.posar(l, 1, DUR);
  const antes = sitioDe(lp, 'g');
  cercaP([antes[0][0], antes[1][0]], [200, 350]);
  const q = P.posar(P.estirarEn(l, lp, ['g'], 1, 0.5, 150, 0, {}, en(1)), 1, DUR);
  const ahora = sitioDe(q, 'g');
  cercaP([ahora[0][0], ahora[1][0]], [200, 500]);
});

test('los campos: lo que se escribe es lo que se ve, y va a donde toca', () => {
  const l = con(rect('a', 100, 100, 100, 50, { opacidad: 0.5, giro: 10, claves: { mx: [k(0, 0), k(2, 100, 'lineal')] } }));
  const v = P.vistaNodo(L.buscar(l, 'a'), 1);
  assert.deepEqual([v.x, v.y, v.giro, v.opacidad], [150, 100, 10, 0.5]);
  const pon = (cambios, graba = false, T = 1, de = l) => L.buscar(P.cambiarEnVista(de, ['a'], en(T, graba), (n) => L.poner(n, cambios)), 'a');
  let n = pon({ x: 170, y: 130 });
  assert.deepEqual([n.x, n.y, n.claves.mx.map((x) => x.v), n.claves.my], [100, 130, [0, 70, 100], undefined]);
  n = pon({ y: 130 }, true);
  assert.deepEqual([n.y, n.claves.my], [100, [{ t: 1, v: 30 }]]);
  // Opacidad: el primer keyframe se queda con la del diseño, y los números son los que se ven.
  n = pon({ opacidad: 0.2 }, true);
  assert.deepEqual([n.opacidad, n.claves.opacidad], [undefined, [{ t: 1, v: 0.2 }]]);
  assert.equal(pon({ opacidad: 0.2 }).opacidad, 0.2);
  n = pon({ giro: 370 }, true);
  assert.deepEqual([n.giro, n.claves.giro[0].v], [10, 360], 'más de una vuelta');
  n = pon({ rellenos: [L.solido('#00FF00', 0.4)], radio: 12, ancho: 300 }, true);
  assert.deepEqual([n.rellenos, n.claves.relleno[0].v, n.radio, n.claves.radio[0].v, n.ancho, n.claves.ancho[0].v], [[L.solido('#D9D9D9', 0.4)], '#00FF00', undefined, 12, 100, 300]);
  // Lo que no se anima cambia el diseño aunque se esté grabando, y quitar el color quita sus keyframes.
  const c = con(n);
  assert.equal(pon({ nombre: 'Z' }, true, 1, c).nombre, 'Z');
  assert.equal(pon({ rellenos: [] }, false, 1, c).claves.relleno, undefined);
  assert.equal(P.cambiarEnVista(l, ['a'], en(null), (x) => ({ ...x, x: 5 })).nodos[0].x, 5);
  // En un auto layout el tamaño es del marco: cambia el diseño.
  const a = con(L.crearNodo('marco', { id: 'm', auto: { ...L.AUTO_DEF }, hijos: [rect('a', 0, 0, 10, 10)] }));
  assert.equal(L.buscar(P.cambiarEnVista(a, ['a'], en(1, true), (x) => ({ ...x, ancho: 40 })), 'a').ancho, 40);
});

test('el rombo de un campo pone y quita, y el último deja lo que se veía', () => {
  let l = con(rect('a', 10, 10, 10, 10, { opacidad: 0.4 }), L.crearNodo('texto', { id: 't' }));
  l = P.alternarClaves(l, ['a', 't'], ['radio'], en(1));
  assert.deepEqual([L.buscar(l, 'a').claves, L.buscar(l, 't').claves], [{ radio: [{ t: 1, v: 0 }] }, undefined], 'un texto no tiene radio');
  l = P.alternarClaves(l, ['a'], ['mx', 'opacidad'], en(1));
  l = P.cambiarEnVista(l, ['a'], en(2), (n) => ({ ...n, x: n.x + 90 }));
  assert.deepEqual([L.buscar(l, 'a').claves.opacidad[0].v, L.buscar(l, 'a').opacidad], [0.4, undefined]);
  l = P.borrarClavesL(l, [{ id: 'a', prop: 'mx', t: 1 }, { id: 'a', prop: 'opacidad', t: 1 }], 2);
  assert.deepEqual([L.buscar(l, 'a').claves.mx, L.buscar(l, 'a').opacidad], [[{ t: 2, v: 90 }], 0.4]);
  l = P.borrarClavesL(l, [{ id: 'a', prop: 'mx', t: 2 }], 2);
  assert.deepEqual([L.buscar(l, 'a').x, Object.keys(L.buscar(l, 'a').claves)], [100, ['radio']]);
});

test('la línea de tiempo: mover, duplicar, copiar y pegar se llevan sus curvas', () => {
  const l = con(rect('a', 0, 0, 10, 10, { claves: { mx: [k(0, 0), k(1, 100, [0.1, 0, 0.2, 1]), k(2, 50, 'mantener')], giro: [k(1, 45)] } }), rect('b', 0, 0, 10, 10), L.crearNodo('texto', { id: 't' }));
  const r = (prop, t, id = 'a') => ({ id, prop, t });
  let q = P.moverClavesL(l, [r('mx', 1), r('giro', 1)], 0.5);
  assert.deepEqual([L.buscar(q.l, 'a').claves.mx.map((x) => x.t), L.buscar(q.l, 'a').claves.giro[0].t, q.refs.map((x) => x.t)], [[0, 1.5, 2], 1.5, [1.5, 1.5]]);
  assert.deepEqual(L.buscar(q.l, 'a').claves.mx[1].curva, [0.1, 0, 0.2, 1]);
  q = P.moverClavesL(l, [r('mx', 1)], 1);
  assert.deepEqual(L.buscar(q.l, 'a').claves.mx.map((x) => [x.t, x.v]), [[0, 0], [2, 100]], 'encima de otro, lo cambia');
  q = P.moverClavesL(l, [r('mx', 1)], 0.5, { copiar: true, dv: 5 });
  assert.deepEqual(L.buscar(q.l, 'a').claves.mx.map((x) => [x.t, x.v]), [[0, 0], [1, 100], [1.5, 105], [2, 50]]);
  assert.equal(P.moverClavesL(l, [r('mx', 1)], 0).l, l);
  assert.equal(P.limitarMover([r('mx', 0), r('mx', 1)], -0.5, 0, 4), 0);
  const c = P.copiarClavesL(l, [r('mx', 1), r('mx', 2), r('giro', 1)]);
  q = P.pegarClavesL(l, c, ['b'], 3, 4);
  assert.deepEqual([L.buscar(q.l, 'b').claves.mx.map((x) => x.t), L.buscar(q.l, 'b').claves.giro[0].t, q.fuera], [[3, 4], 3, 0]);
  assert.equal(L.buscar(q.l, 'b').claves.mx[1].curva, 'mantener');
  assert.equal(P.pegarClavesL(l, c, ['b'], 3.5, 4).fuera, 1);
  assert.deepEqual(L.buscar(P.atajoClavesL(l, [r('mx', 0), r('mx', 1)], 'lineal'), 'a').claves.mx.map((x) => x.curva), [undefined, 'lineal', 'lineal']);
  assert.deepEqual(L.buscar(P.moverTiradorL(l, r('mx', 1), 'entra', [0.5, 1]), 'a').claves.mx[1].curva, [0.1, 0, 0.5, 1]);
  assert.deepEqual([P.claveVecina([L.buscar(l, 'a')], null, 1, 1), P.claveVecina([L.buscar(l, 'a')], ['giro'], 1, -1)], [2, null]);
});

test('la trayectoria: sus puntos caen donde se ve el elemento y se mueven sueltos', () => {
  const l = con(L.crearNodo('grupo', { id: 'g', x: 100, y: 100, ancho: 200, alto: 100, giro: 90, hijos: [rect('a', 0, 0, 100, 100, { claves: { mx: [k(0, 0), k(1, 100)] } }), rect('b', 100, 0, 100, 100)] }));
  const lp = P.posar(l, 0, DUR);
  const tr = P.trayectoria(l, lp, 'a', 30);
  assert.deepEqual([tr.claves.length, tr.linea.length], [2, 31]);
  cercaP(tr.claves[1].p, P.centroGiro(P.posar(l, 1, DUR), ['a']));
  const q = P.moverTrayectoria(l, lp, 'a', 1, 30, 0);
  cercaP(P.centroGiro(P.posar(q, 1, DUR), ['a']), [tr.claves[1].p[0] + 30, tr.claves[1].p[1]]);
  iguales(sitio(q, 'a', 0), sitio(l, 'a', 0));
  assert.equal(P.trayectoria(l, lp, 'b', 30), null);
});

test('cambiar de padre, agrandar el grupo y pasar a trazado no estropean la animación', () => {
  const claves = { mx: [k(0, 0), k(1, 100)], my: [k(1, 40)], ancho: [k(0, 100), k(1, 50)], radio: [k(0, 5)] };
  const l = con(rect('a', 100, 100, 100, 50, { claves }), L.crearNodo('marco', { id: 'm', x: 400, y: 400, ancho: 300, alto: 300, giro: 90, hijos: [] }));
  const q = L.llevar(l, ['a'], 'm');
  for (const t of [0, 1]) iguales(sitio(q, 'a', t), sitio(l, 'a', t), 1e-2);
  const [g, id] = L.agrupar(l, ['a', 'm']);
  const h = L.cambiarNodos(g, [id], (n) => L.redimensionar(n, n.ancho * 2, n.alto * 2));
  assert.deepEqual([L.buscar(h, 'a').claves.mx[1].v, L.buscar(h, 'a').claves.ancho[1].v, L.buscar(h, 'a').claves.radio[0].v], [200, 100, 5]);
  assert.equal(L.aTrazado(L.buscar(l, 'a')).claves.radio, undefined);
  // Llevarlo a un grupo que se está moviendo: no salta en ese instante.
  const mv = con(rect('a', 100, 100, 100, 50), L.crearNodo('marco', { id: 'm', x: 400, y: 400, ancho: 300, alto: 300, claves: { giro: [k(0, 30)], mx: [k(0, 20)] }, hijos: [] }));
  const lp = P.posar(mv, 1, DUR);
  const s = P.llevarEn(mv, lp, ['a'], 'm', Infinity, (d) => P.posar(d, 1, DUR));
  assert.equal(L.indice(s).get('a').padre, 'm');
  iguales(sitio(s, 'a', 1), sitio(mv, 'a', 1), 1e-2);
});

test('una línea y el punto de anclaje, en un instante', () => {
  const l = con(L.crearNodo('linea', { id: 'l', x: 100, y: 100, ancho: 100, claves: { escala: [k(0, 2)], giro: [k(0, 90)] } }));
  const lp = P.posar(l, 1, DUR);
  const q = P.ponerExtremosEn(l, lp, 'l', [10, 10], [10, 210], en(1));
  cercaP(L.extremos(P.posar(q, 1, DUR), 'l').flat(), [10, 10, 10, 210], 1e-2);
  assert.equal(L.buscar(q, 'l').ancho, 100, 'lo que ya la estira la escala no se cuenta dos veces');
  const a = P.ponerAnclaEn(con(rect('a', 0, 0, 100, 100)), con(rect('a', 0, 0, 100, 100)), 'a', [2, 51], en(null), 3);
  assert.deepEqual(L.buscar(a, 'a').ancla, [0, 0.5]);
  // Girado y ampliado: el ancla va a la esquina que se ve y el elemento no se mueve en ese instante.
  const g = con(rect('a', 100, 100, 100, 60, { claves: { giro: [k(0, 40)], escala: [k(0, 2)], ancho: [k(0, 150)] } }));
  const antes = sitio(g, 'a', 1);
  const h = P.ponerAnclaEn(g, P.posar(g, 1, DUR), 'a', suma([antes[1]], 1, 1)[0], en(1), 4);
  assert.deepEqual(L.buscar(h, 'a').ancla, [1, 0]);
  iguales(sitio(h, 'a', 1), antes, 1e-2);
  cercaP(P.centroGiro(P.posar(h, 1, DUR), ['a']), antes[1], 1e-2);
});

test('normalizarLamina limpia los keyframes: en orden, números de verdad, propiedades que tocan y con un tope', () => {
  const sucio = {
    nodos: [
      { tipo: 'rect', id: 'a', ancla: [1e9, 0], claves: { mx: [k(2, 5), k(1, 3, [9, 'x', 0.5, 99]), k(NaN, 1), { t: 1.5 }, null, k(1, 4, 'explota')], opacidad: [k(0, 7)], relleno: [k(0, 'url(http://malo)'), k(1, '#abc')], radio: [k(0, [1, 2, 3, 4]), k(1, [1])], __proto__: { x: 1 }, malo: [k(0, 1)], u0: 'no' } },
      { tipo: 'texto', id: 't', ancla: [0.5, 0.5], claves: { radio: [k(0, 1)], ancho: [k(0, 1)] } },
      { tipo: 'grupo', id: 'g', claves: 7, hijos: [] },
    ],
  };
  const l = L.normalizarLamina(sucio);
  const [a, t, g] = l.nodos;
  assert.deepEqual(a.claves, { mx: [{ t: 1, v: 4 }, { t: 2, v: 5 }], opacidad: [{ t: 0, v: 1 }], radio: [{ t: 0, v: [1, 2, 3, 4] }], relleno: [{ t: 0, v: '#000000' }, { t: 1, v: '#AABBCC' }] });
  assert.deepEqual([a.ancla, t.claves, t.ancla, g.claves], [[100, 0], undefined, undefined, undefined]);
  const copia = JSON.parse(JSON.stringify(l));
  assert.deepEqual(L.normalizarLamina(copia), copia, 'limpiar dos veces da lo mismo');
  const muchas = L.normalizarLamina({ nodos: Array.from({ length: 60 }, () => ({ tipo: 'rect', claves: { mx: Array.from({ length: 5000 }, (_, i) => k(i / 100, i)) } })) });
  assert.equal(muchas.nodos.reduce((s, n) => s + (n.claves?.mx.length ?? 0), 0), 40000);
});

test('recortar, cortar y quitar trozos del clip deja cada keyframe en su segundo del montaje', () => {
  const p = proyectoVacio('x');
  const pista = p.pistas.find((t) => t.tipo === 'texto').id;
  p.clips = [{ id: 'c', medio: '', pista, start: 10, in: 0, dur: 4, grafico: { tipo: 'diseno', datos: {}, lamina: { nodos: [{ id: 'a', tipo: 'rect', x: 0, y: 0, ancho: 10, alto: 10, claves: { mx: [k(0, 0), k(4, 400, 'lineal')] } }] } } }];
  const c = normalizarProyecto(p).clips[0];
  /** Dónde está el rectángulo en el segundo `t` del montaje. */
  const x = (clip, t) => P.poseDe(clip.grafico.lamina.nodos[0], null, t - clip.start, clip.dur, 1080, 1920, clip.in).M[4];
  cerca(x(c, 13), 300);
  const [i, d] = partir(c, 12);
  cerca(x(i, 11), 100);
  cerca(x(d, 13), 300);
  const izq = { ...c, start: 11, in: fuenteEn(c, 1), dur: 3 };
  cerca(x(izq, 13), 300);
  const alargado = { ...c, start: 9, in: fuenteEn(c, -1), dur: 5 };
  cerca(x(normalizarProyecto({ ...p, clips: [alargado] }).clips[0], 13), 300);
  cerca(x(moverFuente(alargado, 1), 13), 300);
  assert.deepEqual(sobrescribir([c], pista, 11, 12).map((q) => [q.start, x(q, q.start)]), [[10, 0], [12, 200]]);
  const r = quitarRangos([c], [[11, 12]], new Set([pista]));
  assert.deepEqual(r.map((q) => [q.start, x(q, q.start)]), [[10, 0], [11, 200]]);
});

test('si cambia la velocidad del vídeo de debajo, los keyframes siguen sobre los mismos momentos', () => {
  const p = proyectoVacio('x');
  p.medios = { m: { tipo: 'video', duracion: 60 } };
  const pista = p.pistas.find((t) => t.tipo === 'texto').id;
  const lamina = { nodos: [L.crearNodo('grupo', { id: 'g', hijos: [rect('a', 0, 0, 10, 10, { claves: { mx: [k(1, 0), k(2, 50, 'lineal')] } })] })] };
  p.clips = [{ id: 'V', medio: 'm', pista: 'v1', start: 0, in: 5, dur: 6 }, { id: 'd', medio: '', pista, start: 1, in: 1, dur: 3, grafico: { tipo: 'diseno', datos: {}, lamina } }];
  const lento = aplicarVelocidad(p.clips, new Set(['V']), { forma: 'constante', factor: 0.5 }, { fps: 30, duracionMedio: () => 60 });
  const d = textosSiguen(p.clips, lento, p.pistas, { fps: 30 }).find((c) => c.id === 'd');
  assert.deepEqual([d.start, d.dur, d.grafico.lamina.nodos[0].hijos[0].claves.mx.map((x) => x.t)], [2, 6, [1, 3]]);
});
