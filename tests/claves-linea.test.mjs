// Keyframes en la línea de tiempo: mover, duplicar, copiar, pegar, borrar y los límites del clip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atajoClaves, borrarClaves, clavesVisibles, clavesVivas, copiarClaves, limitarMovimiento, moverClaves, moverTirador, pegarClaves, propsDeClip } from '../shared/claves.mjs';
import { finFuente, localDeFuente, valorEn } from '../shared/modelo.mjs';

const casi = (a, b, tol = 1e-5, m = '') => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} ${m}`);
const proyecto = (mas = {}) => ({
  fps: 30,
  formato: '16:9',
  pistas: [{ id: 't1', tipo: 'texto' }, { id: 'v1', tipo: 'video' }, { id: 'a1', tipo: 'audio' }],
  medios: { m: { id: 'm', tipo: 'video', duracion: 60, ancho: 1920, alto: 1080 }, i: { id: 'i', tipo: 'imagen' } },
  clips: [
    { id: 'A', medio: 'm', pista: 'v1', start: 1, in: 10, dur: 4, enlace: 'e', claves: { escala: [{ t: 10, v: 1 }, { t: 11, v: 2, curva: [0.8, 0, 0.3, 1] }, { t: 12, v: 1.5, curva: 'mantener' }], x: [{ t: 11, v: 0 }, { t: 13, v: 0.4 }] } },
    { id: 'B', medio: 'm', pista: 'v1', start: 6, in: 30, dur: 2 },
    { id: 'S', medio: 'm', pista: 'a1', start: 1, in: 10, dur: 4, enlace: 'e' },
    { id: 'T', medio: '', pista: 't1', start: 1, in: 0, dur: 3, texto: 'hola' },
  ],
  ...mas,
});
const de = (p, id) => p.clips.find((c) => c.id === id);
const r = (clip, prop, t) => ({ clip, prop, t });
const ts = (p, id, prop) => (de(p, id).claves?.[prop] || []).map((k) => k.t);

test('mover: va con su valor y sus tiradores, lo demás no se toca y el proyecto de antes sigue igual', () => {
  const p = proyecto();
  const copia = JSON.stringify(p);
  const m = moverClaves(p, [r('A', 'escala', 11), r('A', 'x', 11)], 0.5);
  assert.deepEqual(ts(m.proyecto, 'A', 'escala'), [10, 11.5, 12]);
  assert.deepEqual(ts(m.proyecto, 'A', 'x'), [11.5, 13]);
  assert.deepEqual(m.refs, [r('A', 'escala', 11.5), r('A', 'x', 11.5)]);
  assert.deepEqual(de(m.proyecto, 'A').claves.escala[1].curva, [0.8, 0, 0.3, 1]);
  assert.equal(de(m.proyecto, 'B'), de(p, 'B'));
  assert.equal(JSON.stringify(p), copia);
  assert.equal(moverClaves(p, [r('A', 'escala', 11)], 0).proyecto, p, 'sin mover, el mismo proyecto (no deja paso)');
});

test('límites: ninguno se sale de su clip, y todos se mueven lo mismo', () => {
  const p = proyecto();
  const sel = [r('A', 'escala', 11), r('A', 'x', 13)]; // a 1 s y a 3 s de un clip de 4 s
  assert.equal(limitarMovimiento(p, sel, 9), 1);
  assert.equal(limitarMovimiento(p, sel, -9), -1);
  const m = moverClaves(p, sel, 9).proyecto;
  assert.deepEqual(ts(m, 'A', 'x'), [11, 14]);
  assert.deepEqual(ts(m, 'A', 'escala'), [10, 12], 'el que cae encima de otro lo cambia');
  casi(valorEn(de(m, 'A'), 'escala', 12), 2);
});

test('mover por encima de otro: cambian de orden y cada uno se lleva sus tiradores', () => {
  const p = proyecto();
  const m = de(moverClaves(p, [r('A', 'escala', 11)], 1.5).proyecto, 'A').claves.escala;
  assert.deepEqual(m.map((k) => [k.t, k.v]), [[10, 1], [12, 1.5], [12.5, 2]]);
  assert.deepEqual(m[1].curva.slice(0, 2), [0.8, 0], 'el primero conserva su salida');
  assert.deepEqual(m[2].curva.slice(2), [0.3, 1], 'el movido conserva su entrada');
});

test('⌥: se quedan los de origen y las copias salen elegidas', () => {
  const m = moverClaves(proyecto(), [r('A', 'escala', 10), r('A', 'escala', 11)], 2.5, { copiar: true });
  assert.deepEqual(ts(m.proyecto, 'A', 'escala'), [10, 11, 12, 12.5, 13.5]);
  assert.deepEqual(m.refs.map((x) => x.t), [12.5, 13.5]);
  assert.deepEqual(de(m.proyecto, 'A').claves.escala[4].curva, [0.8, 0, 0.3, 1], 'la curva entre los dos, igual');
});

test('valor en vertical, con sus límites', () => {
  const m = moverClaves(proyecto(), [r('A', 'escala', 11)], 0, { dv: -5 }).proyecto;
  assert.equal(de(m, 'A').claves.escala[1].v, 0.01);
});

test('copiar y pegar en el cabezal: en el mismo clip y en otro, a la misma distancia', () => {
  const p = proyecto();
  const c = copiarClaves(p, [r('A', 'escala', 11), r('A', 'x', 11), r('A', 'escala', 12)]);
  assert.equal(c.n, 3);
  const en = pegarClaves(p, c, ['B'], 6.5);
  assert.deepEqual(ts(en.proyecto, 'B', 'escala'), [30.5, 31.5]);
  assert.deepEqual(ts(en.proyecto, 'B', 'x'), [30.5]);
  assert.equal(de(en.proyecto, 'B').claves.escala[1].curva, 'mantener');
  assert.equal(en.refs.length, 3);
  assert.equal(de(en.proyecto, 'A'), de(p, 'A'));
  const mismo = pegarClaves(p, c, ['A', 'S'], 3.5); // el sonido enlazado no admite zoom
  assert.deepEqual(ts(mismo.proyecto, 'A', 'escala'), [10, 11, 12, 12.5, 13.5]);
  assert.equal(de(mismo.proyecto, 'S'), de(p, 'S'));
  // Lo copiado no cambia aunque cambie el proyecto de después.
  assert.equal(c.clips[0].items[0].de.ks[1].t, 11);
});

test('pegar: lo que no cabe se queda fuera, y con el cabezal fuera del clip no se pega nada', () => {
  const p = proyecto();
  const c = copiarClaves(p, [r('A', 'escala', 10), r('A', 'escala', 12)]);
  const m = pegarClaves(p, c, ['B'], 7);
  assert.equal(m.fuera, 1);
  assert.deepEqual(ts(m.proyecto, 'B', 'escala'), [31]);
  assert.equal(pegarClaves(p, c, ['B'], 3).proyecto, p);
  const cerrado = proyecto({ pistas: proyecto().pistas.map((t) => (t.id === 'v1' ? { ...t, bloqueada: true } : t)) });
  assert.equal(pegarClaves(cerrado, c, ['B'], 7).proyecto, cerrado, 'pista bloqueada');
});

test('pegar en un texto y en un congelado: solo lo que admiten', () => {
  const p = proyecto();
  const c = copiarClaves(p, [r('A', 'escala', 11), r('A', 'x', 11)]);
  assert.deepEqual(ts(pegarClaves(p, c, ['T'], 2).proyecto, 'T', 'escala'), [1]);
  assert.deepEqual(propsDeClip(p, { ...de(p, 'B'), congelado: true }), []);
  assert.ok(!propsDeClip(p, { ...de(p, 'B'), medio: 'i' }).includes('velocidad'));
});

test('borrar: los demás se quedan; sin ninguno, el valor que se veía en el cabezal', () => {
  const p = proyecto();
  assert.deepEqual(ts(borrarClaves(p, [r('A', 'escala', 11)], 0), 'A', 'escala'), [10, 12]);
  const q = de(borrarClaves(p, [r('A', 'x', 11), r('A', 'x', 13)], 3), 'A');
  assert.equal(q.claves.x, undefined);
  casi(q.x, valorEn(de(p, 'A'), 'x', 12));
  assert.equal(clavesVivas(borrarClaves(p, [r('A', 'escala', 11)], 0), [r('A', 'escala', 11), r('A', 'escala', 12)]).length, 1);
});

test('solo se ven (y se tocan) los que caen dentro del clip', () => {
  const c = { ...de(proyecto(), 'A'), in: 10.5, dur: 2 };
  assert.deepEqual(clavesVisibles(c).map((k) => [k.prop, k.local]), [['escala', 0.5], ['escala', 1.5], ['x', 0.5]]);
});

test('velocidad: el keyframe cae donde se suelta, la duración la sigue, el sonido la copia y lo de después se recorre', () => {
  const p = proyecto();
  const vel = [{ t: 10, v: 1, curva: 'suave' }, { t: 12, v: 2, curva: 'suave' }];
  for (const id of ['A', 'S']) Object.assign(de(p, id), { claves: { ...de(p, id).claves, velocidad: vel } });
  const a = de(p, 'A');
  const local = localDeFuente(a, 12);
  const m = moverClaves(p, [r('A', 'velocidad', 12)], 0.5);
  const b = de(m.proyecto, 'A');
  casi(localDeFuente(b, m.refs[0].t), local + 0.5, 1e-4);
  casi(finFuente(b), finFuente(a), 2 / 30 * 2, 'mismo tramo del bruto');
  assert.ok(b.dur > a.dur);
  assert.equal(de(m.proyecto, 'S').dur, b.dur);
  assert.deepEqual(de(m.proyecto, 'S').claves.velocidad, b.claves.velocidad);
  casi(de(m.proyecto, 'B').start - de(p, 'B').start, b.dur - a.dur, 1 / 30);
  const sin = de(borrarClaves(p, [r('A', 'velocidad', 10), r('A', 'velocidad', 12)], 20), 'A');
  assert.equal(sin.claves.velocidad, undefined);
  assert.deepEqual(sin.velocidad, { forma: 'constante', factor: 2 });
});

test('curvas: atajos a varios y tiradores de uno', () => {
  const p = proyecto();
  const q = de(atajoClaves(p, [r('A', 'escala', 10), r('A', 'escala', 11), r('A', 'x', 11)], 'lineal'), 'A').claves;
  assert.deepEqual(q.escala.map((k) => k.curva), [undefined, 'lineal', 'lineal']);
  assert.deepEqual(q.x[1].curva, [0.33333, 0.33333, 0.66667, 1]);
  const t = de(moverTirador(p, r('A', 'escala', 11), 'entra', [0.5, 1.4]), 'A').claves.escala[1];
  assert.deepEqual(t.curva, [0.8, 0, 0.5, 1.4]);
  assert.equal(moverTirador(p, r('A', 'escala', 99), 'entra', [0, 0]), p, 'uno que ya no existe no hace nada');
});
