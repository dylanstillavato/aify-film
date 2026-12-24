// Montar como en Premiere (shared/montaje.mjs): mover el corte, recortar con ripple, deslizar entre
// vecinos, insertar y sobrescribir un tramo, recortar hasta el cabezal y marcadores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fin, finFuente, fuenteEn, localDeFuente, proyectoVacio, valorEn } from '../shared/modelo.mjs';
import { alternarMarcador, corteDe, cortesDe, deslizarEntre, marcadorDesde, marcar, moverCorte, nombrarMarcador, ponerTramo, recortarHastaCabezal, recortarRipple, tramoDe } from '../shared/montaje.mjs';

const FPS = 25;
const c = (id, pista, start, dur, o = {}) => ({ id, medio: pista[0] === 't' ? '' : 'm', pista, start, in: pista[0] === 't' ? 0 : 10, dur, ...o });
const sub = (id, start, dur, o = {}) => c(id, 't1', start, dur, { texto: id, ...o });
function montaje(clips, medios = {}) {
  const p = proyectoVacio('x');
  p.fps = FPS;
  p.medios = {
    m: { tipo: 'video', duracion: 60, fps: 25, audio: true },
    corto: { tipo: 'video', duracion: 12, fps: 25, audio: true },
    foto: { tipo: 'imagen', duracion: 3, fps: 0 },
    mus: { tipo: 'audio', duracion: 200, fps: 0, audio: true },
    ...medios,
  };
  p.clips = clips;
  return p;
}
const de = (p, id) => p.clips.find((x) => x.id === id);
const casi = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-5, `${m} ${a} ≠ ${b}`);
const tiempos = (p, id) => [de(p, id).start, de(p, id).dur];
const quietos = (p, q, ids) => ids.forEach((id) => assert.deepEqual(de(q, id), de(p, id), id));
/** En las pistas de vídeo y texto nada se pisa. */
const sinPisarse = (p) => {
  for (const t of p.pistas) {
    const cs = p.clips.filter((x) => x.pista === t.id).sort((a, b) => a.start - b.start);
    for (let i = 1; i < cs.length; i++) assert.ok(cs[i].start >= fin(cs[i - 1]) - 1e-5, `${cs[i - 1].id} pisa a ${cs[i].id}`);
  }
};
// Dos clips con su sonido, uno detrás, música debajo, un b-roll y subtítulos.
const base = () => [
  c('A', 'v1', 0, 4, { enlace: 'e1' }), c('Aa', 'a1', 0, 4, { enlace: 'e1' }),
  c('B', 'v1', 4, 4, { enlace: 'e2' }), c('Ba', 'a1', 4, 4, { enlace: 'e2' }),
  c('C', 'v1', 8, 4, { enlace: 'e3' }), c('Ca', 'a1', 8, 4, { enlace: 'e3' }),
  c('R', 'v2', 9, 1), c('mus', 'a2', 0, 30, { medio: 'mus', in: 0 }),
  sub('sA', 3, 0.8), sub('sB', 5, 1), sub('sC', 9, 1, { tiempos: [0, 0.5] }),
];

// ── Mover el corte ──

