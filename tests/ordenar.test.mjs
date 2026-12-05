import assert from 'node:assert/strict';
import test from 'node:test';
import { carpetaPieza, slug } from '../electron/ordenar.mjs';
import { conPlantilla, montarEnOrden, normalizarProyecto, proyectoVacio } from '../shared/modelo.mjs';

const vid = (n, d, audio = true) => ({ ruta: `/x/${n}`, nombre: n, tipo: 'video', duracion: d, fps: 25, audio, ancho: 1920, alto: 1080 });

test('montar en orden: uno detrás de otro, con su audio enlazado', () => {
  const p = montarEnOrden(normalizarProyecto(proyectoVacio('x')), [['a', vid('a', 2)], ['b', vid('b', 3.5, false)], ['c', vid('c', 1)]]);
  assert.equal(p.fps, 25);
  const v1 = p.clips.filter((c) => c.pista === 'v1');
  assert.deepEqual(v1.map((c) => [c.medio, c.start]), [['a', 0], ['b', 2], ['c', 5.48]]);
  assert.equal(p.clips.filter((c) => c.pista === 'a1').length, 2);
  assert.equal(p.clips.find((c) => c.pista === 'a1' && c.medio === 'a').enlace, v1[0].enlace);
});

test('plantilla + montaje: el color entra en los vídeos', () => {
  const pl = { id: 'x', formato: '9:16', destinoLinea: 'sold-out/x', look: '/l.cube', reglasIA: ['r'], subtitulos: { modo: 'frase', palabras: 5, tamano: 50 }, hook: { tamano: 80 } };
  const p = montarEnOrden(conPlantilla(normalizarProyecto(proyectoVacio('x')), pl, ['g']), [['a', vid('a', 2)]]);
  assert.equal(p.clips.find((c) => c.pista === 'v1').look, '/l.cube');
  assert.equal(p.clips.find((c) => c.pista === 'a1').look, undefined);
  assert.deepEqual(p.reglasIA, ['g', 'r']);
});

test('carpeta de la pieza según la línea y el tipo', () => {
  assert.equal(slug('Cómo pido mi Ñoqui!'), 'como-pido-mi-noqui');
  const b = '/Users/dylan/Desktop/AIFY OS';
  assert.match(carpetaPieza(b, 'marca-personal', 'vlog', '2026-12-04', 'Día 1'), /marca-personal\/vlogs\/2026-12-04-dia-1$/);
  assert.match(carpetaPieza(b, 'sold-out/lmb', 'reel', '2026-12-04', 'arroz'), /sold-out\/lmb\/2026-12-04-arroz$/);
  assert.match(carpetaPieza(b, null, 'reel', '2026-12-04', 'x'), /Movies\/@Film\/2026-12-04-x$/);
});

import { dimsGiradas, filtrosGiro } from '../shared/modelo.mjs';
test('giro: dimensiones y filtros', () => {
  const m = { ancho: 1920, alto: 1080 };
  assert.deepEqual(dimsGiradas(m, { rot: 90 }), { ancho: 1080, alto: 1920 });
  assert.deepEqual(dimsGiradas(m, { rot: 180 }), { ancho: 1920, alto: 1080 });
  assert.deepEqual(dimsGiradas(m, { rot: -90 }), { ancho: 1080, alto: 1920 });
  assert.deepEqual(filtrosGiro({ rot: 270 }), ['transpose=cclock']);
  assert.deepEqual(filtrosGiro({ rot: 90, espejoH: true }), ['transpose=clock', 'hflip']);
  assert.deepEqual(filtrosGiro({}), []);
});

