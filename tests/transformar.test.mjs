import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicar,
  aContenido,
  cssMedio,
  cssTexto,
  escalarConAsa,
  esquinasConPunto,
  esquinasVisibles,
  homografia,
  homografiaClip,
  invertir,
  libre,
  matrizMedio,
  multiplicar,
  parametrosMedio,
  puntosPerspectiva,
  rectVisible,
  recorteDe,
  UNIDAD,
  zonaVisible,
  IDENTIDAD,
  normalizarGrados,
} from '../shared/transformar.mjs';
import { encuadreEn, ponerClave, valorEn } from '../shared/modelo.mjs';
import { geometriaLibre } from '../electron/exportar.mjs';

const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const cercaP = (p, q, tol = 1e-6) => {
  cerca(p[0], q[0], tol);
  cerca(p[1], q[1], tol);
};
const M169 = { ancho: 1920, alto: 1080 };

test('la homografía lleva cada esquina a su sitio y su inversa la devuelve', () => {
  const a = [[10, 20], [300, 40], [280, 260], [30, 200]];
  const h = homografia(UNIDAD, a);
  UNIDAD.forEach((p, i) => cercaP(aplicar(h, ...p), a[i], 1e-9));
  const hi = invertir(h);
  a.forEach((p, i) => cercaP(aplicar(hi, ...p), UNIDAD[i], 1e-9));
  cercaP(aplicar(multiplicar(h, hi), 3, 4), [3, 4], 1e-9);
});

test('sin transformación libre, la matriz coloca el clip como siempre (cubrir + zoom + posición)', () => {
  const c = { escala: 1.3, x: 0.1, y: -0.05 };
  assert.equal(libre(c), false);
  const W = 1080;
  const H = 1920;
  const M = matrizMedio(M169, c, W, H);
  // Como construirGrafo: cubrir = max(W/ancho, H/alto) · escala, centrado y desplazado.
  const cubrir = Math.max(W / 1920, H / 1080) * 1.3;
  const sw = 1920 * cubrir;
  const sh = 1080 * cubrir;
  const px = (W - sw) / 2 + 0.1 * W;
  const py = (H - sh) / 2 - 0.05 * H;
  cercaP(aplicar(M, 0, 0), [px, py], 1e-6);
  cercaP(aplicar(M, 1, 1), [px + sw, py + sh], 1e-6);
});

test('libre(): solo lo nuevo cuenta, y los proyectos viejos no cambian', () => {
  assert.equal(libre({}), false);
  assert.equal(libre({ escala: 2, x: 0.3, rot: 90, espejoH: true }), false);
  assert.equal(libre({ giro: 5 }), true);
  assert.equal(libre({ escalaX: 1.1 }), true);
  assert.equal(libre({ recorte: { izq: 0.1, der: 0, arriba: 0, abajo: 0 } }), true);
  assert.equal(libre({ esquinas: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }), true);
  assert.equal(libre({ claves: { giro: [{ t: 0, v: 0 }] } }), true);
  assert.equal(libre({ recorte: { izq: 0, der: 0, arriba: 0, abajo: 0 }, esquinas: [{ x: 0, y: 0 }] }), false);
  assert.deepEqual(homografiaClip({}), IDENTIDAD);
});

test('el recorte nunca deja menos del 2 %', () => {
  const r = recorteDe({ recorte: { izq: 0.7, der: 0.6, arriba: -1, abajo: 2 } });
  assert.ok(r.izq + r.der <= 0.98 + 1e-9);
  assert.equal(r.arriba, 0);
  assert.ok(r.abajo <= 0.98);
});

test('la rotación libre gira alrededor del centro del clip', () => {
  const W = 1080;
  const H = 1920;
  const c = { escala: 0.5, x: 0.1, y: 0.2, giro: 90 };
  const M = matrizMedio(M169, c, W, H);
  cercaP(aplicar(M, 0.5, 0.5), [W / 2 + 0.1 * W, H / 2 + 0.2 * H], 1e-6);
  // A 90°, lo que estaba a la derecha del centro queda debajo.
  const p = parametrosMedio(M169, c, W, H);
  const der = aplicar(M, 1, 0.5);
  cerca(der[0], W / 2 + 0.1 * W, 1e-6);
  cerca(der[1], H / 2 + 0.2 * H + (p.bw * 0.5) / 2, 1e-6);
});

