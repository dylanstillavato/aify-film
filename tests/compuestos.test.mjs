// Unir clips: trozos seguidos del mismo bruto vuelven a ser uno; lo demás, un clip unido
// (compuesto) que «Separar» devuelve tal cual.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { partir, proyectoVacio } from '../shared/modelo.mjs';
import { proyectoCompuesto, separarCompuesto, sonTrozosSeguidos, unirClips } from '../shared/compuestos.mjs';
import { construirGrafo } from '../electron/exportar.mjs';

const FPS = 30;
const medio = (ruta) => ({ ruta, nombre: ruta, tipo: 'video', duracion: 20, ancho: 108, alto: 192, fps: 30, audio: true, codec: 'h264', log: false, clave: ruta });
function proyecto() {
  const p = { ...proyectoVacio('prueba'), fps: FPS, medios: { m1: medio('/x/uno.mp4'), m2: medio('/x/dos.mp4') } };
  p.clips = [
    { id: 'A', medio: 'm1', pista: 'v1', start: 0, in: 1, dur: 3, enlace: 'e1', escala: 1.2, x: 0.1, y: 0, look: '/looks/a.cube', claves: { x: [{ t: 1.5, v: 0 }, { t: 3, v: 0.2 }] } },
    { id: 'Aa', medio: 'm1', pista: 'a1', start: 0, in: 1, dur: 3, enlace: 'e1', volumen: 0.8 },
    { id: 'B', medio: 'm2', pista: 'v1', start: 3.5, in: 0.5, dur: 2, enlace: 'e2', escala: 1, x: 0, y: 0, velocidad: { forma: 'constante', factor: 1.5 }, transicion: { sale: { tipo: 'negro', dur: 0.5 } } },
    { id: 'Ba', medio: 'm2', pista: 'a1', start: 3.5, in: 0.5, dur: 2, enlace: 'e2', volumen: 1, velocidad: { forma: 'constante', factor: 1.5 } },
    { id: 'S', pista: 't1', start: 1, dur: 1, texto: 'hola' },
  ];
  return p;
}
const porId = (cs) => [...cs].sort((a, b) => (a.id < b.id ? -1 : 1));

test('trozos seguidos del mismo bruto vuelven a ser el clip de antes', () => {
  const p = proyecto();
  const [v1, v2] = partir(p.clips[0], 1.4);
  const [a1, a2] = partir(p.clips[1], 1.4);
  const q = { ...p, clips: [v1, v2, a1, a2, ...p.clips.slice(2)] };
  assert.ok(sonTrozosSeguidos([v1, v2], FPS));
  const r = unirClips(q, new Set([v1.id, v2.id]));
  assert.ok(!r.error, r.error);
  assert.match(r.aviso, /ajustes del primero/);
  assert.deepEqual(porId(r.proyecto.clips), porId(p.clips)); // con su sonido enlazado
  assert.equal(Object.keys(r.proyecto.medios).length, 2);
});

test('clips de brutos distintos: un clip unido con su sonido; Separar los devuelve tal cual', () => {
  const p = proyecto();
  const r = unirClips(p, new Set(['A', 'B']));
  assert.ok(!r.error, r.error);
  const m = r.proyecto.medios[r.medio];
  assert.ok(m.compuesto);
  assert.equal(m.duracion, 5.5);
  assert.equal(m.compuesto.clips.length, 4); // los dos vídeos y sus dos sonidos
  const nuevos = r.proyecto.clips.filter((c) => c.medio === r.medio);
  assert.deepEqual(nuevos.map((c) => [c.pista, c.start, c.in, c.dur]), [['v1', 0, 0, 5.5], ['a1', 0, 0, 5.5]]);
  assert.equal(nuevos[0].enlace, nuevos[1].enlace);
  assert.ok(r.proyecto.clips.some((c) => c.id === 'S')); // el subtítulo no entra
  // El montaje de dentro empieza en 0 y no normaliza el volumen.
  const pv = proyectoCompuesto(m);
  assert.equal(pv.sonoridad, false);
  assert.deepEqual(pv.clips.map((c) => c.start), [0, 0, 3.5, 3.5]);

  const s = separarCompuesto(r.proyecto, nuevos[0].id);
  assert.ok(!s.error, s.error);
  assert.deepEqual(porId(s.proyecto.clips), porId(p.clips));
  assert.deepEqual(s.proyecto.medios, p.medios);
});

test('el clip unido movido se separa en su sitio nuevo', () => {
  const p = proyecto();
  const r = unirClips(p, new Set(['A']));
  assert.ok(r.error); // uno solo (con su sonido) no se une
  const u = unirClips(p, new Set(['A', 'B']));
  const q = { ...u.proyecto, clips: u.proyecto.clips.map((c) => (c.medio === u.medio ? { ...c, start: c.start + 2 } : c)) };
  const s = separarCompuesto(q, u.ids[0]);
  const A = s.proyecto.clips.find((c) => c.id === 'A');
  const Ba = s.proyecto.clips.find((c) => c.id === 'Ba');
  assert.equal(A.start, 2);
  assert.equal(Ba.start, 5.5);
});

test('no se une entre pistas de vídeo ni con otros clips en medio', () => {
  const p = proyecto();
  p.clips.push({ id: 'C', medio: 'm1', pista: 'v2', start: 0, in: 5, dur: 1 });
  assert.match(unirClips(p, new Set(['A', 'C'])).error, /una sola pista/);
  p.clips.push({ id: 'D', medio: 'm1', pista: 'v1', start: 3, in: 8, dur: 0.4 });
  assert.match(unirClips(p, new Set(['A', 'B'])).error, /otros clips/);
});

test('la exportación monta el clip unido dentro de su grafo (entradas y etiquetas propias)', () => {
  const p = proyecto();
  const u = unirClips(p, new Set(['A', 'B']));
  const q = u.proyecto;
  for (const c of q.clips) if (c.medio === u.medio) c.claves = { velocidad: [{ t: 2, v: 1 }, { t: 3, v: 2.5, curva: 'suave' }, { t: 4, v: 0.5 }] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'film-unidos-'));
  const g = construirGrafo(q, { dirTmp: tmp });
  fs.rmSync(tmp, { recursive: true, force: true });
  // Los dos brutos de dentro, una vez para la imagen y otra para el sonido (dos vídeos + dos sonidos).
  assert.equal(g.entradas.filter((e) => e.includes('/x/uno.mp4')).length, 2);
  assert.equal(g.entradas.filter((e) => e.includes('/x/dos.mp4')).length, 2);
  // Cada etiqueta de salida se define una sola vez.
  const definidas = [...g.grafo.matchAll(/\[([A-Za-z_][\w]*)\](?=;|$)/gm)].map((m) => m[1]);
  assert.equal(new Set(definidas).size, definidas.length);
  // Las entradas del montaje de dentro, renumeradas: ninguna pasa del total.
  const usadas = [...g.grafo.matchAll(/\[(\d+):[va]\]/g)].map((m) => Number(m[1]));
  assert.ok(Math.max(...usadas) < g.entradas.length);
});
