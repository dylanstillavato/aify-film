// Varias secuencias en un proyecto y una dentro de otra (shared/secuencias.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { duracionProyecto, normalizarProyecto, proyectoVacio } from '../shared/modelo.mjs';
import { medioIncluido, sinIncluidosSueltos } from '../shared/incluidos.mjs';
import { proyectoCompuesto, separarCompuesto, unirClips } from '../shared/compuestos.mjs';
import { LIMITES, sanearProyecto } from '../shared/sanear.mjs';
import {
  activarSecuencia, agotada, alDia, anidar, borrarSecuencia, conMedioDe, conSecuencias, contenidoDe, contenidoDelTramo, contenidoDeSeleccion, duplicarSecuencia,
  encajarTexto, enFormato, hayMontaje, honduras, idMedioDe, listaSecuencias, medioDe, nombreLibreDe, nuevaSecuencia, ordenarSecuencia, problemaAnidado, quitarMedio, reencuadrar,
  renombrarSecuencia, resolverSecuencias, usosDe, zonaDeTextos,
} from '../shared/secuencias.mjs';

const medio = (x = {}) => ({ ruta: '/x/uno.mp4', nombre: 'uno', tipo: 'video', duracion: 60, ancho: 1920, alto: 1080, fps: 30, audio: true, codec: 'h264', log: false, clave: 'a1', ...x });
const clip = (id, m, pista, start, inn, dur, x = {}) => ({ id, medio: m, pista, start, in: inn, dur, escala: 1, x: 0, y: 0, ...x });
/** Un largo en 16:9 con voz, un título, un subtítulo de varias palabras, marcadores y un tramo marcado. */
function largo() {
  const p = { ...proyectoVacio('vlog'), formato: '16:9', medios: { m1: medio(), m2: medio({ ruta: '/x/dos.mp4', nombre: 'dos', clave: 'b2', ancho: 1080, alto: 1920 }), color: medioIncluido({ tipo: 'color', color: '#FF0000' }, '16:9', 'rojo') } };
  p.clips = [
    clip('A', 'm1', 'v1', 0, 5, 4, { enlace: 'e1' }),
    clip('Aa', 'm1', 'a1', 0, 5, 4, { enlace: 'e1', volumen: 0.8 }),
    clip('B', 'm2', 'v1', 4, 1, 6, { enlace: 'e2', transicion: { entra: { tipo: 'encadenado', dur: 0.4 } } }),
    clip('Ba', 'm2', 'a1', 4, 1, 6, { enlace: 'e2', fundidoSale: 1 }),
    clip('C', 'color', 'v2', 2, 0, 1),
    { id: 'S', pista: 't1', start: 3, dur: 3, texto: 'uno dos tres', tiempos: [0, 1, 2] },
    { id: 'T', pista: 't2', start: 0, dur: 2, texto: 'Título' },
  ];
  p.marcadores = [{ id: 'k1', t: 1 }, { id: 'k2', t: 5, nombre: 'gancho' }];
  p.rango = { a: 3.5, b: 7.5 };
  p.sonoridad = false;
  return normalizarProyecto(p);
}
const J = JSON.stringify;
/** El largo con un reel detrás; el largo sigue abierto. */
function conReel(p = largo()) {
  const r = nuevaSecuencia(p, { nombre: 'Reel', formato: '9:16', fps: 25, clips: [clip('R', 'm2', 'v1', 0, 2, 3), clip('Rc', 'color', 'v2', 1, 0, 1)] });
  return { p: r.proyecto, largo: r.proyecto.secuencia, reel: r.id };
}
/** Pone una secuencia en la abierta, como al soltarla en la línea de tiempo. */
const poner = (p, id, start = 0, dur = 1, x = {}) => {
  const q = conMedioDe(p, idMedioDe(id));
  return { ...q, clips: [...q.clips, clip(`n${start}`, idMedioDe(id), 'v2', start, 0, dur, x)] };
};

