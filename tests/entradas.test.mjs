// Entrada, salida, «se queda atrás» y «Seguir el zoom de la escena» de cualquier clip (shared/entradas.mjs,
// shared/movimiento.mjs, electron/movimiento.mjs).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FFMPEG, argsGrafo } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { cortesQuietos, estadosMedio, filtrosMovimiento, margenDesenfoque } from '../electron/movimiento.mjs';
import { capaTexto, escenaDe, matrizEscena, textoConCapa } from '../shared/animar-texto.mjs';
import { unirClips } from '../shared/compuestos.mjs';
import { cfgEntrada, estadoMovimiento, pasoEntrada, ponerAtras, ponerEntrada, QUIETO, TIPOS_ENTRADA, tieneMovimiento } from '../shared/entradas.mjs';
import { congelarEn, normalizarProyecto, partir, proyectoVacio, quitarRangos, sobrescribir } from '../shared/modelo.mjs';
import { movimientoMedio } from '../shared/movimiento.mjs';
import { moverFuente } from '../shared/reemplazar.mjs';
import { estadoTarjeta } from '../shared/tarjeta.mjs';
import { aplicar, cssMedio, matrizElementoMedio } from '../shared/transformar.mjs';
import { piezasPista } from '../shared/transiciones.mjs';

const [W, H] = [1920, 1080];
const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
const LOGO = { tipo: 'imagen', ruta: '/logo.png', nombre: 'logo.png', ancho: 696, alto: 338, codec: 'png', duracion: 5, fps: 25 };
const VIDEO = { tipo: 'video', ruta: '/v.mp4', nombre: 'v.mp4', ancho: 1920, alto: 1080, codec: 'h264', duracion: 60, fps: 25 };
const logo = (o = {}) => ({ id: 'l', medio: 'l', pista: 'v2', start: 1, in: 0, dur: 2, escala: 0.2, x: 0.3, y: -0.1, ...o });
const video = (o = {}) => ({ id: 'v', medio: 'v', pista: 'v1', start: 0, in: 10, dur: 6, ...o });
function proyecto(clips) {
  const p = proyectoVacio('x');
  return { ...p, formato: '16:9', fps: 25, medios: { l: LOGO, v: VIDEO }, clips };
}
const DESENF = { entra: { tipo: 'desenfocado' } };
const ZOOM = { claves: { escala: [{ t: 10, v: 1.5, curva: 'lineal' }, { t: 14, v: 1, curva: 'lineal' }], x: [{ t: 10, v: 0.1 }, { t: 14, v: 0 }] } };

test('«Desenfocado» es la entrada de los subtítulos: 1,8 → 1, borroso y transparente, en 0,16 s', () => {
  const c = logo({ movimiento: DESENF });
  assert.deepEqual(cfgEntrada(c, 'entra'), { tipo: 'desenfocado', dur: 0.16, fuerza: 1, curva: 'subtitulos' });
  for (const [local, a] of [[0, 0], [0.04, 0.25], [0.08, 0.5], [0.12, 0.75]]) {
    // Bloques.tsx: s = 1 − (1 − a)²; opacidad s, escala 1,8 − 0,8 s y desenfoque (1 − s)·10·ancho/1080, dentro de la escala.
    const s = 1 - (1 - a) * (1 - a);
    const e = estadoMovimiento(c, local, W, H);
    cerca(e.op, s, 1e-4);
    cerca(e.s, 1.8 - 0.8 * s, 1e-4);
    cerca(e.blur, (1 - s) * 10 * (W / 1080) * (1.8 - 0.8 * s), 1e-2);
  }
  assert.equal(estadoMovimiento(c, 0.16, W, H), QUIETO);
  assert.equal(estadoMovimiento(c, 1, W, H), QUIETO);
});

