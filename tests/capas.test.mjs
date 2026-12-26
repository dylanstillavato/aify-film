import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { colorAss } from '../electron/subtitulos.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { banderasCapas, camaraDePista, escenaDeTanda, fotosDeTanda, ordenDeAntes, pideSilueta, pilaDeCapas, tandasDe } from '../shared/capas.mjs';
import { enPista, esPistaVoz, esTitulo, nombrePista, papelTexto, reordenarPista, sinNombreDeAntes } from '../shared/pistas.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { huella, proyectoVentana } from '../electron/trozos.mjs';
import { normalizarProyecto, nuevaPista, proyectoVacio } from '../shared/modelo.mjs';

const medio = (k) => ({ tipo: 'video', clave: k, ruta: `/${k}.mp4`, nombre: k, ancho: 1080, alto: 1920, fps: 30, duracion: 60 });
const T = (id, papel = 'subtitulo') => ({ id, tipo: 'texto', papel });
const V = (id) => ({ id, tipo: 'video' });
let n = 0;
const video = (pista, start, dur, extra = {}) => ({ id: `c${n++}`, pista, medio: 'm', start, dur, in: 0, ...extra });
const texto = (pista, start, dur, extra = {}) => ({ id: `c${n++}`, pista, medio: '', start, dur, in: 0, texto: 'hola', ...extra });
const grafico = (pista, tipo, start, dur, extra = {}) => ({ id: `c${n++}`, pista, medio: '', start, dur, in: 0, grafico: { tipo, datos: {}, y: 0.5, escala: 1 }, ...extra });
const proy = (pistas, clips, estilos = {}) => ({ ...proyectoVacio(), medios: { m: medio('m') }, pistas, clips, estilos: { subtitulo: { ...proyectoVacio().estilos.subtitulo, ...estilos }, titulo: proyectoVacio().estilos.titulo } });
/** La pila en corto: «v1 < [t1] < v2». */
const corta = (p) => pilaDeCapas(p).map((x) => (x.tipo === 'video' ? x.pista : `[${x.pistas}]`)).join(' < ');

test('lo de arriba en la línea de tiempo sale encima, mezclando vídeo y texto', () => {
  const clips = [video('v1', 0, 10), video('v2', 0, 10), texto('t1', 0, 10)];
  assert.equal(corta(proy([T('t1'), V('v2'), V('v1')], clips)), 'v1 < v2 < [t1]');
  assert.equal(corta(proy([V('v2'), T('t1'), V('v1')], clips)), 'v1 < [t1] < v2');
  assert.equal(corta(proy([V('v2'), V('v1'), T('t1')], clips)), '[t1] < v1 < v2');
});

test('con todos los textos arriba, o sin coincidir en el tiempo, una sola tanda (el camino de siempre)', () => {
  const textos = [T('t2', 'titulo'), T('t1'), T('g1', 'grafico')];
  const c = [video('v1', 0, 10), video('v2', 4, 2), texto('t1', 0, 3), texto('t2', 0, 3), grafico('g1', 'cifra', 0, 3)];
  assert.equal(corta(proy([...textos, V('v2'), V('v1')], c)), 'v1 < v2 < [g1,t1,t2]');
  // El vídeo de arriba no coincide con ningún texto: no hay que fotografiar dos veces.
  assert.equal(corta(proy([V('v2'), ...textos, V('v1')], c)), 'v1 < v2 < [g1,t1,t2]');
});

test('las pistas ocultas o vacías no cuentan', () => {
  const c = [video('v1', 0, 10), video('v2', 0, 10), texto('t1', 0, 10)];
  assert.equal(corta(proy([{ ...V('v2'), oculta: true }, T('t1'), V('v3'), V('v1')], c)), 'v1 < [t1]');
});

test('detrás de la persona: la silueta es la de la escena de su tanda, en cualquier pista de subtítulos', () => {
  const p = proy([V('v2'), T('t3'), T('t1'), V('v1')], [video('v1', 0, 10), video('v2', 0, 10), texto('t1', 0, 5, { detras: true }), texto('t3', 5, 5, { detras: true }), texto('t3', 0, 5)]);
  const [tanda, ...mas] = tandasDe(pilaDeCapas(p));
  assert.equal(mas.length, 0);
  assert.deepEqual(escenaDeTanda(p, tanda).pistas.map((t) => t.id), ['v1']); // no la del vídeo que lo tapa
  assert.deepEqual(p.clips.filter((c) => pideSilueta(p, tanda, c)).map((c) => c.pista), ['t1', 't3']);
  const b = banderasCapas(p);
  assert.ok(b.capas && b.subDetras && b.delante);
  const f = fotosDeTanda(p, tanda, b, true);
  assert.equal(f.persona, true);
  assert.deepEqual([f.base.capa, f.delante.capa], ['detras', 'delante']);
});

