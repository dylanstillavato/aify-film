// El autoguardado por partes (electron/autoguardado.mjs): el archivo es siempre el proyecto entero.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearAutoguardado } from '../electron/autoguardado.mjs';
import { normalizarProyecto, proyectoVacio } from '../shared/modelo.mjs';
import { activarSecuencia, conMedioDe, idMedioDe, nuevaSecuencia } from '../shared/secuencias.mjs';

const medio = { ruta: '/x/a.mp4', nombre: 'a', tipo: 'video', duracion: 9, ancho: 1080, alto: 1920, fps: 30, audio: true, codec: 'h264', log: false, clave: 'a1' };
const clip = (id, m = 'm1', dur = 2) => ({ id, medio: m, pista: 'v1', start: 0, in: 0, dur });
function banco() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-auto-'));
  const ruta = path.join(dir, 'autoguardado.aifyfilm');
  const vistos = [];
  const a = crearAutoguardado({ ruta: () => ruta, copias: () => path.join(dir, 'copias'), alCambiar: (p) => vistos.push(p) });
  return { a, vistos, leer: () => JSON.parse(fs.readFileSync(ruta, 'utf8')), crudo: () => fs.readFileSync(ruta, 'utf8'), ruta, dir, copias: () => (fs.existsSync(path.join(dir, 'copias')) ? fs.readdirSync(path.join(dir, 'copias')).length : 0) };
}
/** Lo que manda la interfaz (src/autoguardado.ts), con una huella cualquiera por secuencia. */
function partes(p, mandadas = new Set(), extra = {}) {
  const { secuencias, ...resto } = p;
  const textos = secuencias?.map((s) => JSON.stringify(s));
  const nuevas = Object.fromEntries((textos ?? []).filter((t) => !mandadas.has(t)).map((t) => [t, t]));
  textos?.forEach((t) => mandadas.add(t));
  return { proyecto: JSON.stringify(resto), ruta: null, guardado: false, secuencias: textos ?? null, nuevas, ...extra };
}

test('con una sola secuencia, el archivo de siempre', () => {
  const b = banco();
  const p = normalizarProyecto({ ...proyectoVacio('uno'), medios: { m1: medio }, clips: [clip('a')] });
  assert.equal(b.a.guardar(partes(p)), true);
  assert.equal(b.crudo(), JSON.stringify({ proyecto: p, ruta: null, guardado: false }));
  assert.equal(b.vistos.length, 1);
  fs.rmSync(b.dir, { recursive: true });
});

test('con varias: cada una se manda una vez, el archivo las lleva todas y lo de dentro llega listo', () => {
  const b = banco();
  const base = normalizarProyecto({ ...proyectoVacio('varias'), medios: { m1: medio }, clips: [clip('a')] });
  const r = nuevaSecuencia(base, { nombre: 'Reel', clips: [clip('r', 'm1', 3)] });
  let p = conMedioDe(r.proyecto, idMedioDe(r.id));
  p = { ...p, clips: [...p.clips, { ...clip('n', idMedioDe(r.id), 3), start: 2 }] };
  const mandadas = new Set();
  b.a.guardar(partes(p, mandadas));
  assert.deepEqual(b.leer().proyecto, JSON.parse(JSON.stringify(p)));
  assert.equal(b.vistos[0].medios[idMedioDe(r.id)].compuesto.clips.length, 1);
  assert.equal(b.a.otras().length, 1);
  assert.equal(b.a.otras()[0].clips[0].id, 'r');
  // Un cambio en la abierta: no se manda ninguna otra vez.
  const q = { ...p, clips: p.clips.slice(1) };
  const d = partes(q, mandadas);
  assert.deepEqual(d.nuevas, {});
  b.a.guardar(d);
  assert.deepEqual(b.leer().proyecto, JSON.parse(JSON.stringify(q)));
  // Al pasar a otra, las dos que cambian.
  const w = activarSecuencia(q, r.id);
  assert.equal(Object.keys(partes(w, mandadas).nuevas).length, 2);
  // Si el proceso principal no conoce alguna (se ha reiniciado), la pide.
  const otro = crearAutoguardado({ ruta: () => b.ruta, copias: () => b.dir, alCambiar: () => {} });
  assert.ok(otro.guardar(d).faltan.length >= 1);
  assert.throws(() => otro.guardar('x'));
  fs.rmSync(b.dir, { recursive: true });
});

test('el seguro: un proyecto vacío no pisa a otro sin guardar, y otro con algo deja una copia', () => {
  const b = banco();
  const lleno = normalizarProyecto({ ...proyectoVacio('lleno'), medios: { m1: medio }, clips: [clip('a')] });
  // La abierta está vacía, pero otra secuencia tiene clips: también cuenta.
  const r = nuevaSecuencia(lleno, { nombre: 'Vacía' });
  b.a.guardar(partes(activarSecuencia(r.proyecto, r.id)));
  const antes = b.crudo();
  b.a.guardar(partes(proyectoVacio('Sin título')));
  assert.equal(b.crudo(), antes);
  b.a.guardar(partes({ ...lleno, nombre: 'otro' }));
  assert.equal(b.leer().proyecto.nombre, 'otro');
  assert.equal(b.copias(), 1);
  // Sin haberlo escrito esta vez (la app se ha vuelto a abrir), se mira el archivo.
  const nueva = crearAutoguardado({ ruta: () => b.ruta, copias: () => path.join(b.dir, 'copias'), alCambiar: () => {} });
  nueva.guardar(partes(proyectoVacio('Sin título')));
  assert.equal(b.leer().proyecto.nombre, 'otro');
  fs.rmSync(b.dir, { recursive: true });
});