test('un proyecto de antes no cambia: una sola secuencia, sin lista', () => {
  const p = largo();
  assert.equal('secuencias' in p, false);
  assert.equal('secuencia' in p, false);
  assert.deepEqual(listaSecuencias(p), []);
  assert.equal(activarSecuencia(p, 'x'), p);
  assert.equal(alDia(p), p);
  assert.equal(resolverSecuencias(p), p);
  assert.equal(problemaAnidado(p), null);
});

test('ir a otra secuencia y volver no cambia ni un byte de ninguna', () => {
  const { p, largo: L, reel } = conReel();
  const antes = J(p);
  const enReel = activarSecuencia(p, reel);
  assert.equal(enReel.formato, '9:16');
  assert.equal(enReel.fps, 25);
  assert.deepEqual(enReel.clips.map((c) => c.id), ['R', 'Rc']);
  // Lo que es de cada una no se queda de la otra.
  for (const k of ['marcadores', 'rango', 'sonoridad']) assert.equal(k in enReel, false, k);
  // El color, del tamaño del lienzo de la que está abierta.
  assert.deepEqual([enReel.medios.color.ancho, enReel.medios.color.alto], [1080, 1920]);
  const vuelta = activarSecuencia(enReel, L);
  assert.equal(J(vuelta), antes);
  assert.equal(J(activarSecuencia(vuelta, reel)), J(enReel));
  // Y pasando por el archivo.
  const leido = normalizarProyecto(JSON.parse(J(enReel)));
  assert.equal(J(leido), J(enReel));
  assert.equal(J(activarSecuencia(leido, L)), antes);
});

test('lo común del proyecto se ve en todas; editar una no toca las demás', () => {
  const { p, largo: L, reel } = conReel();
  let q = activarSecuencia(p, reel);
  const guardada = q.secuencias.find((s) => s.id === L);
  q = { ...q, clips: q.clips.slice(1), nombre: 'otro', estilos: { ...q.estilos, titulo: { ...q.estilos.titulo, tamano: 99 } } };
  assert.equal(q.secuencias.find((s) => s.id === L), guardada); // el mismo objeto: no se ha recorrido
  const v = activarSecuencia(q, L);
  assert.equal(v.nombre, 'otro');
  assert.equal(v.estilos.titulo.tamano, 99);
  assert.equal(J(v.clips), J(p.clips));
  assert.equal(contenidoDe(v, reel).clips.length, 1);
});

test('una versión vieja de @Film que edita la abierta no estropea nada', () => {
  const { p, reel } = conReel();
  // (la de antes conserva los campos que no conoce y guarda lo suyo en la raíz)
  const viejo = { ...JSON.parse(J(p)), clips: p.clips.slice(0, 2) };
  const q = normalizarProyecto(viejo);
  assert.equal(q.clips.length, 2);
  assert.equal(activarSecuencia(q, reel).clips.length, 2);
  assert.equal(activarSecuencia(activarSecuencia(q, reel), p.secuencia).clips.length, 2);
});

test('crear, renombrar, ordenar, duplicar y borrar', () => {
  let { p, largo: L, reel } = conReel();
  assert.deepEqual(listaSecuencias(p).map((s) => [s.nombre, s.activa, s.formato, s.duracion]), [['Secuencia 1', true, '16:9', 10], ['Reel', false, '9:16', 3]]);
  p = renombrarSecuencia(p, reel, '  Gancho ');
  assert.equal(p.secuencias[1].nombre, 'Gancho');
  assert.equal(renombrarSecuencia(p, reel, ' '), p);
  p = ordenarSecuencia(p, reel, 0);
  assert.deepEqual(p.secuencias.map((s) => s.id), [reel, L]);
  assert.equal(ordenarSecuencia(p, reel, 1), p); // su propio hueco
  const d = duplicarSecuencia(p, reel);
  assert.equal(J(contenidoDe(d.proyecto, d.id).clips), J(contenidoDe(p, reel).clips));
  assert.equal(nombreLibreDe(d.proyecto, 'Gancho'), 'Gancho 2');
  // Borrar la abierta: se abre la de al lado.
  const b = borrarSecuencia(d.proyecto, L);
  assert.equal(b.secuencias.some((s) => s.id === L), false);
  assert.ok(b.secuencias.some((s) => s.id === b.secuencia));
  assert.deepEqual(Object.keys(b.secuencias.find((s) => s.id === b.secuencia)), ['id', 'nombre']);
  // La última no se borra.
  const sola = conSecuencias(largo());
  assert.equal(borrarSecuencia(sola, sola.secuencia), sola);
  assert.ok(hayMontaje(p) && hayMontaje({ clips: [], secuencias: [{ clips: [1] }] }) && !hayMontaje({ clips: [] }));
});

