// Palabras de un subtítulo en bloque colocadas a mano: moverlas, escalarlas y girarlas (⌘T).
import test from 'node:test';
import assert from 'node:assert/strict';
import { conPalabrasDe, cssPalabra, devolverPalabras, palabraDe, ponerPalabras, remapearPalabras, transformarPalabras } from '../shared/palabras.mjs';
import { colgada } from '../shared/profundidad.mjs';

const [W, H] = [1080, 1920];
const cerca = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const base = { id: 'c', texto: 'uno dos tres', desplazaPalabras: { 1: { x: 0.1, y: -0.05 } } };

test('una palabra solo movida (proyectos de antes) no lleva nada más en el CSS ni en el archivo', () => {
  assert.equal(cssPalabra(undefined), '');
  assert.equal(cssPalabra({ x: 0.1, y: 0.2 }), '');
  assert.deepEqual(palabraDe(base, 1), { x: 0.1, y: -0.05, escala: 1, giro: 0 });
  const c = transformarPalabras(base, { 1: [500, 900] }, { dx: 108, dy: 0 }, W, H);
  assert.deepEqual(c.desplazaPalabras, { 1: { x: 0.2, y: -0.05 } });
});

test('escalar y girar una sola palabra no la mueve de su centro ni toca las demás', () => {
  const c = transformarPalabras(base, { 0: [300, 800] }, { pivote: [300, 800], f: 1.5, giro: 30 }, W, H);
  assert.deepEqual(c.desplazaPalabras[0], { x: 0, y: 0, escala: 1.5, giro: 30 });
  assert.deepEqual(c.desplazaPalabras[1], base.desplazaPalabras[1]);
  assert.equal(cssPalabra(c.desplazaPalabras[0]), 'rotate(30deg) scale(1.5) ');
});

test('varias en grupo guardan su sitio unas respecto a otras; «cada una», no se mueven', () => {
  const centros = { 0: [400, 960], 2: [600, 960] };
  const c = transformarPalabras(base, centros, { pivote: [500, 960], f: 2, giro: 90 }, W, H);
  // La de la izquierda (−100, 0) acaba arriba (0, −200): se mueve (100, −200).
  cerca(c.desplazaPalabras[0].x * W, 100);
  cerca(c.desplazaPalabras[0].y * H, -200);
  cerca(c.desplazaPalabras[2].x * W, -100);
  cerca(c.desplazaPalabras[2].y * H, 200);
  const d = transformarPalabras(base, centros, { f: 2, giro: 90 }, W, H);
  assert.deepEqual(d.desplazaPalabras[0], { x: 0, y: 0, escala: 2, giro: 90 });
});

test('deshacer lo hecho deja el clip como estaba, sin restos', () => {
  const sin = { id: 'c', texto: 'uno dos' };
  const c = transformarPalabras(sin, { 0: [10, 10] }, { f: 2, giro: 400, dx: 5 }, W, H);
  assert.equal(c.desplazaPalabras[0].giro, 40);
  assert.deepEqual(devolverPalabras(c), sin);
  assert.ok(!('desplazaPalabras' in ponerPalabras(c, { 0: { x: 0, y: 0, escala: 1, giro: 360 } })));
});

test('una palabra colgada en la calle va a donde se la lleva y sigue pegada al fondo desde ahí', () => {
  const camino = { k: 1, puntos: [[0, 1, 0, 0], [2, 0.5, 0.25, 0.25]], centros: { 0: [0.3, 0.4], 1: [0.7, 0.4] } };
  const c = { id: 'c', texto: 'uno dos', profundidad: { camino } };
  const visto = (k, i, t) => {
    const v = colgada(k.profundidad.camino, i, 0, t);
    const d = palabraDe(k, i);
    return [0.3 + d.x + v.dx, 0.4 + d.y + v.dy]; // 0,3 y 0,4: donde la pone el bloque
  };
  const [x0, y0] = visto(c, 0, 1);
  const r = colgada(camino, 0, 0, 1).escala;
  const c2 = transformarPalabras(c, { 0: [x0 * W, y0 * H] }, { dx: 54, dy: 96 }, W, H, { 0: r });
  const [x1, y1] = visto(c2, 0, 1);
  cerca((x1 - x0) * W, 54, 0.05);
  cerca((y1 - y0) * H, 96, 0.05);
  // La otra no cambia, ni su punto de la calle.
  assert.deepEqual(c2.profundidad.camino.centros[1], camino.centros[1]);
  assert.deepEqual(devolverPalabras(c2).profundidad.camino.centros[0].map((v) => +v.toFixed(5)), [0.3, 0.4]);
});

test('al cambiar el texto, lo puesto a mano sigue a su palabra', () => {
  const por = { 0: 'a', 1: 'b', 3: 'd' };
  assert.deepEqual(remapearPalabras(por, ['uno', 'dos', 'tres', 'cuatro'], ['uno', 'dos', 'nueva', 'tres', 'cuatro']), { 0: 'a', 1: 'b', 4: 'd' });
  assert.deepEqual(remapearPalabras(por, ['uno', 'dos', 'tres', 'cuatro'], ['uno', 'DOS', 'tres', 'cuatro']), por);
  assert.deepEqual(remapearPalabras(por, ['uno', 'dos', 'tres', 'cuatro'], ['dos', 'tres', 'cuatro']), { 0: 'b', 2: 'd' });
  const c = conPalabrasDe(base, { ...base, texto: 'y uno dos tres' }, ['uno', 'dos', 'tres'], ['y', 'uno', 'dos', 'tres']);
  assert.deepEqual(c.desplazaPalabras, { 2: base.desplazaPalabras[1] });
  const sin = { id: 'c', texto: 'uno' };
  assert.equal(conPalabrasDe({ id: 'c' }, sin, [], ['uno']), sin);
});
