// Pila de efectos, modos de fusión y capa de ajuste (shared/pila.mjs, shared/pila-svg.mjs y electron/pila.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { soloVideos } from '../electron/trozos.mjs';
import { banderasCapas, pilaDeCapas, tandasDe } from '../shared/capas.mjs';
import { borrarClaves, copiarClaves, moverClaves, pegarClaves, propsConClaves, propsDeClip } from '../shared/claves.mjs';
import { incluidosAlFormato, medioIncluido } from '../shared/incluidos.mjs';
import { congelarEn, partir, ponerClave, quitarClave, valorEn } from '../shared/modelo.mjs';
import { anadirEfecto, copiarEfectos, duplicarEfecto, EFECTOS_PILA, esAjuste, fusionPista, moverEfecto, nombreFx, opacidadEn, pegarEfectos, pilaEn, pilaPorFotogramas, propFx, quitarEfecto, sitioGrano, tapaLienzo } from '../shared/pila.mjs';
import { filtroPila, primitivasPila } from '../shared/pila-svg.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-pila-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const video = { tipo: 'video', codec: 'h264', ruta: '/v.mp4', nombre: 'v', ancho: 1080, alto: 1920, fps: 30, duracion: 20, clave: 'v' };
const medios = { v: video, f: { tipo: 'imagen', ruta: '/f.png', ancho: 1080, alto: 1920, clave: 'f' }, a: medioIncluido({ tipo: 'ajuste' }, '9:16') };
const clip = (x) => ({ id: 'c', medio: 'v', pista: 'v1', start: 0, in: 0, dur: 4, escala: 1, x: 0, y: 0, ...x });
const proy = (clips, x = {}) => ({ version: 3, formato: '9:16', fps: 30, medios, pistas: [{ id: 't1', tipo: 'texto', papel: 'subtitulo' }, { id: 'v2', tipo: 'video' }, { id: 'v1', tipo: 'video' }], estilos: { subtitulo: {}, titulo: {} }, clips, ...x });
const con = (tipo, v = {}, x = {}) => clip({ pila: [{ id: 'e1', tipo, v }], ...x });
const grafo = (clips, op = {}) => construirGrafo(proy(clips), { soloVideo: true, dirTmp: dir, ...op }).grafo;
const V = { fa: 60, fb: 90, a: 2, b: 3 };

test('sin efectos el grafo no cambia: ni un paso más', () => {
  const g = grafo([clip()]);
  assert.ok(!/gbrp10|px\d|blend/.test(g));
  assert.equal(grafo([clip({ pila: [] })]), g);
  assert.equal(grafo([clip({ pila: [{ id: 'e1', tipo: 'gaussiano', apagado: true, v: { radio: 40 } }] })]), g);
  assert.equal(grafo([clip({ fusion: 'multiplicar' })]), g, 'sin nada debajo, el modo de fusión no se nota');
  assert.equal(grafo([clip({ opacidad: 1 })]), g);
});

test('el orden de la pila es el orden de los pasos', () => {
  const p = [{ id: 'a', tipo: 'tinte', v: {} }, { id: 'b', tipo: 'pixelar', v: {} }];
  const [x, y] = [grafo([clip({ pila: p })]), grafo([clip({ pila: [...p].reverse() })])];
  assert.ok(x.indexOf('colorchannelmixer') < x.indexOf('pixelize'));
  assert.ok(y.indexOf('pixelize') < y.indexOf('colorchannelmixer'));
});

test('cada valor, dentro de sus límites; lo que no hace nada no se pone', () => {
  assert.equal(pilaEn(con('gaussiano', { radio: 9999 }), 0)[0].v.radio, 150);
  assert.equal(pilaEn(con('gaussiano', { radio: 0 }), 0).length, 0);
  assert.equal(pilaEn(con('inventado'), 0).length, 0);
  assert.equal(pilaEn(con('sombra'), 0, true).length, 0, 'a pantalla completa la sombra no se ve');
  assert.equal(pilaEn(con('tinte', { color: 'rojo' }), 0)[0].v.color, '#FFFFFF');
});

