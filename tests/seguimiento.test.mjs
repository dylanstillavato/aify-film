// Seguir un punto (shared/seguimiento.mjs y electron/seguimiento.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FFMPEG } from '../electron/binarios.mjs';
import { construirGrafo } from '../electron/exportar.mjs';
import { seguirPunto } from '../electron/seguimiento.mjs';
import { anadirMascara, mascarasEn } from '../shared/mascaras.mjs';
import { encuadreEn, fuenteEn, valorEn } from '../shared/modelo.mjs';
import { pegarRecorrido, piramide, Rastreador, recorridoEnLienzo, simplificar } from '../shared/seguimiento.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aify-seguir-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const cerca = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b} (±${e})`);

// Un cuadro con dibujo sobre un fondo con textura, que va por donde se le dice.
const [W, H] = [240, 320];
let semilla = 7;
const azar = () => (semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const textura = (f) => {
  const g = Array.from({ length: 1024 }, azar);
  return (x, y) => {
    const [a, b] = [(((x / f) % 32) + 32) % 32, (((y / f) % 32) + 32) % 32];
    const [i, j] = [a | 0, b | 0];
    const G = (p, q) => g[(q % 32) * 32 + (p % 32)];
    return (G(i, j) * (1 - a + i) + G(i + 1, j) * (a - i)) * (1 - b + j) + (G(i, j + 1) * (1 - a + i) + G(i + 1, j + 1) * (a - i)) * (b - j);
  };
};
const [FONDO, DIBUJO] = [textura(11), textura(5)];
function escena({ x, y, s = 1, g = 0 }, tapa = null) {
  const d = new Uint8Array(W * H);
  const [c, z] = [Math.cos(-g) / s, Math.sin(-g) / s];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let v = 0;
      for (const o of [-0.25, 0.25]) {
        const [X, Y] = [i + o - x, j + o - y];
        const [u, w] = [c * X - z * Y, z * X + c * Y];
        v += Math.abs(u) < 34 && Math.abs(w) < 34 ? 60 + 150 * DIBUJO(u + 90, w + 90) : 30 + 90 * FONDO(i + o, j + o);
      }
      d[j * W + i] = tapa?.(i, j) ? 128 : v / 2;
    }
  return d;
}
const camino = (k) => ({ x: 80 + 1.3 * k + 10 * Math.sin(k / 6), y: 100 + 1.9 * k, s: 1 + 0.2 * Math.sin(k / 12), g: 0.25 * Math.sin(k / 9) });

test('sigue posición, escala y giro a fracciones de píxel', () => {
  const p0 = camino(0);
  const r = new Rastreador(piramide(escena(p0), W, H), { x: p0.x, y: p0.y, radio: 22 });
  assert.equal(r.pega, '');
  for (let k = 1; k < 40; k++) {
    const p = camino(k);
    const q = r.siguiente(piramide(escena(p), W, H));
    assert.ok(!q.perdido, `perdido en ${k}`);
    cerca(Math.hypot(q.x - p.x, q.y - p.y), 0, 0.35);
    cerca(q.s, p.s, 0.012);
    cerca(q.g, p.g, 0.012);
  }
});

test('si algo lo tapa o se sale, se para y lo dice; en lo liso no empieza', () => {
  const quieto = { x: 120, y: 160 };
  let r = new Rastreador(piramide(escena(quieto), W, H), { x: 120, y: 160, radio: 22 });
  let en = null;
  for (let k = 1; k < 30 && !en; k++) if (r.siguiente(piramide(escena(quieto, (i) => i < k * 12), W, H)).perdido) en = k;
  assert.ok(en >= 8 && en <= 11, `el borde llega al centro en 10; perdido en ${en}`);
  assert.ok(r.siguiente(piramide(escena(quieto), W, H)).perdido, 'perdido una vez, no vuelve solo');
  r = new Rastreador(piramide(escena({ x: 180, y: 160 }), W, H), { x: 180, y: 160, radio: 20 });
  let fin = null;
  for (let k = 1; k < 30 && !fin; k++) fin = r.siguiente(piramide(escena({ x: 180 + 4 * k, y: 160 }), W, H)).perdido && k;
  assert.ok(fin >= 10 && fin <= 16, `sale del plano en 15; perdido en ${fin}`);
  assert.equal(new Rastreador(piramide(new Uint8Array(W * H).fill(90), W, H), { x: 100, y: 100, radio: 20 }).pega, 'liso');
});

