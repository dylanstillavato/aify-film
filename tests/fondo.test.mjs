// Fondo del clip: lo que rellena el lienzo donde un vídeo o una foto no llega.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cfgFondo, escalaEntero, FONDO_DEFECTO, lienzoFondo, trozoFondo } from '../shared/fondo.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { FFMPEG } from '../electron/binarios.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fondo-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const [W, H] = [1080, 1920];
const h = { ancho: 1920, alto: 1080 };
const cerca = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('sin fondo, o con uno que no se conoce, el clip no lleva nada', () => {
  assert.equal(cfgFondo({}), null);
  assert.equal(cfgFondo({ fondo: { tipo: 'x' } }), null);
  assert.deepEqual(cfgFondo({ fondo: { tipo: 'desenfoque', zoom: 0.2, desenfoque: 999 } }), { ...FONDO_DEFECTO, zoom: 1, desenfoque: 120 });
});

test('el propio plano llena el lienzo justo y centrado; sin lo que se haya recortado', () => {
  const z = trozoFondo(h, {}, W, H, 1);
  cerca(z.v0, 0);
  cerca(z.v1, 1);
  cerca((z.u1 - z.u0) * 1920, 1080 * (1080 / 1920));
  cerca((z.u0 + z.u1) / 2, 0.5);
  const r = trozoFondo(h, { recorte: { arriba: 0.1, abajo: 0.1, izq: 0, der: 0 } }, W, H, 1);
  cerca(r.v0, 0.1);
  cerca(r.v1, 0.9);
  // Girado 90°, ya es vertical: entra entero.
  const g = trozoFondo(h, { rot: 90 }, W, H, 1);
  cerca(g.u0, 0);
  cerca(g.v1, 1);
  assert.deepEqual(lienzoFondo(W, H, 40), { w: 270, h: 480, sigma: 10 });
  assert.equal(lienzoFondo(W, H, 0).sigma, 0);
  cerca(escalaEntero(h, {}, W, H), (1080 / 1920) ** 2);
  cerca(escalaEntero({ ancho: 1080, alto: 1920 }, {}, W, H), 1);
});

/** Fotograma `n` exportado de un clip (RGB, W/10 × H/10) y cómo leer un píxel. */
const bruto = path.join(dir, 'b.mp4');
function fotograma(clip, n = 0) {
  if (!fs.existsSync(bruto)) execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x00C000:s=640x360:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709', bruto]);
  const m = { ruta: bruto, tipo: 'video', ancho: 640, alto: 360, fps: 30, duracion: 1, clave: 'b' };
  const p = { ...proyectoVacio(), formato: '9:16', fps: 30, medios: { m }, pistas: [{ id: 'v1', tipo: 'video' }], clips: [{ id: 'a', medio: 'm', pista: 'v1', start: 0, in: 0, dur: 1, escala: 1, x: 0, y: 0, ...clip }] };
  const g = construirGrafo(p, { dirTmp: dir, soloVideo: true });
  const o = execFileSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', `${g.grafo};[vout]trim=start_frame=${n},scale=108:192:flags=area:in_color_matrix=bt709,format=rgb24[o]`, '-map', '[o]', '-frames:v', '1', '-f', 'rawvideo', '-']);
  return (x, y) => [...o.subarray((y * 108 + x) * 3, (y * 108 + x) * 3 + 3)];
}
const es = (px, rgb, tol = 6) => assert.ok(px.every((v, i) => Math.abs(v - rgb[i]) <= tol), `${px} ≠ ${rgb}`);

test('exportado: el color rellena lo que sobra y el clip va encima', () => {
  const px = fotograma({ escala: 0.3, fondo: { tipo: 'color', color: '#FF7A1A' } });
  es(px(54, 10), [255, 122, 26]);
  es(px(54, 185), [255, 122, 26]);
  assert.ok(px(54, 96)[1] > 150 && px(54, 96)[0] < 40);
});

test('exportado: con zoom animado hacia atrás no se estira el borde: se ve el fondo', () => {
  const claves = { escala: [{ t: 0, v: 1 }, { t: 0.5, v: 0.3, curva: 'lineal' }] };
  const clip = { claves, fondo: { tipo: 'color', color: '#1E78FF' } };
  assert.ok(fotograma(clip, 0)(54, 5)[1] > 150); // al principio llena el lienzo
  es(fotograma(clip, 20)(54, 5), [30, 120, 255]);
});

test('exportado: el propio plano, oscurecido; y con el clip fuera del lienzo, solo el fondo', () => {
  const lleno = fotograma({}, 0)(54, 96);
  const px = fotograma({ escala: 0.3, fondo: { tipo: 'desenfoque', oscurece: 0.5 } });
  es(px(54, 5), lleno.map((v) => v / 2), 8);
  es(px(54, 96), lleno, 8);
  es(fotograma({ escala: 0.3, x: 5, fondo: { tipo: 'desenfoque', oscurece: 0.5 } })(54, 96), lleno.map((v) => v / 2), 8);
});

test('un proyecto sin fondos da el mismo grafo que antes (ni una cadena de más)', () => {
  const m = { ruta: '/a.mp4', tipo: 'video', ancho: 640, alto: 360, fps: 30, duracion: 9, clave: 'a' };
  const p = { ...proyectoVacio(), formato: '9:16', fps: 30, medios: { m }, pistas: [{ id: 'v1', tipo: 'video' }], clips: [{ id: 'a', medio: 'm', pista: 'v1', start: 0, in: 0, dur: 1, escala: 0.5, x: 0, y: 0 }] };
  const { grafo } = construirGrafo(p, { dirTmp: dir });
  assert.ok(!/perspective|split|lutyuv/.test(grafo));
  assert.match(grafo, /pad=1080:1920/);
});
