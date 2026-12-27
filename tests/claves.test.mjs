import test from 'node:test';
import assert from 'node:assert/strict';
import { encuadreEn, fuenteEn, localDeFuente, partir, ponerClave, quitarClave, valorEn, velocidadEn, extremosRampa, RAMPAS, INTENSIDADES } from '../shared/modelo.mjs';
import { remapeoVelocidad, expresionClave } from '../electron/exportar.mjs';

test('las rampas no cambian la duración ni el tramo del bruto', () => {
  for (const forma of Object.keys(RAMPAS)) {
    for (const lento of Object.values(INTENSIDADES)) {
      const c = { in: 5, dur: 3, start: 10, velocidad: { forma, lento } };
      assert.ok(Math.abs(fuenteEn(c, 0) - 5) < 1e-9);
      assert.ok(Math.abs(fuenteEn(c, 3) - 8) < 1e-6, `${forma} ${lento}`);
      assert.ok(Math.abs(localDeFuente(c, fuenteEn(c, 1.234)) - 1.234) < 0.01);
    }
  }
});

test('rápido → lento → rápido', () => {
  const c = { in: 0, dur: 4, start: 0, velocidad: { forma: 'rampa', lento: 0.3 } };
  const { rapido, lento } = extremosRampa(c.velocidad);
  assert.ok(rapido > 2 && Math.abs(lento - 0.3) < 1e-6);
  assert.ok(velocidadEn(c, 0.1) > 2 && velocidadEn(c, 2) < 0.35 && velocidadEn(c, 3.9) > 2);
  assert.match(remapeoVelocidad(c), /^setpts='/);
  assert.equal(remapeoVelocidad({ in: 0, dur: 1 }), null);
});

test('keyframes pegados al bruto: cortar no los mueve', () => {
  let c = { id: 'a', in: 10, dur: 4, start: 2, escala: 1 };
  c = ponerClave(c, 'escala', 12, 2); // guarda también 1 al principio
  assert.deepEqual(c.claves.escala.map((k) => [k.t, k.v]), [[10, 1], [12, 2]]);
  assert.equal(valorEn(c, 'escala', 11), 1.5);
  assert.equal(encuadreEn(c, 2).escala, 2);
  const [, der] = partir(c, 3); // der empieza en el segundo 11 del bruto
  assert.equal(encuadreEn(der, 0).escala, 1.5);
  assert.equal(quitarClave(quitarClave(c, 'escala', 12), 'escala', 10).claves, undefined);
  assert.match(expresionClave(c, 'escala', 1), /^if\(lt\(t,/);
});

test('keyframes de volumen', () => {
  let c = { id: 'a', in: 0, dur: 4, start: 0, volumen: 1 };
  c = ponerClave(c, 'volumen', 2, 0.2);
  assert.equal(valorEn(c, 'volumen', 0), 1);
  assert.ok(Math.abs(valorEn(c, 'volumen', 3) - 0.2) < 1e-9);
  assert.equal(encuadreEn(c, 1), c); // el volumen no toca el encuadre
  assert.match(expresionClave(c, 'volumen', 1), /^if\(lt\(t,/);
});

import { spawnSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import { matrizColor, filtrosColor, valoresFeColor, colorNeutro } from '../shared/modelo.mjs';
test('color manual: neutro no hace nada y la matriz sale igual en vista previa y export', () => {
  assert.equal(matrizColor({ exposicion: 0, contraste: 1, saturacion: 1, temperatura: 0, tinte: 0 }), null);
  assert.deepEqual(filtrosColor(undefined), []);
  assert.ok(colorNeutro(undefined));
  const bn = matrizColor({ saturacion: 0 });
  assert.ok(Math.abs(bn.m[0][1] - 0.7152) < 1e-9 && Math.abs(bn.m[2][1] - 0.7152) < 1e-9); // blanco y negro
  assert.equal(valoresFeColor({ contraste: 1.2 }).split(' ').length, 20);
  assert.match(filtrosColor({ contraste: 1.2 }).join(','), /^format=gbrap.*colorchannelmixer=.*:ra=-0\.10000:ga=-0\.10000:ba=-0\.10000$/);
  assert.equal(filtrosColor({ exposicion: 0.5 }).length, 1);
});

import { aplicarVelocidad, factorConstante, finFuente, largoFuente, palabrasDelMontaje } from '../shared/modelo.mjs';
import { cadenaAtempo } from '../electron/exportar.mjs';

test('velocidad constante: fuenteEn, localDeFuente y velocidadEn', () => {
  const c = { id: 'a', in: 4, dur: 2, start: 10, velocidad: { forma: 'constante', factor: 1.5 } };
  assert.equal(factorConstante(c), 1.5);
  assert.equal(largoFuente(c), 3);
  assert.equal(finFuente(c), 7);
  assert.equal(fuenteEn(c, 0), 4);
  assert.equal(fuenteEn(c, 2), 7);
  assert.equal(fuenteEn(c, 1), 5.5);
  assert.equal(localDeFuente(c, 5.5), 1);
  assert.equal(velocidadEn(c, 0.3), 1.5);
  assert.equal(extremosRampa(c.velocidad), null);
  // Las rampas siguen usando dur como largo del bruto.
  assert.ok(Math.abs(largoFuente({ in: 0, dur: 3, velocidad: { forma: 'rampa', lento: 0.3 } }) - 3) < 1e-9);
});

test('partir un clip a velocidad constante deja el punto de entrada bien', () => {
  const c = { id: 'a', in: 10, dur: 4, start: 2, velocidad: { forma: 'constante', factor: 2 } };
  const [izq, der] = partir(c, 3); // 1 s del montaje = 2 s del bruto
  assert.equal(izq.dur, 1);
  assert.equal(finFuente(izq), 12);
  assert.equal(der.in, 12);
  assert.equal(der.dur, 3);
  assert.equal(finFuente(der), 18);
  assert.equal(finFuente(der), finFuente(c));
});

test('aplicarVelocidad: mismo tramo del bruto, cambia la duración y recorre la pista', () => {
  const clips = [
    { id: 'v1', pista: 'v1', in: 0, dur: 4, start: 0, enlace: 'e' },
    { id: 'a1', pista: 'a1', in: 0, dur: 4, start: 0, enlace: 'e' },
    { id: 'v2', pista: 'v1', in: 0, dur: 2, start: 4 },
    { id: 'a2', pista: 'a1', in: 0, dur: 2, start: 5 },
  ];
  const esAudio = (c) => c.pista === 'a1';
  const r = aplicarVelocidad(clips, new Set(['v1', 'a1']), { forma: 'constante', factor: 2 }, { fps: 30, esAudio });
  const por = Object.fromEntries(r.map((c) => [c.id, c]));
  assert.equal(por.v1.dur, 2);
  assert.equal(por.a1.dur, 2);
  assert.deepEqual(por.a1.velocidad, { forma: 'constante', factor: 2 });
  assert.equal(finFuente(por.v1), 4);
  assert.equal(por.v2.start, 2);
  assert.equal(por.a2.start, 3);
  // Normal: vuelve a ×1 con el mismo tramo.
  const n = aplicarVelocidad(r, new Set(['v1', 'a1']), null, { fps: 30, esAudio });
  const pn = Object.fromEntries(n.map((c) => [c.id, c]));
  assert.equal(pn.v1.dur, 4);
  assert.equal(pn.v1.velocidad, undefined);
  assert.equal(pn.v2.start, 4);
  assert.equal(pn.a2.start, 5);
  // Una rampa escribe claves de velocidad (también en el audio, que la sigue) y deja la duración del tramo.
  const rr = aplicarVelocidad(r, new Set(['v1', 'a1']), { forma: 'rampa', lento: 0.3 }, { fps: 30, esAudio });
  const pr = Object.fromEntries(rr.map((c) => [c.id, c]));
  assert.equal(pr.v1.dur, 4);
  assert.equal(pr.v1.velocidad, undefined);
  assert.equal(pr.v1.claves.velocidad.length, RAMPAS.rampa.forma.length);
  assert.ok(Math.abs(finFuente(pr.v1) - 4) < 0.02);
  assert.deepEqual(pr.a1.claves.velocidad, pr.v1.claves.velocidad);
  assert.equal(pr.a1.dur, 4);
  // Sin pasar del final del medio.
  const lento = aplicarVelocidad([{ id: 'x', pista: 'v1', in: 0, dur: 1, start: 0 }], new Set(['x']), { forma: 'constante', factor: 0.25 }, { fps: 30, duracionMedio: () => 1 });
  assert.equal(lento[0].dur, 4);
});

test('palabras de un clip a velocidad constante en su sitio del montaje', () => {
  const p = {
    pistas: [{ id: 'a1', tipo: 'audio', papel: 'voz' }],
    medios: { m: { clave: 'k' } },
    clips: [{ id: 'c', medio: 'm', pista: 'a1', in: 2, dur: 2, start: 10, velocidad: { forma: 'constante', factor: 2 } }],
  };
  const ws = palabrasDelMontaje(p, { k: [{ s: 4, e: 5, t: 'hola' }] });
  assert.equal(ws.length, 1);
  assert.equal(ws[0].s, 11);
  assert.equal(ws[0].e, 11.5);
});

test('exportar a velocidad constante: setpts y cadena de atempo', () => {
  const c = { in: 0, dur: 2, velocidad: { forma: 'constante', factor: 2 } };
  assert.equal(remapeoVelocidad(c), "setpts='(T/2.0000)/TB'");
  assert.equal(remapeoVelocidad({ in: 0, dur: 2, velocidad: { forma: 'constante', factor: 1 } }), null);
  assert.deepEqual(cadenaAtempo(0.25), ['atempo=0.5', 'atempo=0.5']);
  assert.deepEqual(cadenaAtempo(4), ['atempo=2', 'atempo=2']);
  assert.deepEqual(cadenaAtempo(3), ['atempo=2', 'atempo=1.5']);
  assert.deepEqual(cadenaAtempo(0.1), ['atempo=0.5', 'atempo=0.5', 'atempo=0.5', 'atempo=0.8']);
  assert.deepEqual(cadenaAtempo(1), []);
  for (const k of [0.1, 0.3, 0.7, 1.5, 5, 8]) {
    const etapas = cadenaAtempo(k).map((x) => Number(x.split('=')[1]));
    assert.ok(etapas.every((x) => x >= 0.5 && x <= 2), `${k}`);
    assert.ok(Math.abs(etapas.reduce((a, b) => a * b, 1) - k) < 1e-6, `${k}`);
  }
});

import { construirGrafo } from '../electron/exportar.mjs';
import { proyectoVacio, normalizarVelocidad } from '../shared/modelo.mjs';

test('texto detrás de la persona también en clips con keyframes y velocidad constante', () => {
  const base = proyectoVacio();
  const pista = base.pistas.find((t) => t.tipo === 'video').id;
  const medio = { tipo: 'video', clave: 'k', ruta: '/x.mp4', ancho: 1080, alto: 1920, fps: 30 };
  const siluetas = { 'k-r0': { ruta: '/x.raw', w: 144, h: 256, fps: 15, n: 300 } };
  const grafo = (clip) => {
    const texto = { id: 's', pista: 't1', medio: '', start: 1.5, dur: 2.5, in: 0, texto: 'hola', detras: true };
    const p = { ...base, formato: '9:16', fps: 30, medios: { m: medio }, clips: [clip, texto] };
    return construirGrafo(p, { extras: { persona: { tramos: [{ clip, a: 1.5, b: 4 }], siluetas } } }).grafo;
  };
  const c = { id: 'c', pista, medio: 'm', start: 0, dur: 5, in: 2, escala: 1.5, x: 0, y: 0 };
  // Zoom animado: perspective con el tiempo desplazado al principio del tramo (1,5 s).
  const zoom = grafo({ ...c, claves: { escala: [{ t: 2, v: 1.2 }, { t: 6, v: 1.8 }] } });
  assert.match(zoom, /\[ps\d+\]/);
  assert.match(zoom, /in\/30\+1\.5000/);
  // Solo posición: overlay por fotograma con t + 1,5; velocidad ×2, la silueta se lee desde 2 + 1,5·2.
  const mov = grafo({ ...c, velocidad: { forma: 'constante', factor: 2 }, claves: { x: [{ t: 2, v: 0 }, { t: 6, v: 0.2 }] } });
  assert.match(mov, /trim=start=5\.0000/);
  assert.match(mov, /setpts='\(T\/2\.0000\)\/TB'/);
  assert.match(mov, /\(t\+1\.5000\)/);
  // Las rampas (y las claves de velocidad) también llevan el recorte, con la curva desde el tramo.
  const rampa = grafo({ ...c, velocidad: { forma: 'rampa', lento: 0.3 } });
  assert.match(rampa, /\[ps\d+\]/);
  assert.match(rampa, new RegExp(`trim=start=${fuenteEn(normalizarVelocidad({ ...c, velocidad: { forma: 'rampa', lento: 0.3 } }), 1.5).toFixed(4)}`));
});

test('color a mano: el mismo resultado que feColorMatrix en ffmpeg, a 8 y a 10 bits y con los blancos quemados', () => {
  const k = { exposicion: 0.5, contraste: 1.2, saturacion: 0.6, temperatura: 0.4, tinte: 0.2 };
  const { m, o } = matrizColor(k);
  const muestras = [[255, 255, 255], [250, 240, 200], [128, 128, 128], [200, 30, 60], [10, 20, 30], [0, 0, 0]];
  const quiere = muestras.map((c) => m.map((f, i) => Math.min(255, Math.max(0, 255 * (f[0] * c[0] / 255 + f[1] * c[1] / 255 + f[2] * c[2] / 255 + o[i])))));
  for (const fmt of ['gbrp', 'gbrp10le']) {
    const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '6x1', '-i', '-', '-vf', [`format=${fmt}`, ...filtrosColor(k), 'format=rgb24'].join(','), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: Buffer.from(muestras.flat()) });
    assert.equal(r.status, 0, String(r.stderr));
    quiere.flat().forEach((v, i) => assert.ok(Math.abs(v - r.stdout[i]) <= 2, `${fmt} ${i}: ${v} y ${r.stdout[i]}`));
  }
});

import fsC from 'node:fs';
import osC from 'node:os';
import pathC from 'node:path';
import { filtrosDeColor, recorteExacto } from '../electron/exportar.mjs';
test('look .cube y color a mano: el vídeo exportado da los colores que hace el visor, también los vivos', () => {
  const dir = fsC.mkdtempSync(pathC.join(osC.tmpdir(), 'cubo-'));
  try {
    // Un LUT que cambia los canales de sitio: rojo → verde → azul → rojo. Exacto con interpolación, y nada neutro.
    const cube = pathC.join(dir, 'gira.cube');
    const filas = [0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${b} ${r} ${g}`)));
    fsC.writeFileSync(cube, `LUT_3D_SIZE 2\n${filas.join('\n')}\n`);
    const color = { contraste: 1.1, saturacion: 0.8 };
    const { m, o } = matrizColor(color);
    const colores = [[0, 191, 0], [191, 0, 0], [30, 120, 255], [225, 29, 42], [128, 128, 128]];
    const casos = [[{ look: cube }, ([r, g, b]) => [b, r, g]], [{ color }, (c) => m.map((f, i) => f[0] * c[0] + f[1] * c[1] + f[2] * c[2] + 255 * o[i])]];
    for (const [clip, quiere] of casos)
      for (const [r, g, b] of colores) {
        // El color, en YUV bt709 como en un bruto.
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const yuv = [16 + (219 * y) / 255, 128 + (224 * (b - y)) / 1.8556 / 255, 128 + (224 * (r - y)) / 1.5748 / 255].map(Math.round);
        const cadena = filtrosDeColor(clip, clip.look ? `lut3d=file=${cube}` : null);
        const s = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=16x16:r=25:d=0.04,format=yuv420p,geq=lum=${yuv[0]}:cb=${yuv[1]}:cr=${yuv[2]}`, '-vf', [...cadena, 'format=yuv420p'].join(','), '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']);
        assert.equal(s.status, 0, String(s.stderr));
        const [Y, U, V] = [(s.stdout[136] - 16) / 219, (s.stdout[256 + 36] - 128) / 224, (s.stdout[320 + 36] - 128) / 224];
        const sale = [Y + 1.5748 * V, Y - 0.18732 * U - 0.46812 * V, Y + 1.8556 * U].map((x) => 255 * x);
        quiere([r, g, b]).forEach((q, i) => assert.ok(Math.abs(Math.min(255, Math.max(0, q)) - Math.min(255, Math.max(0, sale[i]))) <= 4, `${clip.look ? 'LUT' : 'a mano'} ${[r, g, b]}: ${quiere([r, g, b]).map(Math.round)} y ${sale.map(Math.round)}`));
      }
  } finally {
    fsC.rmSync(dir, { recursive: true, force: true });
  }
});

test('recorte al píxel: mismo sitio y mismos colores en lo que da el chip y en 10 bits, empiece donde empiece', () => {
  // Cada columna y cada fila con su luz, y un color con mucho rojo y poco azul.
  const fuente = "color=c=black:s=64x48:r=25:d=0.04,format=yuv420p,geq=lum='60+2*X+Y/2':cb=90:cr=200";
  for (const f of ['yuv420p', 'nv12', 'yuv420p10le', 'p010le'])
    for (const [x, y] of [[0, 0], [7, 4], [6, 5], [13, 9]]) {
      const [w, h] = [21, 17];
      const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', fuente, '-vf', [`format=${f}`, ...recorteExacto(`crop=${w}:${h}:${x}:${y}`), 'format=yuv444p10le', 'format=yuv444p'].join(','), '-frames:v', '1', '-f', 'rawvideo', '-']);
      assert.equal(r.status, 0, String(r.stderr));
      assert.equal(r.stdout.length, w * h * 3, `${f} ${x},${y}`);
      const [i, q] = [8 * w + 10, w * h];
      const quiere = [60 + 2 * (x + 10) + (y + 8) / 2, 90, 200];
      quiere.forEach((v, k) => assert.ok(Math.abs(v - r.stdout[k * q + i]) <= 1, `${f} desde ${x},${y}: ${quiere} y ${[0, 1, 2].map((n) => r.stdout[n * q + i])}`));
    }
  assert.deepEqual(recorteExacto('crop=1916:1076:2:2'), ['crop=1916:1076:2:2:exact=1']);
});