test('keyframes: los mismos que los demás del clip', () => {
  const prop = propFx({ id: 'e1', tipo: 'gaussiano' }, 'radio');
  let c = con('gaussiano', { radio: 10 }, { in: 5 });
  c = ponerClave(c, prop, 5, 0);
  c = ponerClave(c, prop, 7, 40);
  assert.deepEqual(propsConClaves(c), [prop]);
  assert.equal(pilaEn(c, 1)[0].v.radio, 20);
  assert.equal(valorEn(c, prop, 7), 40);
  assert.equal(c.pila[0].v.radio, 40);
  assert.ok(propsDeClip(proy([c]), c).includes(prop));
  // Partir, congelar, mover, borrar, copiar y pegar
  const [a, b] = partir(c, 1);
  assert.equal(pilaEn(a, 0.5)[0].v.radio, pilaEn(c, 0.5)[0].v.radio);
  assert.equal(pilaEn(b, 0.5)[0].v.radio, pilaEn(c, 1.5)[0].v.radio);
  const r = congelarEn(proy([c]), 'c', 1, 0.5);
  const quieto = r.proyecto.clips.find((x) => x.id === r.id);
  assert.equal(pilaEn(quieto, 0.4)[0].v.radio, 20);
  const p = proy([c, clip({ id: 'd', start: 4, pila: structuredClone(c.pila) })]);
  const refs = [{ clip: 'c', prop, t: 7 }];
  assert.equal(moverClaves(p, refs, 1).proyecto.clips[0].claves[prop][1].t, 8);
  assert.equal(borrarClaves(p, [{ clip: 'c', prop, t: 5 }, ...refs], 1).clips[0].pila[0].v.radio, 20);
  assert.equal(pegarClaves(p, copiarClaves(p, refs), ['d'], 5).proyecto.clips[1].claves[prop][0].v, 40);
  // Los tiradores no se salen de los límites del ajuste
  const t = { ...c, claves: { [prop]: [{ t: 5, v: 0 }, { t: 7, v: 140, curva: [0.3, 5, 0.6, 5] }] } };
  assert.ok(pilaEn(t, 1)[0].v.radio <= 150);
  assert.equal(quitarClave(quitarClave(c, prop, 5), prop, 7).claves, undefined);
  assert.equal(nombreFx(prop), 'Cantidad (desenfoque gaussiano)');
});

test('por tramos: los valores son los del fotograma del clip y no dependen del trozo', () => {
  const prop = 'fx.gaussiano.e1.radio';
  const c = con('gaussiano', {}, { claves: { [prop]: [{ t: 0, v: 0, curva: 'lineal' }, { t: 4, v: 40, curva: 'lineal' }] } });
  const [entero] = pilaPorFotogramas(c, 0, 120, 30);
  const [tramo] = pilaPorFotogramas(c, 60, 30, 30);
  assert.deepEqual(tramo.vs, entero.vs.slice(60, 90));
  assert.deepEqual(tramo.min, entero.min);
  assert.notDeepEqual(sitioGrano(77), sitioGrano(78));
  // Al leer solo un tramo del bruto (camino rápido), también
  const g = grafo([c], { ventana: V, prisa: { fichas: new Map([['/v.mp4', { fija: true, fps: 30, bits: 8 }]]) } });
  assert.match(g, /gblur@px\d+=sigma=20:/);
});

test('lo que lleva transparencia no la pierde', () => {
  const p = proy([con('grano')]);
  assert.ok(tapaLienzo(p, p.clips[0], video));
  assert.ok(!tapaLienzo(p, clip({ escala: 0.5 }), video));
  assert.ok(!tapaLienzo(p, clip({ medio: 'f' }), medios.f));
  assert.ok(!tapaLienzo(p, clip(), { ...video, codec: 'prores' }));
  for (const tipo of Object.keys(EFECTOS_PILA)) {
    const g = grafo([clip(), con(tipo, tipo === 'color' ? { exposicion: 1 } : {}, { id: 'd', medio: 'f', pista: 'v2' })]);
    assert.match(g, /format=gbrap10le/, tipo);
  }
});

