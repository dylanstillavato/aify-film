// LUT .cube en directo: lectura y la interpolación tetraédrica (la de lut3d de ffmpeg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCubo, leerCubo } from '../shared/cubo.mjs';

/** .cube de tamaño n con f(r, g, b) en cada nodo. */
function cubo(n, f) {
  const filas = ['TITLE "prueba"', `LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) filas.push(f(r / (n - 1), g / (n - 1), b / (n - 1)).map((x) => x.toFixed(6)).join(' '));
  return filas.join('\n');
}

test('lee el tamaño, el orden (rojo más rápido) y rechaza un cubo incompleto', () => {
  const c = leerCubo(cubo(3, (r, g, b) => [r, g, b]));
  assert.equal(c.n, 3);
  assert.deepEqual([...c.datos.slice(3, 6)], [0.5, 0, 0]);
  assert.deepEqual([...c.datos.slice(9, 12)], [0, 0.5, 0]);
  assert.equal(leerCubo('LUT_3D_SIZE 3\n0 0 0'), null);
});

test('tetraédrica: exacta en un LUT afín y en los nodos de uno curvo', () => {
  const afin = (r, g, b) => [0.1 + 0.7 * r + 0.1 * g, 0.2 * r + 0.6 * g + 0.1 * b, 0.05 + 0.3 * b + 0.2 * g];
  const c = leerCubo(cubo(5, afin));
  for (const p of [[0.13, 0.77, 0.4], [0.9, 0.2, 0.55], [0.5, 0.5, 0.5], [1, 0, 0.31]]) {
    aplicarCubo(c, p).forEach((x, i) => assert.ok(Math.abs(x - afin(...p)[i]) < 1e-5));
  }
  const curvo = (r, g, b) => [r * r, Math.sqrt(g), (r + b) / 2];
  const k = leerCubo(cubo(9, curvo));
  aplicarCubo(k, [0.25, 0.5, 0.75]).forEach((x, i) => assert.ok(Math.abs(x - curvo(0.25, 0.5, 0.75)[i]) < 1e-5));
});
