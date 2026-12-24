// Medios incluidos (colores, degradados y texturas por código): ajustes, dibujo, edición y exportación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { avanceDegradado, cfgIncluido, editarIncluidos, GALERIA_INCLUIDOS, INCLUIDOS, incluidosAlFormato, medioIncluido, pintarIncluido, sinIncluidosSueltos, translucido } from '../shared/incluidos.mjs';
import { movimientoMedio, seMueve } from '../shared/movimiento.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
import { aplicar } from '../shared/transformar.mjs';
import { conArchivo, esElUltimo } from '../electron/incluidos.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { huella } from '../electron/trozos.mjs';
import { FFMPEG } from '../electron/binarios.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'incluidos-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const clip = (id, medio, x = {}) => ({ id, medio, pista: 'v1', start: 0, in: 0, dur: 2, escala: 1, x: 0, y: 0, ...x });
const proy = (medios, clips, x = {}) => ({ ...proyectoVacio(), formato: '9:16', fps: 30, medios, pistas: [{ id: 'v2', tipo: 'video' }, { id: 'v1', tipo: 'video' }], clips, ...x });

test('todo lo de la galería es un medio sin ruta, del tamaño del lienzo', () => {
  for (const { d } of GALERIA_INCLUIDOS.flatMap((g) => g.items)) {
    const m = medioIncluido(d, '9:16');
    assert.equal(m.ruta, '');
    assert.equal(m.tipo, 'imagen');
    assert.deepEqual([m.ancho, m.alto], [1080, 1920]);
    assert.deepEqual(cfgIncluido(m.incluido), m.incluido);
  }
  assert.deepEqual(cfgIncluido({ tipo: 'loquesea', color: 'rojo', opacidad: 9 }), { tipo: 'color', color: '#1C1C1F', opacidad: 1 });
});

test('la clave cambia con cualquier ajuste y es siempre la misma para los mismos', () => {
  const a = medioIncluido({ tipo: 'grano' }, '9:16');
  assert.equal(a.clave, medioIncluido({ tipo: 'grano', intensidad: 0.35 }, '9:16').clave);
  const claves = [a, medioIncluido({ tipo: 'grano', intensidad: 0.36 }, '9:16'), medioIncluido({ tipo: 'grano', semilla: 2 }, '9:16'), medioIncluido({ tipo: 'grano' }, '16:9')].map((m) => m.clave);
  assert.equal(new Set(claves).size, 4);
  // Y con ella la huella de los trozos ya exportados.
  const de = (m) => huella(proy({ m }, [clip('a', 'm')]), { fa: 0, fb: 30 }, { firma: 'f', banderas: {} });
  assert.notEqual(de(claves && a), de(medioIncluido({ tipo: 'grano', intensidad: 0.36 }, '9:16')));
});

test('el dibujo es el mismo cada vez; el degradado va de un color al otro como en CSS', () => {
  for (const tipo of Object.keys(INCLUIDOS)) assert.deepEqual(pintarIncluido({ tipo }, 40, 60), pintarIncluido({ tipo }, 40, 60));
  const d = pintarIncluido({ tipo: 'degradado', color: '#000000', color2: '#FFFFFF', angulo: 180 }, 4, 100);
  const y = (n) => d[n * 4 * 4];
  assert.ok(y(0) < 5 && y(99) > 250 && Math.abs(y(50) - 128) < 4);
  // 90° en un lienzo de 2 × 1: de izquierda a derecha, de 0 a 1.
  const en = avanceDegradado({ forma: 'lineal', angulo: 90 }, 200, 100);
  assert.ok(Math.abs(en(0, 0) - 0.0025) < 1e-9 && Math.abs(en(199, 99) - 0.9975) < 1e-9);
  const v = pintarIncluido({ tipo: 'vineta' }, 41, 41);
  assert.equal(v[(20 * 41 + 20) * 4 + 3], 0);
  assert.ok(v[3] > 150);
});

test('editar uno no cambia a los demás clips que usan el mismo medio', () => {
  const p = proy({ m: medioIncluido({ tipo: 'color', color: '#FF0000' }, '9:16', 'Rojo') }, [clip('a', 'm'), clip('b', 'm', { start: 2 })]);
  const q = editarIncluidos(p, ['a'], { color: '#00FF00' }, () => 'nuevo');
  assert.equal(q.medios[q.clips[0].medio].incluido.color, '#00FF00');
  assert.equal(q.medios[q.clips[1].medio].incluido.color, '#FF0000');
  assert.equal(q.medios.nuevo.nombre, 'Rojo');
  // Los dos a la vez: el mismo medio, cambiado.
  const r = editarIncluidos(p, ['a', 'b'], { color: '#00FF00' }, () => 'nuevo');
  assert.deepEqual(Object.keys(r.medios), ['m']);
  assert.equal(editarIncluidos(p, ['a'], { color: '#FF0000' }, () => 'x'), p);
});

