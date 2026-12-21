// Velocidad con keyframes (remapeo de tiempo): la integral de la curva y su inverso, las rampas de
// antes (se ven igual), las formas que escriben claves y las expresiones de la exportación.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarVelocidad,
  cambiarVelocidades,
  clavesDeRampa,
  copiarVelocidad,
  finFuente,
  fuenteEn,
  INTENSIDADES,
  largoFuente,
  localDeFuente,
  normalizarProyecto,
  normalizarVelocidad,
  partir,
  ponerClaveVelocidad,
  proyectoVacio,
  quitarClaveVelocidad,
  RAMPAS,
  valorEn,
  velocidadEn,
  velocidadEnFuente,
} from '../shared/modelo.mjs';
import { expresionClave, expresionFuente, remapeoVelocidad, tempoPorTramos } from '../electron/exportar.mjs';

const CLAVES = [
  { t: 1.0, v: 1, curva: 'suave' },
  { t: 2.5, v: 3, curva: 'lineal' },
  { t: 4.0, v: 0.5, curva: 'suave' },
  { t: 5.0, v: 0.5, curva: 'suave' },
  { t: 6.0, v: 2, curva: 'suave' },
  { t: 8.0, v: 0.25, curva: 'lineal' },
  { t: 8.6, v: 1, curva: 'suave' },
];
const clip = (extra = {}) => ({ id: 'c', pista: 'v1', medio: 'm', start: 3, in: 1.2, dur: 7, claves: { velocidad: CLAVES }, ...extra });

test('el segundo del bruto es la integral de la velocidad (y la derivada, la velocidad)', () => {
  const c = clip();
  // Integral numérica de v(u) desde 0: debe dar fuenteEn − in.
  let s = c.in;
  const h = 1e-4;
  for (let u = 0; u < 6.5; u += h) {
    s += (h * (velocidadEn(c, u) + 4 * velocidadEn(c, u + h / 2) + velocidadEn(c, u + h))) / 6;
    if (Math.abs(((u + h) * 1e4) % 5000) < 1e-6) assert.ok(Math.abs(s - fuenteEn(c, u + h)) < 1e-6, `u=${u + h}`);
  }
  for (const u of [0.05, 0.4, 1.1, 2.7, 3.9, 5.5]) {
    const d = (fuenteEn(c, u + 1e-5) - fuenteEn(c, u - 1e-5)) / 2e-5;
    assert.ok(Math.abs(d - velocidadEn(c, u)) < 1e-4, `u=${u}`);
  }
  // Entre dos claves, Δmontaje = Δbruto / media de las dos velocidades (lineal y suave).
  const m = (a, b) => localDeFuente(c, b.t) - localDeFuente(c, a.t);
  for (let i = 1; i < CLAVES.length; i++) assert.ok(Math.abs(m(CLAVES[i - 1], CLAVES[i]) - (CLAVES[i].t - CLAVES[i - 1].t) / ((CLAVES[i - 1].v + CLAVES[i].v) / 2)) < 1e-9);
  // Fuera de las claves, la velocidad de la primera / la última.
  assert.ok(Math.abs(velocidadEn({ ...c, in: 0.2 }, 0.1) - 1) < 1e-12);
  assert.ok(Math.abs(velocidadEnFuente(c, 10) - 1) < 1e-12);
  assert.ok(Math.abs(velocidadEnFuente(c, 2.5) - 3) < 1e-12);
});

test('inverso: localDeFuente(fuenteEn(u)) = u, también fuera del clip', () => {
  const c = clip();
  for (let u = -1; u < 9; u += 0.0137) assert.ok(Math.abs(localDeFuente(c, fuenteEn(c, u)) - u) < 1e-9, `u=${u}`);
  for (let s = 0; s < 11; s += 0.0173) assert.ok(Math.abs(fuenteEn(c, localDeFuente(c, s)) - s) < 1e-9, `s=${s}`);
  // Siempre hacia delante.
  let antes = -Infinity;
  for (let u = 0; u < 7; u += 0.001) {
    const s = fuenteEn(c, u);
    assert.ok(s > antes);
    antes = s;
  }
});

