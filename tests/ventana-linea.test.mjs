import test from 'node:test';
import assert from 'node:assert/strict';
import { deslizadorZoom, limitarZoom, porPista, tramoVisible, trozoDeClip, ventanaDe, zoomDeslizador } from '../shared/ventana-linea.mjs';

const v0 = { a: 0, b: 60, zoom: 60 };

test('la ventana es la misma mientras quede margen dibujado, y nueva al acercarse a un borde', () => {
  const v = ventanaDe(v0, 100, 20, 60);
  assert.deepEqual(v, { a: 80, b: 140, zoom: 60 });
  assert.equal(ventanaDe(v, 101, 20, 60), v);
  assert.equal(ventanaDe(v, 114, 20, 60), v);
  assert.notEqual(ventanaDe(v, 116, 20, 60), v);
  assert.notEqual(ventanaDe(v, 84, 20, 60), v);
});
test('al principio no hace falta margen por la izquierda', () => {
  const v = ventanaDe({ a: 5, b: 6, zoom: 1 }, 0, 20, 60);
  assert.deepEqual(v, { a: 0, b: 40, zoom: 60 });
  assert.equal(ventanaDe(v, 0, 20, 60), v);
});
test('otro zoom, otra ventana; y al acercarse mucho se encoge', () => {
  const v = ventanaDe(v0, 100, 20, 60);
  assert.equal(ventanaDe(v, 100, 20, 61).zoom, 61);
  assert.ok(ventanaDe(v, 100, 5, 60).b - ventanaDe(v, 100, 5, 60).a <= 20);
});
test('todo lo que se ve cae siempre dentro de la ventana', () => {
  let v = v0;
  for (let i = 0; i < 4000; i++) {
    const t0 = Math.abs(Math.sin(i * 0.37) * 900);
    const ancho = 1 + Math.abs(Math.cos(i * 0.11)) * 300;
    v = ventanaDe(v, t0, ancho, 1600 / ancho);
    assert.ok(v.a <= t0 && v.b >= t0 + ancho, `${i}`);
  }
});
test('por pista: en su orden, y el índice se guarda con la lista', () => {
  const clips = [{ id: 1, pista: 'a' }, { id: 2, pista: 'b' }, { id: 3, pista: 'a' }];
  assert.deepEqual(porPista(clips).get('a').map((c) => c.id), [1, 3]);
  assert.equal(porPista(clips), porPista(clips));
  assert.notEqual(porPista(clips), porPista([...clips]));
});
test('visibles: los que asoman por un borde y el que cruza la ventana entera', () => {
  const c = (id, start, dur) => ({ id, start, dur });
  const v = { a: 10, b: 20, zoom: 1 };
  assert.deepEqual(tramoVisible([c('fuera', 0, 9), c('asoma', 5, 6), c('dentro', 12, 1), c('cruza', 0, 100), c('sale', 19, 5), c('despues', 21, 1)], v).map((x) => x.id), ['asoma', 'dentro', 'cruza', 'sale']);
  assert.deepEqual(tramoVisible(undefined, v), []);
});
test('trozo: entero si cabe; si no, solo lo que cae en la ventana', () => {
  const v = { a: 10, b: 20, zoom: 50 };
  assert.deepEqual(trozoDeClip({ start: 12, dur: 2 }, v, 50), [0, 100]);
  assert.deepEqual(trozoDeClip({ start: 0, dur: 100 }, v, 50), [500, 1000]);
  assert.deepEqual(trozoDeClip({ start: 15, dur: 100 }, v, 50), [0, 250]);
});
test('zoom: el deslizador va y vuelve, y un vídeo de dos horas cabe entero', () => {
  for (const x of [0, 13, 50, 100]) assert.ok(Math.abs(deslizadorZoom(zoomDeslizador(x)) - x) < 1e-9);
  assert.equal(limitarZoom(1500 / 7200), 1500 / 7200);
  assert.deepEqual([limitarZoom(0), limitarZoom(1e9)], [0.2, 800]);
});
