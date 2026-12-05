import test from 'node:test';
import assert from 'node:assert/strict';
import { encuadreEn, fuenteEn, localDeFuente, partir, ponerClave, quitarClave, valorEn, velocidadEn, extremosRampa, RAMPAS, INTENSIDADES } from '../shared/modelo.mjs';
import { remapeoVelocidad, expresionClave } from '../electron/exportar.mjs';

test('las rampas no cambian la duración ni el tramo del bruto', () => {
  for (const forma of Object.keys(RAMPAS)) {
    for (const lento of Object.values(INTENSIDADES)) {
      const c = { in: 5, dur: 3, start: 10, velocidad: { forma, lento } };
      assert.ok(Math.abs(fuenteEn(c, 0) - 5) < 1e-9);
      assert.ok(Math.abs(fuenteEn(c, 3) - 8) < 1e-6, `${forma} ${lento}`);
      assert.ok(Math.abs(localDeFuente(c, fuenteEn(c, 1.234)) - 1.234) < 0.01);
    }
  }
});

test('rápido → lento → rápido', () => {
  const c = { in: 0, dur: 4, start: 0, velocidad: { forma: 'rampa', lento: 0.3 } };
  const { rapido, lento } = extremosRampa(c.velocidad);
  assert.ok(rapido > 2 && Math.abs(lento - 0.3) < 1e-6);
  assert.ok(velocidadEn(c, 0.1) > 2 && velocidadEn(c, 2) < 0.35 && velocidadEn(c, 3.9) > 2);
  assert.match(remapeoVelocidad(c), /^setpts='/);
  assert.equal(remapeoVelocidad({ in: 0, dur: 1 }), null);
});

test('keyframes pegados al bruto: cortar no los mueve', () => {
  let c = { id: 'a', in: 10, dur: 4, start: 2, escala: 1 };
  c = ponerClave(c, 'escala', 12, 2); // guarda también 1 al principio
  assert.deepEqual(c.claves.escala.map((k) => [k.t, k.v]), [[10, 1], [12, 2]]);
  assert.equal(valorEn(c, 'escala', 11), 1.5);
  assert.equal(encuadreEn(c, 2).escala, 2);
  const [, der] = partir(c, 3); // der empieza en el segundo 11 del bruto
  assert.equal(encuadreEn(der, 0).escala, 1.5);
  assert.equal(quitarClave(quitarClave(c, 'escala', 12), 'escala', 10).claves, undefined);
  assert.match(expresionClave(c, 'escala', 1), /^if\(lt\(t,/);
});

test('keyframes de volumen', () => {
  let c = { id: 'a', in: 0, dur: 4, start: 0, volumen: 1 };
  c = ponerClave(c, 'volumen', 2, 0.2);
  assert.equal(valorEn(c, 'volumen', 0), 1);
  assert.ok(Math.abs(valorEn(c, 'volumen', 3) - 0.2) < 1e-9);
  assert.equal(encuadreEn(c, 1), c); // el volumen no toca el encuadre
  assert.match(expresionClave(c, 'volumen', 1), /^if\(lt\(t,/);
});

import { matrizColor, filtrosColor, valoresFeColor, colorNeutro } from '../shared/modelo.mjs';
test('color manual: neutro no hace nada y la matriz sale igual en vista previa y export', () => {
  assert.equal(matrizColor({ exposicion: 0, contraste: 1, saturacion: 1, temperatura: 0, tinte: 0 }), null);
  assert.deepEqual(filtrosColor(undefined), []);
  assert.ok(colorNeutro(undefined));
  const bn = matrizColor({ saturacion: 0 });
  assert.ok(Math.abs(bn.m[0][1] - 0.7152) < 1e-9 && Math.abs(bn.m[2][1] - 0.7152) < 1e-9); // blanco y negro
  assert.equal(valoresFeColor({ contraste: 1.2 }).split(' ').length, 20);
  assert.match(filtrosColor({ contraste: 1.2 }).join(','), /colorchannelmixer=.*lutrgb=/);
});
