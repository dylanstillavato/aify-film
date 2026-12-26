// Diseños desde cero (shared/lamina.mjs y shared/trazos.mjs): el árbol, las cajas giradas, grupos, auto layout,
// restricciones, imanes, trazados, tiempos de la animación y la limpieza de lo que llega de fuera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../shared/lamina.mjs';
import { sinIncluidosSueltos } from '../shared/incluidos.mjs';
import { normalizarProyecto, partir, proyectoVacio } from '../shared/modelo.mjs';

const cerca = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const cercaP = (a, b, e = 1e-3) => a.forEach((x, i) => cerca(x, b[i], e));
const rect = (id, x, y, ancho, alto, mas = {}) => L.crearNodo('rect', { id, x, y, ancho, alto, ...mas });
const con = (...nodos) => ({ v: 1, ancho: 1000, alto: 1000, nodos });
const sitio = (l, id) => L.esquinasNodo(L.indice(l).get(id).M, L.buscar(l, id));

test('el árbol: buscar, cambiar sin tocar lo demás, meter, quitar y ordenar', () => {
  const l = con(rect('a', 0, 0, 10, 10), L.crearNodo('marco', { id: 'm', hijos: [rect('b', 5, 5, 10, 10), rect('c', 20, 5, 10, 10)] }));
  assert.equal(L.buscar(l, 'c').x, 20);
  assert.deepEqual(L.indice(l).get('c').ruta, ['m', 'c']);
  const l2 = L.cambiarProps(l, ['b'], { x: 50 });
  assert.equal(L.buscar(l2, 'b').x, 50);
  assert.equal(L.buscar(l, 'b').x, 5, 'el de antes no cambia');
  assert.equal(l2.nodos[0], l.nodos[0], 'lo que no cambia es el mismo objeto');
  assert.equal(L.cambiarNodos(l, ['b'], (n) => n), l, 'sin cambios, el mismo documento');
  assert.equal(L.buscar(L.quitar(l, ['m']), 'b'), null);
  assert.deepEqual(L.raices(l, ['b', 'm']), ['m'], 'lo de dentro de otro elegido no cuenta');
  assert.deepEqual(L.ordenar(l, ['a'], 'frente').nodos.map((n) => n.id), ['m', 'a']);
  assert.deepEqual(L.ordenar(l, ['c'], 'detras').nodos[1].hijos.map((n) => n.id), ['c', 'b']);
  assert.equal(L.contar(l.nodos), 4);
});

test('cambiar de padre no mueve nada en la pantalla, ni con giros ni con espejos', () => {
  const l = con(
    L.crearNodo('marco', { id: 'm', x: 100, y: 200, ancho: 300, alto: 200, giro: 30, hijos: [rect('b', 40, 50, 60, 20, { giro: 15 })] }),
    L.crearNodo('marco', { id: 'q', x: 500, y: 100, ancho: 200, alto: 200, giro: -70, espejoX: true, hijos: [] }),
  );
  const antes = sitio(l, 'b');
  for (const padre of [null, 'q']) sitio(L.llevar(l, ['b'], padre), 'b').forEach((p, i) => cercaP(p, antes[i]));
  assert.equal(L.llevar(l, ['m'], 'm'), l, 'un marco no puede meterse en sí mismo');
});

test('agrupar y desagrupar dejan todo donde estaba, y el grupo sigue a sus hijos aunque esté girado', () => {
  let l = con(rect('a', 100, 100, 50, 50, { giro: 20 }), rect('b', 300, 250, 80, 30), rect('z', 0, 0, 5, 5));
  const antes = ['a', 'b'].map((id) => sitio(l, id));
  let [g, id] = L.agrupar(l, ['a', 'b']);
  ['a', 'b'].forEach((x, i) => sitio(g, x).forEach((p, j) => cercaP(p, antes[i][j])));
  g = L.girar(g, [id], 33);
  const girados = ['a', 'b'].map((x) => sitio(g, x));
  // Un hijo se mueve: la caja del grupo cambia y los demás no se mueven.
  let m = L.colocar(L.mover(g, ['b'], 40, -10), null);
  sitio(m, 'a').forEach((p, j) => cercaP(p, girados[0][j]));
  sitio(m, 'b').forEach((p, j) => cercaP(p, [girados[1][j][0] + 40, girados[1][j][1] - 10]));
  const k = L.buscar(m, id);
  const dentro = L.cajaDePuntos(k.hijos.flatMap((c) => L.esquinasNodo(L.matrizNodo(c), c)));
  cercaP([dentro.x, dentro.y, dentro.w, dentro.h], [0, 0, k.ancho, k.alto]);
  const [s, sueltos] = L.desagrupar(m, [id]);
  assert.deepEqual(sueltos.sort(), ['a', 'b']);
  sitio(s, 'a').forEach((p, j) => cercaP(p, girados[0][j]));
  assert.equal(L.sinGruposVacios(L.quitar(m, ['a', 'b'])).nodos.length, 1, 'el grupo vacío se va');
});

