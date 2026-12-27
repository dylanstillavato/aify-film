// Mezclador: volumen, panorámica, silencio y solo por pista, y máster (shared/mezcla.mjs). La exportación se
// comprueba con tonos: lo que sale de ffmpeg es lo que dicen las cuentas que usa la vista previa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { huella, proyectoVentana } from '../electron/trozos.mjs';
import * as M from '../shared/mezcla.mjs';
import { unirClips } from '../shared/compuestos.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
import { sanearProyecto } from '../shared/sanear.mjs';

const cerca = (a, b, tol, que = '') => assert.ok(a === b || Math.abs(a - b) <= tol, `${que} ${a} ≠ ${b} (±${tol})`);
const pista = (id, papel, x = {}) => ({ id, tipo: 'audio', papel, ...x });

test('dB y ganancia, ida y vuelta, y cómo se escriben', () => {
  for (const db of [-40, -6, 0, 3.5, 12]) cerca(M.aDb(M.deDb(db)), db, 1e-9);
  assert.equal(M.deDb(-Infinity), 0);
  assert.equal(M.aDb(0), -Infinity);
  assert.deepEqual([-Infinity, 0, -0.01, 3.24, -12.5].map((x) => M.textoDb(x)), ['−∞', '0,0', '0,0', '+3,2', '−12,5']);
});

test('el fader: −∞ abajo, +12 arriba, 0 dB justo en su marca, y va y vuelve', () => {
  assert.equal(M.gananciaFader(0), 0);
  cerca(M.aDb(M.gananciaFader(1)), 12, 1e-9);
  assert.equal(M.gananciaFader(M.posicionFader(1)), 1);
  let antes = -1;
  for (let i = 0; i <= 200; i++) {
    const g = M.gananciaFader(i / 200, true);
    assert.ok(g >= antes, `sube siempre (${i})`);
    antes = g;
    if (i > 14) cerca(M.posicionFader(g), i / 200, 0.004, 'ida y vuelta');
  }
});

test('panorámica: nada en el centro, todo a un lado en los extremos y una voz centrada con la misma potencia', () => {
  assert.deepEqual(M.matrizPista(1, 0), [1, 0, 0, 1]);
  assert.ok(M.matrizNeutra(M.matrizPista()));
  assert.equal(M.filtroMatriz(M.matrizPista(1, 0)), '');
  const izq = M.matrizPista(1, -100);
  assert.equal(izq[2], 0);
  assert.equal(izq[3], 0);
  cerca(izq[0], Math.SQRT1_2, 1e-9);
  for (const pan of [-100, -60, -10, 0, 35, 100]) {
    const [ll, rl, lr, rr] = M.matrizPista(1, pan);
    cerca((ll + rl) ** 2 + (lr + rr) ** 2, 2, 1e-9, `potencia ${pan}`);
    const espejo = M.matrizPista(1, -pan);
    cerca(espejo[0], rr, 1e-12);
    cerca(espejo[1], lr, 1e-12);
  }
});

test('silencio y solo: varios solos a la vez, y el silencio manda', () => {
  const p = { ...proyectoVacio(), pistas: [pista('a', 'voz'), pista('b', 'musica', { solo: true }), pista('c', 'sfx', { solo: true, muda: true }), pista('d', 'sfx', { solo: true })] };
  assert.deepEqual(M.pistasQueSuenan(p).map((t) => t.id), ['b', 'd']);
  assert.deepEqual(M.vocesQueBajanMusica(p), [], 'sin voz que suene, la música no baja');
  const q = { ...p, pistas: p.pistas.map(({ solo, ...t }) => t) };
  assert.deepEqual(M.pistasQueSuenan(q).map((t) => t.id), ['a', 'b', 'd']);
  assert.deepEqual(M.vocesQueBajanMusica(q).map((t) => t.id), ['a']);
  assert.deepEqual(M.vocesQueBajanMusica({ ...q, ducking: false }), []);
  assert.deepEqual(M.vocesQueBajanMusica({ ...q, pistas: [pista('a', 'voz', { volumen: 0 })] }), []);
});

test('lo que vuelve a su sitio no se guarda: el proyecto queda como antes', () => {
  const p = { ...proyectoVacio(), pistas: [pista('a', 'voz')] };
  const q = M.conMaster(M.conMezclaPista(p, 'a', { volumen: 2, pan: -30, solo: true }), 0.5);
  assert.deepEqual(q.pistas[0], { ...pista('a', 'voz'), volumen: 2, pan: -30, solo: true });
  assert.equal(q.master, 0.5);
  assert.deepEqual(M.conMaster(M.conMezclaPista(q, 'a', { volumen: 1, pan: 0, solo: false }), 1), p);
});