test('la matrix3d del visor coincide con la matriz del lienzo (también girado 90° y volteado)', () => {
  const W = 1080;
  const H = 1920;
  const k = 0.31;
  for (const extra of [{}, { rot: 90, espejoH: true }, { rot: 270, espejoV: true }, { rot: 180 }]) {
    const c = { escala: 0.6, x: -0.1, y: 0.05, giro: 12, escalaX: 1.2, esquinas: [{ x: 0.05, y: 0 }, { x: 0, y: 0.03 }, { x: -0.02, y: 0 }, { x: 0, y: 0 }], ...extra };
    const css = cssMedio(M169, c, W, H, k);
    const v = css.transform.match(/matrix3d\((.*)\)/)[1].split(',').map(Number);
    const Mc = [v[0], v[4], v[12], v[1], v[5], v[13], v[3], v[7], v[15]];
    const M = matrizMedio(M169, c, W, H);
    // Punto del bruto sin girar (a, b) → en el contenido girado es puntoGirado: se compara por las esquinas visibles.
    const pts = [[0, 0], [1, 0], [0, 1], [0.3, 0.7]];
    for (const [a, b] of pts) {
      const enCss = aplicar(Mc, a * css.ancho, b * css.alto);
      const r = ((c.rot ?? 0) % 360 + 360) % 360;
      let [u, w] = r === 90 ? [1 - b, a] : r === 180 ? [1 - a, 1 - b] : r === 270 ? [b, 1 - a] : [a, b];
      if (c.espejoH) u = 1 - u;
      if (c.espejoV) w = 1 - w;
      cercaP([enCss[0] / k, enCss[1] / k], aplicar(M, u, w), 1e-3);
    }
  }
});

test('el recorte del visor recorta el mismo trozo del bruto con el giro de 90°', () => {
  const c = { rot: 90, recorte: { izq: 0.1, der: 0.2, arriba: 0.3, abajo: 0 } };
  // Girado 90° (agujas): lo que se ve en (u, v) es el (v, 1 - u) del bruto, así que el recorte de
  // arriba (30 %) es la izquierda del bruto y el de la izquierda (10 %) es su borde de abajo.
  assert.equal(cssMedio(M169, c, 1080, 1920, 1).clip, 'inset(20% 0% 10% 30%)');
  assert.equal(cssMedio(M169, {}, 1080, 1920, 1).clip, '');
});

test('texto: sin nada más que la posición, la matriz es la misma traslación de antes', () => {
  const c = { x: 0.1, y: -0.2, escalaX: 1, cajaTexto: { x: 0.2, y: 0.4, w: 0.6, h: 0.1 } };
  const css = cssTexto({ ...c, giro: 1e-9 }, 1080, 1920, 0.5);
  const v = css.transform.match(/matrix3d\((.*)\)/)[1].split(',').map(Number);
  cerca(v[0], 1, 1e-6);
  cerca(v[5], 1, 1e-6);
  cerca(v[12], 0.1 * 1080 * 0.5, 1e-4);
  cerca(v[13], -0.2 * 1920 * 0.5, 1e-4);
  assert.equal(cssTexto({ x: 0.1 }, 1080, 1920, 1), null); // sin recuadro medido no se toca
});

test('perspectiva con ⌘: la esquina va al ratón y las otras tres no se mueven', () => {
  const W = 1080;
  const H = 1920;
  const c = { escala: 0.4, giro: 20, recorte: { izq: 0.1, der: 0, arriba: 0.05, abajo: 0.1 } };
  const p = parametrosMedio(M169, c, W, H);
  const antes = esquinasVisibles(matrizMedio(M169, c, W, H), rectVisible(c));
  const destino = [antes[2][0] + 40, antes[2][1] - 25];
  const esquinas = esquinasConPunto(c, p, 2, destino);
  assert.ok(esquinas);
  const c2 = { ...c, esquinas };
  const despues = esquinasVisibles(matrizMedio(M169, c2, W, H), rectVisible(c2));
  // (las esquinas se guardan redondeadas a 1e-5 del contenido: centésimas de píxel)
  cercaP(despues[2], destino, 0.05);
  for (const i of [0, 1, 3]) cercaP(despues[i], antes[i], 0.05);
  // Cruzar el cuadrilátero no vale.
  assert.equal(esquinasConPunto(c, p, 2, antes[0]), null);
});

