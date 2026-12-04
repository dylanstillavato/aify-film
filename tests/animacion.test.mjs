import assert from 'node:assert/strict';
import test from 'node:test';
import { tiemposDePalabras } from '../shared/modelo.mjs';
import { construirAss, textoKaraoke } from '../electron/subtitulos.mjs';

test('tiempos guardados si el texto no cambia; reparto igual si cambia', () => {
  assert.deepEqual(tiemposDePalabras({ texto: 'hola que tal', dur: 3, tiempos: [0, 0.5, 2] }).map((p) => p.s), [0, 0.5, 2]);
  assert.deepEqual(tiemposDePalabras({ texto: 'hola tal', dur: 2, tiempos: [0, 0.5, 2] }).map((p) => p.s), [0, 1]);
});

test('karaoke en ASS: un \\k por palabra hasta la siguiente', () => {
  const k = textoKaraoke({ texto: 'uno *dos* tres', dur: 1.5, tiempos: [0, 0.4, 1] }, { color: '#FFFFFF', colorDestacado: '#FF0000' });
  assert.match(k, /^\{\\k40\}uno \{\\k60\}.*dos.* \{\\k50\}tres$/);
});

test('pop y karaoke en el diálogo', () => {
  const e = { fuente: 'Helvetica', tamano: 60, color: '#FFFFFF', colorDestacado: null, posicionY: 0.7, caja: null, contorno: null, sombra: false, brillo: false, animacion: 'pop-karaoke' };
  const ass = construirAss([{ start: 0, dur: 1, texto: 'a b', rol: 'subtitulo', tiempos: [0, 0.5] }], { subtitulo: e, titulo: e }, 1080, 1920);
  assert.match(ass, /\\fscx116.*\\t\(0,40/);
  assert.match(ass, /\{\\k50\}a \{\\k50\}b/);
});