test('sanear: volumen, panorámica, solo y máster en sus límites, y lo que no es un número fuera', () => {
  const con = (x, y = {}) => sanearProyecto({ ...proyectoVacio(), pistas: [pista('a', 'voz', x)], ...y });
  const bien = { ...proyectoVacio(), master: 0.7, pistas: [pista('a', 'voz', { volumen: 0.5, pan: -20, solo: true })] };
  assert.equal(sanearProyecto(bien), bien, 'lo normal no se toca');
  assert.deepEqual(con({ volumen: 900, pan: 9000, solo: 'sí' }).pistas[0], pista('a', 'voz', { volumen: M.GANANCIA_MAX, pan: 100 }));
  assert.deepEqual(con({ volumen: '1;volume=9', pan: NaN, solo: 1 }).pistas[0], pista('a', 'voz'));
  assert.equal(con({}, { master: -3 }).master, 0);
  assert.equal('master' in con({}, { master: '2' }), false);
});

// ── Exportación ──
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mezcla-test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
/** Un tono por canal (Hz, amplitud). */
const tono = (nombre, [fl, al], [fr, ar], dur = 2) => {
  const ruta = path.join(dir, `${nombre}.wav`);
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=exprs='${al}*sin(2*PI*${fl}*t)|${ar}*sin(2*PI*${fr}*t)':s=48000:d=${dur}`, '-c:a', 'pcm_f32le', ruta]);
  return { ruta, nombre, tipo: 'audio', duracion: dur, ancho: 0, alto: 0, fps: 0, audio: true, codec: 'pcm', log: false, clave: nombre };
};
const medios = { voz: tono('voz', [400, 0.2], [400, 0.2]), mus: tono('mus', [1000, 0.1], [3000, 0.05]), sfx: tono('sfx', [6000, 0.05], [6000, 0]) };
const clip = (medio, pista_, x = {}) => ({ id: `c-${medio}-${pista_}`, medio, pista: pista_, start: 0, in: 0, dur: 2, volumen: 1, ...x });
const proy = (pistas, clips, x = {}) => ({ ...proyectoVacio('x'), sonoridad: false, medios, pistas: [{ id: 'v1', tipo: 'video' }, ...pistas], clips, ...x });
/** Exporta solo el audio y mide la amplitud de cada tono en cada canal: { [Hz]: [L, R] }. */
function exportado(p, op = {}) {
  const g = construirGrafo(p, { soloAudio: true, dirTmp: dir, ...op });
  const guion = path.join(dir, 'grafo.txt');
  fs.writeFileSync(guion, g.grafo);
  const r = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex_script', guion, '-map', '[aout]', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-'], { maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, String(r.stderr));
  const x = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
  const [a, b] = [48000 * 0.9, 48000 * 1.9]; // pasado el arranque del compresor
  return Object.fromEntries(
    [400, 1000, 3000, 6000].map((f) => [
      f,
      [0, 1].map((c) => {
        let [s, k] = [0, 0];
        for (let i = a; i < b; i++) {
          const w = (2 * Math.PI * f * i) / 48000;
          s += x[2 * i + c] * Math.sin(w);
          k += x[2 * i + c] * Math.cos(w);
        }
        return (2 * Math.hypot(s, k)) / (b - a);
      }),
    ]),
  );
}
/** Lo que tiene que dar: cada tono (con su amplitud por canal) por la matriz de su pista y el máster. */
const esperado = (t, [l, r], master = 1) => {
  const [a, b, c, d] = M.matrizDePista(t);
  return [Math.abs(a * l), Math.abs(b * r), Math.abs(c * l), Math.abs(d * r)].map((x) => x * master);
};
const mismoDb = (real, quiere, que) => (quiere < 1e-6 ? assert.ok(real < 1e-4, `${que}: ${real} y no silencio`) : cerca(M.aDb(real), M.aDb(quiere), 0.05, que));

test('sin nada en el mezclador, el grafo de la exportación es el de siempre', () => {
  const limpio = proy([pista('a1', 'voz'), pista('a2', 'musica')], [clip('voz', 'a1'), clip('mus', 'a2')]);
  const neutro = { ...limpio, master: 1, pistas: limpio.pistas.map((t) => (t.tipo === 'audio' ? { ...t, volumen: 1, pan: 0 } : t)) };
  const g = construirGrafo(limpio, { soloAudio: true, dirTmp: dir }).grafo;
  assert.equal(construirGrafo(neutro, { soloAudio: true, dirTmp: dir }).grafo, g);
  assert.doesNotMatch(g, /pan=|mpista/);
});

test('volumen, panorámica y máster salen en el vídeo como dicen las cuentas (nivel y reparto por canal)', () => {
  for (const [volumen, pan, master] of [[0.5, 0, 1], [1, -100, 1], [1, 60, 1], [3.9, -35, 0.4], [0, 20, 1]]) {
    const t = pista('a2', 'musica', { volumen, pan });
    const r = exportado(proy([t], [clip('mus', 'a2')], { master }));
    const [ll, rl, lr, rr] = esperado(t, [0.1, 0.05], master);
    mismoDb(r[1000][0], ll, `${volumen}/${pan} L→L`);
    mismoDb(r[3000][0], rl, `${volumen}/${pan} R→L`);
    mismoDb(r[1000][1], lr, `${volumen}/${pan} L→R`);
    mismoDb(r[3000][1], rr, `${volumen}/${pan} R→R`);
  }
});

test('solo y silencio al exportar; la copia limpia no hace caso del solo', () => {
  const p = proy([pista('a1', 'voz'), pista('a2', 'musica', { solo: true })], [clip('voz', 'a1'), clip('mus', 'a2')]);
  const r = exportado(p);
  mismoDb(r[400][0], 0, 'la voz no suena');
  mismoDb(r[1000][0], 0.1, 'la música, sin bajar');
  const l = exportado(p, { limpia: true });
  mismoDb(l[400][0], 0.2, 'copia limpia');
  mismoDb(l[1000][0], 0, 'copia limpia sin música');
  mismoDb(exportado({ ...p, pistas: [pista('a1', 'voz', { solo: true, muda: true }), pista('a2', 'musica')] })[1000][0], 0, 'el silencio manda');
});

test('el fader va después de que la voz baje la música, y mover el de la voz no cambia cuánto baja', () => {
  const pistas = (voz, mus) => proy([pista('a1', 'voz', voz), pista('a2', 'musica', mus)], [clip('voz', 'a1'), clip('mus', 'a2')]);
  const base = exportado(pistas({}, {}));
  assert.ok(M.aDb(base[1000][0] / 0.1) < -2, 'la música baja con la voz');
  const conVoz = exportado(pistas({ volumen: 0.25, pan: 50 }, {}));
  mismoDb(conVoz[1000][0], base[1000][0], 'misma bajada');
  mismoDb(conVoz[400][0], 0.2 * (M.matrizPista(0.25, 50)[0] + M.matrizPista(0.25, 50)[1]), 'la voz, por su fader');
  mismoDb(exportado(pistas({}, { volumen: 0.5 }))[1000][0], base[1000][0] / 2, 'el fader de la música, detrás');
  mismoDb(exportado(pistas({ volumen: 0 }, {}))[1000][0], 0.1, 'con la voz en −∞ la música no baja');
  // Dos voces, una tocada y otra no.
  const dos = exportado(proy([pista('a1', 'voz'), pista('a3', 'voz', { volumen: 0.5 }), pista('a2', 'musica')], [clip('voz', 'a1'), clip('sfx', 'a3'), clip('mus', 'a2')]));
  mismoDb(dos[400][0], 0.2, 'voz sin tocar');
  mismoDb(dos[6000][0], 0.025, 'voz tocada');
});

test('con un solo clip de voz, la música sigue cuando la voz acaba', () => {
  for (const voz of [{}, { volumen: 0.5 }]) {
    const r = exportado(proy([pista('a1', 'voz', voz), pista('a2', 'musica')], [{ ...clip('voz', 'a1'), dur: 0.4 }, clip('mus', 'a2')]));
    assert.ok(M.aDb(r[1000][0] / 0.1) > -1.5, `la música no se corta (${r[1000][0]})`);
  }
});

test('la mezcla no rehace los trozos de vídeo que ya están exportados', () => {
  const p = proy([pista('a1', 'voz')], [clip('voz', 'a1')]);
  const v = { fa: 0, fb: 60, a: 0, b: 2 };
  const h = (q) => huella(proyectoVentana(q, v), v, { firma: 'x', banderas: {} });
  assert.equal(h(M.conMaster(M.conMezclaPista(p, 'a1', { volumen: 2, pan: 10, solo: true }), 0.3)), h(p));
});

test('al unir clips, su pista de dentro no vuelve a aplicar el mezclador', () => {
  const video = (id, start) => ({ id, medio: id === 'x1' ? 'm1' : 'm2', pista: 'v1', start, in: 0, dur: 1, enlace: `e${id}` });
  const m = { ...medios.voz, tipo: 'video', ancho: 100, alto: 100, fps: 30 };
  const p = {
    ...proy([pista('a1', 'voz', { volumen: 0.5, pan: 30, solo: true }), pista('a2', 'voz', { volumen: 0.25 })], [video('x1', 0), video('x2', 1), { ...clip('m1', 'a1'), dur: 1, enlace: 'ex1' }, { ...clip('m2', 'a2'), start: 1, dur: 1, enlace: 'ex2' }]),
    medios: { m1: m, m2: { ...m, clave: 'otro' } },
  };
  const r = unirClips(p, new Set(['x1', 'x2']));
  assert.ok(!r.error, r.error);
  const dentro = r.proyecto.medios[r.medio].compuesto.pistas.filter((t) => t.tipo === 'audio');
  // El clip unido queda en «a1», que ya lleva su −6 dB: la otra solo guarda lo que le falta.
  assert.deepEqual(dentro.map((t) => [t.id, t.volumen, t.pan, t.solo]), [['a1', undefined, undefined, undefined], ['a2', 0.5, undefined, undefined]]);
});

// ── Vúmetros y sonoridad ──
test('el vúmetro sube al momento, cae a 20 dB por segundo, y la marca y el piloto aguantan', () => {
  let v = M.pasoVu(M.vuParado(), 0.5, 1 / 60);
  cerca(v.db, -6.02, 0.01);
  v = M.pasoVu(v, 0, 0.5);
  cerca(v.db, -16.02, 0.01);
  cerca(v.marca, -6.02, 0.01);
  assert.equal(v.satura, false);
  v = M.pasoVu(v, 1.2, 0.01);
  assert.equal(v.satura, true);
  for (let i = 0; i < 400; i++) v = M.pasoVu(v, 0, 1 / 60);
  assert.ok(M.vuQuieto(v));
  assert.equal(v.satura, true, 'el piloto, hasta que se pulse');
  assert.equal(M.pasoVu(M.vuParado(), 1, 0.01).satura, false, '0 dBFS justo no satura');
});

test('la escala del vúmetro sube sin saltos de −60 a 0 dBFS', () => {
  assert.equal(M.posicionVu(-60), 0);
  assert.equal(M.posicionVu(0), 1);
  for (let db = -60; db < 0; db += 0.5) assert.ok(M.posicionVu(db + 0.5) - M.posicionVu(db) < 0.02 && M.posicionVu(db + 0.5) >= M.posicionVu(db), `${db}`);
});

const filtrar = (x, { b, a }) => {
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = b[0] * x[i] + b[1] * (x[i - 1] || 0) + b[2] * (x[i - 2] || 0) - a[1] * (y[i - 1] || 0) - a[2] * (y[i - 2] || 0);
  return y;
};
test('LUFS momentáneos y cortos: los de ebur128 de ffmpeg, a 48 y a 44,1 kHz', () => {
  const k = M.ponderacionK(48000);
  cerca(k[0].b[0], 1.53512485958697, 1e-9, 'coeficiente de la norma');
  cerca(k[1].a[1], -1.99004745483398, 1e-9, 'coeficiente de la norma');
  for (const fs_ of [48000, 44100]) {
    // Ruido rosa con golpes de volumen y los canales distintos.
    const src = `anoisesrc=c=pink:r=${fs_}:d=6:a=0.5:s=7,aformat=channel_layouts=mono,asplit[x][y];[x]volume='0.2+0.7*lt(mod(t,1.7),0.6)':eval=frame[l];[y]highpass=f=900,volume=0.6[r];[l][r]join=inputs=2:channel_layout=stereo`;
    const pcm = spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', src, '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }).stdout;
    const x = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length));
    const med = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-f', 'lavfi', '-i', `${src},ebur128=framelog=verbose`, '-v', 'verbose', '-f', 'null', '-'], { maxBuffer: 1 << 28 });
    const filas = [...String(med.stderr).matchAll(/t:\s*([\d.]+)\s.*?M:\s*(-?[\d.]+|-inf|nan) S:\s*(-?[\d.]+|-inf|nan)/g)].map((m) => m.slice(1).map(Number));
    assert.ok(filas.length > 50, `ebur128 da ${filas.length} medidas`);
    const canal = (c) => M.ponderacionK(fs_).reduce(filtrar, Float64Array.from({ length: x.length / 2 }, (_, i) => x[2 * i + c]));
    const [l, r] = [canal(0), canal(1)];
    const [corta, mom] = [M.ventanaSonora(3, fs_), M.ventanaSonora(0.4, fs_)];
    const paso = Math.round(0.1 * fs_);
    filas.forEach(([, m, s], i) => {
      const tr = (y) => M.cuadrados(y.subarray(i * paso, (i + 1) * paso));
      const suma = tr(l) + tr(r);
      corta.anadir(suma, paso);
      mom.anadir(suma, paso);
      if (i >= 4) cerca(mom.valor(), m, 0.1, `M a ${fs_} (${i})`);
      if (i >= 30) cerca(corta.valor(), s, 0.1, `S a ${fs_} (${i})`);
    });
  }
});