test('al cambiar de formato se rehacen; los que no usa nadie se quitan, y nada más', () => {
  const foto = { ruta: '/a.png', tipo: 'imagen', ancho: 10, alto: 10, clave: 'a' };
  const p = proy({ m: medioIncluido({ tipo: 'degradado' }, '9:16'), s: medioIncluido({ tipo: 'papel' }, '9:16'), foto }, [clip('a', 'm')]);
  const q = incluidosAlFormato({ ...p, formato: '16:9' });
  assert.deepEqual([q.medios.m.ancho, q.medios.m.alto], [1920, 1080]);
  assert.equal(q.medios.foto, foto);
  assert.equal(incluidosAlFormato(p), p);
  assert.deepEqual(Object.keys(sinIncluidosSueltos(p).medios), ['m', 'foto']);
});

test('el grano se mueve en cada fotograma sin enseñar el borde; encogido, quieto', () => {
  const m = medioIncluido({ tipo: 'grano' }, '9:16');
  const p = proy({ m }, []);
  const c = clip('a', 'm');
  assert.ok(seMueve(p, c));
  const M = Array.from({ length: 60 }, (_, f) => movimientoMedio(p, c, m, f / 30, 1080, 1920));
  assert.notDeepEqual(M[0].M, M[1].M);
  assert.deepEqual(M[3], movimientoMedio(p, c, m, 3 / 30 + 0.01, 1080, 1920)); // a mitad del fotograma, el mismo
  for (const { M: x } of [...M, ...Array.from({ length: 300 }, (_, f) => movimientoMedio({ ...p, medios: { m: medioIncluido({ tipo: 'destellos', semilla: 3 }, '9:16') } }, c, medioIncluido({ tipo: 'destellos', semilla: 3 }, '9:16'), f / 10, 1080, 1920))]) {
    const [a, b] = [aplicar(x, 0, 0), aplicar(x, 1080, 1920)];
    assert.ok(a[0] <= 0 && a[1] <= 0 && b[0] >= 1080 && b[1] >= 1920, `${a} ${b}`);
  }
  assert.ok(movimientoMedio(p, { ...c, escala: 0.5 }, m, 0.5, 1080, 1920).quieto);
  assert.ok(!seMueve({ medios: { m: { ruta: '/a.png', tipo: 'imagen' } } }, c));
  assert.ok(translucido(m) && !translucido(medioIncluido({ tipo: 'color' }, '9:16')) && translucido(medioIncluido({ tipo: 'color', opacidad: 0.5 }, '9:16')));
});

test('la caché guarda solo el último dibujo de cada medio', () => {
  const [a, b] = [medioIncluido({ tipo: 'color', color: '#FF0000' }, '4:3'), medioIncluido({ tipo: 'color', color: '#00FF00' }, '4:3')];
  const ra = conArchivo(a, dir, 'm').ruta;
  assert.ok(fs.existsSync(ra) && esElUltimo('m', ra));
  const rb = conArchivo(b, dir, 'm').ruta;
  assert.ok(!fs.existsSync(ra) && fs.existsSync(rb) && !esElUltimo('m', ra));
  assert.ok(fs.existsSync(conArchivo(a, dir, 'm').ruta)); // deshacer
  const foto = { ruta: '/x.png' };
  assert.equal(conArchivo(foto, dir, 'f'), foto);
});

test('en la exportación sale con su color exacto', () => {
  const p = proy({ m: medioIncluido({ tipo: 'color', color: '#FF7A1A' }, '9:16') }, [clip('a', 'm', { dur: 0.1 })]);
  const g = construirGrafo(p, { dirTmp: dir, soloVideo: true });
  const out = execFileSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', `${g.grafo};[vout]scale=108:192:flags=area:in_color_matrix=bt709,format=rgb24[o]`, '-map', '[o]', '-frames:v', '1', '-f', 'rawvideo', '-']);
  [255, 122, 26].forEach((v, i) => assert.ok(Math.abs(out[i] - v) <= 4, `${[...out.subarray(0, 3)]}`));
});
