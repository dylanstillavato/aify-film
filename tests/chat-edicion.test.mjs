import assert from 'node:assert/strict';
import test from 'node:test';
import { proyectoVacio, valorEn } from '../shared/modelo.mjs';
import { aplicarOperaciones, cortesDeVideo, diferencia, leerRespuesta, promptChat, resumenLinea } from '../shared/chat-edicion.mjs';

const c = (id, pista, start, dur, extra = {}) => ({ id, medio: 'm', pista, start, in: 0, dur, ...extra });

function base() {
  const p = proyectoVacio();
  return {
    ...p,
    medios: { m: { nombre: 'toma1.mov', tipo: 'video' } },
    clips: [
      c('v1a', 'v1', 0, 5, { enlace: 'e1' }),
      c('a1a', 'a1', 0, 5, { enlace: 'e1' }),
      c('v1b', 'v1', 5, 5, { enlace: 'e2', in: 10 }),
      c('a1b', 'a1', 5, 5, { enlace: 'e2', in: 10 }),
      c('mus', 'a2', 0, 200),
      c('s1', 't1', 1, 2, { medio: '', texto: 'hola a todos', tiempos: [0, 0.5, 1] }),
    ],
  };
}

test('borrar quita el clip y su enlazado; con cerrarHueco adelanta lo de detrás', () => {
  const p = base();
  const r = aplicarOperaciones(p, [{ op: 'borrar', ids: ['v1a'], cerrarHueco: true }]);
  assert.equal(r.error, null);
  const ids = r.proyecto.clips.map((x) => x.id);
  assert.ok(!ids.includes('v1a') && !ids.includes('a1a'));
  assert.equal(r.proyecto.clips.find((x) => x.id === 'v1b').start, 0);
  assert.equal(r.proyecto.clips.find((x) => x.id === 'mus').start, 0); // otra pista: no se mueve
  assert.equal(p.clips.length, 6); // el de entrada no se toca
});

test('o todo o nada: una operación mala deja el proyecto como estaba', () => {
  const p = base();
  const r = aplicarOperaciones(p, [{ op: 'borrar', ids: ['v1a'] }, { op: 'teletransportar', ids: ['v1b'] }]);
  assert.equal(r.proyecto, p);
  assert.match(r.error, /Operación 2: «teletransportar» no es una operación conocida/);
  assert.match(aplicarOperaciones(p, [{ op: 'borrar', ids: ['nope'] }]).error, /No hay ningún clip con id nope/);
  assert.match(aplicarOperaciones(p, [{ op: '__proto__' }]).error, /no es una operación conocida/);
  assert.match(aplicarOperaciones(p, 'hola').error, /lista de operaciones/);
});

test('volumen en dB: todo el clip o solo un tramo con keyframes', () => {
  const p = base();
  const r = aplicarOperaciones(p, [{ op: 'volumen', papel: 'musica', db: -6 }]);
  assert.equal(r.error, null);
  assert.ok(Math.abs(r.proyecto.clips.find((x) => x.id === 'mus').volumen - 0.501) < 0.01);
  assert.match(r.hechos[0], /Baja 6 dB la pista de música/);

  const t = aplicarOperaciones(p, [{ op: 'volumen', papel: 'musica', db: 3, desde: 120, hasta: 180 }]);
  const m = t.proyecto.clips.find((x) => x.id === 'mus');
  const g = Math.pow(10, 3 / 20);
  assert.ok(Math.abs(valorEn(m, 'volumen', 60) - 1) < 1e-6); // antes del tramo, igual
  assert.ok(Math.abs(valorEn(m, 'volumen', 150) - g) < 1e-6); // dentro, +3 dB
  assert.ok(Math.abs(valorEn(m, 'volumen', 190) - 1) < 1e-6); // después, igual
  // Nunca pasa de +6 dB
  const alto = aplicarOperaciones(p, [{ op: 'volumen', ids: ['mus'], db: 20 }]);
  assert.equal(alto.proyecto.clips.find((x) => x.id === 'mus').volumen, 2);
  // Solo audio
  assert.match(aplicarOperaciones(p, [{ op: 'volumen', ids: ['v1a'], db: 3 }]).error, /solo vale en clips de audio/);
});

test('pistas bloqueadas no se tocan', () => {
  const p = base();
  p.pistas = p.pistas.map((t) => (t.id === 'a2' ? { ...t, bloqueada: true } : t));
  assert.match(aplicarOperaciones(p, [{ op: 'silenciar', papel: 'musica' }]).error, /bloqueadas/);
});