test('borrar una que está puesta en otra quita sus clips; quitar un medio, los de todas', () => {
  const { p, largo: L, reel } = conReel();
  const q = poner(p, reel, 12);
  assert.deepEqual(usosDe(q, reel), [{ id: L, nombre: 'Secuencia 1', clips: 1 }]);
  const b = borrarSecuencia(q, reel);
  assert.equal(b.clips.length, p.clips.length);
  assert.equal(b.medios[idMedioDe(reel)], undefined);
  const m = quitarMedio(q, 'm2');
  assert.equal(m.clips.some((c) => c.medio === 'm2'), false);
  assert.deepEqual(contenidoDe(m, reel).clips.map((c) => c.id), ['Rc']);
});

test('los medios que usa otra secuencia no se tiran', () => {
  const { p, reel } = conReel();
  // El rojo solo se queda en el reel: sigue en el proyecto.
  const q = sinIncluidosSueltos({ ...p, clips: p.clips.filter((c) => c.medio !== 'color') });
  assert.ok(q.medios.color);
  const u = unirClips(p, new Set(['A', 'B']));
  assert.ok(!u.error, u.error);
  const conCopia = { ...u.proyecto, secuencias: u.proyecto.secuencias.map((s) => (s.id === reel ? { ...s, clips: [...s.clips, clip('u', u.medio, 'v1', 9, 0, 1)] } : s)) };
  const s = separarCompuesto(conCopia, u.ids[0]);
  assert.ok(s.proyecto.medios[u.medio]);
});

test('una dentro de otra: su medio, y lo que cambia dentro cambia fuera', () => {
  const { p, largo: L, reel } = conReel();
  const m = medioDe(p, idMedioDe(reel));
  assert.deepEqual([m.nombre, m.tipo, m.duracion, m.ancho, m.alto, m.fps, m.audio, m.secuencia], ['Reel', 'video', 3, 1080, 1920, 25, true, reel]);
  const q = poner(p, reel, 12, 3);
  let r = activarSecuencia(q, reel);
  r = { ...r, clips: r.clips.map((c) => (c.id === 'R' ? { ...c, dur: 5 } : c)) };
  const v = activarSecuencia(r, L);
  const n = v.medios[idMedioDe(reel)];
  assert.equal(n.duracion, 5);
  assert.notEqual(n.clave, m.clave);
  // Sin tocar nada de lo que se ve, la misma huella (renombrar y abrir otra no la rehacen).
  const w = activarSecuencia(activarSecuencia(renombrarSecuencia(v, reel, 'X'), reel), L);
  assert.equal(w.medios[idMedioDe(reel)].clave, n.clave);
  assert.equal(w.medios[idMedioDe(reel)].nombre, 'X');
  // El estilo de los textos es de todos: cambia también la de dentro.
  const z = alDia({ ...v, estilos: { ...v.estilos, subtitulo: { ...v.estilos.subtitulo, color: '#123456' } } });
  assert.notEqual(z.medios[idMedioDe(reel)].clave, n.clave);
  assert.equal(alDia(v), v);
});