test('simplificar deja la recta en dos puntos y no se aparta más de la tolerancia', () => {
  const l = Array.from({ length: 50 }, (_, i) => ({ t: i, v: i < 25 ? 2 * i : 50 }));
  assert.deepEqual(simplificar(l, 0.01).map((q) => q.t), [0, 25, 49]);
  const s = Array.from({ length: 80 }, (_, i) => ({ t: i, v: 20 * Math.sin(i / 10) }));
  const q = simplificar(s, 0.2);
  assert.ok(q.length < 40);
  for (const { t, v } of s) {
    const b = q.find((x) => x.t >= t);
    const a = q[Math.max(0, q.indexOf(b) - 1)];
    cerca(a === b ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t), v, 0.2 + 1e-9);
  }
});

const medios = { m: { tipo: 'video', ruta: 'v.mp4', nombre: 'v', ancho: 720, alto: 1280, fps: 30, duracion: 10, codec: 'h264', clave: 'k' }, f: { tipo: 'imagen', ruta: 'f.png', nombre: 'f', ancho: 1080, alto: 1920, fps: 0, duracion: 5, clave: 'f' } };
const video = (x = {}) => ({ id: 'v', medio: 'm', pista: 'v1', start: 1, in: 0.5, dur: 2, escala: 1, x: 0, y: 0, ...x });
const proy = (clips) => ({ formato: '9:16', fps: 30, medios, estilos: { subtitulo: {}, titulo: {} }, pistas: [{ id: 'v2', tipo: 'video' }, { id: 'v1', tipo: 'video' }], clips });
const puntos = Array.from({ length: 60 }, (_, k) => ({ k, x: 0.3 + 0.004 * k, y: 0.5, s: 1 + k / 100, g: k * 0.005, r: 1 }));

test('el recorrido respeta el zoom, la posición y los volteos del clip', () => {
  const a = recorridoEnLienzo(proy([video()]), video(), puntos);
  assert.deepEqual([a[0].f, a[59].f], [30, 89]);
  cerca(a[0].x, 324, 1e-6);
  cerca(a[10].s / a[0].s, 1.1, 1e-6);
  cerca(a[10].g, (0.05 * 180) / Math.PI, 1e-6);
  const c = video({ escala: 2, x: 0.1, claves: { y: [{ t: 0.5, v: 0 }, { t: 2.5, v: 0.2, curva: 'lineal' }] } });
  const b = recorridoEnLienzo(proy([c]), c, puntos);
  cerca(b[0].x, 540 + 108 + 2 * (324 - 540), 1e-6);
  cerca(b[30].y - b[0].y, 0.1 * 1920, 1e-3);
  const e = video({ espejoH: true });
  cerca(recorridoEnLienzo(proy([e]), e, puntos)[0].x, 1080 - 324, 1e-6);
});

test('pegado a una foto: en el cabezal no se mueve y en lo demás va con el punto', () => {
  const foto = { id: 'f', medio: 'f', pista: 'v2', start: 1.5, in: 0, dur: 3, escala: 0.4, x: 0.2, y: -0.1, seguirEscena: true };
  const p = proy([video(), foto]);
  const rec = recorridoEnLienzo(p, video(), puntos);
  const { clip: c, n } = pegarRecorrido(p, { clip: 'f' }, rec, 60);
  assert.equal(n, 45);
  assert.ok(c.siguePunto && !c.seguirEscena);
  const en = (f) => encuadreEn(c, f / 30 - 1.5);
  const de = (f) => rec.find((q) => q.f === f);
  cerca(en(60).x, 0.2, 1e-6);
  for (const f of [45, 52, 75, 89]) cerca((en(f).x - 0.2) * 1080, de(f).x - de(60).x, 0.3);
  assert.equal(c.claves.escala, undefined);
  cerca(en(110).x, en(89).x, 1e-6); // después de lo seguido, se queda quieto
  // Con escala y giro, también gira alrededor del punto.
  const g = pegarRecorrido(p, { clip: 'f' }, rec, 60, { escala: true, giro: true }).clip;
  const [q0, q1] = [de(60), de(80)];
  const v = encuadreEn(g, 80 / 30 - 1.5);
  cerca(v.escala, (0.4 * q1.s) / q0.s, 0.002);
  cerca(v.giro, q1.g - q0.g, 0.1);
  const [s, r] = [q1.s / q0.s, ((q1.g - q0.g) * Math.PI) / 180];
  const d = [756 - q0.x, 768 - q0.y];
  cerca((0.5 + v.x) * 1080, q1.x + s * (Math.cos(r) * d[0] - Math.sin(r) * d[1]), 0.5);
  // Encima del punto.
  const e = pegarRecorrido(p, { clip: 'f' }, rec, 60, { centrar: true }).clip;
  cerca((0.5 + encuadreEn(e, 0.5).x) * 1080, de(60).x, 0.3);
  assert.equal(pegarRecorrido(proy([video(), { ...foto, start: 8 }]), { clip: 'f' }, rec, 60), null);
});

