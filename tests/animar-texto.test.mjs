// Keyframes de textos y gráficos y «Seguir el zoom de la escena» (shared/animar-texto.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { congelarEn, encuadreEn, encuadreFinal, fuenteEn, normalizarProyecto, partir, ponerClave, proyectoVacio, quitarClave, sobrescribir, TODAS_CLAVES, valorEn } from '../shared/modelo.mjs';
import { ajustarCaja, capaTexto, encuadreTexto, escenaDe, matrizEscena, parametrosAnimado, textoConCapa, tieneClavesTexto } from '../shared/animar-texto.mjs';
import { aplicar, cssTexto, libre, matrizLibre } from '../shared/transformar.mjs';

const W = 1920;
const H = 1080;
const casi = (a, b, tol = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`);
/** Matriz 3×3 del `transform` de CSS (matrix, matrix3d o translate), en px. */
function matriz(css) {
  if (!css) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const n = css.slice(css.indexOf('(') + 1).split(',').map((x) => parseFloat(x));
  if (css.startsWith('translate')) return [1, 0, n[0], 0, 1, n[1], 0, 0, 1];
  if (css.startsWith('matrix3d')) return [n[0], n[4], n[12], n[1], n[5], n[13], n[3], n[7], n[15]];
  return [n[0], n[2], n[4], n[1], n[3], n[5], 0, 0, 1];
}
const capa = (p, c, t, op = {}) => capaTexto(p, c, t, { W, H, k: 1, ...op });
const punto = (p, c, t, x, y, op) => aplicar(matriz(capa(p, c, t, op).transform), x, y);

function proyecto(clips = []) {
  const p = proyectoVacio('x');
  p.formato = '16:9';
  p.fps = 25;
  p.estilos.subtitulo = { ...p.estilos.subtitulo, bloques: true };
  p.medios = { m: { tipo: 'video', ancho: 3840, alto: 2160, duracion: 100 } };
  // El plano de la intro: empieza a ×2, movido, y acaba quieto a ×1 en su segundo 2.
  p.clips = [
    { id: 'v', medio: 'm', pista: 'v1', start: 0, in: 10, dur: 4, escala: 1, x: 0, y: 0, claves: { escala: [{ t: 10, v: 2, curva: 'lineal' }, { t: 12, v: 1, curva: 'lineal' }], x: [{ t: 10, v: 0.2 }, { t: 12, v: 0, curva: 'lineal' }] } },
    ...clips,
  ];
  return p;
}
const bloque = (o = {}) => ({ id: 't', medio: '', pista: 't1', start: 0, in: 0, dur: 4, texto: 'un día histórico', diseno: { y: 0.4, lineas: [] }, cajaTexto: { x: 0.6, y: 0.4, w: 0.2, h: 0.1 }, ...o });

test('los keyframes de un texto dan lo mismo que los de vídeo, con la misma curva', () => {
  const ks = { escala: [{ t: 0, v: 2 }, { t: 1, v: 1 }, { t: 3, v: 1.5, curva: 'lineal' }], x: [{ t: 0, v: 0.1 }, { t: 2, v: -0.1 }], y: [{ t: 0, v: 0 }, { t: 2, v: 0.3 }], giro: [{ t: 0, v: -10 }, { t: 2, v: 20 }] };
  const t = bloque({ claves: { ...ks, opacidad: [{ t: 0, v: 0 }, { t: 1, v: 1, curva: 'lineal' }] } });
  for (let l = 0; l <= 4; l += 0.13) {
    const v = encuadreEn({ in: 0, dur: 4, start: 0, claves: ks }, l);
    const e = encuadreTexto(t, l);
    for (const k of ['escala', 'x', 'y', 'giro']) casi(e[k], v[k], 1e-12, `${k} en ${l}`);
    casi(e.opacidad, Math.min(1, l), 1e-9);
  }
  assert.ok(TODAS_CLAVES.includes('opacidad'));
  assert.equal(encuadreTexto(bloque(), 1).x, undefined);
});

test('escala, giro y posición animados giran y crecen alrededor del centro del recuadro', () => {
  const c = bloque({ seguirEscena: undefined, claves: { escala: [{ t: 0, v: 2 }, { t: 2, v: 1, curva: 'lineal' }], x: [{ t: 0, v: 0.1 }, { t: 2, v: 0, curva: 'lineal' }], giro: [{ t: 0, v: 90 }, { t: 2, v: 0, curva: 'lineal' }] } });
  const p = proyecto([c]);
  const [cx, cy] = [0.7 * W, 0.45 * H];
  const a = punto(p, c, 0, cx, cy);
  casi(a[0], cx + 0.1 * W, 0.1);
  casi(a[1], cy, 0.1);
  const b = punto(p, c, 0, cx + 100, cy); // ×2 y 90° en el sentido de las agujas
  casi(b[0], cx + 0.1 * W, 0.1);
  casi(b[1], cy + 200, 0.1);
  assert.deepEqual(punto(p, c, 2, 300, 200).map(Math.round), [300, 200]);
});

test('un texto normal: la escala fija va dentro y la animada en la capa', () => {
  const p = proyecto();
  const base = { id: 's', pista: 't2', start: 0, in: 0, dur: 4, texto: 'hola', escala: 1.5 };
  assert.equal(capa(p, base, 1).v.escala, 1.5);
  assert.equal(capa(p, base, 1).transform, '');
  const c = { ...base, claves: { escala: [{ t: 0, v: 3 }, { t: 2, v: 1 }] } };
  assert.equal(capa(p, c, 0).v.escala, 1);
  // Sin recuadro medido: alrededor de su altura.
  assert.deepEqual(punto(p, c, 0, 960, 540, { pivote: { x: 0.5, y: 0.5 } }).map(Math.round), [960, 540]);
  assert.deepEqual(punto(p, c, 0, 970, 540, { pivote: { x: 0.5, y: 0.5 } }).map(Math.round), [990, 540]);
  // Al empezar a animar, el recuadro medido (que llevaba el ×1,5 dentro) se queda en su tamaño a ×1.
  const conCaja = { ...base, cajaTexto: { x: 0.35, y: 0.4, w: 0.3, h: 0.15 } };
  const r = ajustarCaja(p, conCaja, ponerClave(conCaja, 'escala', 0, 1.5));
  casi(r.cajaTexto.w, 0.2);
  casi(r.cajaTexto.x + r.cajaTexto.w / 2, 0.5);
  casi(ajustarCaja(p, r, quitarClave(r, 'escala', 0)).cajaTexto.w, 0.3);
});

test('la opacidad llega a la capa, fija o animada', () => {
  const p = proyecto();
  assert.equal(capa(p, bloque(), 1).opacidad, 1);
  assert.equal(capa(p, bloque({ opacidad: 0.4 }), 1).opacidad, 0.4);
  casi(capa(p, bloque({ claves: { opacidad: [{ t: 0, v: 0 }, { t: 2, v: 1, curva: 'lineal' }] } }), 1).opacidad, 0.5);
});

test('seguir la escena: el texto va pegado a la imagen y acaba en su sitio', () => {
  const c = bloque({ seguirEscena: true });
  const p = proyecto([c]);
  // Un punto de la imagen (desde su centro, en px a escala 1) en el lienzo en el segundo t.
  const v = p.clips[0];
  const imagen = (qx, qy, t) => {
    const e = encuadreEn(v, t);
    return [W / 2 + e.x * W + e.escala * qx, H / 2 + e.y * H + e.escala * qy];
  };
  for (const t of [0, 0.4, 1, 1.64, 2, 3.9]) {
    const [x, y] = punto(p, c, t, W / 2 + 300, H / 2 - 120); // encuadre final: ×1 y centrado
    const [ix, iy] = imagen(300, -120, t);
    casi(x, ix, 0.06, `x en ${t}`);
    casi(y, iy, 0.06, `y en ${t}`);
  }
  // Fórmula del centro cuando solo hay zoom: p' = C + (p - C)·escala.
  delete v.claves.x;
  casi(punto(p, c, 0, W / 2 + 100, H / 2)[0], W / 2 + 200, 0.06);
  assert.equal(matrizEscena(p, bloque(), 0, W, H), null);
});

test('seguir la escena es relativo al encuadre final, con sus propios keyframes debajo', () => {
  const c = bloque({ seguirEscena: true, claves: { x: [{ t: 0, v: 0.1 }, { t: 2, v: 0, curva: 'lineal' }] } });
  const p = proyecto([c]);
  const v = p.clips[0];
  v.claves = { escala: [{ t: 10, v: 3 }, { t: 12, v: 1.5, curva: 'lineal' }], x: [{ t: 10, v: 0 }, { t: 12, v: 0.25, curva: 'lineal' }] };
  casi(punto(p, c, 2.5, 500, 300)[0], 500, 0.06);
  // t = 0: k = 2, el centro de la escena pasa de 0,75·W a 0,5·W; antes, los 0,1·W del texto.
  casi(punto(p, c, 0, 500, 300)[0], W / 2 + 2 * (500 + 0.1 * W - 0.75 * W), 0.06);
});

test('la escena es lo de más arriba que llena el lienzo; una ventana encima no cuenta', () => {
  const p = proyecto();
  const enc = (o) => ({ id: 'r', medio: 'm', pista: 'v2', start: 0, in: 0, dur: 4, ...o });
  assert.equal(escenaDe(p, 1, W, H).id, 'v');
  assert.equal(escenaDe({ ...p, clips: [...p.clips, enc({ escala: 1 })] }, 1, W, H).id, 'r');
  assert.equal(escenaDe({ ...p, clips: [...p.clips, enc({ escala: 0.5 })] }, 1, W, H).id, 'v');
  assert.equal(escenaDe({ ...p, clips: [...p.clips, enc({ ventana: {} })] }, 1, W, H).id, 'v');
  assert.equal(escenaDe({ ...p, clips: [...p.clips, enc({ escala: 1.2, x: 0.3 })] }, 1, W, H).id, 'v');
  assert.equal(escenaDe({ ...p, pistas: p.pistas.map((t) => (t.id === 'v2' ? { ...t, oculta: true } : t)), clips: [...p.clips, enc({})] }, 1, W, H).id, 'v');
  assert.equal(escenaDe(p, 9, W, H), null);
});

test('partir el vídeo o el texto no mueve nada; congelar tampoco', () => {
  const c = bloque({ seguirEscena: true, claves: { escala: [{ t: 0, v: 2 }, { t: 3, v: 1 }], giro: [{ t: 0, v: 0 }, { t: 3, v: 30 }] } });
  const p = proyecto([c]);
  const antes = [0.2, 1, 1.4, 2.2].map((t) => punto(p, c, t, 700, 500));
  const [vi, vd] = partir(p.clips[0], 1.2);
  const [ti, td] = partir(c, 1.2);
  const q = { ...p, clips: [vi, vd, ti, td] };
  [0.2, 1, 1.4, 2.2].forEach((t, i) => {
    const x = punto(q, t < 1.2 ? ti : td, t, 700, 500);
    casi(x[0], antes[i][0], 1e-3);
    casi(x[1], antes[i][1], 1e-3);
  });
  // Lo que se le pone encima al texto lo recorta sin mover sus keyframes.
  const resto = sobrescribir([c], 't1', 0, 1);
  casi(encuadreTexto(resto[0], 0.4).escala, encuadreTexto(c, 1.4).escala, 1e-9);
  // El fotograma congelado a mitad del zoom deja el texto donde estaba.
  const s = bloque({ seguirEscena: true });
  const g = congelarEn(proyecto([s]), 'v', 1, 1);
  const cong = g.proyecto.clips.find((x) => x.id === g.id);
  assert.deepEqual(cong.escenaFinal, encuadreFinal(p.clips[0]));
  casi(punto(g.proyecto, s, 1.5, 300, 200)[0], punto(proyecto([s]), s, 1, 300, 200)[0], 1e-3);
});

test('estirar un texto por la izquierda deja sus keyframes en su momento (in negativo)', () => {
  const c = bloque({ start: 2, claves: { escala: [{ t: 0, v: 2 }, { t: 1, v: 1 }] } });
  const largo = { ...c, start: 1.5, in: fuenteEn(c, -0.5), dur: 4.5 };
  assert.equal(largo.in, -0.5);
  casi(encuadreTexto(largo, 1.5).escala, encuadreTexto(c, 1).escala);
  // Un clip escrito a mano sin `in` cuenta desde 0.
  const { in: _in, ...sin } = c;
  casi(encuadreTexto(sin, 0.5).escala, encuadreTexto(c, 0.5).escala);
  assert.deepEqual(ponerClave({ ...sin, claves: undefined }, 'escala', 1, 2).claves.escala.map((k) => k.t), [0, 1]);
});

test('los proyectos de antes se ven igual', () => {
  const p = proyecto();
  const viejos = [
    bloque({ x: 0.1, y: -0.05 }),
    bloque({ x: 0.1, giro: 12, escalaX: 1.3, escalaY: 0.8 }),
    bloque({ recorte: { izq: 0.1, der: 0, arriba: 0.2, abajo: 0 }, esquinas: [{ x: 0.1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }),
    bloque({ giro: 12, cajaTexto: undefined }), // sin recuadro el giro no se pintaba
    { id: 's', pista: 't2', start: 0, in: 0, dur: 2, texto: 'hola', escala: 1.4, x: 0.2 },
  ];
  for (const c of viejos) {
    const r = capaTexto(p, c, 1, { W, H, k: 0.5 });
    const css = libre(c) && c.cajaTexto ? cssTexto(c, W, H, 0.5) : null;
    assert.equal(r.transform, css ? css.transform : c.x || c.y ? `translate(${(c.x ?? 0) * W * 0.5}px, ${(c.y ?? 0) * H * 0.5}px)` : '');
    assert.equal(r.clip, css ? css.clip : '');
    assert.equal(r.v, c);
    assert.equal(r.opacidad, 1);
  }
  // La escala fija de un bloque o un gráfico no hacía nada: al abrir un proyecto de antes, se quita.
  const viejo = { ...p, version: 1, clips: [bloque({ escala: 1.7 }), { id: 'g', pista: 't1', start: 5, in: 0, dur: 1, escala: 2, grafico: { tipo: 'cifra', datos: {} } }, viejos[4], p.clips[0]] };
  const n = normalizarProyecto(JSON.parse(JSON.stringify(viejo)));
  assert.deepEqual(n.clips.map((c) => c.escala), [undefined, undefined, 1.4, 1]);
  assert.equal(n.version, 2);
  const nuevo = normalizarProyecto(JSON.parse(JSON.stringify({ ...viejo, version: 2 })));
  assert.deepEqual(nuevo.clips.map((c) => c.escala), [1.7, 2, 1.4, 1]);
});

test('la caja del visor coincide con lo que se pinta', () => {
  const p = proyecto();
  const caja = { x: 0.6, y: 0.4, w: 0.2, h: 0.1 };
  const claves = { escala: [{ t: 0, v: 2 }], giro: [{ t: 0, v: 25 }], x: [{ t: 0, v: 0.05 }] };
  for (const c of [bloque({ claves }), bloque({ claves, cajaTexto: undefined })]) {
    const v = encuadreTexto(c, 1);
    const pivote = { x: 0.5, y: 0.4 };
    const M = matrizLibre(parametrosAnimado(c, v, caja, 2, W, H, pivote));
    for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0.3, 0.8]]) {
      const a = aplicar(M, u, w);
      const b = punto(p, c, 1, (caja.x + u * caja.w) * W, (caja.y + w * caja.h) * H, { pivote });
      casi(a[0], b[0], 0.1);
      casi(a[1], b[1], 0.1);
    }
  }
});

test('la exportación fotografía los textos que libass no sabe hacer', () => {
  const p = proyecto();
  const s = { id: 's', pista: 't2', start: 0, in: 0, dur: 2, texto: 'hola' };
  assert.equal(textoConCapa(p, s), false);
  for (const o of [{ escala: 1.2 }, { opacidad: 0.5 }, { seguirEscena: true }, { giro: 3 }, { claves: { opacidad: [{ t: 0, v: 0 }] } }]) assert.equal(textoConCapa(p, { ...s, ...o }), true);
  assert.equal(tieneClavesTexto({ claves: { volumen: [{ t: 0, v: 1 }] } }), false);
  assert.equal(valorEn(s, 'opacidad', 0), 1);
});