// Rampas de antes: la tabla de 400 pasos de la versión anterior, para comparar.
function fuenteVieja(c, local) {
  const N = 400;
  const forma = RAMPAS[c.velocidad.forma].forma;
  const suave = (u) => u * u * (3 - 2 * u);
  const peso = (tau) => {
    if (tau <= forma[0][0]) return forma[0][1];
    for (let i = 0; i < forma.length - 1; i++) {
      const [a, wa] = forma[i];
      const [b, wb] = forma[i + 1];
      if (tau <= b) return wa + (wb - wa) * suave((tau - a) / Math.max(1e-6, b - a));
    }
    return forma[forma.length - 1][1];
  };
  const w = Array.from({ length: N + 1 }, (_, i) => peso(i / N));
  const W = w.reduce((s, x, i) => s + (i ? (x + w[i - 1]) / 2 : 0), 0) / N;
  const l = Math.min(0.95, Math.max(0.05, c.velocidad.lento));
  const r = l + (1 - l) / Math.max(0.05, W);
  const v = w.map((x) => l + (r - l) * x);
  const F = [0];
  for (let i = 1; i <= N; i++) F.push(F[i - 1] + (v[i] + v[i - 1]) / 2 / N);
  const x = Math.min(1, Math.max(0, local / c.dur)) * N;
  const i = Math.min(N - 1, Math.floor(x));
  return c.in + c.dur * ((F[i] + (F[i + 1] - F[i]) * (x - i)) / F[N]);
}

test('las rampas de antes se ven igual (también tras abrir el proyecto)', () => {
  for (const forma of Object.keys(RAMPAS)) {
    for (const lento of [...Object.values(INTENSIDADES), 0.05, 0.95]) {
      const c = { id: 'r', pista: 'v1', medio: 'm', in: 5, dur: 3, start: 10, velocidad: { forma, lento } };
      const n = normalizarVelocidad(c);
      assert.equal(n.velocidad, undefined);
      assert.equal(n.claves.velocidad.length, RAMPAS[forma].forma.length);
      let max = 0;
      for (let u = 0; u <= 3; u += 0.01) max = Math.max(max, Math.abs(fuenteEn(c, u) - fuenteVieja(c, u)), Math.abs(fuenteEn(n, u) - fuenteVieja(c, u)));
      // Menos de 1/100 de fotograma a 30 fps (la tabla de antes tenía 400 pasos).
      assert.ok(max < 3e-4, `${forma} ${lento}: ${max}`);
      assert.ok(Math.abs(finFuente(n) - 8) < 1e-9 && n.dur === 3 && n.in === 5);
    }
  }
  // Al abrir: las rampas pasan a claves; la velocidad constante se queda; las versiones también.
  const viejo = {
    ...proyectoVacio(),
    clips: [
      { id: 'a', pista: 'v1', medio: 'm', in: 0, dur: 2, start: 0, velocidad: { forma: 'frenada', lento: 0.3 } },
      { id: 'b', pista: 'v1', medio: 'm', in: 0, dur: 2, start: 2, velocidad: { forma: 'constante', factor: 2 } },
    ],
    versiones: [{ id: 'v', clips: [{ id: 'a', pista: 'v1', medio: 'm', in: 0, dur: 2, start: 0, velocidad: { forma: 'pulso', lento: 0.5 } }] }],
  };
  const p = normalizarProyecto(JSON.parse(JSON.stringify(viejo)));
  assert.equal(p.clips[0].velocidad, undefined);
  assert.ok(p.clips[0].claves.velocidad.length > 1);
  assert.deepEqual(p.clips[1].velocidad, { forma: 'constante', factor: 2 });
  assert.ok(p.versiones[0].clips[0].claves.velocidad.length > 1);
  for (let u = 0; u <= 2; u += 0.05) assert.ok(Math.abs(fuenteEn(p.clips[0], u) - fuenteVieja(viejo.clips[0], u)) < 3e-4);
});