test('volver a pegar un tramo respeta los keyframes de fuera', () => {
  const foto = { id: 'f', medio: 'f', pista: 'v2', start: 1, in: 0, dur: 3, escala: 1, x: 0, y: 0 };
  const p = proy([video(), foto]);
  const rec = recorridoEnLienzo(p, video(), puntos);
  const uno = pegarRecorrido(p, { clip: 'f' }, rec.slice(0, 30), 30).clip;
  const dos = pegarRecorrido(proy([video(), uno]), { clip: 'f' }, rec.slice(29), 59).clip;
  cerca(encuadreEn(dos, 0.5).x, encuadreEn(uno, 0.5).x, 1e-6);
  cerca((encuadreEn(dos, 1.9).x - encuadreEn(uno, 0).x) * 1080, rec[57].x - rec[0].x, 0.6);
});

test('pegado a una máscara de su propio clip: el zoom del clip no cuenta dos veces', () => {
  const c = anadirMascara(video({ claves: { escala: [{ t: 0.5, v: 1 }, { t: 2.5, v: 2, curva: 'lineal' }] } }), 'elipse', { ancho: 0.1, alto: 0.1 }).clip;
  const p = proy([c]);
  const rec = recorridoEnLienzo(p, c, puntos);
  const r = pegarRecorrido(p, { clip: 'v', mascara: 'm1' }, rec, 30, { centrar: true, escala: true }).clip;
  const v = (k, q) => valorEn(r, `fx.mascara.m1.${q}`, fuenteEn(r, k / 30));
  cerca(v(40, 'x'), 0.3 + 0.16 - 0.5, 1e-3);
  cerca(v(40, 'ancho'), 0.1 * 1.4, 1e-3);
  const cont = mascarasEn(proy([r]), r, 40 / 30)[0].puntos;
  cerca((Math.min(...cont.map((q) => q[0])) + Math.max(...cont.map((q) => q[0]))) / 2, rec[40].x, 0.5);
});

test('lee los fotogramas que se ven en el montaje (recorte y velocidad) y va en los dos sentidos', async () => {
  const ruta = path.join(dir, 's.mp4');
  const N = 60;
  const s = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', '30000/1001', '-i', '-', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', ruta], { input: Buffer.concat(Array.from({ length: N }, (_, k) => escena(camino(k)))) });
  assert.equal(s.status, 0, String(s.stderr));
  const medio = { ...medios.m, ruta, ancho: W, alto: H, fps: 29.97, duracion: N / 29.97 };
  const clip = { ...video({ start: 0, in: 0.31, dur: 0.9, velocidad: { forma: 'constante', factor: 1.7 } }) };
  const cual = (k) => Math.floor((fuenteEn(clip, k / 30) + 0.001) * (30000 / 1001));
  const p0 = camino(cual(12));
  const r = await seguirPunto({ ruta, clip, medio, fps: 30, k0: 12, x: (p0.x + 0.5) / W, y: (p0.y + 0.5) / H, radio: 0.09, sentidos: ['delante', 'atras'] });
  assert.deepEqual(r.perdido, {});
  assert.deepEqual(r.puntos.map((q) => q.k), Array.from({ length: 27 }, (_, k) => k));
  for (const q of r.puntos) {
    const p = camino(cual(q.k));
    cerca(Math.hypot(q.x * W - 0.5 - p.x, q.y * H - 0.5 - p.y), 0, 0.5);
  }
});

test('exportación: lo pegado a un punto va fotograma a fotograma, aunque lleve cientos de keyframes', () => {
  const foto = path.join(dir, 'f.png');
  spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=1080x1920', '-frames:v', '1', foto]);
  const x = Array.from({ length: 200 }, (_, k) => ({ t: k / 30, v: 0.1 * Math.sin(k * 1.3), curva: 'lineal' }));
  const c = { id: 'f', medio: 'f', pista: 'v1', start: 0, in: 0, dur: 7, escala: 0.4, x: 0, y: 0, claves: { x } };
  const p = { ...proy([c]), medios: { f: { ...medios.f, ruta: foto } } };
  const g = construirGrafo(p, { soloVideo: true, dirTmp: dir, ventana: { a: 1, b: 1.1 } });
  const s = spawnSync(FFMPEG, ['-v', 'error', ...g.entradas.flat(), '-filter_complex', g.grafo, '-map', '[vout]', '-f', 'null', '-']);
  assert.equal(s.status, 0, String(s.stderr).slice(0, 400));
  const poco = { ...c, claves: { x: x.slice(0, 5) } };
  const grafo = (y) => construirGrafo({ ...p, clips: [y] }, { soloVideo: true, dirTmp: dir }).grafo;
  assert.match(grafo(poco), /overlay=x='\(W-w\)\/2/);
  assert.match(grafo({ ...poco, siguePunto: true }), /perspective=/);
});