test('quitar silencios usa las palabras del montaje y necesita transcripción', () => {
  const p = base();
  assert.match(aplicarOperaciones(p, [{ op: 'quitarSilencios', minimo: 1 }]).error, /Transcribir/);
  const palabras = [
    { s: 0.2, e: 0.6, t: 'hola' },
    { s: 0.7, e: 1.0, t: 'qué' },
    { s: 3.0, e: 3.4, t: 'tal' }, // hueco de 2 s
    { s: 3.5, e: 4.0, t: 'todo' },
  ];
  const r = aplicarOperaciones(p, [{ op: 'quitarSilencios', minimo: 1, respiro: 0.1 }], { palabras });
  assert.equal(r.error, null);
  assert.match(r.hechos[0], /Quita 1 silencio/);
  const d = diferencia(p, r.proyecto);
  assert.ok(d.despues < d.antes - 1.7);
});

test('mover no pisa otros clips; recortar solo acorta', () => {
  const p = base();
  assert.match(aplicarOperaciones(p, [{ op: 'mover', id: 'v1a', start: 3 }]).error, /pisaría/);
  const r = aplicarOperaciones(p, [{ op: 'mover', id: 'v1b', start: 20 }]);
  assert.equal(r.proyecto.clips.find((x) => x.id === 'a1b').start, 20); // con su audio
  const k = aplicarOperaciones(p, [{ op: 'recortar', id: 'v1b', start: 6, fin: 8 }]);
  const v = k.proyecto.clips.find((x) => x.id === 'v1b');
  assert.deepEqual([v.start, v.in, v.dur], [6, 11, 2]);
  assert.equal(k.proyecto.clips.find((x) => x.id === 'a1b').in, 11);
});

test('texto, posición de subtítulos y título', () => {
  const p = base();
  const r = aplicarOperaciones(p, [
    { op: 'texto', id: 's1', texto: 'hola a todos ya' },
    { op: 'posicionTexto', papel: 'subtitulo', y: 0.3 },
    { op: 'titulo', texto: 'Mira esto', start: 0 },
  ]);
  assert.equal(r.error, null);
  const s = r.proyecto.clips.find((x) => x.id === 's1');
  assert.equal(s.texto, 'hola a todos ya');
  assert.equal(s.tiempos, undefined); // cambia el número de palabras: se reparten de nuevo
  assert.equal(r.proyecto.estilos.subtitulo.posicionY, 0.3);
  assert.ok(r.proyecto.clips.some((x) => x.pista === 't2' && x.texto === 'Mira esto'));
  assert.match(r.hechos[1], /subtítulos arriba/);
  assert.match(aplicarOperaciones(p, [{ op: 'texto', id: 'mus', texto: 'x' }]).error, /no es un texto/);
});

test('flash en cada corte de vídeo', () => {
  const p = base();
  assert.deepEqual(cortesDeVideo(p), [5]); // 0 y el final no cuentan
  const r = aplicarOperaciones(p, [{ op: 'efecto', tipo: 'flash', en: 'cortes' }]);
  assert.equal(r.error, null);
  const fl = r.proyecto.clips.filter((x) => x.grafico?.tipo === 'flash');
  assert.equal(fl.length, 1);
  assert.equal(fl[0].start, 5);
  assert.ok(r.proyecto.pistas.some((t) => t.id === fl[0].pista && t.papel === 'grafico'));
  assert.match(aplicarOperaciones(p, [{ op: 'efecto', tipo: 'muro', en: [1] }]).error, /no es un efecto/);
});

test('cortar parte los clips que pasan por ahí', () => {
  const p = base();
  const r = aplicarOperaciones(p, [{ op: 'cortar', t: 2 }]);
  assert.equal(r.error, null);
  assert.equal(r.proyecto.clips.filter((x) => x.pista === 'v1').length, 3);
  assert.equal(r.proyecto.clips.filter((x) => x.pista === 't1').length, 1); // los textos no
});

test('resumen y prompt llevan ids, selección y cabezal', () => {
  const p = base();
  const s = resumenLinea(p, { seleccion: ['v1a'], t: 3.25 });
  assert.match(s, /Cabezal en 3.25 s/);
  assert.match(s, /v1a 0-5 SELECCIONADO/);
  assert.match(s, /s1 1-3 «hola a todos»/);
  const pr = promptChat(p, 'sube la música', { seleccion: [], t: 0, historial: [{ quien: 'yo', texto: 'antes' }] });
  assert.match(pr, /Petición de Dylan: sube la música/);
  assert.match(pr, /"op":"volumen"/);
  assert.deepEqual(leerRespuesta({ respuesta: 'Vale', operaciones: [{ op: 'silenciar' }, 3] }), { respuesta: 'Vale', operaciones: [{ op: 'silenciar' }] });
});
