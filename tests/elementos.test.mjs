// «Mis elementos» y las plantillas del editor de diseño: lo guardado se limpia, los ids no salen de su carpeta y un
// archivo roto no esconde a los demás.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearElementos, elementoSano } from '../electron/elementos.mjs';
import { PLANTILLAS_LAMINA } from '../shared/lamina-plantillas.mjs';
import { cajaDe, colocar, contar, crearNodo, normalizarLamina } from '../shared/lamina.mjs';

const nodo = (mas = {}) => crearNodo('rect', { nombre: 'Uno', ...mas });

test('guardar, listar, renombrar y borrar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-elementos-'));
  try {
    const e = crearElementos(path.join(dir, 'elementos'));
    assert.deepEqual(e.listar(), []);
    const a = e.guardar({ nombre: ' Mi botón\n', ancho: 1080, alto: 1920, nodos: [nodo()], medios: {} });
    assert.equal(a.nombre, 'Mi botón');
    assert.equal(e.listar()[0].nodos[0].nombre, 'Uno');
    e.renombrar(a.id, 'Otro');
    assert.equal(e.listar()[0].nombre, 'Otro');
    fs.writeFileSync(path.join(dir, 'elementos', 'e-0123456789abcdef.json'), '{roto');
    assert.equal(e.listar().length, 1, 'uno roto no esconde a los demás');
    e.borrar(a.id);
    assert.equal(e.listar().length, 0);
    assert.throws(() => e.guardar({ nodos: [] }), /nada que guardar/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('un id de fuera no sale de la carpeta', () => {
  const e = crearElementos('/no/existe');
  for (const id of ['../../autoguardado', 'e-zz', '', null, {}, 'e-0123456789abcdef/../x']) {
    assert.throws(() => e.borrar(id), /desconocido/);
    assert.throws(() => e.renombrar(id, 'x'), /desconocido/);
  }
});

test('un elemento lleva solo sus nodos limpios y las imágenes que usa', () => {
  const m = (ruta) => ({ ruta, nombre: 'f.png', tipo: 'imagen', ancho: 10, alto: 5, clave: 'x', proxy: 'y' });
  const e = elementoSano({
    nombre: '',
    nodos: [nodo({ rellenos: [{ tipo: 'imagen', medio: 'a' }, { tipo: 'imagen', medio: 'b' }, { tipo: 'imagen', medio: 'c' }], onclick: 'x' })],
    medios: { a: m('/tmp/f.png'), b: m('http://malo.com/f.png'), c: { ...m('/tmp/v.mp4'), tipo: 'video' }, suelto: m('/tmp/g.png') },
  });
  assert.deepEqual(e.medios, { a: { ruta: '/tmp/f.png', nombre: 'f.png', tipo: 'imagen', ancho: 10, alto: 5 } });
  assert.equal(e.nombre, 'Elemento');
  assert.ok(!('onclick' in e.nodos[0]));
});

test('las plantillas son nodos normales, se colocan solas y pasan la limpieza sin cambiar', () => {
  const medir = (n) => ({ ancho: (n.texto || '').length * (n.tam || 64) * 0.55, alto: (n.tam || 64) * (n.interlineado ?? 1.2) });
  for (const p of PLANTILLAS_LAMINA) {
    const l = colocar({ v: 1, ancho: 1080, alto: 1920, nodos: [p.crear()] }, medir);
    const k = cajaDe(l, [l.nodos[0].id]);
    assert.ok(k.w > 60 && k.w < 1000 && k.h > 20 && k.h < 900, `${p.id}: ${k.w}×${k.h}`);
    const copia = JSON.parse(JSON.stringify(l));
    assert.deepEqual(normalizarLamina(copia), copia, p.id);
    assert.ok(contar(l.nodos) >= 2);
    assert.notEqual(p.crear().id, p.crear().id, 'cada vez, nodos nuevos');
  }
});