test('estirar un nodo girado deja quieta la esquina contraria; con ⌥, el centro; con ⇧, la proporción', () => {
  const l = con(rect('a', 100, 100, 200, 100, { giro: 40 }));
  const antes = sitio(l, 'a');
  const r = L.estirar(l, ['a'], 1, 1, 30, 50);
  cercaP(sitio(r, 'a')[0], antes[0]);
  cercaP(sitio(r, 'a')[2], [antes[2][0] + 30, antes[2][1] + 50]);
  const c = L.estirar(l, ['a'], 1, 0.5, 20, 0, { centro: true });
  cercaP(L.centroDe(c, ['a']), L.centroDe(l, ['a']));
  const p = L.buscar(L.estirar(l, ['a'], 0, 0, -50, -10, { proporcion: true }), 'a');
  cerca(p.ancho / p.alto, 2);
  assert.ok(L.buscar(L.estirar(l, ['a'], 1, 1, -900, -900), 'a').ancho >= 1, 'no se da la vuelta');
});

test('varios a la vez se estiran y giran como un bloque', () => {
  const l = con(rect('a', 0, 0, 100, 100), rect('b', 100, 100, 100, 100));
  const e = L.estirar(l, ['a', 'b'], 1, 1, 200, 0);
  cercaP(Object.values(L.cajaDe(e, ['a', 'b'])), [0, 0, 400, 200]);
  cercaP(Object.values(L.cajaMundo(e, 'b')), [200, 100, 200, 100]);
  const g = L.girar(l, ['a', 'b'], 90);
  cercaP(Object.values(L.cajaMundo(g, 'a')), [100, 0, 100, 100]);
  assert.equal(L.buscar(g, 'a').giro, 90);
  const v = L.voltear(l, ['a', 'b'], 'h');
  cercaP(Object.values(L.cajaMundo(v, 'a')), [100, 0, 100, 100]);
  assert.equal(L.buscar(v, 'a').espejoX, true);
});

test('un grupo estira a sus hijos y un marco los coloca según sus restricciones', () => {
  const g = L.crearNodo('grupo', { id: 'g', ancho: 100, alto: 100, hijos: [rect('a', 50, 0, 50, 100)] });
  const G = L.redimensionar(g, 300, 50).hijos[0];
  cercaP([G.x, G.y, G.ancho, G.alto], [150, 0, 150, 50]);
  const m = L.crearNodo('marco', { id: 'm', ancho: 100, alto: 100, hijos: [rect('i', 10, 10, 20, 20), rect('d', 70, 70, 20, 20, { fijaX: 'fin', fijaY: 'fin' }), rect('t', 10, 40, 80, 10, { fijaX: 'ambos' }), rect('c', 40, 40, 20, 20, { fijaX: 'centro', fijaY: 'centro' }), rect('e', 50, 0, 50, 10, { fijaX: 'escala' })] });
  const h = Object.fromEntries(L.redimensionar(m, 200, 150).hijos.map((c) => [c.id, [c.x, c.y, c.ancho, c.alto]]));
  assert.deepEqual(h, { i: [10, 10, 20, 20], d: [170, 120, 20, 20], t: [10, 40, 180, 10], c: [90, 65, 20, 20], e: [100, 0, 100, 10] });
  const k = L.escalado2({ ...g, hijos: [L.crearNodo('texto', { id: 'x', tam: 40, x: 10 })] }, 2);
  assert.deepEqual([k.ancho, k.hijos[0].tam, k.hijos[0].x], [200, 80, 20]);
});

