// «Se queda atrás al alejarse» en los subtítulos en bloque (shared/profundidad.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { atras, cfgProfundidad, foco, PROFUNDIDAD } from '../shared/profundidad.mjs';
import { normalizarProyecto, partir, proyectoVacio } from '../shared/modelo.mjs';

const ts = [0, 0, 0.4, 0.9];
test('sin la opción no cambia nada, y los ajustes raros caen en los de fábrica', () => {
  assert.equal(cfgProfundidad({}), null);
  assert.deepEqual(cfgProfundidad({ profundidad: {} }), PROFUNDIDAD);
  assert.deepEqual(cfgProfundidad({ profundidad: { desenfoque: 999, encoge: -1 } }), { desenfoque: 30, encoge: 0 });
  assert.deepEqual(cfgProfundidad({ profundidad: { desenfoque: NaN } }), PROFUNDIDAD);
});
test('la palabra que se acaba de decir está nítida y a su tamaño', () => {
  for (const s of new Set(ts)) assert.deepEqual(atras(PROFUNDIDAD, ts, s, s), { escala: 1, blur: 0 });
  assert.deepEqual(atras(PROFUNDIDAD, ts, 0.9, 3), { escala: 1, blur: 0 }, 'la última, nítida hasta el final');
});
test('las de antes encogen y se desenfocan cada vez más, sin saltos y más cuanto más atrás', () => {
  let a = atras(PROFUNDIDAD, ts, 0, 0);
  for (let l = 0.01; l < 3; l += 0.01) {
    const b = atras(PROFUNDIDAD, ts, 0, l);
    assert.ok(b.blur >= a.blur - 1e-9 && b.escala <= a.escala + 1e-9, `va hacia atrás en ${l}`);
    assert.ok(b.blur - a.blur < 0.35 && a.escala - b.escala < 0.01, `salto en ${l}`);
    a = b;
  }
  const [x, y] = [atras(PROFUNDIDAD, ts, 0, 1.6), atras(PROFUNDIDAD, ts, 0.4, 1.6)];
  assert.ok(x.blur > y.blur && y.blur > 0 && x.escala < y.escala && y.escala < 1);
});
test('el foco pasa por todas las palabras y acaba en la última', () => {
  assert.equal(foco(ts, 0), 0);
  assert.ok(Math.abs(foco(ts, 5) - 0.9) < 1e-9);
  assert.equal(foco([], 1), 0);
});
test('se guarda en el proyecto y aguanta abrirlo y partir el clip', () => {
  const p = proyectoVacio('x');
  p.clips = [{ id: 't', medio: '', pista: 't1', start: 0, in: 0, dur: 4, texto: 'un día histórico', tiempos: [0, 0.4, 2.5], diseno: { y: 0.4, lineas: [{ n: 3, tipo: 'pequena' }] }, profundidad: { desenfoque: 12, encoge: 0.2 } }];
  const q = normalizarProyecto(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(q.clips.find((c) => c.id === 't').profundidad, { desenfoque: 12, encoge: 0.2 });
  assert.equal(partir(q.clips.find((c) => c.id === 't'), 2).filter((c) => c.profundidad?.desenfoque === 12).length, 2);
});
