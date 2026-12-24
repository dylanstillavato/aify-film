// Exportar deprisa: qué vídeos van al chip, qué parte del bruto se lee, qué se reduce antes del color y
// que sin `prisa` (la vuelta atrás) el grafo es el de siempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { conChip, esPuntual, fichaDe, lecturaCorta, nombresFiltros, pasoFijoDe, rutasVideo } from '../electron/acelerar.mjs';
import { construirGrafo, dejaHueco, dondeReduce, exportarTrozo, vinetaDeprisa } from '../electron/exportar.mjs';
import { soloVideos, turnos } from '../electron/trozos.mjs';
import { FFMPEG, FFPROBE } from '../electron/binarios.mjs';

const dji = { codec_name: 'hevc', pix_fmt: 'yuv420p10le', width: 3840, height: 2160, r_frame_rate: '25/1', avg_frame_rate: '25/1' };

test('el chip, por lo que es el vídeo y no por su nombre', () => {
  assert.deepEqual(fichaDe(dji, '/x/loquesea.mov'), { chip: true, alfa: false, bits: 10, fija: true, fps: 25 });
  assert.equal(fichaDe({ ...dji, codec_name: 'h264', pix_fmt: 'yuv420p' }).chip, true);
  assert.equal(fichaDe({ ...dji, codec_name: 'h264' }).chip, false); // H.264 de 10 bits
  assert.equal(fichaDe({ ...dji, pix_fmt: 'yuv422p10le' }).chip, false);
  assert.equal(fichaDe({ ...dji, codec_name: 'prores' }).chip, false);
  assert.equal(fichaDe({ ...dji, field_order: 'tt' }).chip, false);
  assert.equal(fichaDe({ ...dji, width: 1080, height: 1920 }).chip, false); // a 1080 sale antes por ffmpeg
  assert.deepEqual(fichaDe(dji, '/x/00012.MTS'), { chip: false, alfa: false, bits: 10, fija: false, fps: 25 });
  assert.equal(fichaDe({ ...dji, codec_name: 'prores', pix_fmt: 'yuva444p12le' }).alfa, true);
  assert.deepEqual(fichaDe(null), { chip: false, fija: false, bits: 8 });
});

test('paso variable (móviles): se lee como siempre', () => {
  assert.equal(fichaDe({ ...dji, r_frame_rate: '30/1', avg_frame_rate: '26815/1000' }).fija, false);
  assert.equal(fichaDe({ ...dji, r_frame_rate: '30000/1001', avg_frame_rate: '30000/1001' }).fija, true);
});

test('si los fps del proyecto no son los del archivo, se lee como siempre', () => {
  const f = fichaDe({ ...dji, r_frame_rate: '30000/1001', avg_frame_rate: '30000/1001' });
  assert.equal(pasoFijoDe(f, { fps: 29.97 }), 29.97);
  assert.equal(pasoFijoDe(f, { fps: 30000 / 1001 }), 30000 / 1001);
  assert.equal(pasoFijoDe(f, { fps: 30 }), 0);
  assert.equal(pasoFijoDe(undefined, { fps: 30 }), 0);
});

test('con muchos vídeos en el trozo, al chip los que más leen', () => {
  const fichas = new Map([['a', { chip: true }], ['b', { chip: true }], ['c', { chip: false }]]);
  const e = (r, d) => ['-ss', '0', '-t', String(d), '-i', r];
  const con = conChip([e('a', 1), e('b', 5), e('c', 9), ['-loop', '1', '-t', '3', '-i', 'a'], e('a', 2)], fichas, 2);
  assert.deepEqual(con.map((x) => x[0] === '-hwaccel'), [false, true, false, false, true]);
});

test('looks que solo cambian el color de cada píxel', () => {
  assert.equal(esPuntual(null), true);
  assert.equal(esPuntual("lut3d=file='/a, b/x;[y].cube'"), true);
  assert.equal(esPuntual("curves=r='0/0 0.5/0.6 1/1',eq=contrast=1.1"), true);
  assert.equal(esPuntual("lut3d=file='x.cube',vignette=angle=0.5"), false);
  assert.equal(esPuntual('split[a][b];[a]gblur[c];[c][b]overlay'), false);
  assert.deepEqual(nombresFiltros("format=yuv420p,lutyuv=y='clip(val,0,255)',eq@x=gamma=1"), ['format', 'lutyuv', 'eq']);
});