test('auto layout: márgenes, huecos, contenido, llenar y repartir', () => {
  const medir = (n) => ({ ancho: n.modo === 'ancho' ? n.texto.length * 10 : n.ancho, alto: n.modo === 'ancho' ? 20 : Math.ceil((n.texto.length * 10) / n.ancho) * 20 });
  const m = (auto, hijos, mas = {}) => con(L.crearNodo('marco', { id: 'm', ancho: 300, alto: 100, hijos, auto: { ...L.AUTO_DEF, ...auto }, ...mas }));
  let l = L.colocar(m({ dir: 'v', hueco: 8, relleno: [10, 20, 30, 40] }, [rect('a', 0, 0, 100, 50), L.crearNodo('texto', { id: 't', texto: 'doce letras!' })]), medir);
  let n = L.buscar(l, 'm');
  assert.deepEqual([n.ancho, n.alto], [40 + 120 + 20, 10 + 50 + 8 + 20 + 30]);
  assert.deepEqual([n.hijos[1].x, n.hijos[1].y, n.hijos[1].ancho], [40, 68, 120]);
  assert.equal(L.colocar(l, medir), l, 'colocado otra vez, el mismo');
  l = L.colocar(m({ dir: 'h', hueco: 10, ancho: 'fijo', alto: 'fijo', cruz: 'centro' }, [rect('a', 0, 0, 50, 20), rect('b', 0, 0, 50, 40, { llenaX: true })]), medir);
  n = L.buscar(l, 'm');
  assert.deepEqual(n.hijos.map((c) => [c.x, c.y, c.ancho]), [[10, 40, 50], [70, 30, 220]]);
  l = L.colocar(m({ ancho: 'fijo', alto: 'fijo', eje: 'entre', relleno: [0, 0, 0, 0] }, [rect('a', 0, 0, 50, 20), rect('b', 0, 0, 50, 20), rect('o', 5, 5, 9, 9, { suelto: true }), rect('c', 0, 0, 50, 20)]), medir);
  assert.deepEqual(L.buscar(l, 'm').hijos.map((c) => c.x), [0, 125, 5, 250]);
  // Un texto que llena se parte en líneas y el marco crece con él.
  l = L.colocar(m({ dir: 'v', ancho: 'fijo', relleno: [0, 0, 0, 0] }, [L.crearNodo('texto', { id: 't', texto: 'x'.repeat(45), llenaX: true })]), medir);
  assert.deepEqual([L.buscar(l, 't').ancho, L.buscar(l, 'm').alto], [300, 40]);
});

test('⇧A saca la dirección, el hueco y los márgenes de cómo están puestos', () => {
  const l = con(rect('b', 100, 150, 80, 20), rect('a', 100, 100, 80, 30));
  const [m, id] = L.conAuto(l, ['a', 'b']);
  const n = L.buscar(m, id);
  assert.deepEqual([n.auto.dir, n.auto.hueco, n.hijos.map((c) => c.id)], ['v', 20, ['a', 'b']]);
  const q = L.colocar(m, null);
  cercaP(sitio(q, 'a')[0], [100, 100]);
  cercaP(sitio(q, 'b')[0], [100, 150]);
  assert.equal(L.sitioEnAuto(q, id, ['a'], [120, 165]), 1);
  assert.equal(L.sitioEnAuto(q, id, ['a'], [120, 90]), 0);
});

test('alinear y distribuir', () => {
  const l = con(rect('a', 0, 0, 100, 10), rect('b', 130, 50, 50, 10), rect('c', 400, 90, 100, 10));
  assert.deepEqual(L.alinear(l, ['a', 'b', 'c'], 'der').nodos.map((n) => n.x), [400, 450, 400]);
  assert.equal(L.alinear(l, ['b'], 'centro').nodos[1].x, 475, 'uno solo, con el lienzo');
  const d = L.distribuir(l, ['a', 'b', 'c'], 'h');
  assert.deepEqual(d.nodos.map((n) => n.x), [0, 225, 400]);
  assert.equal(L.huecoEntre(d, ['a', 'b', 'c'], 'h'), 125);
  assert.deepEqual(L.distribuir(l, ['a', 'b', 'c'], 'h', 10).nodos.map((n) => n.x), [0, 110, 170]);
});

