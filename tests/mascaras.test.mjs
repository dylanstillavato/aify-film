// Máscaras (shared/mascaras.mjs, electron/mascaras.mjs y el filtro de la vista previa).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { pngGris, rasterizar } from '../electron/mascaras.mjs';
import { banderasCapas } from '../shared/capas.mjs';
import { copiarClaves, moverClaves, pegarClaves, propsDeClip } from '../shared/claves.mjs';
import { medioIncluido } from '../shared/incluidos.mjs';
import { alternarPunto, anadirMascara, cambiarMascara, duplicarMascara, insertarPunto, mascarasEn, plumaDePuntos, propMascara, puntoTramo, quitarMascara, quitarPunto, rectPluma, svgMascaras, valoresMascara } from '../shared/mascaras.mjs';
import { congelarEn, normalizarProyecto, partir, ponerClave, valorEn } from '../shared/modelo.mjs';
import { copiarEfectos, duplicarEfecto, nombreFx, pegarEfectos, quitarEfecto, tapaLienzo } from '../shared/pila.mjs';
import { filtroPila, primitivasPila } from '../shared/pila-svg.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-mascaras-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const clip = (x = {}) => ({ id: 'c', medio: 'm', pista: 'v1', start: 0, in: 0, dur: 2, escala: 1, x: 0, y: 0, ...x });
const medios = { m: { tipo: 'video', ruta: 'v.mp4', nombre: 'v', ancho: 1920, alto: 1080, fps: 30, duracion: 10, codec: 'h264', clave: 'k' }, aj: medioIncluido({ tipo: 'ajuste' }, '9:16') };
const proy = (clips, x = {}) => ({ version: 3, formato: '9:16', fps: 30, medios, estilos: { subtitulo: {}, titulo: {} }, pistas: [{ id: 't1', tipo: 'texto' }, { id: 'v2', tipo: 'video' }, { id: 'v1', tipo: 'video' }], clips, ...x });
const P = (x, y, ax = 0, ay = 0, bx = 0, by = 0) => ({ x, y, ax, ay, bx, by });
const hoja = plumaDePuntos([P(0, -500), P(330, -60, 0, -240, 0, 200), P(80, 420, 170, -40), P(-330, 300)], { bw: 1080, bh: 1920 });
const cerca = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);
const caja = (pts) => [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];