test('la cámara mueve los vídeos que tiene debajo, no los de encima', () => {
  const p = proy([V('v2'), T('g1', 'grafico'), V('v1')], [video('v1', 0, 10), video('v2', 0, 10), grafico('g1', 'zoomgolpe', 2, 1)]);
  assert.equal(camaraDePista(p, 'v1').length, 1);
  assert.equal(camaraDePista(p, 'v2').length, 0);
});

test('un gráfico encima de un título: el título se fotografía (libass lo pintaría encima de todo)', () => {
  const c = [video('v1', 0, 10), texto('t2', 0, 5), grafico('g1', 'cifra', 0, 5)];
  assert.equal(banderasCapas(proy([T('t2', 'titulo'), T('g1', 'grafico'), V('v1')], c)).titulos, false);
  assert.equal(banderasCapas(proy([T('g1', 'grafico'), T('t2', 'titulo'), V('v1')], c)).titulos, true);
});

test('exportación: el orden del grafo es el de las pistas', () => {
  const clips = [video('v1', 0, 4), video('v2', 0, 4), texto('t1', 0, 4)];
  // Con un vídeo encima del texto, su tira se superpone después de los textos y con transparencia.
  const extras = (p) => ({ pila: pilaDeCapas(p), tandas: [{ fotografiada: true, textosMov: '/textos.mov' }] });
  const grafo = (pistas) => {
    const p = proy(pistas, clips);
    const g = construirGrafo(p, { extras: extras(p) });
    // La capa fotografiada pasa a los colores del vídeo (bt709) y con ese nombre se superpone.
    const i = g.entradas.findIndex((e) => e.includes('/textos.mov'));
    return { grafo: g.grafo, tx: new RegExp(`\\[${i}:v\\]scale=out_color_matrix=bt709[^\\[]*\\[(tc\\d+)\\]`).exec(g.grafo)[1] };
  };
  const arriba = grafo([T('t1'), V('v2'), V('v1')]);
  const medias = grafo([V('v2'), T('t1'), V('v1')]);
  const tiras = (g) => [...g.matchAll(/concat=n=\d+:v=1:a=0,settb=1\/30,setpts=N\[(t\d+)\]/g)].map((m) => m[1]);
  const [, a2] = tiras(arriba.grafo);
  const [m1, m2] = tiras(medias.grafo);
  assert.ok(arriba.grafo.indexOf(`[${a2}]overlay`) < arriba.grafo.indexOf(`[${arriba.tx}]overlay`));
  assert.ok(medias.grafo.includes(`[${m1}][${medias.tx}]overlay`));
  assert.ok(medias.grafo.indexOf(`[${m2}]overlay`) > medias.grafo.indexOf(`[${medias.tx}]overlay`));
  // La copia limpia, solo los vídeos.
  const p = proy([V('v2'), T('t1'), V('v1')], clips);
  assert.ok(!construirGrafo(p, { extras: extras(p), limpia: true }).grafo.includes('[tc'));
});

