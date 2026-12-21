// Los textos siguen a su vídeo: con la velocidad (constante y curvas), al moverlo y al recortarlo,
// y los de los clips de después con el ripple. Las palabras siguen cayendo donde se dicen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarVelocidad, fin, fuenteEn, localDeFuente, proyectoVacio, textosSiguen } from '../shared/modelo.mjs';

const FPS = 30;
const casi = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b}`);

function proyecto() {
  const p = proyectoVacio('prueba');
  p.medios = { m1: { tipo: 'video', duracion: 60 }, m2: { tipo: 'video', duracion: 60 }, mus: { tipo: 'audio', duracion: 60 } };
  p.clips = [
    { id: 'A', medio: 'm1', pista: 'v1', start: 0, in: 10, dur: 4 },
    { id: 'B', medio: 'm2', pista: 'v1', start: 4, in: 0, dur: 2 },
    { id: 'R', medio: 'm2', pista: 'v2', start: 1, in: 30, dur: 1 }, // b-roll encima de A
    { id: 'musica', medio: 'mus', pista: 'a2', start: 0, in: 0, dur: 10 },
    { id: 'sA', pista: 't1', start: 1, in: 0, dur: 1, texto: 'hola que tal', tiempos: [0, 0.4, 0.8] },
    { id: 'sB', pista: 't1', start: 4.5, in: 0, dur: 1, texto: 'adios' },
    { id: 'tR', pista: 't2', start: 1.2, in: 0, dur: 0.5, texto: 'rótulo', claves: { escala: [{ t: 0, v: 1 }, { t: 0.5, v: 2 }] } },
    { id: 'suelto', pista: 't2', start: 20, in: 0, dur: 1, texto: 'sin vídeo' },
  ];
  return p;
}
const por = (clips) => Object.fromEntries(clips.map((c) => [c.id, c]));
const op = { fps: FPS, duracionMedio: () => 60 };

test('a ×0,5 el texto de su vídeo se estira y el del clip de después se mueve con él', () => {
  const p = proyecto();
  const vel = aplicarVelocidad(p.clips, new Set(['A']), { forma: 'constante', factor: 0.5 }, op);
  const c = por(textosSiguen(p.clips, vel, p.pistas, { fps: FPS }));
  assert.equal(c.A.dur, 8);
  assert.equal(c.B.start, 8);
  assert.deepEqual([c.sA.start, c.sA.dur], [2, 2]);
  assert.deepEqual(c.sA.tiempos, [0, 0.8, 1.6]);
  assert.deepEqual([c.sB.start, c.sB.dur], [8.5, 1]); // ripple con su vídeo (B)
  assert.deepEqual([c.tR.start, c.tR.dur], [2.4, 1]); // sobre el b-roll, pero es del vídeo principal
  assert.deepEqual(c.tR.claves.escala.map((k) => k.t), [0, 1]);
  assert.equal(c.musica, p.clips.find((x) => x.id === 'musica')); // la música no se mueve
  assert.equal(c.suelto, p.clips.find((x) => x.id === 'suelto')); // fuera de los vídeos, quieto
});

test('con una rampa cada palabra cae en el mismo segundo del bruto', () => {
  const p = proyecto();
  const vel = aplicarVelocidad(p.clips, new Set(['A']), { forma: 'rampa', lento: 0.25 }, op);
  const antes = por(p.clips);
  const c = por(textosSiguen(p.clips, vel, p.pistas, { fps: FPS }));
  for (const [i, s] of antes.sA.tiempos.entries()) {
    const bruto = fuenteEn(antes.A, antes.sA.start + s - antes.A.start);
    // El texto empieza en un fotograma: la palabra cae a menos de medio fotograma del bruto de antes.
    const esperado = c.A.start + localDeFuente(c.A, bruto);
    // (la primera va con el inicio del texto, que se redondea al fotograma)
    casi(c.sA.start + c.sA.tiempos[i], esperado, i ? 1e-6 : 0.5 / FPS + 1e-9, `palabra ${i}`);
    casi(c.sA.start, c.A.start + localDeFuente(c.A, fuenteEn(antes.A, antes.sA.start)), 0.5 / FPS + 1e-9, 'inicio');
  }
  // La rampa no cambia la duración: lo de después no se mueve.
  assert.equal(c.sB.start, 4.5);
  assert.notEqual(c.sA.start, 1);
});

test('mover el vídeo arrastra sus textos; recortarlo no los mueve', () => {
  const p = proyecto();
  const movido = p.clips.map((x) => (x.id === 'B' ? { ...x, start: 7 } : x));
  let c = por(textosSiguen(p.clips, movido, p.pistas, { fps: FPS }));
  assert.equal(c.sB.start, 7.5);
  assert.equal(c.sA.start, 1);
  // Recorte por la izquierda: el bruto sigue en el mismo sitio del montaje.
  const recorte = p.clips.map((x) => (x.id === 'A' ? { ...x, start: 0.5, in: 10.5, dur: 3.5 } : x));
  c = por(textosSiguen(p.clips, recorte, p.pistas, { fps: FPS }));
  assert.equal(c.sA.start, 1);
  assert.deepEqual(c.sA.tiempos, [0, 0.4, 0.8]);
});

test('los textos arrastrados a mano o ya cambiados por la acción no se tocan', () => {
  const p = proyecto();
  const movido = p.clips.map((x) => (x.id === 'B' ? { ...x, start: 7 } : x.id === 'sB' ? { ...x, start: 7.5 } : x));
  let c = por(textosSiguen(p.clips, movido, p.pistas, { fps: FPS, excluir: new Set(['sB']) }));
  assert.equal(c.sB.start, 7.5);
  c = por(textosSiguen(p.clips, movido, p.pistas, { fps: FPS }));
  assert.equal(c.sB.start, 7.5); // no se mueve dos veces
});

test('un texto que pasa de un clip al siguiente acaba donde acaba su palabra en el siguiente', () => {
  const p = proyecto();
  p.clips.push({ id: 'largo', pista: 't2', start: 3, in: 0, dur: 2, texto: 'uno dos', tiempos: [0, 1.5] });
  const vel = aplicarVelocidad(p.clips, new Set(['A']), { forma: 'constante', factor: 2 }, op);
  const c = por(textosSiguen(p.clips, vel, p.pistas, { fps: FPS }));
  assert.equal(c.A.dur, 2);
  assert.equal(c.B.start, 2);
  assert.equal(c.largo.start, 1.5); // segundo 3 de A a ×2
  casi(fin(c.largo), 3, 1e-9); // el final, dentro de B, se mueve con B (5 → 3)
  casi(c.largo.start + c.largo.tiempos[1], 2.5, 1e-9); // la segunda palabra, en B (4,5 → 2,5)
});