test('las formas escriben claves: mismo tramo del bruto y misma duración, y se pueden retocar', () => {
  const base = [
    { id: 'v', pista: 'v1', medio: 'm', in: 2, dur: 4, start: 0, enlace: 'e' },
    { id: 'a', pista: 'a1', medio: 'm', in: 2, dur: 4, start: 0, enlace: 'e' },
    { id: 'w', pista: 'v1', medio: 'm', in: 9, dur: 1, start: 4 },
  ];
  for (const forma of Object.keys(RAMPAS)) {
    const r = aplicarVelocidad(base, new Set(['v', 'a']), { forma, lento: INTENSIDADES.fuerte }, { fps: 30, duracionMedio: () => 20 });
    const v = r.find((c) => c.id === 'v');
    assert.ok(Math.abs(v.dur - 4) <= 1 / 30 + 1e-9, `${forma} ${v.dur}`);
    assert.ok(Math.abs(finFuente(v) - 6) < 0.05, forma);
    assert.ok(v.claves.velocidad.every((k) => k.v >= 0.1 && k.v <= 8));
    assert.deepEqual(r.find((c) => c.id === 'a').claves.velocidad, v.claves.velocidad);
    assert.ok(Math.abs(r.find((c) => c.id === 'w').start - fin(v)) < 1e-9);
    // Retocar: más lento en el medio → el clip dura más y lo de después se aparta.
    const f = fuenteEn(v, 2);
    const r2 = cambiarVelocidades(r, new Map([['v', (c) => ponerClaveVelocidad(c, f, 0.1)]]), { fps: 30, duracionMedio: () => 20 });
    const v2 = r2.find((c) => c.id === 'v');
    assert.ok(v2.dur > v.dur, forma);
    // Mismo final del bruto (salvo el redondeo de la duración a fotogramas).
    assert.ok(Math.abs(finFuente(v2) - finFuente(v)) <= (0.5 / 30) * velocidadEnFuente(v2, finFuente(v2)) + 1e-6, forma);
    assert.ok(Math.abs(r2.find((c) => c.id === 'w').start - fin(v2)) < 1e-9);
  }
});
const fin = (c) => c.start + c.dur;

test('claves de velocidad: poner, quitar, partir y copiar al sonido enlazado', () => {
  let c = { id: 'c', pista: 'v1', medio: 'm', in: 10, dur: 4, start: 2, velocidad: { forma: 'constante', factor: 2 } };
  c = ponerClaveVelocidad(c, 12, 0.5);
  // La primera clave guarda también la velocidad de antes al principio del clip.
  assert.deepEqual(c.claves.velocidad.map((k) => [k.t, k.v]), [[10, 2], [12, 0.5]]);
  assert.equal(c.velocidad, undefined);
  assert.equal(ponerClaveVelocidad(c, 12, 20).claves.velocidad[1].v, 8); // hasta ×8
  // Quitar la última: queda la velocidad que se pida, constante.
  const q = quitarClaveVelocidad(quitarClaveVelocidad(c, 12), 10, 1.5);
  assert.deepEqual(q.velocidad, { forma: 'constante', factor: 1.5 });
  assert.equal(q.claves, undefined);
  // Partir: los dos trozos ven el mismo bruto que el clip entero en cada momento.
  const [izq, der] = partir(c, 3.3);
  for (let t = 2; t < 6; t += 0.05) {
    const p = t < 3.3 ? izq : der;
    assert.ok(Math.abs(fuenteEn(p, t - p.start) - fuenteEn(c, t - c.start)) < 1e-9);
  }
  // Sonido enlazado de otro medio que empieza 0,5 s más tarde en su bruto.
  const a = copiarVelocidad(c, { id: 'a', in: 10.5, dur: 4, start: 2 });
  for (let u = 0; u < 4; u += 0.1) assert.ok(Math.abs(fuenteEn(a, u) - 0.5 - fuenteEn(c, u)) < 1e-9);
});

test('los demás keyframes siguen en el segundo del bruto con la velocidad cambiando', () => {
  const c = clip({ claves: { velocidad: CLAVES, x: [{ t: 3, v: 0 }, { t: 6.5, v: -0.4, curva: 'lineal' }], escala: [{ t: 2, v: 1 }, { t: 7, v: 2 }] } });
  const ev = evaluador();
  for (const prop of ['x', 'escala']) {
    const e = ev(expresionClave(c, prop, 0));
    for (let t = 0; t < c.dur; t += 0.01) assert.ok(Math.abs(e({ t }) - valorEn(c, prop, fuenteEn(c, t))) < 1e-6, `${prop} t=${t}`);
  }
  const s = ev(expresionFuente(c));
  for (let t = -0.5; t < 8; t += 0.01) assert.ok(Math.abs(s({ t }) - fuenteEn(c, t)) < 1e-6);
});