test('escalar con un asa deja quieta la esquina contraria (y con ⌥ el centro)', () => {
  const W = 1080;
  const H = 1920;
  const c = { escala: 0.5, x: 0.05, giro: 30 };
  const M = matrizMedio(M169, c, W, H);
  const p = parametrosMedio(M169, c, W, H);
  const rect = rectVisible(c);
  const q = esquinasVisibles(M, rect);
  const puntero = [q[2][0] + 60, q[2][1] + 10];
  const aplicarEscala = (r) => ({ ...c, escalaX: r.fx, escalaY: r.fy, x: c.x + r.dx / W, y: (c.y ?? 0) + r.dy / H });
  const libreEsq = escalarConAsa(M, p, rect, 2, puntero, { proporcional: false, centro: false });
  const q2 = esquinasVisibles(matrizMedio(M169, aplicarEscala(libreEsq), W, H), rect);
  cercaP(q2[0], q[0], 1e-6);
  cercaP(q2[2], puntero, 1e-6); // libre: la esquina sigue al ratón
  const prop = escalarConAsa(M, p, rect, 2, puntero, { proporcional: true, centro: false });
  assert.equal(prop.fx, prop.fy);
  cercaP(esquinasVisibles(matrizMedio(M169, aplicarEscala(prop), W, H), rect)[0], q[0], 1e-6);
  const lado = escalarConAsa(M, p, rect, 5, puntero, { proporcional: false, centro: false });
  assert.equal(lado.fy, 1);
  const centro = escalarConAsa(M, p, rect, 2, puntero, { proporcional: true, centro: true });
  assert.equal(centro.dx, 0);
  assert.equal(centro.dy, 0);
});

test('del lienzo al contenido y vuelta', () => {
  const c = { escala: 0.7, giro: -15, esquinas: [{ x: 0.1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0.05 }] };
  const M = matrizMedio(M169, c, 1080, 1920);
  const u = aContenido(M, aplicar(M, 0.25, 0.8));
  cercaP(u, [0.25, 0.8], 1e-9);
});

test('exportación: los puntos de perspective son la matriz en las esquinas del fotograma con margen', () => {
  const W = 1080;
  const H = 1920;
  const c = { escala: 0.4, giro: 10 };
  const M = matrizMedio(M169, c, W, H);
  const rect = { u0: 0, u1: 1, v0: 0, v1: 1 };
  const pts = puntosPerspectiva(M, rect, W, H, 0);
  cercaP(pts[0], aplicar(M, 0, 0));
  cercaP(pts[1], aplicar(M, 1, 0));
  cercaP(pts[2], aplicar(M, 0, 1)); // orden de ffmpeg: abajo izq. antes que abajo dcha.
  cercaP(pts[3], aplicar(M, 1, 1));
  // Con zoom grande solo se lee lo que cae en el lienzo; fuera del lienzo, nada.
  const z = zonaVisible(matrizMedio(M169, { escala: 3 }, W, H), rect, W, H, 0);
  assert.ok(z.u1 - z.u0 < 0.2 && z.v1 - z.v0 < 0.4);
  assert.equal(zonaVisible(matrizMedio(M169, { escala: 0.2, x: 3 }, W, H), rect, W, H), null);
});