test('una capa de textos o gráficos conserva su color en el vídeo y no toca lo de debajo', () => {
  const p = proy([T('t1'), V('v1')], [video('v1', 0, 4), texto('t1', 0, 4)]);
  const g = construirGrafo(p, { extras: { pila: pilaDeCapas(p), tandas: [{ fotografiada: true, textosMov: '/textos.mov' }] } }).grafo;
  const i = /\[(\d+):v\](scale=out_color_matrix=bt709[^\[]*)\[tc\d+\]/.exec(g);
  const overlay = /\[tc\d+\](overlay=[^\[]*)\[/.exec(g)[1];
  // Fondo gris de vídeo; encima, la mitad izquierda con un color de marca y la derecha transparente.
  const [w, h] = [32, 16];
  const capa = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) capa.set([0xff, 0x55, 0x33, 255], (y * w + x) * 4);
  const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:d=0.04:r=25,format=yuv420p,geq=lum=90:cb=140:cr=120`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-',
    '-filter_complex', `[1:v]${i[2]}[c];[0:v][c]${overlay},format=yuv420p[v]`, '-map', '[v]', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], { input: capa });
  assert.equal(r.status, 0, String(r.stderr));
  const [Y, U, V_] = [(x) => r.stdout[8 * w + x], (x) => r.stdout[w * h + 4 * (w / 2) + x / 2], (x) => r.stdout[w * h * 1.25 + 4 * (w / 2) + x / 2]];
  assert.deepEqual([Y(28), U(28), V_(28)], [90, 140, 120]);
  const [y, u, v] = [(Y(6) - 16) / 219, (U(6) - 128) / 224, (V_(6) - 128) / 224];
  const rgb = [y + 1.5748 * v, y - 0.18732 * u - 0.46812 * v, y + 1.8556 * u].map((x) => Math.min(255, 255 * x));
  [0xff, 0x55, 0x33].forEach((q, k) => assert.ok(Math.abs(q - rgb[k]) <= 2, `${q} y ${rgb[k]}`));
});

test('cambiar el orden rehace los trozos en los que se nota; renombrar o añadir una pista vacía, no', () => {
  const p = proy([T('t1'), V('v2'), V('v1')], [video('v1', 0, 4), video('v2', 0, 4), texto('t1', 0, 4)]);
  const v = { fa: 0, fb: 120, a: 0, b: 4 };
  const h = (q) => huella(proyectoVentana(q, v), v, { firma: 'x', banderas: {} });
  assert.notEqual(h(p), h(reordenarPista(p, 'v2', 0)));
  assert.equal(h(p), h({ ...p, pistas: p.pistas.map((t) => (t.id === 'v2' ? { ...t, nombre: 'B-roll' } : t)) }));
  assert.equal(h(p), h(nuevaPista(p, 'texto').p));
});

test('nombres automáticos por posición; el que pone el usuario manda', () => {
  const p = proy([T('t2', 'titulo'), T('g1', 'grafico'), V('v2'), T('t1'), V('v1'), { id: 'a1', tipo: 'audio' }, { id: 'a2', tipo: 'audio' }], []);
  const nombres = (q) => q.pistas.map((t) => nombrePista(q, t));
  assert.deepEqual(nombres(p), ['Texto 2', 'Gráficos 1', 'Vídeo 2', 'Texto 1', 'Vídeo 1', 'Audio 1', 'Audio 2']);
  p.pistas[2] = { ...p.pistas[2], nombre: 'Planos bonitos' };
  assert.equal(nombres(p)[2], 'Planos bonitos');
  // Al abrir uno de antes: fuera los nombres que ponía @Film, los del usuario se quedan.
  assert.equal(sinNombreDeAntes({ id: 'v2', tipo: 'video', nombre: 'V2 B-roll' }).nombre, undefined);
  assert.equal(sinNombreDeAntes({ id: 'v2', tipo: 'video', nombre: 'Drone' }).nombre, 'Drone');
  assert.equal(sinNombreDeAntes({ id: 'a4', tipo: 'audio', nombre: 'SFX textos' }).uso, 'sfx-textos');
  assert.ok(esPistaVoz(sinNombreDeAntes({ id: 'a4', tipo: 'audio', nombre: 'A4 Voz' })));
});

test('reordenar: a cualquier hueco entre las de imagen; el audio, siempre debajo', () => {
  const p = proy([T('t1'), V('v2'), V('v1'), { id: 'a1', tipo: 'audio' }, { id: 'a2', tipo: 'audio' }], []);
  const ids = (q) => q.pistas.map((t) => t.id).join(' ');
  assert.equal(ids(reordenarPista(p, 't1', 2)), 'v2 t1 v1 a1 a2');
  assert.equal(ids(reordenarPista(p, 'v1', 0)), 'v1 t1 v2 a1 a2');
  assert.equal(ids(reordenarPista(p, 't1', 5)), 'v2 v1 t1 a1 a2');
  assert.equal(ids(reordenarPista(p, 'a2', 0)), 't1 v2 v1 a2 a1');
  // Soltarla donde estaba no cambia nada (ni deja un paso de deshacer).
  assert.equal(reordenarPista(p, 'v2', 1), p);
  assert.equal(reordenarPista(p, 'v2', 2), p);
});

test('un título llevado a otra pista sigue siendo un título', () => {
  const p = proy([T('t2', 'titulo'), T('g1', 'grafico'), V('v1')], []);
  const c = texto('t2', 0, 2);
  const m = enPista(p, c, 'g1');
  assert.equal(m.pista, 'g1');
  assert.ok(esTitulo(p, m));
  assert.equal('papel' in enPista(p, m, 't2'), false);
  assert.equal(papelTexto(p, texto('g1', 0, 1)), 'grafico');
});

test('los proyectos de antes: los textos, encima de los vídeos y entre ellos como se pintaban', () => {
  const viejo = (pistas, clips) => normalizarProyecto({ ...proy(pistas, clips), version: 2 });
  // Antes, la pista de más abajo se pintaba encima: se le da la vuelta solo si coinciden.
  const g = [T('g1', 'grafico'), T('g2', 'grafico')];
  const base = [T('t2', 'titulo'), T('t1')];
  const juntos = viejo([...base, V('v1'), ...g], [video('v1', 0, 10), grafico('g1', 'cifra', 0, 5), grafico('g2', 'cifra', 0, 5)]);
  assert.deepEqual(juntos.pistas.map((t) => t.id), ['t2', 't1', 'g2', 'g1', 'v1']);
  const sueltos = viejo([...base, ...g, V('v1')], [video('v1', 0, 10), grafico('g1', 'cifra', 0, 5), grafico('g2', 'cifra', 5, 5)]);
  assert.deepEqual(sueltos.pistas.map((t) => t.id), ['t2', 't1', 'g1', 'g2', 'v1']);
  assert.equal(juntos.version, 3);
  // Abrirlo otra vez, ya guardado, no lo toca; y uno nuevo con un vídeo encima del texto se queda así.
  assert.deepEqual(normalizarProyecto(JSON.parse(JSON.stringify(juntos))).pistas, juntos.pistas);
  const nuevo = normalizarProyecto(proy([V('v2'), T('t1'), V('v1')], []));
  assert.deepEqual(nuevo.pistas.map((t) => t.id), ['v2', 't1', 'v1']);
});

test('los proyectos de antes: una pista de títulos con gráficos se parte (el título iba encima y el gráfico debajo)', () => {
  const p = proy([T('t2', 'titulo'), T('t1'), V('v1')], [
    video('v1', 0, 10),
    texto('t2', 0, 2, { id: 'tit' }),
    texto('t1', 0, 2, { id: 's1' }),
    grafico('t2', 'cifra', 4, 2, { id: 'gra' }),
    texto('t1', 4, 2, { id: 's2' }),
  ]);
  const { pistas, clips } = ordenDeAntes(p);
  const altura = (id) => pistas.findIndex((t) => t.id === clips.find((c) => c.id === id).pista);
  assert.ok(altura('tit') < altura('s1'));
  assert.ok(altura('s2') < altura('gra'));
  assert.ok(esTitulo({ ...p, pistas }, clips.find((c) => c.id === 'tit')));
});

test('los subtítulos quemados salen con su color (blanco y negro, exactos)', () => {
  assert.equal(colorAss('#FFFFFF'), '&H00FFFFFF');
  assert.equal(colorAss('#000000', 0.5), '&H80000000');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ass-color-'));
  try {
    for (const hex of ['#E11D2A', '#FF7A1A', '#1E78FF', '#00C853']) {
      const ass = path.join(dir, 'c.ass');
      fs.writeFileSync(ass, `[Script Info]\nScriptType: v4.00+\nPlayResX: 64\nPlayResY: 64\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: x,Arial,20,${colorAss(hex)},&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:09.00,x,,0,0,0,,{\\an7\\pos(0,0)\\p1}m 0 0 l 64 0 64 64 0 64{\\p0}\n`);
      const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=25:d=0.04,format=yuv420p', '-vf', `ass=filename=${ass}`, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']);
      assert.equal(r.status, 0, String(r.stderr));
      const [y, u, v] = [(r.stdout[64 * 32 + 32] - 16) / 219, (r.stdout[4096 + 32 * 16 + 16] - 128) / 224, (r.stdout[5120 + 32 * 16 + 16] - 128) / 224];
      const sale = [y + 1.5748 * v, y - 0.18732 * u - 0.46812 * v, y + 1.8556 * u].map((x) => Math.min(255, Math.max(0, 255 * x)));
      [1, 3, 5].forEach((i, k) => assert.ok(Math.abs(parseInt(hex.slice(i, i + 2), 16) - sale[k]) <= 3, `${hex}: ${sale.map(Math.round)}`));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
