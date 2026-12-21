import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  agruparTomas, anadirVersion, anotarEleccion, borrarVersion, cambiarToma, cambiarVersion, duracionDeNota, exposicion, frases, mejoresMomentos,
  metricasTira, montarVersion, nitidez, ordenarTomas, parecido, puntuar, referencia, resumenPreferencias, validarVersion, ventanas,
} from '../shared/brutos.mjs';
import { proyectoVacio } from '../shared/modelo.mjs';

const W = 64;
const H = 48;
/** Tablero de ajedrez (nítido) desplazado `dx` px; `borroso` lo suaviza con una media 5×5. */
function tablero(dx = 0, dy = 0, borroso = false, luz = 1) {
  const f = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = (Math.floor((x + dx) / 6) + Math.floor((y + dy) / 6)) % 2 ? Math.round(200 * luz) : Math.round(40 * luz);
  if (!borroso) return f;
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      let n = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (x + i >= 0 && x + i < W && y + j >= 0 && y + j < H) (s += f[(y + j) * W + x + i]), n++;
      g[y * W + x] = s / n;
    }
  return g;
}

test('nitidez: el plano enfocado da más que el borroso', () => {
  assert.ok(nitidez(tablero(), W, H) > 3 * nitidez(tablero(0, 0, true), W, H));
});

test('exposición: quemado y oscuro', () => {
  const blanco = new Uint8Array(100).fill(255);
  assert.equal(exposicion(blanco).altos, 1);
  assert.ok(Math.abs(exposicion(new Uint8Array(100).fill(0)).bajos - 1) < 1e-9);
});

test('movimiento y temblor: panorámica suave no tiembla, cámara a saltos sí', () => {
  const quieto = metricasTira(Array.from({ length: 8 }, () => tablero()), W, H);
  const pano = metricasTira(Array.from({ length: 8 }, (_, i) => tablero(i * 2)), W, H);
  const salta = metricasTira(Array.from({ length: 8 }, (_, i) => tablero(i % 2 ? 3 : -3, i % 2 ? -2 : 2)), W, H);
  const m = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length;
  assert.equal(m(quieto, 'movimiento'), 0);
  assert.ok(m(pano, 'movimiento') > 5);
  assert.ok(m(pano, 'temblor') < 0.5, `panorámica ${m(pano, 'temblor')}`);
  assert.ok(m(salta, 'temblor') > 3, `saltos ${m(salta, 'temblor')}`);
});

test('puntuar: los pesos deciden y los mejores momentos salen del tramo bueno', () => {
  const bueno = metricasTira(Array.from({ length: 6 }, () => tablero()), W, H);
  const malo = metricasTira(Array.from({ length: 6 }, (_, i) => tablero(i % 2 ? 3 : -3, 0, true, 0.2)), W, H);
  const vs = ventanas([...malo, ...bueno, ...malo], 2, 1);
  assert.equal(vs.length, 9);
  const r = referencia([{ ventanas: vs }]);
  const pesos = { nitidez: 1, estabilidad: 1, exposicion: 1, movimiento: 0 };
  assert.ok(puntuar(vs[4], pesos, r) > puntuar(vs[0], pesos, r) + 0.3);
  const [m] = mejoresMomentos({ ventanas: vs }, pesos, r, { n: 1, min: 2, max: 4 });
  assert.ok(m.desde >= 3 && m.hasta <= 6, JSON.stringify(m));
  // Con todo el peso en movimiento, gana lo que se mueve.
  assert.ok(puntuar(vs[0], { nitidez: 0, estabilidad: 0, exposicion: 0, movimiento: 1 }, r) > puntuar(vs[4], { nitidez: 0, estabilidad: 0, exposicion: 0, movimiento: 1 }, r));
});

const ws = (txt, t0) => txt.split(' ').map((t, i) => ({ s: t0 + i * 0.4, e: t0 + i * 0.4 + 0.3, t }));

test('tomas repetidas: agrupa lo que se dice casi igual y ordena por nota', () => {
  assert.ok(parecido('hoy os enseño cómo hacemos la masa', 'hoy os enseño como hacemos la masa madre') > 0.8);
  assert.equal(parecido('hola', 'hola'), 0); // demasiado corto para decidir
  const lista = [
    ...frases('a', [...ws('hoy os enseño cómo hacemos la masa', 0), ...ws('y luego al horno', 5)]),
    ...frases('b', ws('hoy os enseño como hacemos la masa de pizza', 1)),
    ...frases('c', ws('esto no tiene nada que ver', 0)),
  ];
  const g = agruparTomas(lista);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].map((t) => t.medio).sort(), ['a', 'b']);
  const orden = ordenarTomas(g[0], (t) => (t.medio === 'b' ? 0.9 : 0.4));
  assert.equal(orden[0].medio, 'b');
});