test('todas las entradas acaban en su sitio, la salida es la entrada al revés y la intensidad 0 solo funde', () => {
  for (const tipo of TIPOS_ENTRADA) {
    const e = cfgEntrada({ movimiento: { entra: { tipo } } }, 'entra');
    assert.equal(pasoEntrada(e, 1), QUIETO);
    assert.ok(pasoEntrada(e, 0).op < 1e-9, tipo);
    const c = logo({ movimiento: { sale: { tipo, dur: 0.5 } } });
    assert.equal(estadoMovimiento(c, 1.4, W, H), QUIETO);
    assert.ok(estadoMovimiento(c, 1.99, W, H).op < 0.2, tipo);
    const z = pasoEntrada({ ...e, fuerza: 0 }, 0.3);
    cerca(z.s, 1);
    cerca(z.dx, 0);
    cerca(z.dy, 0);
    cerca(z.blur, 0);
  }
  assert.ok(pasoEntrada(cfgEntrada({ movimiento: { entra: { tipo: 'sube' } } }, 'entra'), 0.5).dy > 0);
  assert.ok(pasoEntrada(cfgEntrada({ movimiento: { sale: { tipo: 'sube' } } }, 'sale'), 0.5, true).dy < 0);
});

test('datos raros caen en los de fábrica y sin nada no hace nada', () => {
  assert.equal(cfgEntrada({ movimiento: { entra: { tipo: 'nada' } } }, 'entra'), null);
  assert.deepEqual(cfgEntrada({ movimiento: { entra: { tipo: 'pop', dur: NaN, fuerza: 99, curva: 'x' } } }, 'entra'), { tipo: 'pop', dur: 0.35, fuerza: 2, curva: 'subtitulos' });
  assert.equal(tieneMovimiento(logo()), false);
  assert.equal(tieneMovimiento(logo({ movimiento: DESENF, ventana: {} })), false);
  assert.equal(estadoMovimiento(logo(), 0, W, H), QUIETO);
});

test('se queda atrás: desde su momento, encoge y se desenfoca sin saltos, y cortar no lo descoloca', () => {
  const c = logo({ dur: 4, movimiento: { atras: { t: 1 } } });
  assert.equal(estadoMovimiento(c, 0.9, W, H), QUIETO);
  let antes = { s: 1, blur: 0 };
  for (let f = 26; f < 100; f++) {
    const e = estadoMovimiento(c, f / 25, W, H);
    assert.ok(e.s <= antes.s && antes.s - e.s < 0.01, `escala en ${f}`);
    assert.ok(Math.abs(e.blur - antes.blur) < 0.4, `desenfoque en ${f}`);
    antes = e;
  }
  assert.ok(antes.s < 0.85 && antes.blur > 10);
  const [a, b] = partir(c, c.start + 2);
  for (const [x, local] of [[a, 1.5], [b, 0.6]]) {
    const t = x.start + local - c.start;
    cerca(estadoMovimiento(x, local, W, H).s, estadoMovimiento(c, t, W, H).s, 1e-9);
  }
  // Deslizar el contenido (slip) tampoco lo cambia en el montaje.
  const d = moverFuente(c, 0.7);
  cerca(estadoMovimiento(d, 2, W, H).blur, estadoMovimiento(c, 2, W, H).blur, 1e-9);
});

test('cortar: la entrada se queda en el primer trozo y la salida en el último; al unirlos vuelve a estar igual', () => {
  const m = { entra: { tipo: 'pop' }, sale: { tipo: 'fundido' }, atras: { t: 0.5 } };
  const c = video({ movimiento: m });
  const [a, b] = partir(c, 3);
  assert.deepEqual(a.movimiento, { entra: m.entra, atras: m.atras });
  assert.deepEqual(b.movimiento, { sale: m.sale, atras: m.atras });
  const p = proyecto([a, b]);
  const u = unirClips(p, new Set([a.id, b.id]));
  assert.deepEqual(u.proyecto.clips[0].movimiento, m);
  const s = sobrescribir([c], 'v1', 2, 3);
  assert.deepEqual(s.map((x) => Object.keys(x.movimiento).sort().join()), ['atras,entra', 'atras,sale']);
  const q = quitarRangos([c], [[2, 3]], new Set(['v1']));
  assert.deepEqual(q.map((x) => Object.keys(x.movimiento).sort().join()), ['atras,entra', 'atras,sale']);
  assert.equal('movimiento' in partir(video(), 3)[0], false);
});

