// Lo que cruza funciones distintas: secuencias con diseños que se mueven.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarLamina, movimientoNodo } from '../shared/lamina.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';
import { contenidoDelTramo } from '../shared/secuencias.mjs';

test('sacar un tramo a otra secuencia: un diseño con keyframes sigue por donde iba', () => {
  const lamina = normalizarLamina({ v: 1, ancho: 1920, alto: 1080, nodos: [{ id: 'n1', tipo: 'rect', x: 0, y: 0, ancho: 100, alto: 100, claves: { mx: [{ t: 0, v: 0 }, { t: 4, v: 400, curva: 'lineal' }] } }] });
  const p = { ...proyectoVacio('x'), formato: '16:9', fps: 25 };
  p.pistas = [{ id: 'g1', tipo: 'texto', papel: 'grafico' }, ...p.pistas];
  p.clips = [{ id: 'd', medio: '', pista: 'g1', start: 10, in: 0, dur: 4, grafico: { tipo: 'diseno', datos: {}, lamina } }];
  const [c] = contenidoDelTramo(p, 11, 13).clips;
  assert.deepEqual([c.start, c.dur], [0, 2]);
  const en = (x, local) => movimientoNodo(x.grafico.lamina.nodos[0], (x.in ?? 0) + local).mx;
  for (const s of [0, 0.5, 1, 1.9]) assert.ok(Math.abs(en(c, s) - en(p.clips[0], 1 + s)) < 1e-6, `${s}: ${en(c, s)}`);
});