test('prohibidos los círculos y más de cinco niveles', () => {
  const { p, largo: L, reel } = conReel();
  const q = poner(p, reel, 12);
  assert.equal(problemaAnidado(q), null);
  const enReel = activarSecuencia(q, reel);
  assert.match(problemaAnidado(poner(enReel, L, 5)), /ya lleva dentro/);
  assert.match(problemaAnidado(poner(enReel, reel, 5)), /dentro de sí misma/);
  // Una cadena: 5 niveles sí, 6 no.
  let c = conSecuencias(largo());
  const ids = [c.secuencia];
  for (let i = 0; i < 5; i++) {
    const r = nuevaSecuencia(c, {});
    c = poner(activarSecuencia(r.proyecto, r.id), ids[ids.length - 1], 0);
    ids.push(r.id);
    if (i < 4) assert.equal(problemaAnidado(c), null, `nivel ${i + 2}`);
  }
  assert.match(problemaAnidado(c), /demasiadas/);
  assert.equal(honduras(c).get(ids[0]), 1);
  // Un archivo con un círculo se abre sin él, y con lo demás en su sitio.
  const malo = poner(activarSecuencia(q, reel), L, 5);
  const bueno = normalizarProyecto(JSON.parse(J(malo)));
  assert.equal(problemaAnidado(bueno), null);
  assert.ok(bueno.clips.length >= 2);
  // Muchas que se usan entre sí (sin círculo) no cuestan una eternidad.
  let g = conSecuencias(largo());
  let ant = [g.secuencia];
  for (let i = 0; i < 40; i++) {
    const r = nuevaSecuencia(g, {});
    g = { ...r.proyecto, secuencias: r.proyecto.secuencias.map((s) => (s.id === r.id ? { ...s, clips: ant.map((x, j) => clip(`g${j}`, idMedioDe(x), 'v1', j, 0, 1)) } : s)) };
    for (const x of ant) g = conMedioDe(g, idMedioDe(x));
    ant = [...ant, r.id];
  }
  const t0 = Date.now();
  assert.match(problemaAnidado(g), /demasiadas/);
  assert.ok(Date.now() - t0 < 500);
});

test('resolver: el montaje de dentro listo para pintar, sin círculos y sin pasarse del final', () => {
  const { p, largo: L, reel } = conReel();
  let q = poner(p, reel, 12, 8, { in: 1 });
  q = conMedioDe(q, idMedioDe(L)); // apuntado y sin usar: no pinta nada
  const r = resolverSecuencias(q);
  assert.equal(r.secuencias, undefined);
  const m = r.medios[idMedioDe(reel)];
  assert.equal(m.compuesto.secuencia, true);
  assert.deepEqual(m.compuesto.clips.map((c) => c.id), ['R', 'Rc']);
  assert.deepEqual(Object.keys(m.compuesto.medios).sort(), ['color', 'm2']);
  assert.deepEqual([m.compuesto.medios.color.ancho, m.compuesto.medios.color.alto], [1080, 1920]); // al tamaño de la de dentro
  assert.equal(r.clips.find((c) => c.medio === idMedioDe(reel)).dur, 2); // dura 3 y entra en el 1
  assert.equal(agotada(q.clips.at(-1), q.medios[idMedioDe(reel)], 13.9), false);
  assert.equal(agotada(q.clips.at(-1), q.medios[idMedioDe(reel)], 14), true);
  const pv = proyectoCompuesto(m);
  assert.deepEqual([pv.formato, pv.fps, pv.sonoridad, pv.ducking, duracionProyecto(pv)], ['9:16', 25, false, true, 3]);
  assert.equal(pv.estilos.titulo.tamano, p.estilos.titulo.tamano);
  // Una que ya no existe no sale (y no rompe la exportación).
  const huerfana = { ...q, secuencias: q.secuencias.filter((s) => s.id !== reel) };
  assert.equal(resolverSecuencias(huerfana).clips.length, p.clips.length);
  // Y lo que se guarda nunca lleva el montaje copiado.
  assert.equal(J(q).includes('"compuesto"'), false);
});