test('un fundido encadenado hace de salida de uno y de entrada del otro', () => {
  const m = { entra: { tipo: 'pop' }, sale: { tipo: 'pop' } };
  const a = video({ id: 'a', dur: 3, movimiento: m });
  const b = video({ id: 'b', start: 3, dur: 3, movimiento: m, transicion: { entra: { tipo: 'encadenado', dur: 0.4 }, sale: { tipo: 'negro', dur: 0.4 } } });
  const ps = piezasPista([a, b], { v: VIDEO }, 25);
  const f = ps.find((x) => x.fundido).fundido;
  assert.deepEqual(ps.find((x) => x.id === 'a').movimiento, { entra: m.entra });
  assert.deepEqual(ps.find((x) => x.id === 'b').movimiento, { sale: m.sale });
  assert.equal(f.a.movimiento, undefined);
  assert.equal(f.b.movimiento, undefined);
  assert.equal(ps.find((x) => x.id === 'b')._saleNegro, 10);
});

test('la imagen crece alrededor de su centro y sigue el zoom del vídeo de debajo', () => {
  const p = proyecto([video(ZOOM), logo({ movimiento: DESENF, seguirEscena: true })]);
  const c = p.clips[1];
  assert.equal(escenaDe(p, 1, W, H, c).id, 'v');
  const centro = [W / 2 + 0.3 * W, H / 2 - 0.1 * H];
  for (const local of [0.04, 0.5, 1.5]) {
    const E = matrizEscena(p, c, 1 + local, W, H);
    const r = movimientoMedio(p, c, LOGO, local, W, H);
    const q = aplicar(r.M, ...centro);
    const e = aplicar(E, ...centro);
    cerca(q[0], e[0], 1e-6);
    cerca(q[1], e[1], 1e-6);
  }
  // Al acabar el zoom queda donde está puesta.
  const fin = movimientoMedio(p, { ...c, start: 4 }, LOGO, 1, W, H);
  cerca(aplicar(fin.M, ...centro)[0], centro[0], 1e-6);
  // Un vídeo encima de la imagen no es su escena, ni ella misma.
  const q = { ...p, clips: [logo({ seguirEscena: true, escala: 3 })] };
  assert.equal(matrizEscena(q, q.clips[0], 1.5, W, H), null);
});

test('visor: la matriz del medio lleva delante la del movimiento', () => {
  const p = proyecto([logo({ movimiento: DESENF })]);
  const c = p.clips[0];
  const { M } = movimientoMedio(p, c, LOGO, 0.04, W, H);
  const k = 0.5;
  const [a, b] = [cssMedio(LOGO, c, W, H, k), cssMedio(LOGO, c, W, H, k, c, M)];
  assert.notEqual(a.transform, b.transform);
  const v = b.transform.slice(9, -1).split(',').map(Number);
  const E = matrizElementoMedio(LOGO, c, W, H, k);
  const q = aplicar(E.M, 10, 20);
  const w = aplicar(M, q[0] / k, q[1] / k);
  cerca((v[0] * 10 + v[4] * 20 + v[12]) / k, w[0], 1e-3);
  cerca((v[1] * 10 + v[5] * 20 + v[13]) / k, w[1], 1e-3);
});