import { separarBroll, hayVoz } from '../shared/modelo.mjs';
test('B-roll arriba: hablados pegados en V1, b-roll en V2 donde estaba', () => {
  let p = normalizarProyecto(proyectoVacio('x'));
  const m = (n) => ({ ruta: `/x/${n}`, nombre: n, tipo: 'video', duracion: 4, ancho: 1920, alto: 1080, fps: 25, audio: true, codec: 'h264', log: false, clave: n });
  p = montarEnOrden(p, [['a', m('a')], ['b', m('b')], ['c', m('c')], ['d', m('d')]]);
  const voz = new Set(['a', 'c']);
  const r = separarBroll(p, (c) => voz.has(c.medio));
  assert.equal(r.hablados, 2);
  assert.equal(r.broll, 2);
  const v1 = r.p.clips.filter((c) => c.pista === 'v1').sort((x, y) => x.start - y.start);
  assert.deepEqual(v1.map((c) => [c.medio, c.start]), [['a', 0], ['c', 4]]);
  const a1 = r.p.clips.filter((c) => c.pista === 'a1').sort((x, y) => x.start - y.start);
  assert.deepEqual(a1.map((c) => [c.medio, c.start]), [['a', 0], ['c', 4]]);
  const v2 = r.p.clips.filter((c) => c.pista === 'v2').sort((x, y) => x.start - y.start);
  assert.deepEqual(v2.map((c) => [c.medio, c.start]), [['b', 4], ['d', 8]]);
  assert.equal(hayVoz({ in: 0, dur: 5 }, { frase: '[MÚSICA] [MÚSICA]' }), false);
  assert.equal(hayVoz({ in: 0, dur: 5 }, { frase: 'Esto es lo que te llevas' }), true);
});

import { hayPersona } from '../shared/modelo.mjs';
test('persona en cámara', () => {
  assert.equal(hayPersona({ fotos: 5, conCara: 4, area: 0.029, max: 0.045 }), true);
  assert.equal(hayPersona({ fotos: 5, conCara: 0, area: 0, max: 0 }), false);
  assert.equal(hayPersona({ fotos: 5, conCara: 3, area: 0.0026, max: 0.0047 }), false); // público de fondo
  assert.equal(hayPersona({ fotos: 5, conCara: 2, area: 0, max: 0.014 }), false);
});

import { enlazados, repararEnlaces } from '../shared/modelo.mjs';
test('trozos cortados: cada uno con su audio, no todos juntos', () => {
  // Un clip cortado en 3 por «quitar silencios», todos con el mismo enlace (el fallo).
  const clips = [
    { id: 'v1a', pista: 'v1', start: 0, dur: 2, enlace: 'e1' },
    { id: 'v1b', pista: 'v1', start: 2, dur: 3, enlace: 'e1' },
    { id: 'v1c', pista: 'v1', start: 5, dur: 1, enlace: 'e1' },
    { id: 'a1a', pista: 'a1', start: 0, dur: 2, enlace: 'e1' },
    { id: 'a1b', pista: 'a1', start: 2, dur: 3, enlace: 'e1' },
    { id: 'a1c', pista: 'a1', start: 5, dur: 1, enlace: 'e1' },
  ];
  assert.deepEqual([...enlazados(clips, new Set(['v1b']))].sort(), ['a1b', 'v1b']);
  const r = repararEnlaces(clips);
  const en = Object.fromEntries(r.map((c) => [c.id, c.enlace]));
  assert.equal(en.v1a, en.a1a);
  assert.equal(en.v1b, en.a1b);
  assert.notEqual(en.v1a, en.v1b);
  assert.notEqual(en.v1b, en.v1c);
});

import { nuevaPista, ocupada } from '../shared/modelo.mjs';
test('pistas nuevas: vídeo encima, audio debajo', () => {
  const p = normalizarProyecto(proyectoVacio('x'));
  const v = nuevaPista(p, 'video', 'v1');
  const iv = v.p.pistas.findIndex((t) => t.id === v.id);
  assert.equal(v.p.pistas[iv + 1].id, 'v1');
  const a = nuevaPista(p, 'audio');
  assert.equal(a.p.pistas[a.p.pistas.length - 1].id, a.id);
  assert.equal(ocupada({ clips: [{ pista: 'v1', start: 0, dur: 5 }] }, 'v1', 4, 6), true);
  assert.equal(ocupada({ clips: [{ pista: 'v1', start: 0, dur: 5 }] }, 'v1', 5, 6), false);
});
