// «Pegar a la izquierda» (shared/huecos.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fin, proyectoVacio } from '../shared/modelo.mjs';
import { cerrarHueco, cerrarTodos, huecoPara, huecos } from '../shared/huecos.mjs';

const c = (id, pista, start, dur, o = {}) => ({ id, medio: pista[0] === 't' ? '' : 'm', pista, start, in: 0, dur, ...o });
function montaje(clips) {
  const p = proyectoVacio('x');
  p.fps = 25;
  p.medios = { m: { tipo: 'video', ancho: 1920, alto: 1080, duracion: 500 } };
  p.clips = clips;
  return p;
}
const de = (p, id) => p.clips.find((x) => x.id === id);
const casi = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const base = () => [c('v1', 'v1', 0, 4), c('a1', 'a1', 0, 4), c('v3', 'v1', 7, 3), c('a3', 'a1', 7, 3), c('v4', 'v1', 10, 2), c('mus', 'a2', 0, 30)];

test('al quitar un clip de en medio, lo de después se junta y la música sigue igual', () => {
  const p = montaje(base());
  assert.deepEqual(huecos(p), [[4, 7]]);
  const q = cerrarHueco(p, huecoPara(p, { seleccion: ['v3'] }));
  for (const [id, s] of [['v1', 0], ['v3', 4], ['a3', 4], ['v4', 7]]) casi(de(q, id).start, s);
  assert.deepEqual(de(q, 'mus'), de(p, 'mus'));
});
test('se para en lo más cercano, sea texto o vídeo, y todo guarda su distancia', () => {
  const p = montaje([...base(), c('t', 't1', 6, 2)]);
  const q = cerrarHueco(p, huecoPara(p, { t: 5 }));
  casi(de(q, 't').start, 4);
  casi(de(q, 'v3').start, 5);
});
test('un texto que acaba después del vídeo de antes también cuenta como lo último', () => {
  const p = montaje([...base(), c('t', 't1', 3, 2)]);
  casi(de(cerrarHueco(p, huecoPara(p, { seleccion: ['v3'] })), 'v3').start, 5);
});
test('cuál se cierra: el de delante de lo elegido, el del cabezal o el siguiente', () => {
  const p = montaje([c('a', 'v1', 1, 2), c('b', 'v1', 5, 2), c('d', 'v1', 9, 2)]);
  assert.deepEqual(huecos(p), [[0, 1], [3, 5], [7, 9]]);
  assert.deepEqual(huecoPara(p, { seleccion: ['d'] }), [7, 9]);
  assert.deepEqual(huecoPara(p, { t: 4 }), [3, 5]);
  assert.deepEqual(huecoPara(p, { t: 5.5 }), [7, 9]);
  assert.equal(huecoPara(p, { t: 10 }), null);
  const [q, n] = cerrarTodos(p);
  assert.equal(n, 3);
  assert.deepEqual(q.clips.map((x) => x.start), [0, 2, 4]);
});
test('no toca pistas con candado y nada se pisa en su pista', () => {
  const p = montaje([...base(), c('mus2', 'a2', 30, 5), c('fx', 'a3', 3.5, 1), c('fx2', 'a3', 7, 1)]);
  const q = cerrarHueco(p, [4, 7]);
  for (const t of q.pistas) {
    const cs = q.clips.filter((x) => x.pista === t.id).sort((x, y) => x.start - y.start);
    for (let i = 1; i < cs.length; i++) assert.ok(fin(cs[i - 1]) <= cs[i].start + 1e-6, `${cs[i - 1].id} pisa a ${cs[i].id}`);
  }
  p.pistas = p.pistas.map((t) => (t.id === 'a1' ? { ...t, bloqueada: true } : t));
  casi(de(cerrarHueco(p, [4, 7]), 'a3').start, 7);
});