test('textos y gráficos: la capa lleva la entrada y se fotografía; sin ella, exactamente lo de antes', () => {
  const p = proyecto([]);
  const t = { id: 't', pista: 't1', start: 0, in: 0, dur: 2, texto: 'hola', x: 0.1, cajaTexto: { x: 0.4, y: 0.4, w: 0.2, h: 0.1 } };
  const op = { W, H, k: 0.5 };
  assert.equal(textoConCapa(p, t), false);
  const c = { ...t, movimiento: DESENF };
  assert.equal(textoConCapa(p, c), true);
  const e = capaTexto(p, c, 0.08, op);
  cerca(e.opacidad, 0.75, 1e-3);
  assert.ok(e.blur > 1);
  // El centro del texto no se mueve.
  const m = e.transform.slice(7, -1).split(',').map(Number);
  const [cx, cy] = [0.5 * W * 0.5, 0.45 * H * 0.5];
  cerca(m[0] * cx + m[2] * cy + m[4], cx + 0.1 * W * 0.5, 0.05);
  cerca(m[1] * cx + m[3] * cy + m[5], cy, 0.05);
  assert.equal('blur' in capaTexto(p, c, 1, op), false);
  assert.deepEqual(capaTexto(p, t, 0.08, op), { v: t, transform: `translate(${0.1 * W * 0.5}px, 0px)`, clip: '', opacidad: 1, M: [1, 0, 0.1 * W, 0, 1, 0, 0, 0, 1] });
});

test('edición: poner, cambiar y quitar', () => {
  let c = ponerEntrada(logo(), 'entra', { tipo: 'desenfocado' });
  assert.deepEqual(c.movimiento, { entra: { tipo: 'desenfocado', dur: 0.16, fuerza: 1, curva: 'subtitulos' } });
  c = ponerEntrada(c, 'entra', { dur: 1 });
  assert.equal(c.movimiento.entra.dur, 1);
  // Otra entrada empieza con lo suyo de fábrica.
  assert.equal(ponerEntrada(c, 'entra', { tipo: 'pop' }).movimiento.entra.dur, 0.35);
  c = ponerAtras(c, { t: 0.3 });
  assert.deepEqual(c.movimiento.atras, { t: 0.3, desenfoque: 9, encoge: 0.14 });
  c = ponerAtras(ponerEntrada(c, 'entra', null), null);
  assert.equal('movimiento' in c, false);
});

