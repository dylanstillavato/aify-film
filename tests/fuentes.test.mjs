// Letras de libass del tamaño de la vista previa: métricas de la fuente cambiadas y tamaño pedido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ajustarMetricas, INTERLINEA } from '../electron/fuentes.mjs';
import { construirAss } from '../electron/subtitulos.mjs';

/** Fuente mínima: head (cuadratín), hhea y, si se pide, OS/2. */
function fuente({ u = 1000, asc, desc, os2 = true }) {
  const tablas = { head: Buffer.alloc(54), hhea: Buffer.alloc(36), ...(os2 ? { 'OS/2': Buffer.alloc(96) } : {}) };
  tablas.head.writeUInt16BE(u, 18);
  tablas.hhea.writeInt16BE(asc, 4);
  tablas.hhea.writeInt16BE(-desc, 6);
  const n = Object.keys(tablas).length;
  const cab = Buffer.alloc(12 + 16 * n);
  cab.writeUInt32BE(0x00010000, 0);
  cab.writeUInt16BE(n, 4);
  let a = cab.length;
  Object.entries(tablas).forEach(([k, b], i) => {
    cab.write(k, 12 + 16 * i, 'latin1');
    cab.writeUInt32BE(a, 12 + 16 * i + 8);
    cab.writeUInt32BE(b.length, 12 + 16 * i + 12);
    a += b.length;
  });
  const b = Buffer.concat([cab, ...Object.values(tablas)]);
  const hhea = cab.length + 54;
  return { b, hhea, os2: hhea + 36 };
}

test('ascendente y descendente suman el renglón y la línea base cae donde en CSS', () => {
  for (const [u, asc, desc] of [[1000, 952, 213], [2048, 2066, 432], [1000, 1880, 1497], [1000, 700, 200]]) {
    const f = fuente({ u, asc, desc });
    const m = ajustarMetricas(f.b, 'Loquesea');
    assert.ok(Math.abs(m.asc - asc / u) < 1e-9 && Math.abs(m.desc - desc / u) < 1e-9);
    const [A, D] = [f.b.readInt16BE(f.hhea + 4), -f.b.readInt16BE(f.hhea + 6)];
    assert.equal(A + D, Math.round(u * INTERLINEA));
    // Del centro del renglón a la línea base: (asc − desc)/2.
    assert.ok(Math.abs(A - (A + D) / 2 - (asc - desc) / 2) <= 1);
    assert.deepEqual([f.b.readInt16BE(f.os2 + 74), f.b.readInt16BE(f.os2 + 76)], [A, D]);
  }
});

test('Helvetica, Times y Courier, con el ascendente que les pone Chromium en el Mac', () => {
  const m = ajustarMetricas(fuente({ asc: 770, desc: 230 }).b, 'Helvetica');
  assert.ok(Math.abs(m.asc - 0.92) < 1e-9);
});

test('un archivo que no es una fuente se queda como está', () => {
  assert.equal(ajustarMetricas(Buffer.from('esto no es una fuente, de verdad que no')), null);
});

test('el ASS pide el tamaño, la caja, el trazo y el corte de línea de la vista previa', () => {
  const e = { fuente: 'Prueba', tamano: 100, color: '#FFFFFF', negrita: true, posicionY: 0.5, contorno: { color: '#000000', grosor: 6 } };
  const ass = construirAss([{ start: 0, dur: 1, texto: 'Hola', rol: 'titulo' }], { subtitulo: e, titulo: { ...e, contorno: null, caja: { color: '#000000', opacidad: 0.5 } } }, 1080, 1920, { Prueba: { asc: 1, desc: 0.3, nombre: 'Prueba Negra' } });
  const estilo = (x) => ass.split('\n').find((l) => l.startsWith(`Style: ${x},`)).split(',');
  assert.equal(estilo('subtitulo')[1], 'Prueba Negra');
  assert.equal(Number(estilo('subtitulo')[2]), 118);
  assert.equal(Number(estilo('subtitulo')[16]), 3);
  assert.ok(ass.includes('WrapStyle: 1'));
  assert.ok(ass.includes('\\xbord38.0\\ybord18.0'));
});