test('corte: cambian la salida de uno y la entrada del otro, con su sonido, y nada más se mueve', () => {
  const p = montaje(base());
  const { proyecto: q, d, tope } = moverCorte(p, 'A', 'B', 1);
  assert.deepEqual([d, tope], [1, false]);
  for (const id of ['A', 'Aa']) assert.deepEqual(tiempos(q, id), [0, 5]);
  for (const id of ['B', 'Ba']) {
    assert.deepEqual(tiempos(q, id), [5, 3]);
    casi(de(q, id).in, 11);
  }
  quietos(p, q, ['C', 'Ca', 'R', 'mus', 'sA', 'sB', 'sC']);
  // Lo que se sigue viendo de B está donde estaba.
  casi(fuenteEn(de(q, 'B'), 6 - 5), fuenteEn(de(p, 'B'), 6 - 4));
});
test('corte: no pasa del final de un bruto ni del principio del otro, y deja al menos un fotograma', () => {
  // A (corto, 12 s) acaba en 11,41: le quedan 0,59 s.
  const p = montaje([c('A', 'v1', 0, 1.4, { medio: 'corto', in: 10.01 }), c('B', 'v1', 1.4, 3, { in: 0.2 })]);
  let r = moverCorte(p, 'A', 'B', 2);
  casi(r.d, 0.56); // 0,59 s no cae en fotograma
  assert.ok(r.tope && finFuente(de(r.proyecto, 'A')) <= 12);
  r = moverCorte(p, 'A', 'B', -1);
  casi(r.d, -0.2);
  assert.ok(r.tope && de(r.proyecto, 'B').in >= 0);
  const q = montaje([c('A', 'v1', 0, 1), c('B', 'v1', 1, 1)]);
  casi(de(moverCorte(q, 'A', 'B', 50).proyecto, 'B').dur, 1 / FPS);
  casi(de(moverCorte(q, 'A', 'B', -50).proyecto, 'A').dur, 1 / FPS);
});
test('corte con velocidad constante, con curva y con keyframes: lo que se ve no cambia de sitio', () => {
  const rampa = [{ t: 10, v: 1 }, { t: 14, v: 3, curva: 'suave' }];
  const escala = [{ t: 12, v: 1 }, { t: 16, v: 2, curva: 'suave' }];
  for (const vel of [{ velocidad: { forma: 'constante', factor: 2 } }, { velocidad: { forma: 'constante', factor: 0.5 } }, { claves: { velocidad: rampa, escala } }, { velocidad: { forma: 'rampa', lento: 0.3 } }]) {
    const p = montaje([c('A', 'v1', 0, 4, vel), c('B', 'v1', 4, 4, vel)]);
    for (const d of [0.8, -0.8]) {
      const { proyecto: q, d: hecha } = moverCorte(p, 'A', 'B', d);
      casi(hecha, d);
      const [a0, b0, a, b] = [de(p, 'A'), de(p, 'B'), de(q, 'A'), de(q, 'B')];
      casi(fin(a), b.start);
      casi(fin(b), fin(b0));
      casi(finFuente(b), finFuente(b0), 'final de B');
      casi(fuenteEn(a, 2), fuenteEn(a0, 2), 'dentro de A');
      casi(fuenteEn(b, 6.5 - b.start), fuenteEn(b0, 2.5), 'dentro de B');
      if (b.claves?.escala) casi(valorEn(b, 'escala', fuenteEn(b, 6.5 - b.start)), valorEn(b0, 'escala', fuenteEn(b0, 2.5)));
    }
  }
  // A ×2 se come el doble de bruto: con 2 s de bruto de más, el corte avanza 1 s.
  const p = montaje([c('A', 'v1', 0, 1, { medio: 'corto', in: 8, velocidad: { forma: 'constante', factor: 2 } }), c('B', 'v1', 1, 5)]);
  casi(moverCorte(p, 'A', 'B', 4).d, 1);
});
test('corte: fotos y congelados se estiran sin límite; la foto conserva sus keyframes en su sitio', () => {
  const p = montaje([c('A', 'v1', 0, 6), c('F', 'v1', 6, 2, { medio: 'foto', in: 0, claves: { escala: [{ t: 0, v: 1 }, { t: 1, v: 2 }] } })]);
  const f = de(moverCorte(p, 'A', 'F', -5).proyecto, 'F');
  assert.deepEqual([f.start, f.dur, f.in], [1, 7, 0]);
  casi(f.start + localDeFuente(f, f.claves.escala[1].t), 7);
  const q = montaje([c('G', 'v1', 0, 2, { congelado: true }), c('B', 'v1', 2, 5)]);
  const g = moverCorte(q, 'G', 'B', 3);
  assert.deepEqual([g.d, de(g.proyecto, 'G').in], [3, 10]);
});
test('corte: el sonido que entra antes que su imagen no se toca; con ⌥, tampoco el que va a la vez', () => {
  const p = montaje([c('A', 'v1', 0, 4, { enlace: 'a' }), c('Aa', 'a1', 0, 3, { enlace: 'a' }), c('B', 'v1', 4, 4, { enlace: 'b' }), c('Ba', 'a1', 3, 5, { enlace: 'b' })]);
  quietos(p, moverCorte(p, 'A', 'B', 0.4).proyecto, ['Aa', 'Ba']);
  const q = montaje(base());
  quietos(q, moverCorte(q, 'A', 'B', 0.4, { conEnlazados: false }).proyecto, ['Aa', 'Ba']);
  // El corte del sonido también mueve el de su imagen.
  assert.deepEqual(tiempos(moverCorte(q, 'Aa', 'Ba', 0.4).proyecto, 'A'), [0, 4.4]);
});
test('corte: un sonido sin vecino sigue a su imagen, pero no pisa lo siguiente de su pista', () => {
  const p = montaje([c('A', 'v1', 0, 4, { enlace: 'a' }), c('Aa', 'a1', 0, 4, { enlace: 'a' }), c('F', 'v1', 4, 6, { medio: 'foto', in: 0 }), c('otro', 'a1', 5, 3)]);
  const r = moverCorte(p, 'A', 'F', 3);
  assert.deepEqual([r.d, r.tope, fin(de(r.proyecto, 'Aa'))], [1, true, 5]);
});
test('corte: solo entre clips pegados de vídeo o audio y sin candado; sin moverse, el mismo proyecto', () => {
  const p = montaje([...base(), c('Z', 'v1', 14, 2)]);
  assert.equal(corteDe(p, 'C', 'der'), null);
  assert.equal(corteDe(p, 'sA', 'der'), null);
  assert.deepEqual(cortesDe(p, 'v1').map((x) => x.t), [4, 8]);
  assert.equal(moverCorte(p, 'A', 'B', 0).proyecto, p);
  assert.equal(moverCorte(p, 'A', 'B', 0.01).proyecto, p);
  assert.equal(moverCorte(p, 'A', 'C', 1).proyecto, p);
  const cerrada = (id) => ({ ...p, pistas: p.pistas.map((t) => (t.id === id ? { ...t, bloqueada: true } : t)) });
  assert.equal(moverCorte(cerrada('v1'), 'A', 'B', 1).d, 0);
  const q = moverCorte(cerrada('a1'), 'A', 'B', 1).proyecto;
  quietos(p, q, ['Aa', 'Ba']);
  assert.equal(de(q, 'A').dur, 5);
});