test('la máscara va pegada a la imagen: zoom, posición, giro y perspectiva la mueven con ella', () => {
  const con = (x) => anadirMascara(clip(x), 'rect', { x: 0.1, y: 0, ancho: 0.2, alto: 0.5 }).clip;
  // Un 16:9 llenando un 9:16 mide 3413 px de ancho.
  const bw = (1920 * 1920) / 1080;
  const de = (x, local = 0) => mascarasEn(proy([con(x)]), con(x), local)[0];
  let [x0, y0, x1, y1] = caja(de({}).puntos);
  [x0, y0, x1, y1].forEach((v, i) => cerca(v, [540, 480, 540 + 0.2 * bw, 1440][i], 1e-6));
  [x0, y0, x1, y1] = caja(de({ escala: 0.5, x: 0.1 }).puntos);
  [x0, y0, x1, y1].forEach((v, i) => cerca(v, [540 + 108, 720, 648 + 0.1 * bw, 1200][i], 1e-6));
  const girada = de({ giro: 90 }).puntos;
  cerca(caja(girada)[3] - caja(girada)[1], 0.2 * bw, 1e-6);
  assert.equal(de({ esquinas: [{ x: 0, y: 0 }, { x: 0, y: 0.3 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }).puntos.length, 4);
  // El borde suave crece con el zoom.
  const s = (x) => mascarasEn(proy([clip()]), anadirMascara(clip(x), 'elipse', { suave: 30 }).clip, 0)[0].sigma;
  cerca(s({}), 10, 1e-6);
  cerca(s({ escala: 2 }), 20, 1e-6);
});

test('contornos: elipse, esquinas redondas, expansión y pluma', () => {
  const de = (tipo, v) => mascarasEn(proy([]), anadirMascara({ ...clip(), medio: 'aj' }, tipo, v).clip, 0)[0];
  caja(de('elipse', { ancho: 0.5, alto: 0.25, expansion: 10 }).puntos).forEach((v, i) => cerca(v, [260, 710, 820, 1210][i], 1.5));
  const r = de('rect', { ancho: 0.5, alto: 0.25, radio: 50 }).puntos;
  assert.ok(r.every(([x, y]) => Math.abs(x - 540) <= 270 + 1e-6 && Math.abs(y - 960) <= 240 + 1e-6));
  assert.ok(!r.some(([x, y]) => Math.abs(Math.abs(x - 540) - 270) < 1 && Math.abs(Math.abs(y - 960) - 240) < 1), 'sin la esquina en punta');
  assert.deepEqual(de('rect', { ancho: 0.1, alto: 0.1, expansion: -200 }).puntos, []);
  const p = de('pluma', { ...hoja, expansion: 12 });
  assert.equal(p.trazo, 12);
  const [x0, y0] = caja(p.puntos);
  cerca(x0, 210, 1);
  cerca(y0, 460, 1);
});

test('pintar el contorno: área exacta, bordes a medias, crecer y encoger', () => {
  const z = { x: 0, y: 0, w: 100, h: 80 };
  const suma = (d) => d.reduce((a, b) => a + b, 0) / 255;
  const c = [[10.5, 10.25], [50.5, 10.25], [50.5, 40.25], [10.5, 40.25]];
  const d = rasterizar(c, 0, z);
  cerca(suma(d), 1200, 2);
  assert.equal(d[20 * 100 + 30], 255);
  cerca(d[20 * 100 + 10], 128, 1);
  cerca(d[10 * 100 + 30], 191, 1);
  cerca(suma(rasterizar(c, 5, z)), 1200 + 2 * 5 * 70 + Math.PI * 25, 8);
  cerca(suma(rasterizar(c, -5, z)), 30 * 20, 6);
  // Un contorno que se cruza a sí mismo se rellena igual que en SVG (vueltas ≠ 0) y lo que se sale no rompe.
  assert.ok(suma(rasterizar([[-50, -50], [200, 200], [200, -50], [-50, 200]], 0, z)) > 0);
  const png = pngGris(d, 100, 80);
  fs.writeFileSync(path.join(dir, 'a.png'), png);
  const s = spawnSync(FFMPEG, ['-v', 'error', '-i', path.join(dir, 'a.png'), '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  assert.deepEqual(new Uint8Array(s.stdout), d);
});

test('editar: añadir, duplicar, quitar y cambiar, con sus keyframes', () => {
  const { clip: c0, id } = anadirMascara(clip(), 'elipse', { suave: 5 });
  assert.equal(id, 'm1');
  const prop = propMascara({ id }, 'suave');
  assert.equal(nombreFx(prop), 'Borde suave (máscara 1)');
  let c = ponerClave(ponerClave(c0, prop, 0, 10), prop, 1, 30);
  cerca(valoresMascara(c, c.mascaras[0], 0.5).suave, 20, 1e-9);
  const d = duplicarMascara(c, id);
  assert.deepEqual(d.clip.claves[propMascara({ id: d.id }, 'suave')], c.claves[prop]);
  const q = quitarMascara(d.clip, id);
  assert.deepEqual(Object.keys(q.claves), [propMascara({ id: d.id }, 'suave')]);
  assert.deepEqual(quitarMascara(c0, id), clip());
  c = cambiarMascara(c, id, { modo: 'restar', invertir: true, apagada: true });
  assert.deepEqual([c.mascaras[0].modo, c.mascaras[0].invertir, c.mascaras[0].apagada], ['restar', true, true]);
  assert.deepEqual(cambiarMascara(c, id, { modo: 'sumar', invertir: false, apagada: false }).mascaras[0], c0.mascaras[0].v && { ...c0.mascaras[0], v: c.mascaras[0].v });
  // Mover, copiar y pegar sus keyframes, partir y congelar: como los de cualquier otra propiedad.
  c = cambiarMascara(c, id, { apagada: false });
  const p = proy([c]);
  assert.ok(propsDeClip(p, c).includes(prop));
  const ref = { clip: 'c', prop, t: 1 };
  cerca(moverClaves(p, [ref], 0.5).proyecto.clips[0].claves[prop][1].t, 1.5, 1e-6);
  const otro = proy([c, { ...anadirMascara(clip({ id: 'd', start: 2 }), 'rect').clip }]);
  assert.equal(pegarClaves(otro, copiarClaves(p, [ref]), ['d'], 2.5).clips, 1);
  const [a, b] = partir(c, 0.5);
  cerca(valoresMascara(a, a.mascaras[0], 0.5).suave, valoresMascara(b, b.mascaras[0], 0).suave, 1e-9);
  const g = congelarEn(p, 'c', 0.5, 1);
  const quieto = g.proyecto.clips.find((x) => x.congelado);
  assert.ok(!quieto.claves);
  cerca(quieto.mascaras[0].v.suave, 20, 0.5);
});

test('la forma de la pluma lleva keyframes, y añadir o quitar puntos vale para todos', () => {
  let { clip: c, id } = anadirMascara(clip(), 'pluma', hoja);
  const prop = propMascara({ id }, 'forma');
  const otra = hoja.forma.map((q) => ({ ...q, x: q.x + 0.2 }));
  c = ponerClave(ponerClave(c, prop, 0, hoja.forma), prop, 1, otra);
  cerca(valorEn(c, prop, 0.5)[0].x, hoja.forma[0].x + 0.1, 1e-9);
  // Un punto más no cambia la curva.
  const mas = insertarPunto(c, id, 0, 0.4);
  assert.ok(mas.claves[prop].every((k) => k.v.length === 5) && mas.mascaras[0].v.forma.length === 5);
  const f = mas.mascaras[0].v.forma;
  [0.2, 0.7].forEach((u) => {
    const [x, y] = puntoTramo(otra[0], otra[1], 0.4 * u);
    const [X, Y] = puntoTramo(f[0], f[1], u);
    cerca(x, X, 1e-9);
    cerca(y, Y, 1e-9);
  });
  assert.equal(quitarPunto(mas, id, 1).claves[prop][1].v.length, 4);
  let tres = quitarPunto(c, id, 0);
  tres = quitarPunto(tres, id, 0);
  assert.equal(tres.mascaras[0].v.forma.length, 3, 'nunca menos de tres');
  const curva = alternarPunto(c, id, 0, { ancho: 0.5, alto: 0.5 }, { bw: 1080, bh: 1920 });
  assert.ok(Math.abs(curva.mascaras[0].v.forma[0].bx) > 1e-3);
  assert.equal(alternarPunto(curva, id, 0, { ancho: 0.5, alto: 0.5 }, { bw: 1080, bh: 1920 }).mascaras[0].v.forma[0].bx, 0);
  const r = rectPluma(hoja.forma);
  [r.u0, r.v0, r.u1, r.v1].forEach((v, i) => cerca(v, [0, 0, 1, 1][i], 1e-6));
});

test('las máscaras de un efecto van con él: duplicar, copiar, pegar y quitar', () => {
  const base = anadirMascara({ ...clip(), pila: [{ id: 'e1', tipo: 'pixelar', v: {} }] }, 'elipse', { x: 0.1 }, 'e1').clip;
  const c = ponerClave(base, propMascara({ id: 'm1' }, 'x'), 0, 0.3);
  const d = duplicarEfecto(c, 'e1');
  assert.deepEqual(d.mascaras.map((m) => m.efecto), ['e1', 'e2']);
  assert.ok(d.claves['fx.mascara.m2.x']);
  const q = quitarEfecto(d, 'e1');
  assert.deepEqual([q.mascaras.map((m) => m.id), Object.keys(q.claves)], [['m2'], ['fx.mascara.m2.x']]);
  const r = pegarEfectos(clip({ start: 5, in: 3 }), copiarEfectos(c));
  assert.deepEqual([r.mascaras[0].efecto, r.claves['fx.mascara.m1.x'][0]], [r.pila[0].id, { t: 3, v: 0.3 }]);
  assert.deepEqual(quitarEfecto(c, 'e1'), clip());
});

test('vista previa: el filtro recorta antes de los efectos y mezcla cada efecto con su máscara', () => {
  const L = [{ puntos: [[0, 0], [100, 0], [100, 100]], trazo: 0, sigma: 5, op: 0.5, inv: true, modo: 'sumar' }, { puntos: [[0, 0], [50, 0], [50, 50]], trazo: -4, sigma: 0, op: 1, inv: false, modo: 'restar' }];
  const svg = svgMascaras(L, 1080, 1920);
  assert.match(svg, /feGaussianBlur stdDeviation="5"/);
  assert.match(svg, /slope="-0.5" intercept="0.5"/);
  assert.match(svg, /mask-type:alpha/);
  const r = primitivasPila([{ id: 'e1', tipo: 'pixelar', v: { tamano: 20 } }], { W: 1080, H: 1920, k: 0.5, mascaras: { clip: svg, fx: { e1: svg } } });
  assert.equal(r.imagenes.filter((x) => x.includes('mask-type')).length, 2);
  assert.match(filtroPila('x', r), /operator="out"/);
});

test('sin máscaras, el grafo es el de siempre; con ella, el clip deja de tapar el lienzo', () => {
  const c = clip({ look: null });
  const g = (x) => construirGrafo(proy([x]), { soloVideo: true, dirTmp: dir }).grafo;
  assert.equal(g({ ...c, mascaras: [] }), g(c));
  assert.equal(g(cambiarMascara(anadirMascara(c, 'rect').clip, 'm1', { apagada: true })), g(c));
  const con = anadirMascara(c, 'rect').clip;
  assert.notEqual(g(con), g(c));
  assert.equal(tapaLienzo(proy([c]), c, medios.m), true);
  assert.equal(tapaLienzo(proy([con]), con, medios.m), false);
  const t = { id: 't', pista: 't1', start: 0, dur: 1, in: 0, texto: 'hola', rol: 'titulo' };
  const pt = { ...proy([t]), pistas: [{ id: 't1', tipo: 'texto', papel: 'titulo' }] };
  assert.equal(!!banderasCapas(pt).titulos, false);
  assert.equal(!!banderasCapas({ ...pt, clips: [anadirMascara(t, 'rect').clip] }).titulos, true);
  assert.deepEqual(normalizarProyecto(proy([con])).clips[0].mascaras, con.mascaras);
});

test('exportación: cada fotograma lleva la suya, igual suelto que dentro de una tirada', () => {
  const foto = path.join(dir, 'gris.png');
  spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=1080x1920', '-frames:v', '1', foto]);
  const m = { tipo: 'imagen', ruta: foto, nombre: 'g', ancho: 1080, alto: 1920, fps: 0, duracion: 5, clave: 'g' };
  let { clip: c } = anadirMascara(clip(), 'rect', { ancho: 0.2, alto: 0.2, suave: 12 });
  c = { ...c, claves: { [propMascara({ id: 'm1' }, 'x')]: [{ t: 0, v: -0.3, curva: 'lineal' }, { t: 2, v: 0.3, curva: 'lineal' }] } };
  const p = { ...proy([c]), medios: { m } };
  const saca = (fa, fb) => {
    const g = construirGrafo(p, { soloVideo: true, dirTmp: dir, ventana: { a: fa / 30, b: fb / 30, fa, fb } });
    const s = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', `${g.grafo};[vout]scale=108:192:flags=area,format=gray[o]`, '-map', '[o]', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
    assert.equal(s.status, 0, String(s.stderr).slice(0, 500));
    return s.stdout;
  };
  const N = 108 * 192;
  const tira = saca(10, 22);
  assert.equal(tira.length, 12 * N);
  for (const f of [10, 15, 21]) assert.deepEqual(saca(f, f + 1), tira.subarray((f - 10) * N, (f - 9) * N), `fotograma ${f}`);
  // Y está donde dice el keyframe: en el fotograma 15 (0,5 s), el centro va por x = 540 − 0,15·1080.
  const fila = tira.subarray(5 * N + 96 * 108, 5 * N + 97 * 108);
  let [s, n] = [0, 0];
  fila.forEach((v, x) => ((s += Math.max(0, v - 16) * (x + 0.5)), (n += Math.max(0, v - 16))));
  cerca((s / n) * 10, 540 - 162, 3);
});