test('imanes: el borde más cercano dentro del margen, con su guía; y las distancias de ⌥', () => {
  const l = con(rect('a', 100, 100, 100, 100), rect('b', 0, 0, 50, 50));
  const r = L.imanes(l, ['b'], { x: 203, y: 480, w: 50, h: 50 }, 5);
  assert.deepEqual([r.dx, r.dy], [-3, -5]);
  assert.ok(r.guias.some((g) => g.eje === 'x' && g.en === 200));
  assert.deepEqual(L.imanes(l, ['b'], { x: 280, y: 710, w: 50, h: 50 }, 5).guias, []);
  assert.deepEqual(L.medidas({ x: 0, y: 0, w: 10, h: 10 }, { x: 30, y: 0, w: 10, h: 10 }).map((m) => [m.eje, m.px]), [['x', 20]]);
  assert.equal(L.medidas({ x: 10, y: 10, w: 10, h: 10 }, { x: 0, y: 0, w: 100, h: 100 }).length, 4);
});

test('qué hay debajo del ratón: formas de verdad, niveles, recorte y bloqueados', () => {
  const l = con(
    L.crearNodo('elipse', { id: 'e', x: 0, y: 0, ancho: 100, alto: 100 }),
    L.crearNodo('grupo', { id: 'g', x: 200, y: 200, ancho: 200, alto: 100, giro: 90, hijos: [rect('h', 0, 0, 100, 100), rect('i', 100, 0, 100, 100)] }),
    L.crearNodo('marco', { id: 'm', x: 500, y: 0, ancho: 100, alto: 100, recorta: true, rellenos: [], hijos: [rect('f', 50, 50, 200, 20)] }),
    rect('k', 0, 500, 50, 50, { bloqueado: true }),
  );
  assert.deepEqual(L.rutaEn(l, 5, 5), [], 'la esquina de la caja no es la elipse');
  assert.deepEqual(L.rutaEn(l, 50, 50), ['e']);
  // El grupo girado 90° alrededor de (300, 250): su mitad izquierda queda arriba.
  assert.deepEqual(L.rutaEn(l, 300, 180), ['g', 'h']);
  assert.deepEqual(L.rutaEn(l, 300, 320), ['g', 'i']);
  assert.deepEqual(L.rutaEn(l, 590, 60), ['m', 'f']);
  assert.deepEqual(L.rutaEn(l, 640, 60), [], 'lo que recorta el marco no se toca');
  assert.deepEqual(L.rutaEn(l, 25, 525), []);
  assert.equal(L.elegible(l, ['g', 'h'], []), 'g');
  assert.equal(L.elegible(l, ['g', 'h'], ['i']), 'h', 'dentro del grupo ya se elige a los hermanos');
  assert.equal(L.elegible(l, ['g', 'h'], [], true), 'h');
  assert.deepEqual(L.enRectangulo(l, { x: 240, y: 140, w: 20, h: 20 }), ['g']);
  assert.deepEqual(L.enRectangulo(l, { x: 40, y: 40, w: 220, h: 120 }, null, true), ['e', 'h']);
  assert.equal(L.marcoEn(l, 550, 50), 'm');
  assert.equal(L.marcoEn(l, 700, 50), null);
});

test('trazos: caja exacta, cortar a medida y puntas', () => {
  const c = L.trazoElipse(200, 100);
  const k = L.cajaTrazos(c);
  cercaP([k.x, k.y, k.w, k.h], [0, 0, 200, 100]);
  cerca(L.largo(L.trazoElipse(200, 200)), Math.PI * 200, 1);
  cerca(L.largo(L.cortar(c, 0.2, 0.7)) / L.largo(c), 0.5, 0.01);
  assert.equal(L.cortar(c, 0, 1), c);
  assert.deepEqual(L.cortar(c, 0.5, 0.5), []);
  assert.equal(L.aD(L.trazoRect(10, 20)), 'M0 0L10 0L10 20L0 20Z');
  const r = L.cajaTrazos(L.trazoRect(100, 40, 500));
  cercaP([r.w, r.h], [100, 40]);
  assert.ok(L.dentroDe(L.trazoElipse(100, 100, { hueco: 0.5 }), 50, 5) && !L.dentroDe(L.trazoElipse(100, 100, { hueco: 0.5 }), 50, 50), 'anillo');
  assert.equal(L.conPuntas([{ cerrado: false, s: [L.recta(0, 0, 100, 0)] }], 'ninguna', 'triangulo', 4).puntas.length, 1);
  assert.equal(L.cajaTrazos(L.redondeado(L.puntosEstrella(100, 100, 5, 0.4), 8)).w < 100, true);
});