// ── Ripple ──

test('ripple por la derecha: cierra el hueco en todas las pistas; la música sigue y los textos acompañan', () => {
  const p = montaje(base());
  const { proyecto: q, d } = recortarRipple(p, 'B', 'der', -2);
  assert.equal(d, -2);
  for (const id of ['B', 'Ba']) assert.deepEqual(tiempos(q, id), [4, 2]);
  for (const id of ['C', 'Ca']) assert.deepEqual(tiempos(q, id), [6, 4]);
  assert.deepEqual(tiempos(q, 'R'), [7, 1]);
  assert.deepEqual(tiempos(q, 'sC'), [7, 1]);
  assert.deepEqual(de(q, 'sC').tiempos, [0, 0.5]);
  quietos(p, q, ['A', 'Aa', 'mus', 'sA', 'sB']);
});
test('ripple por la derecha hacia fuera: abre sitio hasta donde da el bruto', () => {
  const p = montaje(base());
  const q = recortarRipple(p, 'B', 'der', 1.4).proyecto;
  assert.deepEqual([tiempos(q, 'B'), tiempos(q, 'Ca'), tiempos(q, 'R'), tiempos(q, 'sC')], [[4, 5.4], [9.4, 4], [10.4, 1], [10.4, 1]]);
  const corto = montaje([c('A', 'v1', 0, 1, { medio: 'corto' }), c('B', 'v1', 1, 2)]);
  const r = recortarRipple(corto, 'A', 'der', 9);
  assert.deepEqual([r.d, r.tope, de(r.proyecto, 'B').start], [1, true, 2]);
});
test('ripple por la izquierda: el clip empieza donde empezaba y se adelanta lo de dentro y lo de detrás', () => {
  const p = montaje(base());
  const q = recortarRipple(p, 'B', 'izq', 0.6).proyecto;
  for (const id of ['B', 'Ba']) {
    assert.deepEqual(tiempos(q, id), [4, 3.4]);
    casi(de(q, id).in, 10.6);
  }
  casi(de(q, 'C').start, 7.4);
  casi(de(q, 'sB').start, 4.4); // sigue sobre lo mismo que se decía
  // Hacia fuera: se ve lo de antes en el bruto y todo se retrasa, también el subtítulo del propio clip.
  const o = recortarRipple(p, 'B', 'izq', -1).proyecto;
  assert.deepEqual([tiempos(o, 'B'), de(o, 'B').in, de(o, 'C').start, de(o, 'sB').start, de(o, 'sA').start], [[4, 5], 9, 9, 6, 3]);
  assert.equal(recortarRipple(p, 'B', 'izq', -30).d, -10); // el principio del bruto
});
test('ripple: el subtítulo de lo que se quita se va; el que lo cruza se acorta con sus palabras', () => {
  const p = montaje([c('A', 'v1', 0, 4), c('B', 'v1', 4, 4), sub('dentro', 3, 0.5), sub('cruza', 1.5, 1.2, { tiempos: [0, 0.4, 0.9] }), sub('encima', 3.6, 1, { tiempos: [0, 0.6] })]);
  const q = recortarRipple(p, 'A', 'der', -2).proyecto; // se quita 2-4
  assert.equal(de(q, 'dentro'), undefined);
  assert.deepEqual([tiempos(q, 'cruza'), de(q, 'cruza').tiempos], [[1.5, 0.5], [0, 0.4, 0.5]]);
  assert.deepEqual([tiempos(q, 'encima'), de(q, 'encima').tiempos], [[2, 0.6], [0, 0.2]]); // de 4 a 4,6
  sinPisarse(q);
});
test('ripple: un rótulo o un b-roll de lo que se quita no se borra; si no cabe, ahí está el tope', () => {
  const p = montaje([c('A', 'v1', 0, 8), c('B', 'v1', 8, 4), c('titulo', 't2', 6, 1, { texto: 'x' }), c('r1', 'v2', 5, 2), c('r2', 'v2', 7, 5)]);
  const r = recortarRipple(p, 'A', 'der', -2); // se quita 6-8
  assert.deepEqual([r.d, tiempos(r.proyecto, 'titulo')], [-2, [6, 1]]);
  sinPisarse(r.proyecto);
  const lejos = recortarRipple(p, 'A', 'der', -7);
  assert.ok(lejos.tope && lejos.d < -2 && lejos.d > -7, `${lejos.d}`);
  assert.equal(lejos.proyecto.clips.length, p.clips.length);
  for (const x of lejos.proyecto.clips) assert.ok(x.dur >= 1 / FPS - 1e-6, x.id);
  sinPisarse(lejos.proyecto);
});
test('ripple con velocidad: en segundos del montaje, y el bruto da para lo que da', () => {
  const p = montaje([c('A', 'v1', 0, 2, { medio: 'corto', in: 6, velocidad: { forma: 'constante', factor: 2 } }), c('B', 'v1', 2, 3)]);
  const r = recortarRipple(p, 'A', 'der', 5);
  assert.deepEqual([r.d, de(r.proyecto, 'B').start], [1, 3]);
  casi(finFuente(de(r.proyecto, 'A')), 12);
  const q = recortarRipple(p, 'A', 'izq', 0.4).proyecto;
  casi(de(q, 'A').in, 6.8);
  casi(finFuente(de(q, 'A')), 10);
});
test('ripple: el sonido que entra antes que su imagen se corre con ella y sigue a la vez', () => {
  const p = montaje([c('A', 'v1', 0, 4, { enlace: 'a' }), c('Aa', 'a1', 0, 3, { enlace: 'a' }), c('B', 'v1', 4, 4, { enlace: 'b' }), c('Ba', 'a1', 3, 5, { enlace: 'b', in: 9 })]);
  const q = recortarRipple(p, 'A', 'der', -1).proyecto;
  assert.deepEqual([tiempos(q, 'Aa'), tiempos(q, 'B'), tiempos(q, 'Ba')], [[0, 2], [3, 4], [2, 5]]);
});
test('ripple: las pistas con candado no se mueven', () => {
  const p = montaje(base());
  p.pistas = p.pistas.map((t) => (['v2', 't1'].includes(t.id) ? { ...t, bloqueada: true } : t));
  quietos(p, recortarRipple(p, 'B', 'der', -2).proyecto, ['R', 'sC', 'sB']);
});