const medios = {
  a: { tipo: 'video', duracion: 20, audio: true },
  b: { tipo: 'video', duracion: 10, audio: false },
  m: { tipo: 'audio', duracion: 60, audio: true },
};

test('validarVersion: fuera ids raros y solapes, gancho primero y duración pedida', () => {
  const v = validarVersion(
    {
      cortes: [
        { medio: 'a', desde: 0, hasta: 6 },
        { medio: 'zz', desde: 0, hasta: 3 },
        { medio: 'a', desde: 2, hasta: 5 }, // solapa
        { medio: 'a', desde: 10, hasta: 30 }, // pasa del final: se recorta a 20
        { medio: 'm', desde: 0, hasta: 3 }, // audio
        { medio: 'a', desde: 8, hasta: 8.1 }, // demasiado corto
      ],
      gancho: 1,
      brolls: [{ medio: 'b', desde: 1, dur: 2, en: 2 }, { medio: 'b', desde: 4, dur: 2, en: 3 }, { medio: 'b', desde: 0, dur: 2, en: 999 }],
      titulos: [{ texto: '  Hola  ', en: 0 }, { texto: '' }],
    },
    medios,
  );
  assert.deepEqual(v.cortes.map((c) => [c.desde, c.hasta]), [[10, 20], [0, 6]]);
  assert.equal(v.brolls.length, 1);
  assert.equal(v.titulos[0].texto, 'Hola');
  assert.ok(v.avisos.length >= 3);
  const corta = validarVersion({ cortes: [{ medio: 'a', desde: 0, hasta: 10 }, { medio: 'a', desde: 10, hasta: 20 }] }, medios, { duracion: 12 });
  assert.ok(Math.abs(corta.duracion - 12) < 0.05, `${corta.duracion}`);
});

test('montarVersion: V1 con su voz enlazada, b-roll mudo en V2, títulos en T2; la música se queda', () => {
  let p = { ...proyectoVacio(), medios };
  p.clips = [{ id: 'mus', medio: 'm', pista: 'a2', start: 0, in: 0, dur: 30 }, { id: 'viejo', medio: 'a', pista: 'v1', start: 0, in: 0, dur: 5 }];
  const v = validarVersion({ cortes: [{ medio: 'a', desde: 2, hasta: 4 }, { medio: 'a', desde: 8, hasta: 11 }], brolls: [{ medio: 'b', desde: 0, dur: 1.5, en: 1 }], titulos: [{ texto: 'Gancho', en: 0 }] }, medios);
  const q = montarVersion(p, v);
  const de = (pista) => q.clips.filter((c) => c.pista === pista);
  assert.equal(de('v1').length, 2);
  assert.equal(de('a1').length, 2);
  assert.equal(de('v1')[1].start, 2);
  assert.equal(de('v1')[0].enlace, de('a1')[0].enlace);
  assert.equal(de('v2')[0].volumen, 0);
  assert.equal(de('t2')[0].texto, 'Gancho');
  assert.ok(q.clips.some((c) => c.id === 'mus'));
  assert.ok(!q.clips.some((c) => c.id === 'viejo'));
});

test('versiones: cambiar de una a otra no pierde lo tocado a mano', () => {
  const base = { ...proyectoVacio(), medios, clips: [{ id: 'mano', medio: 'a', pista: 'v1', start: 0, in: 0, dur: 3 }] };
  const v = validarVersion({ cortes: [{ medio: 'a', desde: 2, hasta: 4 }] }, medios);
  let p = anadirVersion(base, montarVersion(base, v), { resumen: 'gancho fuerte' });
  assert.equal(p.versiones.length, 2); // «Antes» + v1
  assert.equal(p.versiones[0].nombre, 'Antes');
  const v1 = p.versionActiva;
  // Retoque a mano en v1.
  p = { ...p, clips: p.clips.map((c) => (c.pista === 'v1' ? { ...c, dur: 1.5 } : c)) };
  p = anadirVersion(p, montarVersion(p, validarVersion({ cortes: [{ medio: 'a', desde: 10, hasta: 15 }] }, medios)), { resumen: 'más ritmo' });
  assert.equal(p.versiones.map((x) => x.nombre).join(','), 'Antes,v1,v2');
  p = cambiarVersion(p, v1);
  assert.equal(p.versionActiva, v1);
  assert.equal(p.clips.find((c) => c.pista === 'v1').dur, 1.5); // el retoque sigue ahí
  p = cambiarVersion(p, p.versiones[0].id);
  assert.deepEqual(p.clips.map((c) => c.id), ['mano']);
  assert.equal(borrarVersion(p, p.versionActiva), p); // la activa no se borra
  assert.equal(borrarVersion(p, v1).versiones.length, 2);
});