test('el color va después de reducir solo si se reduce', () => {
  assert.equal(dondeReduce(['crop=3840:2160:0:0', 'scale=1920:1080:flags=lanczos'], 3840 * 2160), 1);
  assert.equal(dondeReduce(['crop=1600:900:0:0', 'scale=1920:1080:flags=lanczos'], 3840 * 2160), -1);
  assert.equal(dondeReduce(['scale=1920:1080:flags=bicubic'], 3840 * 2160), 0);
  assert.equal(dondeReduce(['scale=1920:1080:flags=bicubic'], 1280 * 720), -1);
  assert.equal(dondeReduce(["perspective=x0='1'", 'scale=1916:1076'], 3840 * 2160), -1);
});

test('se lee solo lo que se ve, con margen y sin salirse del clip', () => {
  const base = { N: 125, entero: 1500, fpsFuente: 25, fps: 25, inicioClip: 10, segundoEn: (k) => 10 + k / 25 };
  const r = lecturaCorta({ ...base, corte: 1000 });
  assert.equal(r.primero, 1000);
  assert.ok(Math.abs(r.desde - (50 - 2 / 25)) < 1e-9 && r.desde + r.dura >= 55 && r.dura < 5.3);
  assert.equal(lecturaCorta({ ...base, corte: 0 }).desde, 10);
  // Un fundido a negro ya empezado tiene que ver su principio; uno de entrada, el del clip.
  assert.equal(lecturaCorta({ ...base, corte: 1490, N: 10, saleNegro: 25 }).primero, 1475);
  assert.equal(lecturaCorta({ ...base, corte: 5, entraNegro: 12 }).primero, 0);
  assert.equal(lecturaCorta({ ...base, corte: 50, entraNegro: 12 }).primero, 50);
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-acelerar-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const bruto = path.join(tmp, 'bruto.mp4');
execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', bruto]);
const cubo = path.join(tmp, 'neutro.cube');
fs.writeFileSync(cubo, ['LUT_3D_SIZE 2', ...[0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${r * 0.9} ${g * 0.95} ${b}`)))].join('\n'));
const proyecto = (clip = {}) => ({
  version: 3, formato: '16:9', fps: 25, look: null,
  medios: { m: { ruta: bruto, tipo: 'video', ancho: 1280, alto: 720, fps: 25, duracion: 8, clave: 'x' } },
  estilos: { subtitulo: {}, titulo: {} },
  pistas: [{ id: 'v1', tipo: 'video' }],
  clips: [{ id: 'c', medio: 'm', pista: 'v1', start: 0, in: 0.5, dur: 3.2, escala: 1, x: 0, y: 0, look: cubo, trato: { vineta: Math.PI / 5 }, ...clip }],
});
const ventana = { fa: 55, fb: 65, a: 2.2, b: 2.6 };
const fichas = new Map([[bruto, { chip: false, fija: true, bits: 8, fps: 25 }]]);

/** SSIM entre dos vídeos (1 = iguales). */
function parecido(a, b) {
  const r = execFileSync(FFMPEG, ['-hide_banner', '-nostdin', '-i', a, '-i', b, '-lavfi', '[0]settb=1/25,setpts=N[a];[1]settb=1/25,setpts=N[b];[a][b]ssim=stats_file=-', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  return Math.min(...[...r.matchAll(/All:([\d.]+)/g)].map((x) => Number(x[1])));
}
const contar = (f) => Number(execFileSync(FFPROBE, ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f]).toString().replace(/\D+$/, ''));

test('sin prisa no cambia nada; con prisa lee menos', () => {
  const antes = construirGrafo(proyecto(), { ventana, soloVideo: true, dirTmp: tmp });
  assert.ok(antes.grafo.includes('vignette=') && !antes.grafo.includes('blend'));
  assert.ok(Number(antes.entradas[0][1]) < 0.5 && Number(antes.entradas[0][3]) > 2.4);
  const ahora = construirGrafo(proyecto(), { ventana, soloVideo: true, dirTmp: tmp, prisa: { fichas } });
  assert.ok(Number(ahora.entradas[0][1]) > 2.5 && Number(ahora.entradas[0][3]) < 1);
});

const rampa = { velocidad: [{ t: 1, v: 0.5, curva: 'suave' }, { t: 3, v: 1.8, curva: 'lineal' }] };
for (const [nombre, clip, vent] of [
  ['corte normal', {}, ventana],
  ['zoom con keyframes', { claves: { escala: [{ t: 1, v: 1, curva: 'lineal' }, { t: 3.5, v: 1.6, curva: 'suave' }] }, trato: { vineta: Math.PI / 5, vinetaPegada: true } }, ventana],
  ['más pequeño que el lienzo', { escala: 0.6, x: 0.1 }, ventana],
  ['zoom que deja hueco', { claves: { escala: [{ t: 0.5, v: 0.5, curva: 'lineal' }, { t: 3, v: 1.2, curva: 'suave' }] }, trato: { vineta: Math.PI / 5, vinetaPegada: true } }, ventana],
  ['posición con keyframes', { claves: { x: [{ t: 1, v: 0, curva: 'lineal' }, { t: 3.5, v: 0.3, curva: 'suave' }] } }, ventana],
  ['velocidad con keyframes', { claves: rampa }, { fa: 40, fb: 55, a: 1.6, b: 2.2 }],
  ['velocidad fija', { velocidad: { forma: 'constante', factor: 0.6 } }, ventana],
  ['fondo desenfocado', { escala: 0.5, fondo: { tipo: 'desenfoque' }, trato: undefined }, ventana],
  ['fondo de color con zoom', { fondo: { tipo: 'color', color: '#FF7A1A' }, claves: { escala: [{ t: 0.5, v: 1, curva: 'lineal' }, { t: 3, v: 0.4, curva: 'suave' }] } }, ventana],
  ['giro libre con keyframes', { claves: { giro: [{ t: 1, v: 0, curva: 'lineal' }, { t: 3.5, v: 20, curva: 'suave' }] } }, ventana],
])
  test(`mismos fotogramas y mismo color por los dos caminos: ${nombre}`, async () => {
    const [a, b] = [path.join(tmp, 'a.mp4'), path.join(tmp, 'b.mp4')];
    for (const f of [a, b]) fs.rmSync(f, { force: true });
    const error = console.error;
    const avisos = [];
    console.error = (x) => avisos.push(x);
    await exportarTrozo(proyecto(clip), { ventana: vent, salida: b, dirTmp: tmp }).promesa.finally(() => (console.error = error));
    assert.deepEqual(avisos, []); // sin haber tenido que volver atrás
    process.env.AIFY_FILM_DESPACIO = '1';
    try {
      await exportarTrozo(proyecto(clip), { ventana: vent, salida: a, dirTmp: tmp }).promesa;
    } finally {
      delete process.env.AIFY_FILM_DESPACIO;
    }
    assert.equal(contar(b), vent.fb - vent.fa);
    const s = parecido(a, b);
    assert.ok(s > 0.98, `SSIM ${s}`); // un fotograma de más o de menos baja de 0,95
  });

test('una foto con transparencia y color sigue dejando ver lo de debajo', async () => {
  // Logo de 1200×1200 (mayor que lo que ocupa): cuadro naranja en medio y lo demás transparente.
  const logo = path.join(tmp, 'logo.png');
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xFF7A1A:s=400x400:d=1:r=1', '-vf', 'format=rgba,pad=1200:1200:400:400:color=black@0', '-frames:v', '1', logo]);
  const p = proyecto({ trato: undefined, color: undefined, look: null });
  const abajo = p.clips[0];
  p.medios.logo = { ruta: logo, nombre: 'logo.png', tipo: 'imagen', duracion: 5, ancho: 1200, alto: 1200, fps: 0, audio: false, codec: 'png', log: false, clave: 'logo' };
  p.pistas.unshift({ id: 'v2', tipo: 'video', nombre: 'V2' });
  p.clips.push({ id: 'l', medio: 'logo', pista: 'v2', start: abajo.start, in: 0, dur: abajo.dur, escala: 0.4, x: 0, y: 0, color: { exposicion: 0.2, contraste: 1.1, saturacion: 1, temperatura: 0, tinte: 0 } });
  const sin = structuredClone(p);
  sin.clips.pop();
  const esquina = async (q, f) => {
    const out = path.join(tmp, f);
    await exportarTrozo(q, { ventana, salida: out, dirTmp: tmp }).promesa;
    // Un punto dentro del logo, donde es transparente.
    return [...execFileSync(FFMPEG, ['-v', 'error', '-i', out, '-frames:v', '1', '-vf', 'crop=8:8:iw/2-4-iw/8:ih/2-4,scale=1:1:flags=area,format=rgb24', '-f', 'rawvideo', '-'])];
  };
  const [con_, sin_] = [await esquina(p, 'con.mp4'), await esquina(sin, 'sin.mp4')];
  assert.ok(con_.every((x, i) => Math.abs(x - sin_[i]) < 6), `${con_} / ${sin_}`);
});

test('zoom animado que deja hueco: negro, no el borde estirado', async () => {
  const p = proyecto({ look: null, trato: null, claves: { escala: [{ t: 0.5, v: 0.5, curva: 'lineal' }, { t: 3, v: 1.2, curva: 'lineal' }] } });
  assert.equal(dejaHueco(p.clips[0], p.medios.m, { W: 1920, H: 1080, fps: 25 }), true);
  const sinHueco = { ...p.clips[0], claves: { escala: [{ t: 0.5, v: 1, curva: 'lineal' }, { t: 3, v: 1.2, curva: 'lineal' }] } };
  assert.equal(dejaHueco(sinHueco, p.medios.m, { W: 1920, H: 1080, fps: 25 }), false);
  assert.equal(dejaHueco({ ...sinHueco, x: 0.1 }, p.medios.m, { W: 1920, H: 1080, fps: 25 }), true);
  for (const despacio of ['0', '1']) {
    process.env.AIFY_FILM_DESPACIO = despacio;
    const f = path.join(tmp, 'hueco.mp4');
    await exportarTrozo(p, { ventana: { fa: 0, fb: 3, a: 0, b: 0.12 }, salida: f, dirTmp: tmp }).promesa;
    const luma = execFileSync(FFMPEG, ['-v', 'error', '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 });
    const en = (x, y) => luma[y * 1920 + x];
    // A la mitad de tamaño ocupa de 480 a 1440 y de 270 a 810.
    for (const [x, y] of [[100, 100], [960, 200], [400, 540], [1500, 540], [960, 900]]) assert.ok(en(x, y) <= 2, `(${x}, ${y}) = ${en(x, y)}`);
    let suma = 0;
    for (let x = 500; x < 1420; x += 10) suma += en(x, 540);
    assert.ok(suma / 92 > 30);
  }
  delete process.env.AIFY_FILM_DESPACIO;
});

test('la viñeta deprisa es la de ffmpeg', () => {
  const [a, b] = ['va.png', 'vb.png'].map((x) => path.join(tmp, x));
  const pintar = (f, sal) => execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:r=25:d=0.04,format=rgb24', '-filter_complex', `[0]${f},format=rgb24`, '-frames:v', '1', sal]);
  pintar(`vignette=angle=${Math.PI / 5}:dither=0`, a);
  pintar(vinetaDeprisa(Math.PI / 5, { W: 1080, H: 1920, fps: 25, id: 'v' }), b);
  const [x, y] = [a, b].map((f) => execFileSync(FFMPEG, ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 }));
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - y[i]));
  assert.ok(max <= 1, `diferencia máxima ${max}`);
});

test('si el camino rápido falla, el trozo sale por el de siempre', async () => {
  process.env.AIFY_FILM_ROMPER = '1';
  const error = console.error;
  const avisos = [];
  console.error = (x) => avisos.push(x);
  try {
    const salida = path.join(tmp, 'c.mp4');
    await exportarTrozo(proyecto(), { ventana, salida, dirTmp: tmp }).promesa;
    assert.equal(contar(salida), 10);
    assert.ok(avisos.some((x) => x.includes('por el camino de siempre')));
  } finally {
    console.error = error;
    delete process.env.AIFY_FILM_ROMPER;
  }
});

test('la copia limpia reutiliza los trozos sin nada encima del vídeo', () => {
  const p = proyecto();
  p.pistas.unshift({ id: 't1', tipo: 'texto' }, { id: 'a1', tipo: 'audio' });
  p.clips.push({ id: 't', pista: 't1', texto: 'hola', start: 5.5, dur: 1 }, { id: 'a', pista: 'a1', medio: 'm', start: 0, in: 0, dur: 7 });
  assert.equal(soloVideos(p, { a: 0, b: 5 }), true);
  assert.equal(soloVideos(p, { a: 5, b: 7 }), false);
  p.pistas[0].oculta = true;
  assert.equal(soloVideos(p, { a: 5, b: 7 }), true);
});

test('turnos: como mucho n a la vez y todos pasan, aunque uno falle', async () => {
  const pasar = turnos(2);
  let dentro = 0;
  let max = 0;
  const r = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => pasar(async () => {
    max = Math.max(max, ++dentro);
    await new Promise((ok) => setTimeout(ok, 5));
    dentro--;
    if (i === 2) throw new Error('x');
    return i;
  })));
  assert.equal(max, 2);
  assert.deepEqual(r.map((x) => x.status === 'fulfilled'), [true, false, true, true, true]);
});

test('vídeos del proyecto, también los de los clips unidos', () => {
  const p = { clips: [{ medio: 'a' }, { medio: 'c' }], medios: { a: { tipo: 'video', ruta: '/a' }, c: { compuesto: { clips: [{ medio: 'b' }], medios: { b: { tipo: 'video', ruta: '/b' } } } } } };
  assert.deepEqual([...rutasVideo(p)], ['/a', '/b']);
});
