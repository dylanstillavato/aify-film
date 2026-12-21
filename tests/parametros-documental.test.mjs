import test from 'node:test';
import assert from 'node:assert/strict';
import { AJUSTES_DOCUMENTAL, ajusteDe, ajustePorDefecto, CURVAS, girarPunto, moverTiemposGrafico, repartirTiempos } from '../shared/parametros-documental.mjs';

const ejemplos = (tipo) =>
  tipo === 'numerogrande'
    ? ['vlog', 'intro', 'fijo'].map((modo) => ({ tipo, datos: { modo, numero: '30', kicker: 'X' } }))
    : tipo === 'dia'
      ? [{ tipo, datos: { dia: 'LUNES' } }, { tipo, datos: { dia: 'MIÉRCOLES' } }]
      : [{ tipo, datos: {} }];

test('cada ajuste tiene su valor de siempre dentro de su rango y un nombre', () => {
  for (const [tipo, lista] of Object.entries(AJUSTES_DOCUMENTAL)) {
    const ks = new Set();
    for (const a of lista) {
      assert.ok(a.n && a.grupo, `${tipo}.${a.k}`);
      assert.ok(!ks.has(a.k), `${tipo}.${a.k} repetido`);
      ks.add(a.k);
      for (const g of ejemplos(tipo)) {
        const d = ajustePorDefecto(g, a);
        assert.notEqual(d, undefined, `${tipo}.${a.k}`);
        if (a.t === 'num') assert.ok(d >= a.min && d <= a.max, `${tipo}.${a.k} = ${d} fuera de [${a.min}, ${a.max}]`);
        if (a.t === 'sel') assert.ok(a.ops.some(([k]) => k === d), `${tipo}.${a.k}`);
      }
    }
  }
});

test('sin ajustes guardados, los valores de siempre (los proyectos viejos no cambian)', () => {
  const g = { tipo: 'numerogrande', datos: { modo: 'fijo' } };
  assert.equal(ajusteDe(g, 'lTam'), 440);
  assert.equal(ajusteDe(g, 'lFuente'), 'Bodoni 72');
  assert.equal(ajusteDe({ ...g, fuente: 'American Typewriter' }, 'lFuente'), 'American Typewriter');
  assert.equal(ajusteDe({ tipo: 'numerogrande', datos: { modo: 'vlog' } }, 'x0'), 1810);
  assert.equal(ajusteDe({ tipo: 'featuring', datos: {} }, 'flecha'), 'si');
  assert.equal(ajusteDe({ tipo: 'featuring', datos: { flecha: 'no' } }, 'flecha'), 'no');
  assert.equal(ajusteDe({ tipo: 'cabeza', datos: { lTam: '72,5' } }, 'lTam'), 72.5);
  assert.equal(ajusteDe({ tipo: 'cabeza', datos: { lTam: '' } }, 'lTam'), 60);
  assert.equal(ajusteDe({ tipo: 'cabeza', datos: {} }, 'desenfoque'), 14);
});

test('curvas: de 0 a 1', () => {
  for (const [n, f] of Object.entries(CURVAS)) {
    assert.ok(Math.abs(f(0)) < 1e-9 && Math.abs(f(1) - 1) < 1e-9, n);
  }
  assert.equal(CURVAS.cubica(0.5), 1 - 0.125);
});

test('la flecha gira y escala alrededor de su centro', () => {
  assert.deepEqual(girarPunto([760, 250], [810, 340], 0, 1), [760, 250]);
  const [x, y] = girarPunto([910, 340], [810, 340], 90, 2);
  assert.ok(Math.abs(x - 810) < 1e-9 && Math.abs(y - 540) < 1e-9);
  const [xv] = girarPunto([860, 340], [810, 340], 0, 1, true);
  assert.equal(xv, 760);
});

test('las palabras de la cabeza se quedan donde se dicen al recortar el principio', () => {
  const g = { tipo: 'cabeza', datos: { palabras: 'a|b|c', tiempos: '0.0500|0.2300|0.8400' } };
  // Se recorta 0,2 s por la izquierda: los momentos bajan 0,2 (y no bajan de 0).
  assert.equal(moverTiemposGrafico(g, -0.2, 0.88).datos.tiempos, '0.0000|0.0300|0.6400');
  // Se adelanta el principio 0,1 s: suben 0,1, sin pasar del final.
  assert.equal(moverTiemposGrafico(g, 0.1, 0.9).datos.tiempos, '0.1500|0.3300|0.8500');
  const otro = { tipo: 'featuring', datos: {} };
  assert.equal(moverTiemposGrafico(otro, 0.3, 1), otro);
  assert.deepEqual(repartirTiempos(3, 0.05, 0.2), [0.05, 0.25, 0.45]);
});

test('flash de corte: intensidad de cada fotograma (por defecto como siempre)', async () => {
  const { alfaFlashCorte } = await import('../shared/documental.mjs');
  const g = { tipo: 'flashcorte', datos: {} };
  assert.equal(alfaFlashCorte(g, 0, 0.2, 25), 0.85);
  assert.equal(alfaFlashCorte(g, 0.04, 0.2, 25), 0.35);
  assert.equal(alfaFlashCorte(g, 0.08, 0.2, 25), 0);
  const h = { tipo: 'flashcorte', datos: { alfa1: '0,5', alfa2: 0.1 } };
  assert.equal(alfaFlashCorte(h, 0, 0.2, 25), 0.5);
  assert.equal(alfaFlashCorte(h, 0.04, 0.2, 25), 0.1);
});