// ── Q y W ──

test('Q quita del corte de antes al cabezal y W del cabezal al de después; el cabezal, en su fotograma', () => {
  const p = montaje(base());
  const q = recortarHastaCabezal(p, 'izq', 5.2);
  assert.deepEqual([q.d, q.t, tiempos(q.proyecto, 'B'), de(q.proyecto, 'C').start], [q.d, 4, [4, 2.8], 6.8]);
  casi(fuenteEn(de(q.proyecto, 'B'), 0), fuenteEn(de(p, 'B'), 1.2));
  const w = recortarHastaCabezal(p, 'der', 5.2);
  assert.deepEqual([w.t, tiempos(w.proyecto, 'B'), de(w.proyecto, 'Ca').start], [5.2, [4, 1.2], 5.2]);
  assert.equal(recortarHastaCabezal(p, 'izq', 4).proyecto, p); // en el corte no hay nada que quitar (ni se toca la música)
  // Con el b-roll elegido, el b-roll; sin elegir, el vídeo principal.
  assert.deepEqual(tiempos(recortarHastaCabezal(p, 'der', 9.4, ['R']).proyecto, 'R'), [9, 0.4]);
  casi(de(recortarHastaCabezal(p, 'der', 9.4, []).proyecto, 'C').dur, 1.4);
});

