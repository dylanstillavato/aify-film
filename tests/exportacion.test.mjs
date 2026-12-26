import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesNecesarios, enGB, marcarRango, nombreLibre, rangoDe, recortarVentanas, segundosRestantes, srt, textoRestante } from '../shared/exportacion.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
import { ventanas } from '../electron/trozos.mjs';

const proyecto = (clips, extra = {}) => ({ ...proyectoVacio('x'), fps: 25, clips, ...extra });
const v = (start, dur) => ({ id: `v${start}`, medio: 'm', pista: 'v1', start, in: 0, dur });
const s = (texto, start, dur, pista = 't1') => ({ id: `s${start}`, medio: '', pista, start, in: 0, dur, texto });

test('tramo: en fotogramas, dentro del montaje; null si es todo, está del revés o es basura', () => {
  const p = proyecto([v(0, 20)]);
  assert.equal(rangoDe(p), null);
  assert.deepEqual(rangoDe({ ...p, rango: { a: 1.01, b: 3 } }), { fa: 25, fb: 75, a: 1, b: 3 });
  assert.deepEqual(rangoDe({ ...p, rango: { a: 5 } }), { fa: 125, fb: 500, a: 5, b: 20 });
  assert.deepEqual(rangoDe({ ...p, rango: { b: 5 } }), { fa: 0, fb: 125, a: 0, b: 5 });
  for (const rango of [{ a: 0, b: 20 }, { a: 5, b: 5 }, { a: 9, b: 2 }, { a: 'x', b: NaN }, { a: 30, b: 40 }]) assert.equal(rangoDe({ ...p, rango }), null);
});
test('marcar: si la entrada pasa a la salida, la salida se quita; sin ninguna no queda rastro', () => {
  let p = marcarRango(proyecto([v(0, 20)]), 'a', 2);
  p = marcarRango(p, 'b', 6);
  assert.deepEqual(p.rango, { a: 2, b: 6 });
  assert.deepEqual(marcarRango(p, 'a', 8).rango, { a: 8 });
  assert.deepEqual(marcarRango(p, 'b', 1).rango, { b: 1 });
  assert.ok(!('rango' in marcarRango(marcarRango(p, 'a', null), 'b', null)));
});
test('los trozos de dentro del tramo son los mismos (valen los ya hechos) y suman justo el tramo', () => {
  const p = proyecto([v(0, 23)], { rango: { a: 3.2, b: 17.4 } });
  const r = rangoDe(p);
  const todas = ventanas(p);
  const vs = recortarVentanas(todas, r, p.fps);
  assert.equal(vs.reduce((x, w) => x + w.fb - w.fa, 0), r.fb - r.fa);
  assert.equal(vs[0].fa, r.fa);
  assert.equal(vs.at(-1).fb, r.fb);
  assert.ok(vs.slice(1, -1).every((w) => todas.includes(w)));
  assert.equal(recortarVentanas(todas, null, p.fps), todas);
});
test('nombre libre', () => {
  const hay = new Set(['a.mp4', 'a-2.mp4']);
  assert.equal(nombreLibre((x) => hay.has(x), 'a', 'mp4'), 'a-3.mp4');
  assert.equal(nombreLibre((x) => hay.has(x), 'b', 'mp4'), 'b.mp4');
});
test('espacio y tiempo que falta', () => {
  assert.ok(bytesNecesarios({ total: 600, faltan: 600, limpia: true }) > bytesNecesarios({ total: 600, faltan: 0, limpia: false }) * 2);
  assert.equal(enGB(2.26e9), '2,3 GB');
  assert.equal(segundosRestantes(0.01, 60), null);
  assert.equal(segundosRestantes(0.5, 5), null);
  assert.equal(segundosRestantes(0.25, 60), 180);
  assert.deepEqual([20, 200, 4800, null].map(textoRestante), ['menos de un minuto', 'unos 3 min', '1 h 20 min', '']);
});
test('srt: en orden, sin asteriscos, sin títulos ni pistas ocultas, y sin pisarse', () => {
  const p = proyecto([v(0, 20), s('dos *cosas*', 3, 2), s('uno', 1, 2.5), s('un título', 1, 5, 't2'), s('  ', 8, 1)]);
  assert.equal(srt(p), '1\n00:00:01,000 --> 00:00:03,000\nuno\n\n2\n00:00:03,000 --> 00:00:05,000\ndos cosas\n');
  assert.equal(srt({ ...p, pistas: p.pistas.map((t) => (t.id === 't1' ? { ...t, oculta: true } : t)) }), '');
});
test('srt de un tramo: cuenta desde su principio y recorta lo que asoma', () => {
  const p = proyecto([v(0, 20), s('uno', 1, 2), s('dos', 4, 3), s('tres', 9, 1)], { rango: { a: 2, b: 6 } });
  assert.equal(srt(p), '1\n00:00:00,000 --> 00:00:01,000\nuno\n\n2\n00:00:02,000 --> 00:00:04,000\ndos\n');
});