test('exportación: setpts de la curva (desde cualquier punto del bruto) y tempo del audio', () => {
  const c = clip();
  const ev = evaluador();
  for (const desde of [c.in, 3.37, 6.1]) {
    const m = remapeoVelocidad(c, desde).match(/^setpts='\((.*)\)\/TB'$/);
    const P = ev(m[1]);
    for (let T = 0; T < finFuente(c) - desde; T += 1 / 240) {
      const real = localDeFuente(c, desde + T) - localDeFuente(c, desde);
      assert.ok(Math.abs(P({ T }) - real) < 2.5e-4, `desde ${desde} T=${T}`);
    }
  }
  // Tempo cada 10 ms: la suma de lo que dura cada trozo es la duración del clip.
  const tp = tempoPorTramos(c);
  const L = largoFuente(c);
  let dur = 0;
  for (let i = 0; i < tp.length; i++) dur += (Math.min(L, tp[i + 1]?.T ?? L) - tp[i].T) / tp[i].tempo;
  assert.ok(Math.abs(dur - c.dur) < 1e-6, `${dur} vs ${c.dur}`);
  assert.ok(tp.every((x) => x.tempo >= 0.25 - 1e-9 && x.tempo <= 3 + 1e-9));
});

test('rampa de antes convertida: claves de la misma forma', () => {
  const ks = clavesDeRampa({ forma: 'frenada', lento: 0.3 }, 0, 1);
  assert.equal(ks.length, 4);
  assert.ok(ks[0].v > 1 && Math.abs(ks[3].v - 0.3) < 1e-9);
  assert.ok(Math.abs(ks[3].t - 1) < 1e-12);
});

/** Evalúa una expresión de ffmpeg (if, lt, clip, st, ld y aritmética) con variables. */
function evaluador() {
  return (expr) => {
    const js = expr.replace(/\bif\(/g, '_if(').replace(/\blt\(/g, '_lt(').replace(/\bclip\(/g, '_clip(').replace(/\bst\(/g, '_st(').replace(/\bld\(/g, '_ld(');
    const f = new Function('t', 'T', '_if', '_lt', '_clip', '_st', '_ld', `return (${js});`);
    return ({ t = 0, T = 0 }) => {
      const vars = [];
      return f(t, T, (c, a, b) => (c ? a : b), (a, b) => (a < b ? 1 : 0), (x, a, b) => Math.min(b, Math.max(a, x)), (i, v) => ((vars[i] = v), v), (i) => vars[i]);
    };
  };
}

import { fuentePieza, piezasPista } from '../shared/transiciones.mjs';
test('encadenado con velocidad: los dos lados siguen su curva (tiradores incluidos)', () => {
  const A = { id: 'A', pista: 'v1', medio: 'm', start: 0, in: 2, dur: 3, claves: { velocidad: [{ t: 2, v: 1 }, { t: 5, v: 2 }] } };
  const B = { id: 'B', pista: 'v1', medio: 'm', start: 3, in: 6, dur: 3, claves: { velocidad: CLAVES }, transicion: { entra: { tipo: 'encadenado', dur: 1 } } };
  const ps = piezasPista([A, B], { m: { tipo: 'video' } }, 30);
  const x = ps.find((p) => p.fundido);
  assert.ok(x);
  for (let i = 0; i < Math.round(x.dur * 30); i++) {
    const t = x.start + i / 30;
    assert.ok(Math.abs(fuentePieza(x.fundido.a, t - x.fundido.a.start, 30) - fuenteEn(A, t - A.start)) < 1e-9);
    assert.ok(Math.abs(fuentePieza(x.fundido.b, t - x.fundido.b.start, 30) - fuenteEn(B, t - B.start)) < 1e-9);
  }
  // Lo de B después del encadenado, igual que antes.
  const b = ps.find((p) => p.id === 'B');
  assert.ok(Math.abs(fuenteEn(b, 0.5) - fuenteEn(B, b.start + 0.5 - B.start)) < 1e-9);
});
