// Curvas entre keyframes: las de siempre dan lo mismo de siempre, y las de tiradores (Bézier) y
// mantener dan lo mismo en la vista previa (valorEn) y en la exportación (expresionClave).
import test from 'node:test';
import assert from 'node:assert/strict';
import { curvaDe, integralPeso, pesoCurva, ponerAtajo, tiradoresDe } from '../shared/curvas.mjs';
import { encuadreEn, fuenteEn, localDeFuente, ponerClave, ponerClaveVelocidad, quitarClave, valorEn, velocidadEn } from '../shared/modelo.mjs';
import { expresionClave, expresionFuente } from '../electron/exportar.mjs';

const casi = (a, b, tol = 1e-9, m = '') => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} ${m}`);
const clip = (claves, mas = {}) => ({ id: 'v', medio: 'm', pista: 'v1', start: 0, in: 2, dur: 4, claves, ...mas });

/** Evalúa una expresión de ffmpeg en t. */
function evaluar(e, t) {
  const st = [];
  return new Function('t', 'iff', 'lt', 'gte', 'clip', 'st', 'ld', `return ${e.replace(/\bif\(/g, 'iff(')}`)(
    t, (a, b, c) => (a ? b : c), (a, b) => a < b, (a, b) => a >= b, (x, a, b) => Math.max(a, Math.min(b, x)), (i, v) => (st[i] = v), (i) => st[i] ?? 0,
  );
}

// ── La cuenta de antes, copiada tal cual (modelo.mjs a 2026-12-23) ──
const suaveViejo = (u) => u * u * (3 - 2 * u);
const pesoViejo = (curva, u) => (curva === 'lineal' ? u : curva === 'frena' ? 1 - (1 - u) ** 3 : suaveViejo(u));
function valorViejo(ks, f) {
  if (f <= ks[0].t) return ks[0].v;
  for (let i = 0; i < ks.length - 1; i++) {
    const [a, b] = [ks[i], ks[i + 1]];
    if (f <= b.t) return a.v + (b.v - a.v) * pesoViejo(b.curva, (f - a.t) / Math.max(1e-6, b.t - a.t));
  }
  return ks[ks.length - 1].v;
}

test('proyectos de antes: sin curva nueva, el valor es idéntico (===) al de siempre', () => {
  const ks = [{ t: 2.1, v: 1 }, { t: 2.9, v: 1.7, curva: 'lineal' }, { t: 3.3, v: -0.4, curva: 'frena' }, { t: 5, v: 2.2 }, { t: 5.5, v: 2, curva: 'suave' }];
  for (const prop of ['escala', 'x', 'y', 'giro', 'opacidad', 'volumen']) {
    const c = clip({ [prop]: ks });
    for (let f = 1.9; f < 6.2; f += 0.0137) assert.equal(valorEn(c, prop, f), valorViejo(ks, f), `${prop} en ${f}`);
  }
});

test('proyectos de antes: la velocidad lineal y suave lleva al mismo segundo del bruto', () => {
  const ks = [{ t: 2, v: 1 }, { t: 3, v: 3, curva: 'lineal' }, { t: 5, v: 0.5, curva: 'suave' }];
  const c = clip({ velocidad: ks });
  const u = [0, (2 * 1) / 4]; // dos claves: Δu = 2Δs / (va + vb)
  for (let l = 0; l < u[1]; l += 0.05) {
    const w = l / u[1];
    assert.equal(fuenteEn(c, l), 2 + 1 * l + 2 * u[1] * ((w * w) / 2));
  }
  casi(localDeFuente(c, 3), 0.5);
});

test('Bézier: las tres curvas de siempre son un caso suyo, y la de CSS «ease» da lo de un navegador', () => {
  for (const k of ['suave', 'lineal', 'frena']) for (let u = 0; u <= 1; u += 0.05) casi(pesoCurva(tiradoresDe(k), u), pesoCurva(k, u), 1e-9, `${k} ${u}`);
  casi(pesoCurva([0.25, 0.1, 0.25, 1], 0.5), 0.8024, 1e-4); // cubic-bezier(.25,.1,.25,1) en la mitad
  casi(pesoCurva([0.9, 0, 0.1, 1], 0.5), 0.5, 1e-9);
  assert.equal(pesoCurva([1, 0, 0, 1], 0), 0);
  assert.equal(pesoCurva([1, 0, 0, 1], 1), 1);
  assert.equal(curvaDe([1 / 3, 0, 2 / 3, 1]), 'suave');
  assert.equal(curvaDe([1 / 3, 1 / 3, 2 / 3, 2 / 3]), 'lineal');
});

test('la integral de la curva es la de sumar la curva a trocitos', () => {
  for (const curva of [[0.9, 0, 0.1, 1], [0.2, 0.8, 0.4, 1], [0, 0, 1, 1]]) {
    let s = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) s += pesoCurva(curva, (i + 0.5) / N) / N;
    casi(integralPeso(curva, 1), s, 1e-6);
  }
  assert.equal(integralPeso('mantener', 0.7), 0);
});

test('mantener: el valor de antes hasta el keyframe, y ahí salta (también con el redondeo de los fotogramas)', () => {
  const c = clip({ x: [{ t: 2, v: 0 }, { t: 2 + 2 / 30, v: 0.5, curva: 'mantener' }] });
  assert.equal(encuadreEn(c, 1 / 30).x, 0);
  assert.equal(encuadreEn(c, 0.0333 * 1.9).x, 0);
  assert.equal(encuadreEn(c, 2 / 30).x, 0.5);
  const e = expresionClave(c, 'x', 0);
  for (let k = 0; k < 10; k++) casi(evaluar(e, k / 30), encuadreEn(c, k / 30).x, 1e-6, `fotograma ${k}`);
});

test('exportación = vista previa con curvas no lineales, pasándose y con la velocidad cambiando', () => {
  const claves = {
    escala: [{ t: 2, v: 1 }, { t: 3.5, v: 2, curva: [0.9, 0, 0.1, 1] }, { t: 4, v: 1.2 }, { t: 5.2, v: 0.02, curva: [0.3, 0, 0.2, 2.5] }],
    x: [{ t: 2.4, v: -0.2 }, { t: 3, v: 0.3, curva: [0.6, -0.8, 0.4, 1.9] }, { t: 4.7, v: 0, curva: 'mantener' }, { t: 5.5, v: 0.1, curva: 'frena' }],
    giro: [{ t: 2, v: 0 }, { t: 5, v: 270, curva: [0.1, 0.9, 0.2, 1] }],
  };
  const vel = [{ t: 2, v: 0.5 }, { t: 4, v: 3, curva: [0.8, 0, 0.3, 1] }, { t: 6, v: 1, curva: 'mantener' }];
  for (const c of [clip(claves), clip({ ...claves, velocidad: vel }), clip(claves, { velocidad: { forma: 'constante', factor: 1.5 } })]) {
    for (const [prop, tol] of [['escala', 1e-3], ['x', 1e-3], ['giro', 0.02]]) {
      const e = expresionClave(c, prop, 0);
      for (let k = 0; k <= 120; k++) casi(evaluar(e, k / 30), valorEn(c, prop, fuenteEn(c, k / 30)), tol, `${prop} fotograma ${k}`);
    }
    assert.ok(valorEn(c, 'escala', 5.1) >= 0.01, 'pasándose, el zoom no llega a cero');
  }
});

test('velocidad con tiradores y mantener: el tiempo cuadra en los dos sentidos y en ffmpeg', () => {
  const c = clip({ velocidad: [{ t: 2, v: 0.5 }, { t: 3, v: 4, curva: [0.9, 0, 0.3, 1] }, { t: 5, v: 1, curva: 'mantener' }] }, { dur: 3 });
  let antes = -1;
  for (let l = 0; l <= 3; l += 0.01) {
    const f = fuenteEn(c, l);
    assert.ok(f > antes);
    antes = f;
    casi(localDeFuente(c, f), l, 1e-7);
    casi(evaluar(expresionFuente(c), l), f, 1e-4, `en ${l}`);
    casi((fuenteEn(c, l + 1e-5) - fuenteEn(c, l - 1e-5)) / 2e-5, velocidadEn(c, l), 0.05);
    if (f > 3.01 && f < 4.99) assert.equal(velocidadEn(c, l), 4, 'mantiene ×4');
  }
});

test('meter un keyframe en mitad de una curva no cambia la curva; quitar uno respeta «mantener»', () => {
  const c = clip({ escala: [{ t: 2, v: 1 }, { t: 5, v: 2, curva: [0.8, 0, 0.3, 1] }] });
  const d = ponerClave(c, 'escala', 3.1, valorEn(c, 'escala', 3.1));
  assert.equal(d.claves.escala.length, 3);
  for (let f = 2; f <= 5; f += 0.05) casi(valorEn(d, 'escala', f), valorEn(c, 'escala', f), 1e-4, `en ${f}`);
  const m = clip({ x: [{ t: 2, v: 0 }, { t: 4, v: 1, curva: 'mantener' }, { t: 5, v: 2 }] });
  assert.equal(valorEn(ponerClave(m, 'x', 3, 0.5), 'x', 2.9), 0, 'el de en medio sigue saltando');
  assert.equal(valorEn(quitarClave(m, 'x', 4), 'x', 4.9), 0, 'el primero sigue manteniendo');
  assert.equal(ponerClaveVelocidad(clip({ velocidad: [{ t: 2, v: 1 }, { t: 5, v: 2, curva: 'mantener' }] }), 3, 3).claves.velocidad[1].curva, 'mantener');
  // Con las de siempre, como siempre: el nuevo sin curva y el siguiente con la suya.
  assert.deepEqual(ponerClave(clip({ x: [{ t: 2, v: 0 }, { t: 5, v: 1, curva: 'lineal' }] }), 'x', 3, 0.2).claves.x, [{ t: 2, v: 0 }, { t: 3, v: 0.2 }, { t: 5, v: 1, curva: 'lineal' }]);
});

test('atajos: cada uno toca solo su lado del keyframe', () => {
  const ks = [{ t: 0, v: 0 }, { t: 1, v: 1, curva: 'lineal' }, { t: 2, v: 0, curva: 'lineal' }];
  assert.deepEqual(ponerAtajo(ks, 1, 'suave').map((k) => k.curva), [undefined, [0.33333, 0.33333, 0.66667, 1], [0.33333, 0, 0.66667, 0.66667]]);
  assert.deepEqual(ponerAtajo(ks, 1, 'suaveEntrar').map((k) => k.curva)[2], 'lineal');
  assert.deepEqual(ponerAtajo(ks, 1, 'suaveSalir').map((k) => k.curva)[1], 'lineal');
  const m = ponerAtajo(ks, 1, 'mantener');
  assert.deepEqual(m.map((k) => k.curva), [undefined, 'lineal', 'mantener']);
  assert.equal(ponerAtajo(m, 2, 'suave')[2].curva, 'mantener', 'manda el keyframe del que sale');
  assert.deepEqual(ponerAtajo(m, 1, 'lineal').map((k) => k.curva), [undefined, 'lineal', 'lineal'], 'y con otro atajo en él, deja de mantener');
});
