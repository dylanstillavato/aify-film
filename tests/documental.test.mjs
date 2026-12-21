// Efectos de «Vlog documental»: el azar es el de Python (los glitches caen igual que en los
// scripts), los tratos de color, las siluetas y el barrido del paso bajo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { despremultiplicar } from '../shared/imagen.mjs';
import { AzarPy, alfaFlashCorte, anguloVineta, comandosPasoBajo, ease, expresionesSilueta, filtrosTrato, hayTrato, matrizTrato, semillaFotograma, siluetaEn, valorCurva } from '../shared/documental.mjs';

test('AzarPy da los mismos números que random de Python', () => {
  // Sacados con: random.seed(s); random.random(); random.choice([-14,-8,8,14]); random.uniform(-1.2,1.2) (seguidos)
  const casos = [
    [3, 0.23796462709189137, -8, -0.3121076002846098],
    [142, 0.5825884393831776, 14, -0.8031724962109243],
    [1083, 0.21582246045086906, 14, -0.36531245516834343],
    [56500, 0.18273488544957983, -14, 0.4300585823789247],
  ];
  for (const [s, r, ch, u] of casos) {
    const a = new AzarPy(s);
    assert.equal(a.random(), r);
    assert.equal(a.elegir([-14, -8, 8, 14]), ch);
    assert.ok(Math.abs(a.uniforme(-1.2, 1.2) - u) < 1e-12);
  }
});

test('la semilla del glitch es el fotograma del reloj del script', () => {
  const g = { datos: { reloj: '5.714', f0: '943' } };
  assert.equal(semillaFotograma(g, 0, 25, 37.62), Math.trunc((5.714 + 943 / 25) * 25));
  assert.equal(semillaFotograma({ datos: {} }, 3, 25, 4), 103);
});

test('trato: B/N, rojo, oscuro y cromático van en el filtro y en la matriz', () => {
  assert.equal(hayTrato({}), false);
  const t = { vineta: Math.PI / 5, bn: { modo: 'luma', contraste: 1.12, brillo: -4 }, rojo: true, oscuro: 0.55, cromatico: 14 };
  const f = filtrosTrato(t, { W: 1920, id: 'tr0' }).join(',');
  assert.match(f, /vignette=angle=0\.628/);
  assert.match(f, /colorchannelmixer/);
  assert.match(f, /rgbashift/);
  const m = matrizTrato({ rojo: true });
  assert.ok(Math.abs(m[0][0] - 1.3) < 1e-9 && Math.abs(m[1][1] - 0.42) < 1e-9 && Math.abs(m[0][3] - 18 / 255) < 1e-9);
});

test('silueta en negro: 3 fotogramas negros, fondo que vuelve y rebote de brillo', () => {
  const c = { start: 1, dur: 0.4, grafico: { tipo: 'siluetanegro', datos: {} } };
  const en = (j) => siluetaEn([c], 1 + j / 25, 25);
  assert.deepEqual(en(0), { fondo: 0, silueta: true, brillo: 1 });
  assert.equal(en(4).fondo, 0.7);
  assert.equal(en(6).brillo, 1.35);
  assert.equal(en(10), null);
  const e = expresionesSilueta([c], 25, 0);
  assert.ok(e.hay && e.S.startsWith('min(1,'));
});

test('flash de corte: 85 % y 35 %', () => {
  const g = { datos: { modo: 'corte' } };
  assert.equal(alfaFlashCorte(g, 0, 0.08, 25), 0.85);
  assert.equal(alfaFlashCorte(g, 0.04, 0.08, 25), 0.35);
  assert.equal(alfaFlashCorte(g, 0.08, 0.08, 25), 0);
});

test('paso bajo: barrido exponencial y se quita al llegar a 20000', () => {
  const k = [{ t: 0, v: 520 }, { t: 1, v: 520 }, { t: 2, v: 20000 }];
  assert.equal(valorCurva(k, 0.5, 20000, true), 520);
  assert.ok(Math.abs(valorCurva(k, 1.5, 20000, true) - Math.sqrt(520 * 20000)) < 1e-6);
  const l = comandosPasoBajo(k, 0, 2.5, ['lowpass@a']);
  assert.ok(l[0].includes('mix 1'));
  assert.ok(l.some((x) => x.includes('mix 0')));
  assert.equal(ease(1), 1);
});

test('las capas fotografiadas se pasan a ffmpeg sin premultiplicar', () => {
  // Blanco al 85 % (como lo da Chromium: 217,217,217,217) vuelve a ser blanco con alfa 217.
  const b = Buffer.from([217, 217, 217, 217, 0, 0, 0, 0, 10, 20, 30, 255]);
  assert.deepEqual([...despremultiplicar(b)], [255, 255, 255, 217, 0, 0, 0, 0, 10, 20, 30, 255]);
});

test('viñeta pegada: crece con el zoom (ángulo entre lo que ha crecido)', () => {
  assert.equal(anguloVineta({ vineta: 0.6 }, 1.1, 1), 0.6);
  assert.ok(Math.abs(anguloVineta({ vineta: 0.6, vinetaPegada: true }, 1.2, 1) - 0.5) < 1e-9);
  const f = filtrosTrato({ vineta: 0.6, vinetaPegada: true }, { W: 1920, zoom: '(1+t)' });
  assert.ok(f.some((x) => x.includes("vignette=angle='0.6") && x.includes('eval=frame')));
});
