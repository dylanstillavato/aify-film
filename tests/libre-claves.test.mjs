import test from 'node:test';
import assert from 'node:assert/strict';
import { encuadreEn, ponerClave, tieneClaves, valorEn } from '../shared/modelo.mjs';
import { libre } from '../shared/transformar.mjs';
import { expresionSerie, tiempoVideo } from '../electron/exportar.mjs';

/** Evalúa una expresión de ffmpeg con if/lt/max (las que salen de expresionSerie y tiempoVideo). */
function evaluar(expr, vars) {
  const js = expr.replace(/\bif\(/g, 'iff(');
  const nombres = Object.keys(vars);
  return new Function(...nombres, 'const lt=(a,b)=>(a<b?1:0); const iff=(c,a,b)=>(c?a:b); const max=Math.max; return ' + js)(...nombres.map((k) => vars[k]));
}

test('keyframes de recorte y de perspectiva: se interpolan por partes', () => {
  const c = {
    in: 0,
    dur: 2,
    claves: {
      recorte: [{ t: 0, v: { izq: 0, der: 0, arriba: 0, abajo: 0 } }, { t: 1, v: { izq: 0.2, der: 0.1, arriba: 0, abajo: 0.4 }, curva: 'lineal' }],
      esquinas: [{ t: 0, v: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }, { t: 1, v: [{ x: 0.1, y: 0 }, { x: 0, y: 0.2 }, { x: 0, y: 0 }, { x: -0.1, y: 0 }], curva: 'lineal' }],
    },
  };
  assert.ok(tieneClaves(c));
  assert.ok(libre(c));
  const r = valorEn(c, 'recorte', 0.5);
  assert.ok(Math.abs(r.izq - 0.1) < 1e-9 && Math.abs(r.der - 0.05) < 1e-9 && Math.abs(r.abajo - 0.2) < 1e-9 && r.arriba === 0);
  const e = encuadreEn(c, 0.25);
  assert.ok(Math.abs(e.esquinas[0].x - 0.025) < 1e-9 && Math.abs(e.esquinas[1].y - 0.05) < 1e-9 && Math.abs(e.esquinas[3].x + 0.025) < 1e-9);
  assert.deepEqual(valorEn(c, 'recorte', 5), { izq: 0.2, der: 0.1, arriba: 0, abajo: 0.4 });
});

test('el primer keyframe de recorte guarda el de antes al principio del clip', () => {
  const c = { in: 3, dur: 4, recorte: { izq: 0.1, der: 0, arriba: 0, abajo: 0 } };
  const x = ponerClave(c, 'recorte', 4, { izq: 0.3, der: 0, arriba: 0.1, abajo: 0 });
  assert.equal(x.claves.recorte.length, 2);
  assert.deepEqual(x.claves.recorte[0], { t: 3, v: { izq: 0.1, der: 0, arriba: 0, abajo: 0 } });
  const sin = ponerClave({ in: 0, dur: 2 }, 'esquinas', 1, [{ x: 0.1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]);
  assert.deepEqual(sin.claves.esquinas[0].v, [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]);
});

test('serie por fotograma: exacta en cada fotograma', () => {
  const vals = Array.from({ length: 200 }, (_, k) => (k < 30 ? 5 : k < 120 ? 5 + Math.sin(k / 9) * 80 : 77.25));
  const e = expresionSerie(vals, 'i', 0.02);
  for (let k = 0; k < vals.length; k++) assert.ok(Math.abs(evaluar(e, { i: k }) - vals[k]) <= 0.021, `f${k}`);
  assert.ok(e.length < 40000);
});

test('tiempo del vídeo: el primer fotograma leído va a su sitio y no baja de 0', () => {
  // Bruto a 25 fps, in a mitad de fotograma (0,53 → el fotograma que empieza en 0,52).
  const c = { in: 0.53, dur: 2 };
  const f = tiempoVideo(c, 0.52, 30);
  assert.match(f, /^settb=AVTB,setpts='max\(0,.*\)\/TB',fps=30:round=up$/);
  const e = f.match(/setpts='max\(0,(.*)\)\/TB'/)[1];
  // Fotograma j del bruto (T = j/25 desde 0,52) → P = 0,52 + T − 0,001 − 0,53.
  for (const j of [1, 2, 10]) assert.ok(Math.abs(evaluar(e, { T: j / 25 }) - (j / 25 - 0.011)) < 1e-6);
  // Velocidad constante ×2: P = (inicio + T − 1 ms − in) / 2.
  const c2 = { in: 1, dur: 1, velocidad: { forma: 'constante', factor: 2 } };
  const e2 = tiempoVideo(c2, 0.96, 30).match(/setpts='max\(0,(.*)\)\/TB'/)[1];
  assert.ok(Math.abs(evaluar(e2, { T: 0.5 }) - (0.96 + 0.5 - 0.001 - 1) / 2) < 1e-6);
});
