import assert from 'node:assert/strict';
import test from 'node:test';
import { palabrasDelMontaje, proyectoVacio, quitarRangos, unirRangos } from '../shared/modelo.mjs';

const c = (id, pista, start, dur, inn = 0) => ({ id, medio: 'm', pista, start, in: inn, dur });

test('quitarRangos cierra el hueco en todas las pistas libres', () => {
  const clips = [c('v', 'v1', 0, 10), c('a', 'a1', 0, 10), c('b', 'v2', 6, 2), c('l', 'a2', 0, 10)];
  const r = quitarRangos(clips, [[2, 3], [5, 7]], new Set(['v1', 'a1', 'v2']));
  const v = r.filter((x) => x.pista === 'v1').sort((x, y) => x.start - y.start).map((x) => [x.start, x.in, x.dur]);
  assert.deepEqual(v, [[0, 0, 2], [2, 3, 2], [4, 7, 3]]);
  const b = r.filter((x) => x.pista === 'v2').map((x) => [x.start, x.in, x.dur]);
  assert.deepEqual(b, [[4, 1, 1]]);
  assert.equal(r.find((x) => x.pista === 'a2').dur, 10); // bloqueada: intacta
  const total = r.filter((x) => x.pista === 'v1').reduce((s, x) => s + x.dur, 0);
  assert.equal(total, 7);
});

test('unirRangos', () => {
  assert.deepEqual(unirRangos([[3, 4], [1, 2], [1.5, 3]]), [[1, 4]]);
});

test('palabrasDelMontaje sigue a los clips', () => {
  const p = proyectoVacio();
  p.medios = { m: { clave: 'k' } };
  p.clips = [{ ...c('a', 'a1', 0, 2, 0) }, { ...c('b', 'a1', 2, 2, 5) }];
  const ws = palabrasDelMontaje(p, { k: [{ s: 0.5, e: 0.9, t: 'hola' }, { s: 3, e: 3.4, t: 'fuera' }, { s: 5.5, e: 6, t: 'dentro' }] });
  assert.deepEqual(ws.map((w) => [w.t, w.s]), [['hola', 0.5], ['dentro', 2.5]]);
});
