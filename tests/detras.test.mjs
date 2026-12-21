import test from 'node:test';
import assert from 'node:assert/strict';
import { detrasPorDefecto, detrasEfectivo, ponerDetras, hayDetrasAMano, detrasAMano, conLadoForzado } from '../shared/detras.mjs';

const proy = (sub = {}) => ({
  estilos: { subtitulo: sub, titulo: {} },
  pistas: [
    { id: 's', tipo: 'texto', papel: 'subtitulo' },
    { id: 't', tipo: 'texto', papel: 'titulo' },
    { id: 'g', tipo: 'texto', papel: 'grafico' },
    { id: 'o', tipo: 'texto', papel: 'titulo', oculta: true },
    { id: 'v', tipo: 'video' },
  ],
  clips: [],
});

test('detrás de la persona: sin tocar, lo de siempre (proyectos viejos igual)', () => {
  assert.equal(detrasPorDefecto(proy(), { pista: 's', texto: 'hola' }), false);
  assert.equal(detrasPorDefecto(proy({ detras: true }), { pista: 's', texto: 'hola' }), true);
  assert.equal(detrasPorDefecto(proy({ detras: true }), { pista: 's', texto: 'hola', delante: true }), false);
  assert.equal(detrasPorDefecto(proy({ detras: true }), { pista: 't', texto: 'título' }), false);
  assert.equal(detrasPorDefecto(proy(), { pista: 'g', grafico: { tipo: 'cabeza', datos: {} } }), true);
  assert.equal(detrasPorDefecto(proy(), { pista: 'g', grafico: { tipo: 'featuring', datos: {} } }), false);
  const p = proy();
  p.clips = [{ id: 'a', pista: 's', texto: 'x' }, { id: 'b', pista: 'g', grafico: { tipo: 'cabeza', datos: {} } }];
  assert.equal(hayDetrasAMano(p), false);
});

test('detrás de la persona: a mano manda sobre el estilo', () => {
  const p = proy({ detras: true });
  const sub = { id: 'a', pista: 's', texto: 'hola' };
  // Ya va detrás por estilo: marcarlo no guarda nada; quitarlo guarda false.
  assert.equal('detras' in ponerDetras(p, sub, true), false);
  const fuera = ponerDetras(p, sub, false);
  assert.equal(fuera.detras, false);
  assert.equal(detrasEfectivo(p, fuera), false);
  assert.equal('detras' in ponerDetras(p, fuera, true), false);
  // Un título o un gráfico normal: detrás solo a mano.
  const tit = ponerDetras(p, { id: 't1', pista: 't', texto: 'T' }, true);
  assert.equal(tit.detras, true);
  assert.equal(detrasEfectivo(p, tit), true);
  const gr = ponerDetras(p, { id: 'g1', pista: 'g', grafico: { tipo: 'tarjetaflotante', datos: {} } }, true);
  assert.equal(gr.detras, true);
  p.clips = [gr];
  assert.equal(hayDetrasAMano(p), true);
  // En una pista oculta o de vídeo no cuenta.
  assert.equal(detrasAMano(p, { pista: 'o', texto: 'x', detras: true }), false);
  assert.equal(detrasAMano(p, { pista: 'v', detras: true }), false);
  // Muro / órbita / cabeza: marcado = entero detrás; desmarcado = como siempre (sin guardar nada).
  const cab = { id: 'c', pista: 'g', grafico: { tipo: 'cabeza', datos: {} } };
  assert.equal(ponerDetras(p, cab, true).detras, true);
  assert.equal('detras' in ponerDetras(p, { ...cab, detras: true }, false), false);
});

test('detrás de la persona: las líneas de un bloque siguen al clip marcado', () => {
  const c = { id: 'b', texto: 'a b', delante: true, diseno: { lineas: [{ delante: true }, {}] } };
  assert.equal(conLadoForzado(c), c);
  const d = conLadoForzado({ ...c, detras: true });
  assert.equal(d.delante, false);
  assert.deepEqual(d.diseno.lineas.map((l) => l.delante), [false, false]);
  assert.deepEqual(conLadoForzado({ ...c, detras: false }).diseno.lineas.map((l) => l.delante), [true, true]);
});
