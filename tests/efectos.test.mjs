import test from 'node:test';
import assert from 'node:assert/strict';
import { camaraEn, clipsCamara, expresionesCamara, filtrosCamara, EFECTOS_CAMARA } from '../shared/efectos.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';

// Evalúa en JS una expresión de ffmpeg (solo usa llamadas a funciones, + - * /).
const F = {
  gte: (a, b) => +(a >= b),
  lt: (a, b) => +(a < b),
  between: (x, a, b) => +(x >= a && x <= b),
  iff: (c, a, b) => (c ? a : b),
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
};
const evaluar = (expr, T) => new Function(...Object.keys(F), 'T', `return ${expr.replace(/\bif\(/g, 'iff(')};`)(...Object.values(F), T);

const efecto = (tipo, start, dur, extra = {}) => ({ id: `${tipo}-${start}`, pista: 'g', medio: '', start, dur, in: 0, grafico: { tipo, datos: { fuerza: '1', ...extra } } });

test('la expresión de ffmpeg da lo mismo que la vista previa en cada fotograma', () => {
  const clips = [efecto('zoomgolpe', 1, 1.5), efecto('temblor', 2, 0.5, { fuerza: '1.6' }), efecto('latido', 4, 0.4), efecto('glitch', 5, 0.35, { fuerza: '0.7' })];
  const ex = expresionesCamara(clips);
  for (let f = 0; f < 6 * 30; f++) {
    const t = f / 30;
    const c = camaraEn(clips, t);
    assert.ok(Math.abs(evaluar(ex.e, t) - c.e) < 1e-5, `zoom en ${t}`);
    assert.ok(Math.abs(evaluar(ex.x, t) - c.x) < 1e-5, `x en ${t}`);
    assert.ok(Math.abs(evaluar(ex.y, t) - c.y) < 1e-5, `y en ${t}`);
  }
});

test('fuera de los efectos la cámara no toca nada y dentro nunca enseña bordes', () => {
  for (const tipo of EFECTOS_CAMARA) {
    for (const fuerza of ['0.5', '1', '2']) {
      const clips = [efecto(tipo, 1, 1, { fuerza })];
      assert.deepEqual(camaraEn(clips, 0.9), { e: 1, x: 0, y: 0, rgb: 0 });
      assert.deepEqual(camaraEn(clips, 2), { e: 1, x: 0, y: 0, rgb: 0 });
      for (let f = 30; f < 60; f++) {
        const c = camaraEn(clips, f / 30);
        assert.ok(c.e >= 1, `${tipo} ${fuerza} aleja`);
        // El lienzo movido sigue cubierto: |desplazamiento| ≤ (zoom − 1) / 2.
        assert.ok(Math.abs(c.x) <= (c.e - 1) / 2 + 1e-9 && Math.abs(c.y) <= (c.e - 1) / 2 + 1e-9, `${tipo} ${fuerza} borde en ${f}`);
      }
    }
  }
  // El zoom de golpe llega al 112 % y se queda.
  const z = camaraEn([efecto('zoomgolpe', 0, 1.5)], 1);
  assert.ok(Math.abs(z.e - 1.12) < 0.002);
});

test('filtros de ffmpeg: pistas ocultas fuera, trozos con su origen y RGB por tramos', () => {
  const p = { pistas: [{ id: 'g' }, { id: 'oculta', oculta: true }], clips: [efecto('glitch', 2, 0.35), { ...efecto('temblor', 3, 0.5), pista: 'oculta' }] };
  assert.equal(clipsCamara(p).length, 1);
  assert.deepEqual(filtrosCamara({ pistas: [], clips: [] }, { fps: 30, W: 1080 }), { geo: null, rgb: [] });
  const r = filtrosCamara(p, { fps: 30, W: 1080 });
  assert.match(r.geo, /^perspective=/);
  assert.match(r.geo, /in-1/);
  assert.ok(r.rgb.length >= 3 && r.rgb.every((x) => /^rgbashift=rh=-?\d+:bh=-?\d+:enable=/.test(x)));
  // Primer paso del glitch: 1,6 % de 1080 = 17 px, en los fotogramas 60 y 61 (los que caen en 0,05 s).
  assert.match(r.rgb[0], /rh=17:bh=-17:enable='between\(t,1\.983333,2\.050000\)'/);
  // En un trozo que empieza en 2 s, el glitch empieza en su 0.
  const tr = filtrosCamara(p, { fps: 30, W: 1080, A: 2, B: 7 });
  assert.match(tr.rgb[0], /between\(t,-0\.016667,0\.050000\)/);
  assert.match(tr.geo, /\(2\.000000\+\(in-1\)\/30\)/);
  // Un trozo sin efectos: nada.
  assert.equal(filtrosCamara(p, { fps: 30, W: 1080, A: 5, B: 10 }).geo, null);
});

test('la exportación mueve el vídeo y las máscaras de la persona, no la copia limpia', () => {
  const base = proyectoVacio();
  const pv = base.pistas.find((t) => t.tipo === 'video').id;
  const pg = base.pistas.find((t) => t.tipo === 'texto')?.id || 'g';
  const medio = { tipo: 'video', clave: 'k', ruta: '/x.mp4', ancho: 1080, alto: 1920, fps: 30 };
  const clip = { id: 'c', pista: pv, medio: 'm', start: 0, dur: 5, in: 0 };
  const zoom = { ...efecto('zoomgolpe', 1, 1.5), pista: pg };
  const p = { ...base, formato: '9:16', fps: 30, medios: { m: medio }, clips: [clip, zoom] };
  const siluetas = { 'k-r0': { ruta: '/x.raw', w: 144, h: 256, fps: 15, n: 300 } };
  const g = construirGrafo(p, { extras: { persona: { tramos: [{ clip, a: 0, b: 5 }], siluetas } } }).grafo;
  // Una vez para el vídeo y otra para la máscara de la persona.
  assert.equal((g.match(/perspective=x0='\(W\/2-/g) || []).length, 2);
  assert.match(g, /\[cam\d+\]/);
  assert.doesNotMatch(construirGrafo(p, { limpia: true }).grafo, /\[cam\d+\]/);
  // Sin efectos de cámara, el grafo no cambia.
  assert.doesNotMatch(construirGrafo({ ...p, clips: [clip] }).grafo, /cam\d+/);
});