// ── Deslizar entre vecinos ──

test('deslizar: el clip se mueve igual, sus vecinos ceden o recogen y sus textos van con él', () => {
  const p = montaje(base());
  const { proyecto: q, d } = deslizarEntre(p, 'B', 1);
  assert.equal(d, 1);
  for (const [v, a] of [['A', 'Aa'], ['B', 'Ba'], ['C', 'Ca']]) assert.deepEqual(tiempos(q, v), tiempos(q, a));
  assert.deepEqual([tiempos(q, 'A'), tiempos(q, 'B'), tiempos(q, 'C')], [[0, 5], [5, 4], [9, 3]]);
  assert.deepEqual([de(q, 'B').in, de(q, 'C').in, fin(de(q, 'C'))], [10, 11, 12]);
  assert.deepEqual(tiempos(q, 'sB'), [6, 1]);
  quietos(p, q, ['sA', 'sC', 'R', 'mus']);
  // Hacia el otro lado, el subtítulo de A que queda tapado se va.
  const o = deslizarEntre(p, 'B', -1.2).proyecto;
  assert.equal(de(o, 'sA'), undefined);
  sinPisarse(o);
});
test('deslizar: sus rótulos no pisan los del vecino; si no caben, ahí está el tope', () => {
  const t = (id, start, dur) => c(id, 't2', start, dur, { texto: id });
  const p = montaje([c('A', 'v1', 0, 4), c('B', 'v1', 4, 4), c('C', 'v1', 8, 6), t('tB', 6, 1), t('tC', 9, 2)]);
  const q = deslizarEntre(p, 'B', 2.4);
  casi(q.d, 2.4);
  casi(de(q.proyecto, 'tB').dur, 0.6);
  quietos(p, q.proyecto, ['tC']);
  const lejos = deslizarEntre(p, 'B', 4);
  assert.ok(lejos.tope);
  casi(lejos.d, 2.96);
});
test('deslizar: hasta donde dé el bruto de los vecinos (con velocidad) y hasta el hueco', () => {
  const p = montaje([c('A', 'v1', 0, 1, { medio: 'corto', in: 8, velocidad: { forma: 'constante', factor: 2 } }), c('B', 'v1', 1, 2), c('C', 'v1', 3, 4)]);
  const r = deslizarEntre(p, 'B', 3);
  assert.deepEqual([r.d, r.tope], [1, true]);
  casi(finFuente(de(r.proyecto, 'A')), 12);
  const h = montaje([c('A', 'v1', 0, 2), c('B', 'v1', 3, 2), c('C', 'v1', 5, 4)]);
  assert.deepEqual([deslizarEntre(h, 'B', -4).d, tiempos(deslizarEntre(h, 'B', -4).proyecto, 'A')], [-1, [0, 2]]);
  assert.equal(deslizarEntre(montaje([c('A', 'v1', 3, 2)]), 'A', 1).d, 0);
});

