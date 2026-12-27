// Medidores de color (shared/medidores.mjs): una imagen conocida da la curva conocida.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { FFMPEG } from '../electron/binarios.mjs';
import * as M from '../shared/medidores.mjs';

const cerca = (a, b, tol, que = '') => assert.ok(Math.abs(a - b) <= tol, `${que} ${a} ≠ ${b} (±${tol})`);
/** Imagen RGBA de w×h con el color que diga `f(x, y)`. */
const imagen = (w, h, f) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...f(x, y), 255], (y * w + x) * 4);
  return M.muestrasRgba(d, w, h);
};
const llenos = (h) => [...h].flatMap((n, i) => (n ? [i] : []));

test('una rampa de gris: histograma plano, onda en diagonal y nada de color', () => {
  const m = imagen(256, 4, (x) => [x, x, x]);
  const h = M.histograma(m);
  for (const c of ['r', 'g', 'b', 'y']) assert.ok(h[c].every((n) => n === 4), c);
  const o = M.onda(m, 'y', 256);
  for (let x = 0; x < 256; x++) for (let v = 0; v < 256; v++) assert.equal(o[v * 256 + x], v === x ? 4 : 0);
  const v = M.vectorscopio(m, 64);
  assert.equal(v[32 * 64 + 32], m.n, 'todo en el centro');
});

test('las barras al 75 % caen en sus objetivos del vectorscopio y en su luma', () => {
  const barras = [[191, 191, 191], [191, 191, 0], [0, 191, 191], [0, 191, 0], [191, 0, 191], [191, 0, 0], [0, 0, 191]];
  const m = imagen(70, 10, (x) => barras[Math.floor(x / 10)]);
  const v = M.vectorscopio(m, 256);
  const nombre = { 1: 'Am', 2: 'Cy', 3: 'V', 4: 'Mg', 5: 'R', 6: 'Az' };
  for (const [i, n] of Object.entries(nombre)) {
    const [cb, cr] = M.OBJETIVOS.find((o) => o.nombre === n).c;
    let k = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) k += v[(Math.round(128 - cr) + y) * 256 + Math.round(128 + cb) + x];
    assert.equal(k, 100, `${n} (barra ${i})`);
  }
  // En la onda, cada barra es una raya a la altura de su luma: 191 · (0,2126 R + 0,7152 G + 0,0722 B).
  const o = M.onda(m, 'y', 7);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((c) => llenos(Array.from({ length: 256 }, (_, n) => o[n * 7 + c]))), [[191], [177], [150], [137], [54], [41], [14]]);
  // En paralelo, el rojo está en las barras que lo llevan.
  const r = M.onda(m, 'r', 7);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((c) => (r[191 * 7 + c] ? 1 : 0)), [1, 1, 0, 0, 1, 1, 0]);
});

test('la piel cae junto a su línea, sea más clara o más oscura', () => {
  for (const c of [[224, 180, 150], [198, 134, 103], [141, 85, 60], [90, 60, 45]]) {
    const [cb, cr] = M.croma(...c);
    cerca((Math.atan2(cr, cb) * 180) / Math.PI, 123, 12, c.join());
  }
});

test('el recorte: negro del todo y claros con un canal en el tope; un rojo puro no está quemado', () => {
  const m = imagen(100, 1, (x) => (x < 10 ? [0, 0, 0] : x < 15 ? [255, 255, 255] : x < 18 ? [255, 236, 190] : x < 40 ? [255, 0, 0] : [128, 128, 128]));
  assert.deepEqual(M.recorte(m), { negros: 0.1, blancos: 0.08 });
});

test('un fotograma de vídeo (I420 y NV12) mide lo mismo que su RGB, con paso y con márgenes en las filas', () => {
  const colores = [[0, 0, 0], [255, 255, 255], [128, 128, 128], [191, 0, 0], [0, 191, 0], [0, 0, 191], [224, 180, 150], [16, 16, 16]];
  const [w, h] = [64, 8];
  const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.set(colores[x >> 3], (y * w + x) * 3);
  for (const formato of ['yuv420p', 'nv12']) {
    const r = spawnSync(FFMPEG, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-vf', `scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=${formato}`, '-f', 'rawvideo', '-'], { input: rgb });
    assert.equal(r.status, 0, String(r.stderr));
    // Las filas de VideoFrame.copyTo pueden llevar relleno al final.
    const [sy, sc] = [w + 16, (formato === 'nv12' ? w : w / 2) + 16];
    const planos = formato === 'nv12' ? [{ offset: 0, stride: sy }, { offset: sy * h, stride: sc }] : [{ offset: 0, stride: sy }, { offset: sy * h, stride: sc }, { offset: sy * h + (sc * h) / 2, stride: sc }];
    const datos = new Uint8Array(sy * h + sc * h);
    let de = 0;
    planos.forEach((p, i) => {
      const [ancho, alto] = i ? [sc - 16, h / 2] : [w, h];
      for (let y = 0; y < alto; y++, de += ancho) datos.set(r.stdout.subarray(de, de + ancho), p.offset + y * p.stride);
    });
    for (const paso of [1, 2]) {
      const m = M.muestrasYuv(datos, w, h, planos, paso);
      assert.equal(m.n, (w / paso) * (h / paso));
      for (let i = 0; i < 8; i++) {
        const k = (i * 8 + 4) / paso;
        ['r', 'g', 'b'].forEach((c, j) => cerca(m[c][k], colores[i][j], 2, `${formato} ${colores[i]} ${c}`));
        cerca(m.y[k], M.luma(...colores[i]), 1, 'luma');
        cerca(m.cb[k], M.croma(...colores[i])[0], 1, 'Cb');
      }
    }
  }
});

test('el histograma para pintar no lleva peine y conserva la cuenta', () => {
  const h = new Uint32Array(256);
  for (let y = 16; y <= 235; y++) h[Math.round(((y - 16) * 255) / 219)] = 100; // luma de vídeo: 220 niveles
  assert.ok([...h].filter((n) => !n).length === 36);
  const s = M.suavizar(h);
  const medio = [...s].slice(10, 246);
  assert.ok(Math.max(...medio) - Math.min(...medio) < 20, `plana (${Math.min(...medio)}-${Math.max(...medio)})`);
  cerca([...s].reduce((a, b) => a + b, 0), 22000, 400);
});

test('la traza: lo que no hay no se pinta, más cuentas brillan más y el negro va abajo', () => {
  const px = (rgba, x, y, w) => rgba[(y * w + x) * 4 + 1];
  const o = new Uint32Array(3 * 2);
  o.set([0, 1, 400], 0); // fila 0 = nivel más bajo
  const rgba = M.trazar(o, 3, 2, [100, 200, 100], 4, new Uint8ClampedArray(3 * 2 * 4), { abajo: true });
  assert.equal(px(rgba, 0, 1, 3), 0);
  assert.ok(px(rgba, 1, 1, 3) > 20 && px(rgba, 2, 1, 3) > px(rgba, 1, 1, 3) * 3);
  assert.equal(px(rgba, 2, 0, 3), 0);
});
