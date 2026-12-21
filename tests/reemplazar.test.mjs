// Reemplazar el medio de un clip y deslizar su contenido (slip): el clip no se mueve ni cambia de
// duración, sus keyframes se quedan en su sitio del montaje y los subtítulos van con la voz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarVelocidad, enlazados, fin, finFuente, fuenteEn, localDeFuente, ponerClave, ponerClaveVelocidad, proyectoVacio, valorEn } from '../shared/modelo.mjs';
import { deslizar, margenDeslizar, medioCompatible, moverFuente, reemplazar } from '../shared/reemplazar.mjs';

const FPS = 30;
const casi = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b}`);

function proyecto() {
  const p = proyectoVacio('prueba');
  p.medios = {
    m1: { tipo: 'video', duracion: 30, audio: true },
    m2: { tipo: 'video', duracion: 20, audio: true },
    corto: { tipo: 'video', duracion: 2, audio: true },
    mudo: { tipo: 'video', duracion: 20, audio: false },
    foto: { tipo: 'imagen', duracion: 0 },
    mus: { tipo: 'audio', duracion: 60 },
  };
  p.clips = [
    { id: 'A', medio: 'm1', pista: 'v1', start: 0, in: 10, dur: 4, enlace: 'e1', look: 'cine', escala: 1.2, transicion: { sale: { tipo: 'negro', dur: 0.5 } } },
    { id: 'Aa', medio: 'm1', pista: 'a1', start: 0, in: 10, dur: 4, enlace: 'e1', volumen: 0.8, fundidoEntra: 0.2 },
    { id: 'B', medio: 'm2', pista: 'v1', start: 4, in: 1, dur: 3 },
    { id: 'R', medio: 'm2', pista: 'v2', start: 1, in: 5, dur: 1 },
    { id: 'musica', medio: 'mus', pista: 'a2', start: 0, in: 0, dur: 10 },
    { id: 's1', pista: 't1', start: 0.5, in: 0, dur: 1, texto: 'hola que tal', tiempos: [0, 0.3, 0.6] },
    { id: 's2', pista: 't1', start: 3, in: 0, dur: 0.9, texto: 'adios' },
    { id: 'tit', pista: 't2', start: 1, in: 0, dur: 2, texto: 'TÍTULO' },
  ];
  return p;
}
const op = (p) => ({ pistas: p.pistas, medios: p.medios, fps: FPS, enlazados });
const de = (clips, id) => clips.find((c) => c.id === id);

test('deslizar: cambia el in del vídeo y de su audio, no el sitio ni la duración', () => {
  const p = proyecto();
  const r = deslizar(p.clips, new Set(['A']), 2, op(p));
  assert.equal(r.d, 2);
  const a = de(r.clips, 'A');
  const aa = de(r.clips, 'Aa');
  assert.equal(a.in, 12);
  assert.equal(aa.in, 12);
  for (const c of [a, aa]) {
    assert.equal(c.start, 0);
    assert.equal(c.dur, 4);
  }
  // Todo lo demás del clip, igual.
  assert.equal(a.look, 'cine');
  assert.equal(a.escala, 1.2);
  assert.deepEqual(a.transicion, { sale: { tipo: 'negro', dur: 0.5 } });
  assert.equal(aa.volumen, 0.8);
  assert.equal(aa.fundidoEntra, 0.2);
  // Lo que no es de ese clip no se toca (el b-roll, la música, el título).
  for (const id of ['B', 'R', 'musica', 'tit']) assert.equal(de(r.clips, id), de(p.clips, id));
});

test('deslizar: se limita al largo del bruto (por los dos lados)', () => {
  const p = proyecto();
  assert.deepEqual(margenDeslizar(de(p.clips, 'A'), 30), [-10, 16]);
  assert.equal(deslizar(p.clips, new Set(['A']), 100, op(p)).d, 16);
  assert.equal(deslizar(p.clips, new Set(['A']), -100, op(p)).d, -10);
  const r = deslizar(p.clips, new Set(['A']), -100, op(p));
  assert.equal(de(r.clips, 'A').in, 0);
  // Las fotos y los textos no se deslizan.
  const q = proyecto();
  q.clips.push({ id: 'F', medio: 'foto', pista: 'v2', start: 5, in: 0, dur: 2 });
  assert.equal(deslizar(q.clips, new Set(['F']), 1, op(q)).d, 0);
  assert.equal(deslizar(q.clips, new Set(['tit']), 1, op(q)).d, 0);
});

test('deslizar: solo ese clip sin su enlazado', () => {
  const p = proyecto();
  const r = deslizar(p.clips, new Set(['A']), 1, { ...op(p), conEnlazados: false });
  assert.equal(de(r.clips, 'A').in, 11);
  assert.equal(de(r.clips, 'Aa').in, 10);
});

test('deslizar: los keyframes se quedan en su sitio del montaje', () => {
  const p = proyecto();
  let a = de(p.clips, 'A');
  a = ponerClave(a, 'escala', 11, 1);
  a = ponerClave(a, 'escala', 13, 2);
  p.clips = p.clips.map((c) => (c.id === 'A' ? a : c));
  const r = deslizar(p.clips, new Set(['A']), 3, op(p));
  const n = de(r.clips, 'A');
  for (const local of [0, 0.5, 1, 2, 2.7, 3, 3.9]) casi(valorEn(n, 'escala', fuenteEn(n, local)), valorEn(a, 'escala', fuenteEn(a, local)), 1e-9, `t=${local}`);
});

test('deslizar con velocidad constante y con claves: misma duración, misma curva en el montaje', () => {
  const p = proyecto();
  // ×2 constante: los mismos 4 s del bruto en 2 s del montaje.
  p.clips = aplicarVelocidad(p.clips, new Set(['A', 'Aa']), { forma: 'constante', factor: 2 }, { fps: FPS, duracionMedio: () => 30 });
  const a = de(p.clips, 'A');
  assert.equal(a.dur, 2);
  assert.deepEqual(margenDeslizar(a, 30), [-10, 16]);
  const r = deslizar(p.clips, new Set(['A']), 50, op(p));
  assert.equal(r.d, 16);
  assert.equal(de(r.clips, 'A').dur, 2);
  casi(finFuente(de(r.clips, 'A')), 30);

  // Con claves de velocidad: la curva va con el contenido, así que en el montaje no cambia.
  const q = proyecto();
  let v = ponerClaveVelocidad(de(q.clips, 'A'), 10, 1);
  v = ponerClaveVelocidad(v, 11, 3);
  q.clips = q.clips.map((c) => (c.id === 'A' ? v : c));
  const r2 = deslizar(q.clips, new Set(['A']), 1.5, { ...op(q), conEnlazados: false });
  const n = de(r2.clips, 'A');
  assert.equal(n.dur, v.dur);
  for (const local of [0, 0.3, 1, 2, 3.5]) casi(fuenteEn(n, local), fuenteEn(v, local) + 1.5, 1e-9, `t=${local}`);
  casi(localDeFuente(n, n.claves.velocidad[1].t), localDeFuente(v, v.claves.velocidad[1].t), 1e-9);
  // Y el límite cuenta lo que recorre la curva.
  const r3 = deslizar(q.clips, new Set(['A']), 100, { ...op(q), conEnlazados: false });
  casi(finFuente(de(r3.clips, 'A')), 30, 1e-6);
});

test('deslizar: los subtítulos van con la voz y se recortan al clip; el título se queda', () => {
  const p = proyecto();
  // +0,5 s de bruto: lo que se decía en 1,0 ahora se dice en 0,5.
  const r = deslizar(p.clips, new Set(['A']), 0.5, op(p));
  const s1 = de(r.clips, 's1');
  casi(s1.start, 0);
  casi(s1.dur, 1);
  assert.deepEqual(s1.tiempos, [0, 0.3, 0.6]);
  const s2 = de(r.clips, 's2');
  casi(s2.start, 2.5);
  assert.equal(de(r.clips, 'tit'), de(p.clips, 'tit'));
  // +0,7: s1 empezaría en −0,2 → se recorta al principio del clip y sus palabras siguen donde se dicen.
  const r2 = deslizar(p.clips, new Set(['A']), 0.7, op(p));
  const t1 = de(r2.clips, 's1');
  casi(t1.start, 0);
  casi(t1.dur, 0.8, 1e-6);
  assert.deepEqual(t1.tiempos, [0, 0.1, 0.4]);
  // −0,5: s2 (3,0-3,9) pasaría a 3,5-4,4 y el clip acaba en 4 → se recorta a 3,5-4,0.
  const r3 = deslizar(p.clips, new Set(['A']), -0.5, op(p));
  casi(de(r3.clips, 's2').start, 3.5);
  casi(fin(de(r3.clips, 's2')), 4);
  // −2: s2 se queda entera fuera del clip → se quita.
  const r4 = deslizar(p.clips, new Set(['A']), -2, op(p));
  assert.equal(de(r4.clips, 's2'), undefined);
  casi(de(r4.clips, 's1').start, 2.5);
});

test('deslizar un b-roll no mueve los subtítulos (son de V1)', () => {
  const p = proyecto();
  const r = deslizar(p.clips, new Set(['R']), 2, op(p));
  assert.equal(de(r.clips, 'R').in, 7);
  assert.equal(de(r.clips, 's1'), de(p.clips, 's1'));
});

test('moverFuente: mueve las curvas de audio y deja el encuadre de «Seguir la cara» pegado al bruto', () => {
  const c = {
    id: 'x', medio: 'm1', pista: 'v1', start: 0, in: 2, dur: 2,
    claves: { x: [{ t: 2, v: 0 }, { t: 3, v: 0.1 }], giro: [{ t: 2.5, v: 10 }] },
    seguirCara: { zoom: 1.2, suavidad: 0.5 },
    audio: { pasoBajo: [{ t: 2, v: 500 }], pasoAlto: 80 },
  };
  const n = moverFuente(c, 1);
  assert.equal(n.in, 3);
  assert.deepEqual(n.claves.x, c.claves.x);
  assert.deepEqual(n.claves.giro, [{ t: 3.5, v: 10 }]);
  assert.deepEqual(n.audio.pasoBajo, [{ t: 3, v: 500 }]);
  assert.equal(n.audio.pasoAlto, 80);
});

test('reemplazar: mismo sitio, duración, ajustes y enlace; el in se conserva si vale', () => {
  const p = proyecto();
  const r = reemplazar(p.clips, new Set(['A', 'Aa']), 'm2', op(p));
  assert.deepEqual(r.cambiados.sort(), ['A', 'Aa']);
  const a = de(r.clips, 'A');
  const aa = de(r.clips, 'Aa');
  assert.equal(a.medio, 'm2');
  assert.equal(aa.medio, 'm2');
  assert.equal(a.in, 10); // 10 + 4 ≤ 20
  assert.equal(aa.in, 10);
  assert.equal(a.start, 0);
  assert.equal(a.dur, 4);
  assert.equal(a.enlace, 'e1');
  assert.equal(aa.enlace, 'e1');
  assert.equal(a.look, 'cine');
  assert.equal(a.escala, 1.2);
  assert.deepEqual(a.transicion, { sale: { tipo: 'negro', dur: 0.5 } });
  assert.equal(aa.volumen, 0.8);
  assert.equal(r.acortados.length, 0);
});

test('reemplazar: solo el vídeo seleccionado arrastra su audio del mismo bruto', () => {
  const p = proyecto();
  const r = reemplazar(p.clips, new Set(['A']), 'm2', op(p));
  assert.equal(de(r.clips, 'Aa').medio, 'm2');
  // El audio que no es del mismo bruto no se toca.
  const q = proyecto();
  q.clips = q.clips.map((c) => (c.id === 'Aa' ? { ...c, medio: 'mus' } : c));
  const r2 = reemplazar(q.clips, new Set(['A']), 'm2', op(q));
  assert.equal(de(r2.clips, 'Aa').medio, 'mus');
});

test('reemplazar: sin hueco suficiente, el in vuelve a 0 y los keyframes siguen en su sitio', () => {
  const p = proyecto();
  let a = ponerClave(de(p.clips, 'A'), 'escala', 12, 2);
  p.clips = p.clips.map((c) => (c.id === 'A' ? a : c));
  p.medios.m3 = { tipo: 'video', duracion: 8, audio: true };
  const r = reemplazar(p.clips, new Set(['A']), 'm3', op(p));
  const n = de(r.clips, 'A');
  assert.equal(n.in, 0);
  assert.equal(n.dur, 4);
  for (const local of [0, 1, 2, 3]) casi(valorEn(n, 'escala', fuenteEn(n, local)), valorEn(a, 'escala', fuenteEn(a, local)), 1e-9);
  assert.equal(de(r.clips, 'Aa').in, 0);
});

test('reemplazar: un medio más corto que el clip lo acorta (y su audio con él)', () => {
  const p = proyecto();
  const r = reemplazar(p.clips, new Set(['A']), 'corto', op(p));
  assert.deepEqual(r.acortados, ['A']);
  const a = de(r.clips, 'A');
  assert.equal(a.in, 0);
  assert.equal(a.dur, 2);
  assert.equal(de(r.clips, 'Aa').dur, 2);
  // Lo de después no se mueve.
  assert.equal(de(r.clips, 'B').start, 4);
});

test('reemplazar con velocidad: el clip a ×2 necesita el doble de bruto', () => {
  const p = proyecto();
  p.clips = aplicarVelocidad(p.clips, new Set(['A', 'Aa']), { forma: 'constante', factor: 2 }, { fps: FPS, duracionMedio: () => 30 });
  // A dura 2 s y lee 4 s del bruto: un medio de 3 s solo da para 1,5 s.
  p.medios.m3 = { tipo: 'video', duracion: 3, audio: true };
  const r = reemplazar(p.clips, new Set(['A']), 'm3', op(p));
  const a = de(r.clips, 'A');
  assert.equal(a.in, 0);
  assert.equal(a.dur, 1.5);
  assert.deepEqual(r.acortados, ['A']);
  assert.deepEqual(a.velocidad, { forma: 'constante', factor: 2 });
});

test('reemplazar: vídeo sin sonido deja el audio enlazado como estaba y lo avisa', () => {
  const p = proyecto();
  const r = reemplazar(p.clips, new Set(['A', 'Aa']), 'mudo', op(p));
  assert.equal(de(r.clips, 'A').medio, 'mudo');
  assert.equal(de(r.clips, 'Aa').medio, 'm1');
  assert.deepEqual(r.sinSonido, ['Aa']);
});

test('reemplazar: foto en un vídeo, música en un vídeo no; varios clips a la vez', () => {
  const p = proyecto();
  const r = reemplazar(p.clips, new Set(['R', 'B']), 'foto', op(p));
  assert.equal(de(r.clips, 'R').medio, 'foto');
  assert.equal(de(r.clips, 'R').in, 0);
  assert.equal(de(r.clips, 'R').dur, 1);
  assert.equal(de(r.clips, 'B').medio, 'foto');
  const r2 = reemplazar(p.clips, new Set(['R']), 'mus', op(p));
  assert.deepEqual(r2.saltados, ['R']);
  assert.equal(r2.clips, p.clips);
  assert.ok(medioCompatible('audio', p.medios.m1));
  assert.ok(!medioCompatible('audio', p.medios.mudo));
  assert.ok(!medioCompatible('video', p.medios.mus));
});

test('reemplazar: una pista bloqueada no se toca', () => {
  const p = proyecto();
  p.pistas = p.pistas.map((t) => (t.id === 'v1' ? { ...t, bloqueada: true } : t));
  const r = reemplazar(p.clips, new Set(['A']), 'm2', op(p));
  assert.equal(de(r.clips, 'A').medio, 'm1');
});