test('la pluma: puntos en su caja, meter uno no cambia el dibujo y la caja se ajusta sin mover nada', () => {
  const p = (x, y, bx = 0, by = 0) => ({ x, y, ax: -bx, ay: -by, bx, by });
  const n = L.conPuntos(L.crearNodo('trazado', { id: 't', x: 100, y: 100, ancho: 0, alto: 0, giro: 25 }), [{ cerrado: false, puntos: [p(0, 0, 50, 0), p(100, 80), p(200, 0, 0, 40)] }]);
  const l = con(n);
  const M = L.matrizNodo(n);
  const antes = L.contorno(L.figura(n)[0]).map((q) => L.punto(M, ...q));
  const d = { ...L.crearNodo('trazado', { id: 't' }), ...n };
  const m = L.conPuntos(d, L.puntosPx(d).map((t) => L.meterPunto(t, 0, 0.4)));
  assert.equal(m.trazos[0].puntos.length, 4);
  cercaP([m.ancho, m.alto, m.x, m.y], [n.ancho, n.alto, n.x, n.y], 1e-2);
  // Un punto llevado lejos agranda la caja y los demás se quedan en su sitio.
  const px = L.puntosPx(n);
  px[0].puntos[2] = { ...px[0].puntos[2], x: 400 };
  const q = L.conPuntos(n, px);
  const Q = L.matrizNodo(q);
  cercaP(L.punto(Q, ...L.contorno(L.figura(q)[0])[0]), antes[0]);
  assert.ok(L.tramoCerca(n, 0, 0).i === 0);
  const t = L.alternarPunto(px[0], 1);
  assert.ok(t.puntos[1].bx && !L.alternarPunto(t, 1).puntos[1].bx);
  const o = L.aTrazado(L.crearNodo('elipse', { ancho: 60, alto: 40 }));
  assert.equal(L.aD(L.figura(o)), L.aD(L.figura(L.crearNodo('elipse', { ancho: 60, alto: 40 }))));
  assert.ok(l);
});

test('líneas por sus extremos', () => {
  let l = con(L.crearNodo('linea', { id: 'l', x: 0, y: 0, ancho: 10 }));
  l = L.ponerExtremos(l, 'l', [100, 100], [100, 300]);
  const [a, b] = L.extremos(l, 'l');
  cercaP([...a, ...b], [100, 100, 100, 300]);
  assert.deepEqual([L.buscar(l, 'l').giro, L.buscar(l, 'l').ancho], [90, 200]);
});

test('animación: retrasos, escalonado, dibujarse y quietos en su sitio', () => {
  const hijo = (id) => rect(id, 0, 0, 10, 10);
  const m = L.crearNodo('marco', { id: 'm', hijos: [hijo('a'), hijo('b')], escalona: { paso: 0.5, entra: { tipo: 'sube', dur: 0.4 }, sale: { tipo: 'fundido', dur: 0.2 } } });
  const h = (i) => L.herencia(m, null, i, 2);
  const [a, b] = [L.pasosDe(m.hijos[0], h(0)), L.pasosDe(m.hijos[1], h(1))];
  assert.deepEqual([a.entra.retraso, b.entra.retraso, a.sale.retraso, b.sale.retraso], [0, 0.5, 0.5, 0]);
  assert.equal(L.estadoNodo(b, 0.3, 4, 1000, 1000).op, 0);
  assert.equal(L.estadoNodo(b, 2, 4, 1000, 1000), L.PARADO);
  assert.ok(L.estadoNodo(a, 3.4, 4, 1000, 1000).op < 1 && L.estadoNodo(b, 3.4, 4, 1000, 1000).op === 1, 'el primero se va antes');
  assert.deepEqual(L.tramoQuieto(m, null, 4), [0.9, 3.3]);
  const t = L.crearNodo('linea', { anima: { entra: { tipo: 'dibuja', dur: 1, curva: 'lineal', retraso: 1 } } });
  const e = L.estadoNodo(L.pasosDe(t, null), 1.5, 4, 1000, 1000);
  cerca(e.u1, 0.5, 1e-3);
  assert.equal(L.estadoNodo(L.pasosDe(t, null), 0.5, 4, 1000, 1000).op, 0);
  assert.equal(L.pasosDe(rect('x', 0, 0, 1, 1), null), null);
  assert.equal(L.tieneAnima(con(hijo('a'))), false);
});