// ── Tramo del monitor de origen ──

test('marcas: al fotograma del bruto, con el de salida dentro; del revés, se queda la última', () => {
  const m = { duracion: 10, fps: 25 };
  let k = marcar(m, undefined, 'entra', 2.05);
  assert.deepEqual(k, { entra: 2.04 });
  k = marcar(m, k, 'sale', 4);
  assert.deepEqual(k, { entra: 2.04, sale: 4.04 });
  assert.deepEqual(marcar(m, k, 'entra', 6), { entra: 6 });
  assert.deepEqual(marcar(m, k, 'sale', 1), { sale: 1.04 });
  assert.deepEqual(marcar(m, undefined, 'sale', 10), { sale: 10 });
  assert.deepEqual(tramoDe(m, undefined), { entra: 0, sale: 10 });
  assert.deepEqual(tramoDe(m, { entra: 3 }), { entra: 3, sale: 10 });
});
test('insertar: parte el clip y su sonido, corre lo de detrás y cada mitad queda enlazada con la suya', () => {
  const p = montaje(base());
  const r = ponerTramo(p, { medio: 'm', entra: 30, sale: 32, t: 5, modo: 'insertar', pista: 'v1', pistaAudio: 'a1' });
  const q = r.proyecto;
  const en = (pista) => q.clips.filter((x) => x.pista === pista).sort((a, b) => a.start - b.start).map((x) => [x.start, x.dur, x.in]);
  const esperado = [[0, 4, 10], [4, 1, 10], [5, 2, 30], [7, 3, 11], [10, 4, 10]];
  assert.deepEqual(en('v1'), esperado);
  assert.deepEqual(en('a1'), esperado);
  assert.equal(r.fin, 7);
  const enlaces = q.clips.filter((x) => x.enlace).map((x) => x.enlace);
  for (const e of new Set(enlaces)) assert.equal(enlaces.filter((x) => x === e).length, 2);
  assert.equal(new Set(enlaces).size, 5);
  assert.deepEqual([de(q, 'mus').dur, de(q, 'R').start, de(q, 'sC').start, de(q, 'sA').start], [30, 11, 11, 3]);
  sinPisarse(q);
});
test('insertar en un corte no parte nada; sin sonido, el de debajo se abre igual y sigue a su imagen', () => {
  const p = montaje(base());
  const q = ponerTramo(p, { medio: 'm', sale: 1, t: 4, modo: 'insertar', pista: 'v1', pistaAudio: null }).proyecto;
  assert.equal(q.clips.length, p.clips.length + 1);
  assert.deepEqual([de(q, 'B').start, de(q, 'Ba').start, de(q, 'Aa').dur], [5, 5, 4]);
  const o = ponerTramo(p, { medio: 'm', sale: 1, t: 5, modo: 'insertar', pista: 'v1' }).proyecto;
  assert.deepEqual(o.clips.filter((x) => x.pista === 'a1').map((x) => x.start).sort((a, b) => a - b), [0, 4, 6, 9]);
});
test('insertar en una pista de encima: lo de debajo se abre en el mismo sitio y no queda negro en otro', () => {
  const p = montaje(base());
  const q = ponerTramo(p, { medio: 'm', sale: 2, t: 5, modo: 'insertar', pista: 'v2' }).proyecto;
  const v1 = q.clips.filter((x) => x.pista === 'v1').sort((a, b) => a.start - b.start);
  assert.deepEqual(v1.map((x) => [x.start, x.dur]), [[0, 4], [4, 1], [7, 3], [10, 4]]);
  assert.deepEqual(q.clips.filter((x) => x.pista === 'v2').map((x) => x.start).sort((a, b) => a - b), [5, 11]);
  quietos(p, q, ['mus']);
});
test('insertar en un clip con velocidad: las dos mitades siguen viendo lo mismo', () => {
  const p = montaje([c('A', 'v1', 0, 4, { velocidad: { forma: 'constante', factor: 2 } })]);
  const vs = ponerTramo(p, { medio: 'm', sale: 1, t: 1, modo: 'insertar', pista: 'v1' }).proyecto.clips.sort((a, b) => a.start - b.start);
  assert.deepEqual(vs.map((x) => [x.start, x.dur, x.in]), [[0, 1, 10], [1, 1, 0], [2, 3, 12]]);
});
test('sobrescribir: tapa solo en las pistas elegidas y no mueve nada', () => {
  const p = montaje(base());
  const q = ponerTramo(p, { medio: 'm', entra: 5, sale: 7, t: 3, modo: 'sobrescribir', pista: 'v1', pistaAudio: 'a1' }).proyecto;
  for (const id of ['A', 'Aa']) assert.deepEqual(tiempos(q, id), [0, 3]);
  for (const id of ['B', 'Ba']) assert.deepEqual([...tiempos(q, id), de(q, id).in], [5, 3, 11]);
  quietos(p, q, ['C', 'Ca', 'R', 'mus', 'sA', 'sB', 'sC']);
  const alto = ponerTramo(p, { medio: 'm', sale: 2, t: 9.4, modo: 'sobrescribir', pista: 'v2' });
  assert.equal(alto.ids.length, 1);
  casi(de(alto.proyecto, 'R').dur, 0.4);
  quietos(p, alto.proyecto, ['C', 'Ca']);
});
test('tramo: audio solo, foto, pista con candado y bruto que se acaba', () => {
  const p = montaje(base());
  assert.equal(ponerTramo(p, { medio: 'mus', sale: 3, t: 0, modo: 'sobrescribir', pista: 'v1', pistaAudio: 'a3' }).ids.length, 1);
  const foto = ponerTramo(p, { medio: 'foto', t: 20, modo: 'sobrescribir', pista: 'v2', pistaAudio: 'a1' });
  assert.deepEqual([foto.ids.length, foto.fin], [1, 23]);
  assert.equal(de(ponerTramo(p, { medio: 'corto', entra: 11, sale: 40, t: 20, modo: 'insertar', pista: 'v1' }).proyecto, 'A').dur, 4);
  assert.equal(ponerTramo(p, { medio: 'corto', entra: 11, sale: 40, t: 20, modo: 'insertar', pista: 'v1' }).fin, 21);
  assert.match(ponerTramo(p, { medio: 'm', t: 0, modo: 'insertar' }).error, /pista/);
  p.pistas = p.pistas.map((t) => (t.id === 'a1' ? { ...t, bloqueada: true } : t));
  assert.match(ponerTramo(p, { medio: 'm', t: 0, modo: 'insertar', pista: 'v1', pistaAudio: 'a1' }).error, /candado/);
});

// ── Marcadores ──

test('marcadores: M pone y quita, van en orden, tienen nombre y se salta de uno a otro', () => {
  let p = montaje([]);
  for (const t of [5, 1.01, 3]) p = alternarMarcador(p, t);
  assert.deepEqual(p.marcadores.map((k) => k.t), [1, 3, 5]);
  p = nombrarMarcador(p, p.marcadores[1].id, ' risa ');
  assert.equal(p.marcadores[1].nombre, 'risa');
  assert.deepEqual([marcadorDesde(p, 1).t, marcadorDesde(p, 5).t, marcadorDesde(p, 3, -1).t], [3, 1, 1]);
  assert.deepEqual(alternarMarcador(p, 3).marcadores.map((k) => k.t), [1, 5]);
  assert.equal(marcadorDesde(montaje([]), 0), null);
});
