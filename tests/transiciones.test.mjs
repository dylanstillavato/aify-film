// Fundidos de vídeo: las piezas que comparten la vista previa y la exportación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuentePieza, mezclaEn, negroEn, piezaEn, piezasPista } from '../shared/transiciones.mjs';
import { partir } from '../shared/modelo.mjs';

const fps = 25;
const medios = { m: { tipo: 'video', duracion: 10 } };
const clip = (id, start, dur, inn, transicion) => ({ id, medio: 'm', pista: 'v1', start, dur, in: inn, ...(transicion ? { transicion } : {}) });

test('encadenado: A sigue h fotogramas, B empieza h antes, la duración no cambia', () => {
  const ps = piezasPista([clip('A', 3, 2, 1), clip('B', 5, 2, 1, { entra: { tipo: 'encadenado', dur: 0.4 } })], medios, fps);
  assert.equal(ps.length, 3);
  const [a, x, b] = ps;
  assert.equal(Math.round(fin(a) * fps), 120);
  assert.equal(Math.round(x.start * fps), 120);
  assert.equal(Math.round(x.dur * fps), 10);
  assert.ok(Math.abs(x.fundido.a.in - 2.8) < 1e-9); // A: 1 + (4,8 − 3)
  assert.ok(Math.abs(x.fundido.b.in - 0.8) < 1e-9); // B: 1 − 0,2
  assert.equal(Math.round(b.start * fps), 130);
  assert.ok(Math.abs(b.in - 1.2) < 1e-9);
  assert.equal(Math.round(fin(b) * fps), 175);
  assert.equal(mezclaEn(x, 0, fps), 0);
  assert.equal(mezclaEn(x, 5 / fps, fps), 0.5);
  assert.equal(piezaEn(ps, 4.9), x);
});

test('encadenado sin bruto antes de B: congela su primer fotograma', () => {
  const ps = piezasPista([clip('A', 0, 2, 0), clip('B', 2, 2, 0.12, { entra: { tipo: 'encadenado', dur: 0.8 } })], medios, fps);
  const x = ps.find((c) => c.fundido);
  assert.equal(x.fundido.b.in, 0);
  assert.equal(x.fundido.b._congela, 7); // le faltaban 0,28 s
  assert.equal(fuentePieza(x.fundido.b, 0.2, fps), 0);
  assert.ok(Math.abs(fuentePieza(x.fundido.b, 0.6, fps) - 0.32) < 1e-9);
});

test('a negro en el corte, desde negro y a negro en los bordes', () => {
  const ps = piezasPista(
    [clip('A', 0, 2, 0, { entra: { tipo: 'negro', dur: 0.4 } }), clip('B', 2, 2, 0, { entra: { tipo: 'negro', dur: 0.4 }, sale: { tipo: 'negro', dur: 1 } })],
    medios,
    fps,
  );
  const [a, b] = ps;
  assert.equal(a._entraNegro, 10);
  assert.equal(a._saleNegro, 5);
  assert.equal(b._entraNegro, 5);
  assert.equal(b._saleNegro, 25);
  assert.equal(negroEn(a, 0, fps), 1);
  assert.equal(negroEn(a, 5 / fps, fps), 0.5);
  assert.equal(negroEn(a, 46 / fps, fps), 0.2); // salida: fotograma 1 de 5
  assert.equal(negroEn(b, 0, fps), 1);
});

test('un encadenado sin clip delante no hace nada; partir deja cada fundido en su borde', () => {
  const solo = piezasPista([clip('B', 3, 2, 1, { entra: { tipo: 'encadenado', dur: 0.4 } })], medios, fps);
  assert.equal(solo[0]._entraNegro, undefined);
  const [izq, der] = partir(clip('B', 0, 4, 0, { entra: { tipo: 'negro', dur: 0.4 }, sale: { tipo: 'negro', dur: 0.4 } }), 2);
  assert.deepEqual(izq.transicion, { entra: { tipo: 'negro', dur: 0.4 } });
  assert.deepEqual(der.transicion, { sale: { tipo: 'negro', dur: 0.4 } });
});

const fin = (c) => c.start + c.dur;

test('exportación: el bruto se lee desde el fotograma que contiene el punto de entrada', async () => {
  const { inicioFotograma, entradaVideo } = await import('../electron/exportar.mjs');
  // in = 6,18 a 25 fps: el fotograma 154 (6,16 s) es el que se ve; antes empezaba en el 155.
  const ini = inicioFotograma(6.18, 25);
  assert.ok(ini > 6.149 && ini < 6.16);
  // En el borde exacto (6,2 = fotograma 155) no se va al anterior.
  const b = inicioFotograma(6.2, 25);
  assert.ok(b > 6.189 && b < 6.2);
  assert.equal(inicioFotograma(3, 0), 3);
  const ev = entradaVideo('/x/a.mp4', 6.18, 1, 25);
  assert.equal(ev.args[0], '-ss');
  assert.ok(Math.abs(Number(ev.args[1]) - ini) < 1e-3 && Number(ev.args[3]) > 1);
});

test('la mezcla de audio lleva una base de silencio desde el 0 (amix pierde las entradas que empiezan tarde)', async () => {
  const { construirGrafo } = await import('../electron/exportar.mjs');
  const { proyectoVacio } = await import('../shared/modelo.mjs');
  const base = proyectoVacio();
  const pa = base.pistas.filter((t) => t.tipo === 'audio');
  const pista = pa[0] || { id: 'a1', tipo: 'audio', papel: 'voz' };
  const pistas = pa.length ? base.pistas : [...base.pistas, pista];
  const m = { tipo: 'audio', clave: 'k', ruta: '/x.wav', duracion: 400, audio: true };
  const clips = [
    { id: 'a', pista: pista.id, medio: 'm', start: 280, dur: 5, in: 0 },
    { id: 'b', pista: pista.id, medio: 'm', start: 288, dur: 2, in: 0 },
  ];
  const g = construirGrafo({ ...base, pistas, medios: { m }, clips }, { soloAudio: true }).grafo;
  const mezcla = g.split(';\n').find((x) => /amix=inputs=3/.test(x));
  assert.ok(mezcla, g);
  const sil = mezcla.match(/^\[(sil\d+)\]/)?.[1];
  assert.ok(sil && g.includes(`anullsrc=r=48000:cl=stereo,atrim=duration=`) && g.includes(`[${sil}]`));
});