test('sacar el tramo marcado: cortes, palabras, marcadores y entradas', () => {
  const p = largo();
  const s = contenidoDelTramo(p, 3.5, 7.5);
  const de = (id) => s.clips.find((c) => c.id === id);
  assert.equal(duracionProyecto(s), 4);
  assert.deepEqual([de('A').start, de('A').in, de('A').dur], [0, 8.5, 0.5]);
  assert.deepEqual([de('B').start, de('B').in, de('B').dur], [0.5, 1, 3.5]);
  assert.ok(de('B').transicion?.entra); // ese corte sigue ahí
  assert.equal(de('Ba').fundidoSale, undefined); // ese final ya no
  assert.equal(de('T'), undefined);
  assert.deepEqual([de('S').start, de('S').dur], [0, 2.5]);
  assert.deepEqual(de('S').tiempos, [0, 0.5, 1.5]); // cada palabra, cuando se dice
  assert.deepEqual(s.marcadores, [{ id: 'k2', t: 1.5, nombre: 'gancho' }]);
  assert.equal(s.rango, undefined);
  assert.equal(s.sonoridad, false);
  assert.equal(J(p), J(largo())); // el original, igual
});

test('meter lo elegido en una secuencia: mismo sitio, mismo sonido, y dentro lo de antes', () => {
  const p = largo();
  const r = anidar(p, ['A', 'B', 'S'], { nombre: 'Trozo' });
  assert.ok(!r.error, r.error);
  const dentro = contenidoDe(r.proyecto, r.id);
  assert.deepEqual(dentro.clips.map((c) => c.id), ['A', 'Aa', 'B', 'Ba', 'S']); // con su sonido enlazado
  assert.deepEqual(dentro.clips.map((c) => c.start), [0, 0, 4, 4, 3]);
  const nuevos = r.proyecto.clips.filter((c) => r.ids.includes(c.id));
  assert.deepEqual(nuevos.map((c) => [c.pista, c.start, c.in, c.dur]), [['v1', 0, 0, 10], ['a1', 0, 0, 10]]);
  assert.equal(nuevos[0].enlace, nuevos[1].enlace);
  assert.deepEqual(r.proyecto.clips.filter((c) => !r.ids.includes(c.id)).map((c) => c.id), ['C', 'T']);
  assert.equal(r.proyecto.secuencia, r.proyecto.secuencias[0].id); // sigue abierta la de fuera
  assert.equal(r.aviso, '');
  // Solo textos: taparían el vídeo con negro.
  assert.match(anidar(p, ['T']).error, /opaca/);
  assert.match(anidar(p, []).error, /Elige/);
  // Con algo debajo sin elegir, se avisa.
  assert.match(anidar(p, ['C']).aviso, /opaca/);
  // Si en su pista queda otra cosa en medio, va a otra.
  const h = anidar({ ...p, clips: p.clips.map((c) => (c.id === 'C' ? { ...c, pista: 'v1', start: 12 } : c)) }, ['A', 'C']);
  const v = h.proyecto.clips.find((c) => c.id === h.ids[0]);
  assert.equal(v.pista, 'v3');
  assert.equal(contenidoDeSeleccion(p, ['zz']), null);
});

test('unir clips no se traga una secuencia', () => {
  const { p, reel } = conReel();
  const q = poner(p, reel, 12);
  const r = unirClips({ ...q, clips: q.clips.map((c) => (c.id === 'B' ? { ...c, pista: 'v2' } : c)) }, new Set(['B', 'n12']));
  assert.match(r.error, /Meter en una secuencia/);
});