test('editar la pila: añadir, ordenar, duplicar, quitar, copiar y pegar', () => {
  let c = ['gaussiano', 'tinte', 'grano'].reduce(anadirEfecto, clip({ in: 2 }));
  assert.deepEqual(c.pila.map((e) => e.id), ['e1', 'e2', 'e3']);
  assert.deepEqual(moverEfecto(c, 'e1', 2).pila.map((e) => e.id), ['e2', 'e3', 'e1']);
  assert.equal(moverEfecto(c, 'e1', 0), c);
  c = ponerClave(c, 'fx.gaussiano.e1.radio', 3, 33);
  const d = duplicarEfecto(c, 'e1');
  assert.deepEqual(d.pila.map((e) => e.tipo), ['gaussiano', 'gaussiano', 'tinte', 'grano']);
  assert.deepEqual(d.claves['fx.gaussiano.e4.radio'], c.claves['fx.gaussiano.e1.radio']);
  assert.equal(quitarEfecto(c, 'e1').claves, undefined);
  const otro = pegarEfectos(clip({ id: 'z', in: 10, pila: [{ id: 'e1', tipo: 'vineta', v: {} }] }), copiarEfectos(c));
  assert.deepEqual(otro.pila.map((e) => [e.id, e.tipo]), [['e1', 'vineta'], ['e2', 'gaussiano'], ['e3', 'tinte'], ['e4', 'grano']]);
  assert.equal(otro.claves['fx.gaussiano.e2.radio'].at(-1).t, 11, 'a la misma distancia del principio');
  assert.ok(!('pila' in quitarEfecto(anadirEfecto(clip(), 'tinte'), 'e1')), 'sin restos');
});

test('modos de fusión: contra lo de debajo y solo mientras lo hay', () => {
  const cs = [clip({ dur: 2 }), clip({ id: 'd', pista: 'v2', dur: 4, fusion: 'trama' })];
  const p = proy(cs);
  assert.equal(fusionPista(p, 'v2', 1), 'trama');
  assert.equal(fusionPista(p, 'v2', 3), 'normal');
  const g = grafo(cs);
  assert.match(g, /blend=all_mode=screen/);
  assert.match(g, /enable='between\(n,60,119\)'/);
  // Un texto con modo de fusión va en su propia capa y se fotografía
  const t = proy([clip(), { id: 't', pista: 't1', start: 0, dur: 2, in: 0, texto: 'Hola', fusion: 'anadir' }]);
  assert.ok(banderasCapas(t).capas);
  assert.equal(tandasDe(pilaDeCapas(t))[0].fusion, 't1');
});

test('capa de ajuste: solo en sus fotogramas, sobre lo de debajo, también en la copia limpia', () => {
  const aj = clip({ id: 'j', medio: 'a', pista: 'v2', start: 1, dur: 1, opacidad: 0.5, pila: [{ id: 'e1', tipo: 'tinte', v: {} }] });
  assert.ok(esAjuste(medios.a));
  const g = construirGrafo(proy([clip(), aj]), { soloVideo: true, dirTmp: dir });
  assert.match(g.grafo, /trim=start_frame=30:end_frame=60/);
  assert.match(g.grafo, /colorchannelmixer=aa=0\.50000/);
  assert.equal(g.entradas.length, 1, 'no lee ningún dibujo');
  assert.match(grafo([clip(), aj], { limpia: true }), /trim=start_frame=30:end_frame=60/);
  assert.ok(soloVideos(proy([clip(), aj]), V));
  assert.equal(grafo([clip(), { ...aj, pila: [] }]), grafo([clip()]));
  // Parte los textos: los de debajo salen con el ajuste y los de encima, no
  const p = proy([clip(), aj, { id: 't', pista: 't0', start: 0, dur: 4, in: 0, texto: 'debajo' }, { id: 'u', pista: 't1', start: 0, dur: 4, in: 0, texto: 'encima' }], { pistas: [{ id: 't1', tipo: 'texto' }, { id: 'v2', tipo: 'video' }, { id: 't0', tipo: 'texto' }, { id: 'v1', tipo: 'video' }] });
  assert.deepEqual(pilaDeCapas(p).map((x) => x.pista ?? x.pistas.join()), ['v1', 't0', 'v2', 't1']);
  assert.equal(incluidosAlFormato({ ...p, formato: '16:9' }).medios.a.ancho, 1920);
  assert.equal(opacidadEn({ ...aj, claves: { opacidad: [{ t: 0, v: 0, curva: 'lineal' }, { t: 1, v: 1, curva: 'lineal' }] } }, 0.25), 0.25);
});