test('degradados de CSS: las paradas caen donde dicen sus puntos', () => {
  assert.equal(L.fondoCss({ tipo: 'lineal', paradas: [{ p: 0, color: '#FF0000' }, { p: 1, color: '#0000FF', op: 0.5 }] }, 100, 200), 'linear-gradient(180deg,rgba(255,0,0,1) 0px,rgba(0,0,255,0.5) 200px)');
  assert.match(L.fondoCss({ tipo: 'lineal', x1: 0.25, y1: 0.5, x2: 0.75, y2: 0.5 }, 100, 100), /^linear-gradient\(90deg,.* 25px,.* 75px\)$/);
  const i = L.cajaImagen({ razon: 2, ajuste: 'llenar' }, 100, 100);
  assert.deepEqual([i.x, i.y, i.w, i.h], [-50, 0, 200, 100]);
  assert.deepEqual(Object.values(L.cajaImagen({ razon: 2, ajuste: 'encajar' }, 100, 100)), [0, 25, 100, 50]);
});

test('normalizarLamina: la basura se quita, nada de fuera y nunca lanza', () => {
  for (const x of [null, undefined, 5, 'hola', [], {}, { nodos: 'x' }, { nodos: [null, 3, {}, { tipo: 'script' }] }]) assert.deepEqual(L.normalizarLamina(x).nodos, []);
  const l = L.normalizarLamina({
    ancho: 'NaN', alto: 1e9,
    nodos: [
      { tipo: 'texto', id: '"><img src=x onerror=alert(1)>', texto: '<b>hola</b>', fuente: 'Mala";background:url(http://malo.com)', archivoFuente: 'http://malo.com/f.ttf', x: Infinity, dangerouslySetInnerHTML: { __html: 'x' }, hijos: [{ tipo: 'rect' }], tam: -4, rellenos: [{ tipo: 'solido', color: 'url(http://malo.com)' }, { tipo: 'imagen', medio: 'http://malo.com/a.png' }, 7] },
      { tipo: 'marco', id: 'a', hijos: { length: 3 }, auto: { dir: 'x', hueco: 'mil', relleno: 'no' }, escalona: { paso: -3 } },
      { tipo: 'rect', id: 'a', fusion: 'url(x)', radio: [1, 'b', NaN, 4], efectos: [{ tipo: 'sombra', radio: 1e9, color: 'red' }, { tipo: 'url' }], anima: { entra: { tipo: 'explota' }, sale: { tipo: 'sube', dur: -1 } } },
      { tipo: 'trazado', trazos: [{ puntos: [{ x: 'a' }, null, { x: 1 }] }, { puntos: 4 }] },
    ],
  });
  assert.deepEqual([l.ancho, l.alto], [1080, 8192]);
  const [t, m, r, z] = l.nodos;
  assert.match(t.id, /^[\w-]+$/);
  assert.equal(t.texto, '<b>hola</b>', 'el texto es texto (React lo escribe tal cual)');
  assert.ok(!/[";:()]/.test(t.fuente) && !t.archivoFuente && !t.hijos && !t.dangerouslySetInnerHTML);
  assert.deepEqual([t.x, t.tam, t.rellenos], [0, 1, [{ tipo: 'solido', op: 1, color: '#000000' }]]);
  assert.deepEqual([m.hijos, m.auto.relleno, m.escalona.paso], [[], [0, 0, 0, 0], 0]);
  assert.ok(r.id !== m.id && !r.fusion && r.efectos.length === 1 && r.efectos[0].radio === 500 && !r.anima.entra);
  assert.deepEqual(r.radio, [1, 0, 0, 4]);
  assert.equal(z.trazos[0].puntos.length, 2);
  // Un árbol sin fondo y miles de nodos no la tumban.
  let hondo = { tipo: 'grupo', hijos: [] };
  for (let i = 0; i < 500; i++) hondo = { tipo: 'grupo', hijos: [hondo] };
  assert.ok(L.contar(L.normalizarLamina({ nodos: [hondo] }).nodos) < 40);
  assert.ok(L.contar(L.normalizarLamina({ nodos: Array.from({ length: 9000 }, () => ({ tipo: 'rect' })) }).nodos) <= 3000);
  assert.equal(L.normalizarLamina(l), l, 'ya limpia, la misma');
  const copia = JSON.parse(JSON.stringify(l));
  assert.deepEqual(L.normalizarLamina(copia), copia, 'limpiar dos veces da lo mismo');
});

test('el proyecto: se limpia al abrir, sus imágenes cuentan como usadas y cortar reparte entrada y salida', () => {
  const p = proyectoVacio('x');
  const pista = p.pistas.find((t) => t.tipo === 'texto').id;
  const lamina = { nodos: [{ id: 'i', tipo: 'imagen', rellenos: [{ tipo: 'imagen', medio: 'm1' }], anima: { entra: { tipo: 'pop' }, sale: { tipo: 'baja' } } }, { tipo: 'nada' }] };
  p.medios = { m1: { ruta: '', tipo: 'imagen', incluido: { tipo: 'color' } }, m2: { ruta: '', tipo: 'imagen', incluido: { tipo: 'color' } } };
  p.clips = [{ id: 'c', medio: '', pista, start: 0, in: 0, dur: 4, grafico: { tipo: 'diseno', lamina } }];
  const q = normalizarProyecto(JSON.parse(JSON.stringify(p)));
  assert.equal(q.clips[0].grafico.lamina.nodos.length, 1);
  assert.deepEqual(q.clips[0].grafico.datos, {});
  assert.deepEqual(Object.keys(sinIncluidosSueltos(q).medios), ['m1']);
  const [a, b] = partir(q.clips[0], 2);
  assert.deepEqual([Object.keys(a.grafico.lamina.nodos[0].anima), Object.keys(b.grafico.lamina.nodos[0].anima)], [['entra'], ['sale']]);
  // El de siempre sin diseño no cambia de objeto por dentro.
  const g = { tipo: 'emoji', datos: { emoji: 'x' } };
  const r = normalizarProyecto({ ...p, clips: [{ ...p.clips[0], grafico: g }] });
  assert.equal(r.clips[0].grafico, g);
});

test('otro formato lo centra; el recuadro de un clip transformado se cambia sin mover nada', () => {
  const l = L.enLienzo(con(rect('a', 0, 0, 10, 10)), 1200, 800);
  assert.deepEqual([l.nodos[0].x, l.nodos[0].y], [100, -100]);
  const c = { giro: 30, escala: 1.5, x: 0.1, y: 0, cajaTexto: { x: 0.2, y: 0.2, w: 0.2, h: 0.1 } };
  const d = L.recolocarCaja(c, { x: 0.3, y: 0.1, w: 0.4, h: 0.5 }, 1000, 1000);
  const donde = (k, X, Y) => {
    const g = (k.giro * Math.PI) / 180;
    const [cx, cy] = [(k.cajaTexto.x + k.cajaTexto.w / 2) * 1000, (k.cajaTexto.y + k.cajaTexto.h / 2) * 1000];
    const [u, v] = [(X - cx) * k.escala, (Y - cy) * k.escala];
    return [cx + k.x * 1000 + Math.cos(g) * u - Math.sin(g) * v, cy + k.y * 1000 + Math.sin(g) * u + Math.cos(g) * v];
  };
  cercaP(donde(c, 333, 444), donde(d, 333, 444));
});

test('lo que se ve (caja del clip) cuenta bordes, giros y recortes, y no lo oculto', () => {
  const l = con(rect('a', 100, 100, 100, 100, { bordes: [L.solido('#FFFFFF')], grosor: 10, lado: 'fuera' }), rect('o', 0, 0, 900, 900, { oculto: true }), L.crearNodo('marco', { rellenos: [], recorta: true, x: 300, y: 100, ancho: 50, alto: 50, hijos: [rect('z', 0, 0, 500, 500)] }));
  assert.deepEqual(L.cajaVisible(l), { x: 90, y: 90, w: 260, h: 120 });
  assert.equal(L.cajaVisible(con()), null);
});

test('cuentas en los campos', () => {
  for (const [t, v] of [['12,5', 12.5], ['100/2', 50], ['+10', 60], ['*2', 100], ['/4', 12.5], ['-10', -10], ['(3+4)*2', 14], ['100 - 30', 70], ['50%', 50], ['hola', null], ['1/0', null], ['alert(1)', null], ['', null]]) assert.equal(L.cuenta(t, 50), v, t);
});