test('geometriaLibre: recorte + perspective, con keyframes por fotograma', () => {
  const m = { ...M169, tipo: 'video' };
  const f = geometriaLibre({ escala: 0.5, giro: 15, recorte: { izq: 0.1, der: 0, arriba: 0, abajo: 0 } }, m, { W: 1080, H: 1920, fps: 30 });
  assert.match(f[0], /^crop=/);
  assert.ok(f.some((x) => x.startsWith('pad=1080:1920:2:2:color=black@0')));
  assert.match(f[f.length - 1], /^perspective=x0='[-\d.]+':y0=.*sense=destination/);
  assert.doesNotMatch(f[f.length - 1], /eval=frame/);
  const a = geometriaLibre({ escala: 0.5, claves: { giro: [{ t: 0, v: 0 }, { t: 1, v: 30 }] } }, m, { W: 1080, H: 1920, fps: 30 });
  assert.match(a[a.length - 1], /eval=frame/);
  assert.match(a[a.length - 1], /cos\(/);
  assert.equal(geometriaLibre({ escala: 0.2, x: 4, giro: 5 }, m, { W: 1080, H: 1920, fps: 30 }), null);
  assert.ok(geometriaLibre({ giro: 5 }, m, { W: 1080, H: 1920, fps: 30, gris: true }).some((x) => x === 'format=gray'));
});

test('el giro libre admite keyframes como el zoom', () => {
  let c = { id: 'a', in: 0, dur: 2, start: 0 };
  c = ponerClave(c, 'giro', 0, 0);
  c = ponerClave(c, 'giro', 2, 90);
  assert.equal(valorEn(c, 'giro', 1), 45);
  cerca(encuadreEn(c, 1).giro, 45);
  assert.equal(normalizarGrados(370), 10);
  assert.equal(normalizarGrados(-190), 170);
});

test('varios a la vez: escalar el grupo desde su centro mantiene los sitios relativos', async () => {
  const { cajaGrupo, transformarEnGrupo } = await import('../shared/transformar.mjs');
  const g = cajaGrupo([[[100, 100], [300, 100], [300, 200], [100, 200]], [[500, 400], [700, 400], [700, 600], [500, 600]]]);
  assert.deepEqual([g.cx, g.cy, g.bw, g.bh], [400, 350, 600, 500]);
  // ×2 desde el centro: el clip de arriba a la izquierda (centro 200,150) se va a (0,-50).
  const r = transformarEnGrupo({ cx: 200, cy: 150 }, { fx: 2, fy: 2, pivote: [g.cx, g.cy] });
  assert.deepEqual([r.mx, r.my, r.kx, r.ky], [-200, -200, 2, 2]);
  // Girar 90° el grupo: el centro gira alrededor del pivote y el clip suma el giro.
  const q = transformarEnGrupo({ cx: 500, cy: 350 }, { giro: 90, pivote: [400, 350] });
  assert.ok(Math.abs(q.mx - -100) < 1e-9 && Math.abs(q.my - 100) < 1e-9 && q.giro === 90);
  // Estirar en horizontal un clip girado 90°: el estirado cae en su eje vertical.
  const e = transformarEnGrupo({ cx: 400, cy: 350, giroClip: 90 }, { fx: 1.5, fy: 1, pivote: [400, 350] });
  assert.ok(Math.abs(e.kx - 1) < 1e-9 && Math.abs(e.ky - 1.5) < 1e-9);
  // Mover: todos lo mismo.
  assert.deepEqual(transformarEnGrupo({ cx: 1, cy: 2 }, { dx: 10, dy: -5, pivote: [0, 0] }), { mx: 10, my: -5, kx: 1, ky: 1, giro: 0 });
});

test('varios a la vez: escalar ×0,5 y girar 30° el grupo lleva cada esquina de cada clip a su sitio', async () => {
  const { cajaGrupo, valoresEnGrupo, parametrosMedio, esquinasVisibles, rectVisible, rotacion } = await import('../shared/transformar.mjs');
  const W = 1920;
  const H = 1080;
  const clips = [{ escala: 0.4, x: -0.2, y: -0.1, giro: 10 }, { escala: 0.3, x: 0.25, y: 0.2 }];
  const qs = clips.map((c) => esquinasVisibles(matrizMedio(M169, c, W, H), rectVisible(c)));
  const g = cajaGrupo(qs);
  const op = { fx: 0.5, fy: 0.5, giro: 30, dx: 40, dy: -20, pivote: [g.cx, g.cy] };
  const R = rotacion(30);
  clips.forEach((c, k) => {
    const nuevo = { ...c, ...valoresEnGrupo(c, parametrosMedio(M169, c, W, H), true, op, W, H) };
    const q = esquinasVisibles(matrizMedio(M169, nuevo, W, H), rectVisible(nuevo));
    qs[k].forEach(([x, y], i) => {
      const [rx, ry] = aplicar(R, (x - g.cx) * 0.5, (y - g.cy) * 0.5);
      cercaP(q[i], [g.cx + rx + 40, g.cy + ry - 20], 0.02); // x, y se redondean a 1/100 de px
    });
  });
});