test('las fotos salen con su color', () => {
  const g = grafo([clip({ medio: 'f', color: { exposicion: 0.2 } })]);
  assert.match(g, /colorchannelmixer[^;]*scale=out_color_matrix=bt709:out_range=tv/, 'después de su color, a los colores del vídeo');
});

test('el filtro del visor: del tamaño del lienzo y con cada paso enlazado', () => {
  for (const tipo of Object.keys(EFECTOS_PILA))
    for (const opaco of [true, false]) {
      const r = primitivasPila(pilaEn(con(tipo, tipo === 'color' ? { exposicion: 1 } : {}), 0), { W: 1080, H: 1920, k: 0.5, opaco, grano: 'blob:x' });
      const s = filtroPila('z', r);
      assert.ok(r.hay, tipo);
      assert.ok(!/NaN|undefined/.test(s), tipo);
      const hechos = new Set(['SourceGraphic', ...[...s.matchAll(/result="(\w+)"/g)].map((m) => m[1])]);
      for (const m of s.matchAll(/ in2?="(\w+)"/g)) assert.ok(hechos.has(m[1]), `${tipo}: ${m[1]}`);
      // (el direccional necesita sitio alrededor para no perder lo que entra y sale)
      if (tipo !== 'direccional') assert.match(s, /x="0" y="0" width="540" height="960"/);
    }
});

test('ffmpeg entiende cada efecto y cada modo, con keyframes', () => {
  const foto = path.join(dir, 'f.png');
  assert.equal(spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=1080x1920,format=rgba', '-frames:v', '1', foto]).status, 0);
  const m = { ...medios, f: { ...medios.f, ruta: foto } };
  const animado = (tipo) => Object.fromEntries(EFECTOS_PILA[tipo].ajustes.filter((a) => !a.color && !a.fijo).map((a) => [`fx.${tipo}.e1.${a.k}`, [{ t: 0, v: a.min }, { t: 0.1, v: (a.min + a.max) / 2 }]]));
  const correr = (clips) => {
    const g = construirGrafo(proy(clips, { medios: m }), { soloVideo: true, dirTmp: dir, ventana: { a: 0, b: 0.1 } });
    const r = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', g.grafo, '-map', '[vout]', '-f', 'framemd5', '-']);
    assert.equal(r.status, 0, String(r.stderr).slice(0, 500));
    assert.equal(String(r.stdout).split('\n').filter((l) => /^0,/.test(l)).length, 3, 'tres fotogramas');
  };
  const debajo = clip({ medio: 'f', dur: 1 });
  for (const tipo of Object.keys(EFECTOS_PILA)) correr([debajo, con(tipo, {}, { id: 'd', medio: 'f', pista: 'v2', dur: 1, claves: animado(tipo) })]);
  for (const fusion of ['oscurecer', 'multiplicar', 'aclarar', 'trama', 'anadir', 'superponer', 'luzsuave']) correr([debajo, clip({ id: 'd', medio: 'f', pista: 'v2', dur: 1, fusion })]);
  const todos = Object.keys(EFECTOS_PILA).map((tipo, i) => ({ id: `e${i}`, tipo, v: {} }));
  correr([debajo, clip({ id: 'j', medio: 'a', pista: 'v2', dur: 1, pila: todos, claves: { opacidad: [{ t: 0, v: 0 }, { t: 0.1, v: 1 }] } })]);
});
