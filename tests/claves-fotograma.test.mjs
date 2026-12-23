// Editar un keyframe que no cae justo en el fotograma del cabezal, y la curva «Frena al final».
import test from 'node:test';
import assert from 'node:assert/strict';
import { claveEn, medioFotograma, ponerClave, ponerCurva, quitarClave, valorEn } from '../shared/modelo.mjs';
import { expresionClave } from '../electron/exportar.mjs';

const clip = () => ({ id: 'v', medio: 'm', start: 0, in: 8.2, dur: 2.48, escala: 1.7, claves: { escala: [{ t: 8.2, v: 1.7, curva: 'lineal' }, { t: 8.575, v: 1.6, curva: 'lineal' }, { t: 10.64, v: 1.5, curva: 'frena' }] } });
test('cambiar el zoom en el fotograma de un keyframe cambia ese, no crea otro pegado', () => {
  const tol = medioFotograma(25);
  const c = ponerClave(clip(), 'escala', 8.56, 2, tol);
  assert.equal(c.claves.escala.length, 3);
  assert.equal(valorEn(c, 'escala', 8.56), 2);
  assert.equal(claveEn(c, 'escala', 8.56).curva, 'lineal', 'conserva su curva');
  assert.equal(ponerClave(clip(), 'escala', 8.6, 2, tol).claves.escala.length, 4, 'a un fotograma entero de distancia es otro');
  assert.equal(quitarClave(clip(), 'escala', 8.56, tol).claves.escala.length, 2);
  assert.equal(medioFotograma(60) < 1 / 60, true);
});
test('«Frena al final» arranca rápido y es la misma cuenta en el visor y en ffmpeg', () => {
  const c = ponerCurva({ ...clip(), claves: { escala: [{ t: 8.2, v: 2 }, { t: 10.2, v: 1 }] } }, ['escala', 'x'], 10.2, 'frena');
  assert.ok(Math.abs(valorEn(c, 'escala', 9.2) - 1.125) < 1e-9);
  const e = expresionClave(c, 'escala', 1);
  const js = new Function('t', 'iff', 'lt', 'clip', `return ${e.replace(/\bif\(/g, 'iff(')}`);
  for (let l = 0; l <= 2.4; l += 0.1) assert.ok(Math.abs(js(l, (a, b, d) => (a ? b : d), (a, b) => a < b, (x, a, b) => Math.max(a, Math.min(b, x))) - valorEn(c, 'escala', 8.2 + l)) < 1e-3, `en ${l}`);
});
