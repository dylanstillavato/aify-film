import test from 'node:test';
import assert from 'node:assert/strict';
import { clavesSeguirCara, quitarSeguirCara, valorEn, puntoGirado } from '../shared/modelo.mjs';

const V = { medio: 9 / 16, lienzo: 9 / 16 }; // bruto vertical en proyecto vertical
const tray = (n, f) => Array.from({ length: n }, (_, i) => f(i, i * 0.25));
const cerca = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

test('cara en el centro: zoom y x, y ≈ 0', () => {
  const c = { id: 'a', in: 0, dur: 3, start: 0 };
  const r = clavesSeguirCara(c, tray(13, (i, t) => ({ t, cx: 0.5, cy: 0.5, w: 0.2, h: 0.12 })), { zoom: 1.6, suavidad: 0.6 }, V);
  assert.equal(r.escala, 1.6);
  for (const t of [0, 1, 2, 3]) {
    cerca(valorEn(r, 'x', t), 0);
    cerca(valorEn(r, 'y', t), 0);
  }
  // Cara quieta: solo las claves de los bordes.
  assert.equal(r.claves.x.length, 2);
  assert.equal(r.seguirCara.zoom, 1.6);
});

test('la cara se centra: x = -(u - 0,5) · zoom', () => {
  const c = { id: 'a', in: 0, dur: 2, start: 0 };
  const r = clavesSeguirCara(c, tray(9, (i, t) => ({ t, cx: 0.6, cy: 0.45, w: 0.2, h: 0.12 })), { zoom: 2 }, V);
  cerca(valorEn(r, 'x', 1), -0.2);
  cerca(valorEn(r, 'y', 1), 0.1);
});

test('cara pegada al borde izquierdo: no se sale de la imagen', () => {
  const c = { id: 'a', in: 0, dur: 2, start: 0 };
  const r = clavesSeguirCara(c, tray(9, (i, t) => ({ t, cx: 0.02, cy: 0.5, w: 0.1, h: 0.06 })), { zoom: 1.6, zoomMax: 1.6 }, V);
  // Con zoom 1,6 (sin poder acercar más) la imagen sobra (1,6 - 1) / 2 = 0,3 del lienzo por cada lado.
  cerca(valorEn(r, 'x', 1), 0.3);
  for (const k of r.claves.x) assert.ok(k.v <= 0.3 + 1e-9);
});

test('cara cerca del borde: acerca lo justo para que quede en el centro', () => {
  const c = { id: 'a', in: 0, dur: 4, start: 0 };
  // La cara va del centro a 0,2 (borde) y vuelve.
  const u = (t) => (t < 1 || t > 3 ? 0.5 : 0.2);
  const r = clavesSeguirCara(c, tray(17, (i, t) => ({ t, cx: u(t), cy: 0.5, w: 0.1, h: 0.06 })), { zoom: 1.6, zoomMax: 2.56, suavidad: 0 }, V);
  // En 0,2 hace falta zoom 1 / (1 - 2 · 0,3) = 2,5: la cara cae en el centro.
  const e = valorEn(r, 'escala', 2);
  assert.ok(e >= 2.5 - 1e-3 && e <= 2.56 + 1e-3, `escala ${e}`);
  cerca(0.5 + (0.2 - 0.5) * e + valorEn(r, 'x', 2), 0.5, 0.01);
  // Lejos del borde vuelve al zoom pedido y nunca enseña nada fuera de la imagen.
  assert.ok(valorEn(r, 'escala', 0) < 1.7);
  for (const t of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]) assert.ok(Math.abs(valorEn(r, 'x', t)) <= (valorEn(r, 'escala', t) - 1) / 2 + 1e-3);
});

test('bruto horizontal en proyecto vertical: el margen es mucho mayor', () => {
  const c = { id: 'a', in: 0, dur: 2, start: 0 };
  const r = clavesSeguirCara(c, tray(9, (i, t) => ({ t, cx: 0.25, cy: 0.5, w: 0.1, h: 0.18 })), { zoom: 1.2 }, { medio: 16 / 9, lienzo: 9 / 16 });
  // Ancho en lienzos: 1,2 · (16/9) / (9/16) = 3,79; la cara a 0,25 → x = 0,25 · 3,79.
  cerca(valorEn(r, 'x', 1), 0.25 * 1.2 * (16 / 9) / (9 / 16), 1e-3);
  cerca(valorEn(r, 'y', 1), 0);
});

