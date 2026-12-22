import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claveDeArchivo, clavesDeProyectos, limpiar, listaDe, revisar } from '../electron/almacenamiento.mjs';

const K1 = '0123456789abcdef';
const K2 = 'fedcba9876543210';
const viejo = Date.now() / 1000 - 3600; // hace una hora (lo de los últimos 10 min no se toca)

function caché() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'almacen-test-'));
  const cache = path.join(raiz, 'cache');
  const poner = (rel, bytes, t = viejo) => {
    const r = path.join(cache, rel);
    fs.mkdirSync(path.dirname(r), { recursive: true });
    fs.writeFileSync(r, Buffer.alloc(bytes));
    fs.utimesSync(r, t, t);
    return r;
  };
  poner(`proxies/${K1}.mp4`, 1000);
  poner(`proxies/${K2}.mp4`, 3000);
  poner(`proxies/${K2}-abcdef0123.mp4`, 500);
  poner(`personas/${K2}-r0.raw`, 700);
  poner(`personas/${K2}-r0.json`, 10);
  poner(`tiras/${K2}.jpg`, 40);
  poner(`minis/${K2}-muy-parecido.jpg`, 5); // las minis no se limpian
  poner(`proxies/${K2}.mp4.123-456.tmp.mp4`, 50); // a medio escribir
  poner(`fotogramas/${K2}-1.00.jpg`, 20, Date.now() / 1000); // recién hecho
  poner('textos/algo.json', 99);
  const trozos = path.join(raiz, 'trozos');
  fs.mkdirSync(trozos);
  for (const h of ['aaaa', 'bbbb']) {
    fs.writeFileSync(path.join(trozos, `${h}.mp4`), Buffer.alloc(200));
    fs.utimesSync(path.join(trozos, `${h}.mp4`), viejo, viejo);
  }
  const tmp = path.join(raiz, 'tmp');
  fs.mkdirSync(path.join(tmp, 'aify-trozo-viejo'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'aify-trozo-viejo', 'trozo.mp4'), Buffer.alloc(300));
  const muyViejo = Date.now() / 1000 - 2 * 86400;
  fs.utimesSync(path.join(tmp, 'aify-trozo-viejo', 'trozo.mp4'), muyViejo, muyViejo);
  fs.utimesSync(path.join(tmp, 'aify-trozo-viejo'), muyViejo, muyViejo);
  fs.mkdirSync(path.join(tmp, 'aify-trozo-enmarcha'));
  fs.writeFileSync(path.join(tmp, 'aify-trozo-enmarcha', 'trozo.mp4'), Buffer.alloc(300));
  return { raiz, cache, trozos, tmp };
}

test('clave del medio en los nombres de la caché', () => {
  assert.equal(claveDeArchivo(`${K1}.mp4`), K1);
  assert.equal(claveDeArchivo(`${K1}-r90.raw`), K1);
  assert.equal(claveDeArchivo(`${K1}-1.25-look-abc.jpg`), K1);
  assert.equal(claveDeArchivo('autoguardado.json'), null);
  assert.equal(claveDeArchivo(`${K1}x.mp4`), null);
});

test('claves de los proyectos (con autoguardado y clips unidos)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'almacen-proy-'));
  const a = path.join(d, 'a.aifyfilm');
  const b = path.join(d, 'auto.aifyfilm');
  fs.writeFileSync(a, JSON.stringify({ clips: [], medios: { m1: { clave: K1 }, m2: { clave: 'x', compuesto: { medios: { d: { clave: 'dentro' } } } } } }));
  fs.writeFileSync(b, JSON.stringify({ proyecto: { medios: { m: { clave: K2 } } }, ruta: null }));
  const k = clavesDeProyectos([a, b, path.join(d, 'no-existe.aifyfilm')]);
  assert.deepEqual([...k].sort(), [K1, K2, 'dentro', 'x'].sort());
  fs.rmSync(d, { recursive: true, force: true });
});

test('lo que sobra: medios fuera de los proyectos y trozos que no son del montaje abierto', () => {
  const { raiz, cache, trozos, tmp } = caché();
  const r = revisar({ cache, dirTrozos: trozos, dirTmp: tmp, enUso: new Set([K1]), trozosVigentes: new Set(['aaaa']) });
  const nombres = r.sobran.map((x) => x.nombre).sort();
  assert.deepEqual(nombres, [`${K2}-abcdef0123.mp4`, `${K2}-r0.json`, `${K2}-r0.raw`, `${K2}.jpg`, `${K2}.mp4`].sort());
  const prox = r.categorias.find((c) => c.id === 'proxies');
  assert.equal(prox.bytes, 1000 + 3000 + 500 + 50);
  assert.equal(prox.sobran, 3500);
  assert.deepEqual(r.trozosSobran.map((x) => x.nombre).sort(), ['aify-trozo-viejo', 'bbbb.mp4']);
  assert.equal(r.categorias.find((c) => c.id === 'textos').bytes, 99);
  assert.ok(r.libre > 0 && r.total >= r.libre);
  fs.rmSync(raiz, { recursive: true, force: true });
});

test('limpiar: solo lo pedido que está en la lista; mover guarda la estructura', () => {
  const { raiz, cache, trozos, tmp } = caché();
  const r = revisar({ cache, dirTrozos: trozos, dirTmp: tmp, enUso: new Set([K1]), trozosVigentes: new Set(['aaaa']) });
  const lista = listaDe(r, 'medios');
  // Una ruta que no está en la lista (el proxy en uso) no se toca aunque se pida.
  const pedidas = [...lista.map((x) => x.ruta), path.join(cache, 'proxies', `${K1}.mp4`)];
  const destino = path.join(raiz, 'drive');
  fs.mkdirSync(destino);
  const hecho = limpiar(lista, pedidas, { destino, fecha: '2026-12-22' });
  assert.equal(hecho.hechos, 5);
  assert.equal(hecho.errores.length, 0);
  assert.ok(fs.existsSync(path.join(cache, 'proxies', `${K1}.mp4`)));
  assert.ok(!fs.existsSync(path.join(cache, 'proxies', `${K2}.mp4`)));
  assert.ok(fs.existsSync(path.join(destino, '@Film caché 2026-12-22', 'proxies', `${K2}.mp4`)));
  assert.ok(fs.existsSync(path.join(destino, '@Film caché 2026-12-22', 'personas', `${K2}-r0.raw`)));
  // Trozos: borrar (también la carpeta de restos).
  const t = listaDe(r, 'trozos');
  const b = limpiar(t, t.map((x) => x.ruta));
  assert.equal(b.hechos, 2);
  assert.ok(fs.existsSync(path.join(trozos, 'aaaa.mp4')));
  assert.ok(!fs.existsSync(path.join(trozos, 'bbbb.mp4')));
  assert.ok(!fs.existsSync(path.join(tmp, 'aify-trozo-viejo')));
  assert.ok(fs.existsSync(path.join(tmp, 'aify-trozo-enmarcha')));
  fs.rmSync(raiz, { recursive: true, force: true });
});