test('a otro formato: lo que llenaba, llena; lo entero, entero; lo pequeño, igual de ancho', () => {
  const [W, H] = [{ w: 1920, h: 1080 }, { w: 1080, h: 1920 }];
  const m = medio();
  const llena = (c, mm, { w, h }) => {
    const k = Math.max(w / mm.ancho, h / mm.alto) * (c.escala ?? 1);
    return (mm.ancho * k) / 2 - Math.abs(c.x ?? 0) * w >= w / 2 - 1 && (mm.alto * k) / 2 - Math.abs(c.y ?? 0) * h >= h / 2 - 1;
  };
  const quieto = clip('a', 'm', 'v1', 0, 0, 2);
  assert.deepEqual(reencuadrar(quieto, m, W, H), quieto);
  // Con zoom y movido: lo que estaba en el centro sigue en el centro.
  const z = clip('a', 'm', 'v1', 0, 0, 2, { escala: 1.5, x: 0.2 });
  const r = reencuadrar(z, m, W, H);
  assert.equal(r.escala, 1.5);
  const centro = (c, { w, h }) => 0.5 - (c.x * w) / (m.ancho * Math.max(w / m.ancho, h / m.alto) * c.escala);
  assert.ok(Math.abs(centro(r, H) - centro(z, W)) < 1e-9);
  assert.ok(llena(r, m, H));
  // Un vertical subido en el 16:9: en el 9:16 no sobra imagen y no puede dejar un hueco.
  const v = medio({ ancho: 1080, alto: 1920 });
  const s = reencuadrar(clip('a', 'm', 'v1', 0, 0, 2, { y: 0.7 }), v, W, H);
  assert.ok(llena(s, v, H), J(s));
  // Con keyframes, en todos.
  const k = reencuadrar(clip('a', 'm', 'v1', 0, 0, 2, { claves: { escala: [{ t: 0, v: 1 }, { t: 2, v: 1.4 }], y: [{ t: 0, v: 0 }, { t: 2, v: 0.2 }] } }), v, W, H);
  assert.deepEqual(k.claves.escala.map((q) => q.v), [1, 1.4]);
  assert.ok(k.claves.y[1].v <= 0.2 + 1e-9 && k.claves.y[1].v > 0);
  // Entero: sigue entero. Pequeño: del mismo ancho.
  const e = reencuadrar(clip('a', 'm', 'v1', 0, 0, 2, { escala: (1080 / 1920) ** 2 }), v, W, H);
  assert.ok(Math.abs(e.escala - 1) < 1e-9);
  const pip = reencuadrar(clip('a', 'm', 'v2', 0, 0, 2, { escala: 0.4, x: 0.25, y: -0.25 }), m, W, H);
  assert.ok(Math.abs(m.ancho * (1920 / 1080) * pip.escala - 0.4 * 1080) < 1e-6);
  assert.deepEqual([pip.x, pip.y], [0.25, -0.25]);
});

test('lo desenfocado para taparlo sigue tapando lo mismo en otro formato', () => {
  const [W, H] = [{ w: 1920, h: 1080 }, { w: 1080, h: 1920 }];
  const m = medio();
  const c = clip('a', 'm', 'v1', 0, 0, 2, { desenfoque: { zonas: [{ id: 'z', x: 0.45, y: 0.4, w: 0.1, h: 0.2, claves: [{ t: 0, x: 0.45, y: 0.4, w: 0.1, h: 0.2 }] }] } });
  const r = reencuadrar(c, m, W, H).desenfoque.zonas[0];
  // En px del bruto, los dos rectángulos son el mismo.
  const enBruto = (z, { w, h }) => {
    const k = Math.max(w / m.ancho, h / m.alto);
    return [m.ancho / 2 + ((z.x - 0.5) * w) / k, m.alto / 2 + ((z.y - 0.5) * h) / k, (z.w * w) / k, (z.h * h) / k].map((x) => Math.round(x * 1e6) / 1e6);
  };
  assert.deepEqual(enBruto(r, H), enBruto(c.desenfoque.zonas[0], W));
  assert.deepEqual(enBruto(r.claves[0], H), enBruto(c.desenfoque.zonas[0].claves[0], W));
});