test('huecos: se mantiene la última cara y se empieza por la primera', () => {
  const c = { id: 'a', in: 10, dur: 4, start: 0 };
  const ms = tray(17, (i, t) => (i < 3 || (i > 8 && i < 13) ? null : { t: 10 + t, cx: 0.4, cy: 0.5, w: 0.2, h: 0.12 }));
  const r = clavesSeguirCara(c, ms, { zoom: 1.5, suavidad: 0.3 }, V);
  assert.ok(r);
  for (const t of [10, 11, 12.5, 13.5, 14]) cerca(valorEn(r, 'x', t), 0.15);
  assert.equal(r.claves.x[0].t, 10);
  cerca(r.claves.x[r.claves.x.length - 1].t, 14);
});

test('sin caras (b-roll): no se toca', () => {
  const c = { id: 'a', in: 0, dur: 2, start: 0 };
  assert.equal(clavesSeguirCara(c, tray(9, () => null), { zoom: 1.6 }, V), null);
  assert.equal(clavesSeguirCara(c, [], { zoom: 1.6 }, V), null);
  // Una cara de paso en un fotograma de nueve tampoco cuenta.
  assert.equal(clavesSeguirCara(c, tray(9, (i, t) => (i === 4 ? { t, cx: 0.5, cy: 0.5, w: 0.2, h: 0.1 } : null)), { zoom: 1.6 }, V), null);
});

test('una cara que salta un instante no mueve el encuadre', () => {
  const c = { id: 'a', in: 0, dur: 3, start: 0 };
  const r = clavesSeguirCara(c, tray(13, (i, t) => ({ t, cx: i === 6 ? 0.9 : 0.5, cy: 0.5, w: 0.2, h: 0.1 })), { zoom: 1.6 }, V);
  cerca(valorEn(r, 'x', 1.5), 0, 0.01);
});

test('el giro del clip se tiene en cuenta', () => {
  assert.deepEqual(puntoGirado({ rot: 90 }, 0.3, 0.5), [0.5, 0.3]);
  assert.deepEqual(puntoGirado({ rot: 270 }, 0.3, 0.5), [0.5, 0.7]);
  assert.deepEqual(puntoGirado({ espejoH: true }, 0.3, 0.5), [0.7, 0.5]);
  // Bruto horizontal girado 90° en proyecto vertical: la cara a la izquierda del bruto queda arriba.
  const c = { id: 'a', in: 0, dur: 2, start: 0, rot: 90 };
  const r = clavesSeguirCara(c, tray(9, (i, t) => ({ t, cx: 0.4, cy: 0.5, w: 0.1, h: 0.18 })), { zoom: 1.6 }, { medio: 16 / 9, lienzo: 9 / 16 });
  cerca(valorEn(r, 'x', 1), 0);
  cerca(valorEn(r, 'y', 1), 0.1 * 1.6);
});

test('quitar el seguimiento devuelve el encuadre de antes', () => {
  const c = { id: 'a', in: 0, dur: 2, start: 0, escala: 1.1, x: 0.05, claves: { volumen: [{ t: 0, v: 1 }] } };
  const r = clavesSeguirCara(c, tray(9, (i, t) => ({ t, cx: 0.6, cy: 0.5, w: 0.2, h: 0.1 })), { zoom: 1.6 }, V);
  assert.deepEqual(r.claves.volumen, c.claves.volumen);
  // Volver a seguir conserva el encuadre original.
  const r2 = clavesSeguirCara(r, tray(9, (i, t) => ({ t, cx: 0.5, cy: 0.5, w: 0.2, h: 0.1 })), { zoom: 2 }, V);
  assert.deepEqual(quitarSeguirCara(r2), c);
});

test('por defecto el zoom es siempre el mismo, aunque la cara vaya al borde', () => {
  const c = { id: 'a', in: 0, dur: 4, start: 0 };
  const u = (t) => (t < 1 || t > 3 ? 0.5 : 0.2);
  const r = clavesSeguirCara(c, tray(17, (i, t) => ({ t, cx: u(t), cy: 0.5, w: 0.1, h: 0.06 })), { zoom: 1.6, suavidad: 0 }, V);
  assert.equal(r.escala, 1.6);
  assert.equal(r.claves.escala, undefined);
  for (const k of r.claves.x) assert.ok(Math.abs(k.v) <= 0.3 + 1e-9);
});