test('cambiarToma: cambia el tramo con su voz y corre lo de detrás', () => {
  const p = {
    ...proyectoVacio(),
    medios,
    clips: [
      { id: 'c1', medio: 'a', pista: 'v1', start: 0, in: 0, dur: 2, enlace: 'e1' },
      { id: 'c1a', medio: 'a', pista: 'a1', start: 0, in: 0, dur: 2, enlace: 'e1' },
      { id: 'c2', medio: 'a', pista: 'v1', start: 2, in: 5, dur: 2 },
      { id: 't', medio: '', pista: 't2', start: 2.5, in: 0, dur: 1, texto: 'x' },
    ],
  };
  const q = cambiarToma(p, 'c1', { medio: 'a', desde: 10, hasta: 12.8 }, 0.1);
  const c = (id) => q.clips.find((x) => x.id === id);
  assert.equal(c('c1').in, 9.9);
  assert.ok(Math.abs(c('c1').dur - 3) < 1e-9);
  assert.equal(c('c1a').in, 9.9);
  assert.ok(Math.abs(c('c2').start - 3) < 1e-9);
  assert.ok(Math.abs(c('t').start - 3.5) < 1e-9);
});

test('preferencias y duración de la nota', () => {
  let pr = anotarEleccion({ eventos: [] }, { tipo: 'version', elegida: 'gancho con la cifra', descartadas: ['empieza lento'] });
  pr = anotarEleccion(pr, { tipo: 'toma', elegida: 'la segunda vez', por: 'más clara' });
  const r = resumenPreferencias(pr);
  assert.match(r, /gancho con la cifra/);
  assert.match(r, /empieza lento/);
  assert.equal(resumenPreferencias({ eventos: [] }), '');
  for (let i = 0; i < 80; i++) pr = anotarEleccion(pr, { tipo: 'pesos', pesos: { nitidez: 1 } });
  assert.equal(pr.eventos.length, 60);
  assert.equal(duracionDeNota('reel de 45 s para restaurantes'), 45);
  assert.equal(duracionDeNota('un vídeo de 10 min'), 600);
  assert.equal(duracionDeNota('que dure 1:30'), 90);
  assert.equal(duracionDeNota('sin prisa'), null);
});

test('ffmpeg de verdad: nítido > borroso y movimiento > quieto', { timeout: 60000 }, async () => {
  const { FFMPEG } = await import('../electron/binarios.mjs');
  const { metricasArchivo } = await import('../electron/analisis.mjs');
  const dir = process.env.AIFY_TMP_PRUEBAS || fs.mkdtempSync(path.join(os.tmpdir(), 'film-brutos-'));
  fs.mkdirSync(dir, { recursive: true });
  const hacer = (nombre, fuente) => {
    const ruta = path.join(dir, `${nombre}.mp4`);
    execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', fuente, '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '12', ruta]);
    return ruta;
  };
  try {
    const nitido = hacer('nitido', 'testsrc2=s=640x480:r=25');
    const borroso = hacer('borroso', 'testsrc2=s=640x480:r=25,gblur=sigma=8');
    const quieto = hacer('quieto', 'testsrc2=s=640x480:r=25,trim=end_frame=1,loop=loop=200:size=1:start=0,setpts=N/25/TB');
    const media = (r, k) => r.ventanas.reduce((s, v) => s + v[k], 0) / r.ventanas.length;
    const [a, b, q] = await Promise.all([metricasArchivo(nitido), metricasArchivo(borroso), metricasArchivo(quieto)]);
    assert.ok(a.ventanas.length >= 3, `${a.ventanas.length} ventanas`);
    assert.ok(media(a, 'nitidez') > 2 * media(b, 'nitidez'), `nitidez ${media(a, 'nitidez')} vs ${media(b, 'nitidez')}`);
    assert.ok(media(a, 'movimiento') > media(q, 'movimiento') + 0.5, `movimiento ${media(a, 'movimiento')} vs ${media(q, 'movimiento')}`);
  } finally {
    if (!process.env.AIFY_TMP_PRUEBAS) fs.rmSync(dir, { recursive: true, force: true });
  }
});