test('se guarda, se abre igual y congelar no repite la entrada', () => {
  const p = proyecto([video({ movimiento: DESENF })]);
  const q = normalizarProyecto(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(q.clips[0].movimiento, DESENF);
  const r = congelarEn ? congelarEn(q, 'v', 2, 1) : null;
  if (r) assert.equal(r.proyecto.clips.find((c) => c.id === r.id).movimiento, undefined);
});

test('tarjeta flotante: entrada y salida «Desenfocado»', () => {
  const d = { entra: 'desenfocado', sale: 'desenfocado', durEntra: 0.4, durSale: 0.4 };
  const e = estadoTarjeta(0.05, 3, d);
  assert.ok(e.blur > 3 && e.escala > 1.3 && e.a < 0.5 && e.dx === 0);
  assert.deepEqual([estadoTarjeta(1, 3, d).blur, estadoTarjeta(1, 3, d).escala], [0, 1]);
  assert.ok(estadoTarjeta(2.95, 3, d).blur > 3);
  assert.equal(estadoTarjeta(0.05, 3, { entra: 'fundido' }).blur, 0);
});

test('exportación: sin entrada el grafo no cambia; un vídeo largo solo pasa por ella al entrar', () => {
  const op = { rutaMedio: (m) => m.ruta, dirTmp: os.tmpdir() };
  const g = construirGrafo(proyecto([video(), logo()]), op).grafo;
  assert.doesNotMatch(g, /perspective|premultiply|sendcmd/);
  const c = video({ movimiento: DESENF });
  assert.deepEqual(cortesQuietos(proyecto([c]), c, VIDEO, { W, H, fps: 25, f0: 0, fIni: 0, fFin: 150 }), [[0, 4], [4, 150]]);
  assert.deepEqual(cortesQuietos(proyecto([video()]), video(), VIDEO, { W, H, fps: 25, f0: 0, fIni: 0, fFin: 150 }), [[0, 150]]);
  const e = construirGrafo(proyecto([c]), op).grafo;
  assert.equal((e.match(/perspective/g) || []).length, 1);
  assert.match(e, /concat=n=2:v=1/);
  // Lleno el lienzo, los bordes no se aclaran; un PNG a pantalla completa puede tener huecos.
  const est = estadosMedio(proyecto([c]), c, VIDEO, { W, H, fps: 25, desdeF: 0, N: 4 });
  assert.ok(est[1].cubre);
  assert.match(filtrosMovimiento(est, { W, H, fps: 25, margen: margenDesenfoque(est) }).join(','), /lutrgb=a=maxval/);
  const l = logo({ escala: 1.5, x: 0, y: 0, movimiento: DESENF });
  assert.ok(!estadosMedio(proyecto([l]), l, LOGO, { W, H, fps: 25, desdeF: 0, N: 4 })[1].cubre);
});

test('ffmpeg de verdad: el PNG entra borroso con su transparencia, sin negro, y quieto queda como siempre', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-entradas-'));
  try {
    const png = path.join(dir, 'logo.png');
    // Cuadro naranja con aire transparente (negro por debajo) alrededor.
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xFF7A1A:s=200x200:d=1,format=rgba,pad=400:400:100:100:color=black@0', '-frames:v', '1', png]);
    const blanco = path.join(dir, 'blanco.png');
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=640x360:d=1', '-frames:v', '1', blanco]);
    const medios = { l: { ...LOGO, ruta: png, ancho: 400, alto: 400 }, v: { ...LOGO, ruta: blanco, ancho: 640, alto: 360 } };
    const fotos = (o) => {
      const p = { ...proyecto([video({ in: 0, dur: 0.4 }), logo({ start: 0, dur: 0.4, escala: 0.4, x: 0, y: 0, ...o })]), medios };
      const g = construirGrafo(p, { dirTmp: dir, soloVideo: true, ventana: { a: 0, b: 0.4, fa: 0, fb: 10 } });
      const script = path.join(dir, 'g.txt');
      fs.writeFileSync(script, g.grafo);
      const r = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), ...argsGrafo(script), '-map', '[vout]', '-frames:v', '10', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
      assert.equal(r.status, 0, String(r.stderr));
      assert.equal(r.stdout.length, 10 * W * H * 3);
      return (f, x, y) => [...r.stdout.subarray((f * W * H + y * W + x) * 3, (f * W * H + y * W + x) * 3 + 3)];
    };
    const quieto = fotos({});
    const entra = fotos({ movimiento: { entra: { tipo: 'desenfocado', dur: 0.2 } } });
    const [cx, cy] = [W / 2, H / 2];
    // Ya dentro: mismo color y mismo sitio que sin entrada.
    for (const [x, y] of [[cx, cy], [cx + 150, cy + 150], [cx + 250, cy]]) quieto(9, x, y).forEach((v, i) => assert.ok(Math.abs(v - entra(9, x, y)[i]) <= 4, `${quieto(9, x, y)} ≈ ${entra(9, x, y)}`));
    // Entrando: más grande, transparente y con el borde difuminado, siempre entre el blanco y el naranja.
    assert.ok(entra(0, cx, cy).every((v) => v > 245), 'el primer fotograma aún no se ve');
    const serie = Array.from({ length: 100 }, (_, i) => entra(1, cx + 150 + i * 2, cy));
    assert.ok(serie.every(([r, g, b]) => r >= 235 && g >= 115 && b >= 20), 'sin borde negro');
    const azul = serie.map((c) => c[2]);
    assert.ok(azul.filter((b) => b > 120 && b < 245).length > 12, 'borde difuminado');
    for (let i = 1; i < azul.length; i++) assert.ok(azul[i] >= azul[i - 1] - 3, 'sin cortes en el borde');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
