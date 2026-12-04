import assert from 'node:assert/strict';
import test from 'node:test';
import { partir, sobrescribir, enlazados, puntosDeEdicion, proyectoVacio } from '../shared/modelo.mjs';

const c = (id, pista, start, dur, inn = 0, extra = {}) => ({ id, medio: 'm', pista, start, in: inn, dur, ...extra });

test('partir deja dos mitades contiguas que leen el bruto seguido', () => {
  const [a, b] = partir(c('x', 'v1', 10, 6, 2), 13);
  assert.deepEqual([a.start, a.in, a.dur], [10, 2, 3]);
  assert.deepEqual([b.start, b.in, b.dur], [13, 5, 3]);
  assert.equal(partir(c('x', 'v1', 10, 6), 10), null);
});

test('sobrescribir recorta, parte y quita como en Resolve', () => {
  const clips = [c('a', 'v1', 0, 10), c('b', 'v1', 12, 4), c('o', 'a1', 0, 10)];
  const r = sobrescribir(clips, 'v1', 4, 13);
  const a = r.filter((x) => x.pista === 'v1').sort((x, y) => x.start - y.start);
  assert.deepEqual(a.map((x) => [x.start, x.in, x.dur]), [[0, 0, 4], [13, 1, 3]]);
  assert.equal(r.find((x) => x.pista === 'a1').dur, 10);
  // Uno dentro de otro: queda partido en dos
  const r2 = sobrescribir([c('a', 'v1', 0, 10)], 'v1', 3, 5);
  assert.deepEqual(r2.map((x) => [x.start, x.in, x.dur]), [[0, 0, 3], [5, 5, 5]]);
  assert.notEqual(r2[0].id, r2[1].id);
});

test('enlazados arrastra el audio de un vídeo', () => {
  const clips = [c('v', 'v1', 0, 5, 0, { enlace: 'e1' }), c('a', 'a1', 0, 5, 0, { enlace: 'e1' }), c('z', 'a2', 0, 5)];
  assert.deepEqual([...enlazados(clips, new Set(['v']))].sort(), ['a', 'v']);
});

test('puntos de edición', () => {
  const p = { ...proyectoVacio(), clips: [c('a', 'v1', 0, 2), c('b', 'v1', 2, 3)] };
  assert.deepEqual(puntosDeEdicion(p), [0, 2, 5]);
});
