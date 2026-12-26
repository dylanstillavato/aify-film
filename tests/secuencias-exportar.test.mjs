// Una secuencia dentro de otra, exportada: los mismos fotogramas y el mismo sonido que sin meterla, y la huella
// de cada trozo cambia solo si cambia lo que se ve en él.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo, exportarAudio, exportarTrozo, ventanasDentro } from '../electron/exportar.mjs';
import { huella, proyectoVentana, soloVideos, ventanas } from '../electron/trozos.mjs';
import { banderasCapas } from '../shared/capas.mjs';
import { normalizarProyecto, proyectoVacio } from '../shared/modelo.mjs';
import { activarSecuencia, anidar, conMedioDe, contenidoDe, idMedioDe, nuevaSecuencia, resolverSecuencias } from '../shared/secuencias.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-sec-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const bruto = (nombre, fps, hz) => {
  const ruta = path.join(dir, `${nombre}.mp4`);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=${fps}:d=4`, '-f', 'lavfi', '-i', `sine=f=${hz}:d=4:r=48000`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', ruta]);
  return { ruta, nombre, tipo: 'video', duracion: 4, ancho: 1920, alto: 1080, fps, audio: true, codec: 'h264', log: false, clave: nombre };
};
const clip = (id, medio, pista, start, inn, dur, x = {}) => ({ id, medio, pista, start, in: inn, dur, escala: 1, x: 0, y: 0, ...x });
const medios = { a: bruto('a', 30, 300), b: bruto('b', 25, 700) };
function plano() {
  const p = { ...proyectoVacio('p'), formato: '16:9', medios };
  p.clips = [
    clip('A', 'a', 'v1', 0, 0.5, 1, { enlace: 'e1' }), clip('Aa', 'a', 'a1', 0, 0.5, 1, { enlace: 'e1', volumen: 0.4 }),
    clip('B', 'b', 'v1', 1, 1, 1.4, { enlace: 'e2', claves: { x: [{ t: 1, v: 0 }, { t: 2, v: 0.1 }], escala: [{ t: 1, v: 1.3 }, { t: 2, v: 1.3 }] } }), clip('Ba', 'b', 'a1', 1, 1, 1.4, { enlace: 'e2', volumen: 0.4 }),
    clip('P', 'a', 'v2', 1.2, 2, 0.8, { escala: 0.3, x: 0.2, y: 0.2 }),
    clip('M', 'b', 'a2', 0, 0, 2.4, { volumen: 0.6 }), // «música»: baja con la voz
  ];
  return normalizarProyecto(p);
}
const crudo = (ruta, args) => execFileSync(FFMPEG, ['-v', 'error', '-i', ruta, ...args, '-'], { maxBuffer: 1 << 28 });

test('metida en una secuencia sale igual: imagen (también al ritmo del camino de siempre) y sonido', async () => {
  const p = plano();
  const r = anidar(p, ['A', 'B', 'P', 'M'], { nombre: 'Dentro' });
  assert.ok(!r.error, r.error);
  const q = resolverSecuencias(normalizarProyecto(r.proyecto));
  assert.equal(q.clips.length, 2);
  // Un trozo que empieza a mitad: de la de dentro se pide solo su parte.
  const v = { fa: 24, fb: 66, a: 0.8, b: 2.2 };
  const pedidas = ventanasDentro(q, { ventana: v, dirTmp: dir });
  assert.equal(pedidas.length, 1);
  assert.ok(pedidas[0].ventana.a >= 0.6 && pedidas[0].ventana.a <= 0.8 && pedidas[0].ventana.b <= 2.4, JSON.stringify(pedidas[0].ventana));
  const sale = async (proy, n) => {
    const d = path.join(dir, n);
    fs.mkdirSync(d);
    const mp4 = path.join(d, 'v.mp4');
    await exportarTrozo(proyectoVentana(proy, v), { ventana: v, salida: mp4, dirTmp: d }).promesa;
    await exportarAudio(proy, { salida: path.join(d, 'a.wav'), dirTmp: d, wav: true });
    return { video: crudo(mp4, ['-f', 'rawvideo', '-vf', 'scale=480:270:flags=area', '-pix_fmt', 'gray']), audio: crudo(path.join(d, 'a.wav'), ['-f', 's16le']) };
  };
  const [x, y] = [await sale(p, 'plano'), await sale(q, 'anidado')];
  process.env.AIFY_FILM_DESPACIO = '1';
  const z = await sale(q, 'despacio');
  delete process.env.AIFY_FILM_DESPACIO;
  const N = 480 * 270;
  for (const w of [y, z]) {
    assert.equal(w.video.length, 42 * N);
    assert.equal(w.video.length, x.video.length);
    for (let f = 0; f < 42; f++) {
      let s = 0;
      for (let i = f * N; i < (f + 1) * N; i++) s += Math.abs(w.video[i] - x.video[i]);
      assert.ok(s / N < 0.6, `fotograma ${f}: ${s / N}`); // un fotograma de más o de menos en testsrc2 pasa de 2
    }
    // El sonido, muestra a muestra: ni la sonoridad ni la bajada de la música se aplican dos veces.
    assert.equal(w.audio.length, x.audio.length);
    let peor = 0;
    for (let i = 0; i < x.audio.length; i += 2) peor = Math.max(peor, Math.abs(w.audio.readInt16LE(i) - x.audio.readInt16LE(i)));
    assert.ok(peor <= 2, `diferencia de ${peor}`);
  }
});

test('la huella de un trozo cambia solo si cambia lo que se ve en él', () => {
  const base = { ...proyectoVacio('h'), medios: { a: { ...medios.a, duracion: 60 } }, clips: [clip('F', 'a', 'v1', 0, 0, 2)] };
  const r = nuevaSecuencia(normalizarProyecto(base), { nombre: 'Larga', clips: [clip('x', 'a', 'v1', 0, 0, 20), { id: 't1c', pista: 't1', medio: '', start: 2, in: 0, dur: 1, texto: 'uno' }, { id: 't2c', pista: 't1', medio: '', start: 16, in: 0, dur: 1, texto: 'dos' }] });
  let p = conMedioDe(r.proyecto, idMedioDe(r.id));
  p = { ...p, clips: [...p.clips, clip('S', idMedioDe(r.id), 'v1', 2, 0, 20)] };
  const huellas = (q) => {
    const l = resolverSecuencias(q);
    return ventanas(l).map((v) => huella(proyectoVentana(l, v), v, { rapido: false, firma: 'f', banderas: banderasCapas(l) }));
  };
  const dentro = (fn) => {
    const q = activarSecuencia(p, r.id);
    return activarSecuencia({ ...q, clips: q.clips.map(fn) }, p.secuencia);
  };
  const h = huellas(p);
  assert.equal(h.length, 5);
  assert.deepEqual(huellas(dentro((c) => ({ ...c }))), h);
  // Un texto del segundo 16 de dentro (18 de fuera): solo su trozo (y los que lo tienen a menos de unos segundos).
  const cambia = huellas(dentro((c) => (c.id === 't2c' ? { ...c, texto: 'DOS' } : c))).map((x, i) => x !== h[i]);
  assert.deepEqual(cambia.slice(0, 2), [false, false]);
  assert.equal(cambia[3], true);
  assert.deepEqual(huellas(dentro((c) => (c.id === 'x' ? { ...c, volumen: 0.2 } : c))), h); // el volumen no se ve
  assert.ok(huellas({ ...p, estilos: { ...p.estilos, subtitulo: { ...p.estilos.subtitulo, color: '#00FF00' } } }).every((x, i) => x !== h[i]));
  // La copia limpia no puede reutilizar un trozo donde la de dentro enseña textos.
  assert.equal(soloVideos(resolverSecuencias(p), { a: 5, b: 10 }), false);
  assert.equal(contenidoDe(p, r.id).clips.length, 3);
});

test('los textos de dentro van en el grafo de fuera; en la copia limpia, no', () => {
  const p = plano();
  p.clips.push({ id: 'T', pista: 't1', medio: '', start: 1, in: 0, dur: 1, texto: 'hola' });
  const q = resolverSecuencias(anidar(p, ['B', 'T']).proyecto);
  const v = { fa: 0, fb: 72, a: 0, b: 2.4 };
  const g = construirGrafo(q, { ventana: v, dirTmp: dir, soloVideo: true });
  assert.match(g.grafo, /secuencia-\d+\/textos\.ass/);
  assert.doesNotMatch(construirGrafo(q, { ventana: v, dirTmp: dir, soloVideo: true, limpia: true }).grafo, /textos\.ass/);
});