test('los textos quedan dentro de la zona segura del formato nuevo', () => {
  const p = largo();
  const z = zonaDeTextos('9:16');
  const cabe = (c, k, s = 1) => {
    const [w, h] = [k.w * s, k.h * s];
    const [cx, cy] = [k.x + k.w / 2 + (c.x ?? 0), k.y + k.h / 2 + (c.y ?? 0)];
    return cx - w / 2 >= z.x0 - 1e-6 && cx + w / 2 <= z.x1 + 1e-6 && cy - h / 2 >= z.y0 - 1e-6 && cy + h / 2 <= z.y1 + 1e-6;
  };
  const S = p.clips.find((c) => c.id === 'S');
  // Ya estaba dentro: ni se toca.
  assert.equal(encajarTexto(p, S, { x: 0.2, y: 0.5, w: 0.6, h: 0.1 }, z), S);
  // Abajo del todo: sube lo justo, sin cambiar de tamaño.
  const bajo = { x: 0.2, y: 0.88, w: 0.6, h: 0.06 };
  const r = encajarTexto(p, S, bajo, z);
  assert.ok(cabe(r, bajo) && r.escala === undefined && r.x === undefined);
  // Demasiado ancho: se encoge (el recuadro de un texto normal ya lleva su escala dentro).
  const ancho = { x: 0.02, y: 0.3, w: 0.96, h: 0.1 };
  const q = encajarTexto(p, S, ancho, z);
  assert.ok(cabe(q, ancho, q.escala), J(q));
  // enFormato mide solo textos y no toca el original.
  const vistos = [];
  const s = enFormato(p, { formato: p.formato, fps: p.fps, pistas: p.pistas, clips: p.clips }, '9:16', 25, (_q, c) => (vistos.push(c.id), bajo));
  assert.deepEqual(vistos, ['S', 'T']);
  assert.deepEqual([s.formato, s.fps, p.formato, p.fps], ['9:16', 25, '16:9', 30]);
  for (const c of s.clips) assert.ok(Math.abs(c.dur * 25 - Math.round(c.dur * 25)) < 1e-6, c.id);
});

test('un archivo de fuera con secuencias raras se sanea', () => {
  const { p, reel } = conReel();
  assert.equal(sanearProyecto(p), p); // uno bueno sale tal cual
  const d = JSON.parse(J(p));
  d.secuencias.push({ id: reel, nombre: 'repetida', clips: [] }, { id: '"><x', nombre: 'a\nb', formato: 'raro', fps: -4, pistas: 7, clips: [{ dur: 'x' }], ducking: 'si', limitador: {} }, 7);
  d.medios['sec-x'] = { ...medio({ ruta: '' }), secuencia: '"/><script>' };
  const s = sanearProyecto(d);
  assert.equal(s.secuencias.length, 3);
  const raro = s.secuencias[2];
  assert.ok(!/[<>"/]/.test(raro.id + s.medios['sec-x'].secuencia));
  assert.deepEqual([raro.nombre, raro.formato, raro.fps, raro.pistas, raro.clips, raro.ducking, raro.limitador], ['a b', '9:16', 30, [], [], undefined, undefined]);
  const n = normalizarProyecto(d);
  assert.ok(contenidoDe(n, raro.id).pistas.length >= 7);
  assert.throws(() => sanearProyecto({ ...d, secuencias: Array.from({ length: LIMITES.secuencias + 1 }, (_, i) => ({ id: `s${i}`, clips: [] })) }), /demasiadas secuencias/);
  assert.equal(normalizarProyecto({ ...d, secuencias: 'x' }).secuencias, undefined);
  // Sin decir cuál es la abierta, lo que se ve no se pierde.
  const sin = normalizarProyecto({ ...JSON.parse(J(p)), secuencia: 'nadie' });
  assert.equal(sin.secuencias.length, 3);
  assert.equal(sin.clips.length, p.clips.length);
  assert.ok(sin.secuencias.some((x) => x.id === sin.secuencia));
});
