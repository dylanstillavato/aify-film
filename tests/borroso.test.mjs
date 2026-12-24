// Desenfoque de movimiento (shared/borroso.mjs y electron/borroso.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { rasterizar, rasterizarMedia } from '../electron/mascaras.mjs';
import { borrosoDe, cuantas, instantes, obturadorDe, recorridoPx, tramosBorrosos } from '../shared/borroso.mjs';
import { anadirMascara, mascarasEn, svgMascaras } from '../shared/mascaras.mjs';
import { traslacion } from '../shared/transformar.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-borroso-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const foto = path.join(dir, 'f.png');
spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=1080x1920', '-frames:v', '1', foto]);
const medios = { f: { tipo: 'imagen', ruta: foto, nombre: 'f', ancho: 1080, alto: 1920, fps: 0, duracion: 5, clave: 'f' } };
const clip = (x = {}) => ({ id: 'c', medio: 'f', pista: 'v1', start: 0, in: 0, dur: 2, escala: 0.2, x: 0, y: 0, ...x });
const proy = (c) => ({ version: 3, formato: '9:16', fps: 30, medios, estilos: { subtitulo: {}, titulo: {} }, pistas: [{ id: 'v1', tipo: 'video' }], clips: [c] });
// Quieto 1 s, y luego 0,6 del ancho en 1 s: 21,6 px por fotograma.
const x = [{ t: 0, v: -0.3 }, { t: 1, v: -0.3 }, { t: 2, v: 0.3, curva: 'lineal' }];
const m = medios.f;

test('cuánto se mueve y cuántas posiciones hacen falta', () => {
  assert.equal(obturadorDe(clip()), 0);
  assert.equal(obturadorDe(clip({ obturador: 180 })), 0.5);
  assert.equal(obturadorDe(clip({ obturador: 180, esquinas: [{ x: 0.1, y: 0 }, {}, {}, {}] })), 0);
  assert.deepEqual(instantes(4, 1), [-0.375, -0.125, 0.125, 0.375]);
  assert.equal(recorridoPx(traslacion(0, 0), traslacion(30, 40), [100, 100], 1080, 1920), 50);
  assert.deepEqual([3, 20, 60, 900].map((v) => cuantas(v)), [4, 8, 16, 32]);
  assert.equal(borrosoDe(proy(clip({ obturador: 180 })), clip({ obturador: 180 }), m, 1080, 1920), null, 'sin moverse no hay nada que hacer');
  const c = clip({ obturador: 180, claves: { x } });
  const b = borrosoDe(proy(c), c, m, 1080, 1920);
  assert.ok(b.px[10] < 0.01 && Math.abs(b.px[45] - 10.8) < 0.01);
  assert.deepEqual(tramosBorrosos(b, 0, 60).map((t) => [t.a, t.b, t.si]), [[0, 30, false], [30, 60, true]]);
});

test('sin encender, o donde no se mueve, el grafo es el de siempre', () => {
  const g = (c, v) => construirGrafo(proy(c), { soloVideo: true, dirTmp: dir, ventana: v }).grafo;
  const c = clip({ claves: { x } });
  assert.equal(g({ ...c, obturador: 0 }), g(c));
  assert.equal(g(clip({ obturador: 180 })), g(clip()));
  const quieto = { a: 0, b: 0.5, fa: 0, fb: 15 };
  assert.equal(g({ ...c, obturador: 180 }, quieto), g(c, quieto));
  assert.match(g({ ...c, obturador: 180 }), /blend=all_mode=average/);
});

test('exportación: el borde se reparte por lo que recorre, y cada fotograma sale igual suelto que en una tirada', () => {
  const p = proy(clip({ obturador: 360, claves: { x } }));
  const saca = (fa, fb) => {
    const g = construirGrafo(p, { soloVideo: true, dirTmp: dir, ventana: { a: fa / 30, b: fb / 30, fa, fb } });
    const s = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', `${g.grafo};[vout]crop=1080:2:0:960,format=gray[o]`, '-map', '[o]', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
    assert.equal(s.status, 0, String(s.stderr).slice(0, 500));
    return s.stdout;
  };
  const N = 1080 * 2;
  const tira = saca(26, 48);
  assert.equal(tira.length, 22 * N);
  for (const f of [27, 40, 47]) {
    const una = saca(f, f + 1);
    let max = 0;
    for (let i = 0; i < N; i++) max = Math.max(max, Math.abs(una[i] - tira[(f - 26) * N + i]));
    assert.ok(max <= 1, `fotograma ${f}: ${max}`);
  }
  // En el fotograma 40, el centro va por 540 + (−0,3 + 0,2)·1080 = 432 y el borde izquierdo (108 px antes) se reparte en 21,6 px.
  const fila = tira.subarray(14 * N, 14 * N + 1080);
  const nivel = (i) => (fila[i] - 16) / (235 - 16);
  const cruce = Array.from({ length: 1080 }, (_, i) => i).find((i) => nivel(i) >= 0.5);
  assert.ok(Math.abs(cruce - 324) <= 2, `mitad en ${cruce}`);
  assert.ok(Math.abs(nivel(324 - 5) - (0.5 - 5 / 21.6)) < 0.06 && Math.abs(nivel(324 + 6) - (0.5 + 6 / 21.6)) < 0.06, [nivel(319), nivel(330)].join());
  assert.ok(nivel(324 - 13) < 0.02 && nivel(324 + 13) > 0.98);
});

test('la máscara se emborrona con su clip', () => {
  const c = anadirMascara(clip({ obturador: 360, claves: { x } }), 'rect', { ancho: 0.5, alto: 0.5 }).clip;
  assert.equal(mascarasEn(proy(c), c, 0.2)[0].copias, undefined);
  const [k] = mascarasEn(proy(c), c, 40 / 30);
  assert.equal(k.copias.length, 8);
  assert.match(svgMascaras([k], 1080, 1920), /plus-lighter/);
  const zona = { x: 0, y: 0, w: 60, h: 20 };
  const caja = (a) => [[a, 2], [a + 20, 2], [a + 20, 18], [a, 18]];
  const media = rasterizarMedia([caja(10), caja(14), caja(18), caja(22)], 0, zona);
  assert.deepEqual([12, 16, 20, 25, 32].map((i) => Math.round((media[10 * 60 + i] / 255) * 4)), [1, 2, 3, 4, 3]);
  assert.deepEqual(rasterizarMedia([caja(10)], 0, zona), rasterizar(caja(10), 0, zona));
});
