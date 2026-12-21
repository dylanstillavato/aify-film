// Fundidos de vídeo: las piezas que comparten la vista previa y la exportación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuentePieza, mezclaEn, negroEn, piezaEn, piezasPista } from '../shared/transiciones.mjs';
import { partir } from '../shared/modelo.mjs';

const fps = 25;
const medios = { m: { tipo: 'video', duracion: 10 } };
const clip = (id, start, dur, inn, transicion) => ({ id, medio: 'm', pista: 'v1', start, dur, in: inn, ...(transicion ? { transicion } : {}) });

test('encadenado: A sigue h fotogramas, B empieza h antes, la duración no cambia', () => {
  const ps = piezasPista([clip('A', 3, 2, 1), clip('B', 5, 2, 1, { entra: { tipo: 'encadenado', dur: 0.4 } })], medios, fps);
  assert.equal(ps.length, 3);
  const [a, x, b] = ps;
  assert.equal(Math.round(fin(a) * fps), 120);
  assert.equal(Math.round(x.start * fps), 120);
  assert.equal(Math.round(x.dur * fps), 10);
  assert.ok(Math.abs(x.fundido.a.in - 2.8) < 1e-9); // A: 1 + (4,8 − 3)
  assert.ok(Math.abs(x.fundido.b.in - 0.8) < 1e-9); // B: 1 − 0,2
  assert.equal(Math.round(b.start * fps), 130);
  assert.ok(Math.abs(b.in - 1.2) < 1e-9);
  assert.equal(Math.round(fin(b) * fps), 175);
  assert.equal(mezclaEn(x, 0, fps), 0);
  assert.equal(mezclaEn(x, 5 / fps, fps), 0.5);
  assert.equal(piezaEn(ps, 4.9), x);
});

test('encadenado sin bruto antes de B: congela su primer fotograma', () => {
  const ps = piezasPista([clip('A', 0, 2, 0), clip('B', 2, 2, 0.12, { entra: { tipo: 'encadenado', dur: 0.8 } })], medios, fps);
  const x = ps.find((c) => c.fundido);
  assert.equal(x.fundido.b.in, 0);
  assert.equal(x.fundido.b._congela, 7); // le faltaban 0,28 s
  assert.equal(fuentePieza(x.fundido.b, 0.2, fps), 0);
  assert.ok(Math.abs(fuentePieza(x.fundido.b, 0.6, fps) - 0.32) < 1e-9);
});

test('a negro en el corte, desde negro y a negro en los bordes', () => {
  const ps = piezasPista(
    [clip('A', 0, 2, 0, { entra: { tipo: 'negro', dur: 0.4 } }), clip('B', 2, 2, 0, { entra: { tipo: 'negro', dur: 0.4 }, sale: { tipo: 'negro', dur: 1 } })],
    medios,
    fps,
  );
  const [a, b] = ps;
  assert.equal(a._entraNegro, 10);
  assert.equal(a._saleNegro, 5);
  assert.equal(b._entraNegro, 5);
  assert.equal(b._saleNegro, 25);
  assert.equal(negroEn(a, 0, fps), 1);
  assert.equal(negroEn(a, 5 / fps, fps), 0.5);
  assert.equal(negroEn(a, 46 / fps, fps), 0.2); // salida: fotograma 1 de 5
  assert.equal(negroEn(b, 0, fps), 1);
});

test('un encadenado sin clip delante no hace nada; partir deja cada fundido en su borde', () => {
  const solo = piezasPista([clip('B', 3, 2, 1, { entra: { tipo: 'encadenado', dur: 0.4 } })], medios, fps);
  assert.equal(solo[0]._entraNegro, undefined);
  const [izq, der] = partir(clip('B', 0, 4, 0, { entra: { tipo: 'negro', dur: 0.4 }, sale: { tipo: 'negro', dur: 0.4 } }), 2);
  assert.deepEqual(izq.transicion, { entra: { tipo: 'negro', dur: 0.4 } });
  assert.deepEqual(der.transicion, { sale: { tipo: 'negro', dur: 0.4 } });
});

const fin = (c) => c.start + c.dur;
