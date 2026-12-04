import assert from 'node:assert/strict';
import test from 'node:test';
import { carpetaPieza, slug } from '../electron/ordenar.mjs';
import { conPlantilla, montarEnOrden, normalizarProyecto, proyectoVacio } from '../shared/modelo.mjs';

const vid = (n, d, audio = true) => ({ ruta: `/x/${n}`, nombre: n, tipo: 'video', duracion: d, fps: 25, audio, ancho: 1920, alto: 1080 });

test('montar en orden: uno detrás de otro, con su audio enlazado', () => {
  const p = montarEnOrden(normalizarProyecto(proyectoVacio('x')), [['a', vid('a', 2)], ['b', vid('b', 3.5, false)], ['c', vid('c', 1)]]);
  assert.equal(p.fps, 25);
  const v1 = p.clips.filter((c) => c.pista === 'v1');
  assert.deepEqual(v1.map((c) => [c.medio, c.start]), [['a', 0], ['b', 2], ['c', 5.48]]);
  assert.equal(p.clips.filter((c) => c.pista === 'a1').length, 2);
  assert.equal(p.clips.find((c) => c.pista === 'a1' && c.medio === 'a').enlace, v1[0].enlace);
});

test('plantilla + montaje: el color entra en los vídeos', () => {
  const pl = { id: 'x', formato: '9:16', destinoLinea: 'sold-out/x', look: '/l.cube', reglasIA: ['r'], subtitulos: { modo: 'frase', palabras: 5, tamano: 50 }, hook: { tamano: 80 } };
  const p = montarEnOrden(conPlantilla(normalizarProyecto(proyectoVacio('x')), pl, ['g']), [['a', vid('a', 2)]]);
  assert.equal(p.clips.find((c) => c.pista === 'v1').look, '/l.cube');
  assert.equal(p.clips.find((c) => c.pista === 'a1').look, undefined);
  assert.deepEqual(p.reglasIA, ['g', 'r']);
});

test('carpeta de la pieza según la línea y el tipo', () => {
  assert.equal(slug('Cómo pido mi Ñoqui!'), 'como-pido-mi-noqui');
  const b = '/Users/dylan/Desktop/AIFY OS';
  assert.match(carpetaPieza(b, 'marca-personal', 'vlog', '2026-12-04', 'Día 1'), /marca-personal\/vlogs\/2026-12-04-dia-1$/);
  assert.match(carpetaPieza(b, 'sold-out/lmb', 'reel', '2026-12-04', 'arroz'), /sold-out\/lmb\/2026-12-04-arroz$/);
  assert.match(carpetaPieza(b, null, 'reel', '2026-12-04', 'x'), /Movies\/@Film\/2026-12-04-x$/);
});
