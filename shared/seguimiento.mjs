// Seguir un punto de un vídeo: dónde está (con cuánto ha crecido y girado) en cada fotograma, y cómo ese
// recorrido se convierte en keyframes de un texto, un gráfico, una foto, un vídeo o una máscara.
//
// El rastreador (Rastreador) compara un trozo cuadrado de imagen alrededor del punto con el del fotograma en
// el que se eligió: primero lo busca cerca de donde iba y luego lo ajusta a fracciones de píxel (Gauss-Newton
// sobre posición, escala y giro). Si deja de parecerse lo bastante, se para: no se inventa el recorrido.
import { FORMATOS, fuenteEn, puntoGirado, valorEn } from './modelo.mjs';
import { matrizContenido, propMascara, reposoDe, valoresMascara } from './mascaras.mjs';
import { aplicar, invertir } from './transformar.mjs';

const lim = (v, a, b) => Math.min(b, Math.max(a, v));

// ── Imágenes ──────────────────────────────────────────────────────────
/** Una imagen gris y sus mitades (la 0, entera): [{ d, w, h }]. */
export function piramide(d, w, h) {
  const out = [{ d, w, h }];
  while (out.length < 6 && Math.min(out[out.length - 1].w, out[out.length - 1].h) >= 48) {
    const a = out[out.length - 1];
    const [W, H] = [a.w >> 1, a.h >> 1];
    const b = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const [f0, f1] = [2 * y * a.w, (2 * y + 1) * a.w];
      for (let x = 0; x < W; x++) b[y * W + x] = (a.d[f0 + 2 * x] + a.d[f0 + 2 * x + 1] + a.d[f1 + 2 * x] + a.d[f1 + 2 * x + 1] + 2) >> 2;
    }
    out.push({ d: b, w: W, h: H });
  }
  return out;
}
/** Valor de la imagen en (x, y) (px de esa imagen, con el centro del primer píxel en 0), o −1 fuera. */
function leer({ d, w, h }, x, y) {
  if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) return -1;
  const [i, j] = [Math.min(w - 2, x | 0), Math.min(h - 2, y | 0)];
  const [fx, fy, k] = [x - i, y - j, j * w + i];
  return (d[k] * (1 - fx) + d[k + 1] * fx) * (1 - fy) + (d[k + w] * (1 - fx) + d[k + w + 1] * fx) * fy;
}

/** Nivel de la pirámide en el que `paso` px de la imagen entera son más o menos uno. */
const nivelDe = (paso, pir) => lim(Math.round(Math.log2(Math.max(1, paso))), 0, pir.length - 1);

/**
 * Trozo de `pir` alrededor de `e` = { x, y, s, g } (px de la imagen entera, escala y giro en radianes): una
 * rejilla de n × n que abarca `radio` px a cada lado, con media 0 y desviación 1. Con lo que se sale marcado (NaN).
 */
function trozo(pir, e, radio, n, nivel) {
  const im = pir[nivel];
  const q = 2 ** nivel;
  const [c, s] = [Math.cos(e.g) * e.s, Math.sin(e.g) * e.s];
  const v = new Float64Array(n * n);
  let [m, k] = [0, 0];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [((2 * i) / (n - 1) - 1) * radio, ((2 * j) / (n - 1) - 1) * radio];
      const z = leer(im, (e.x + c * a - s * b + 0.5) / q - 0.5, (e.y + s * a + c * b + 0.5) / q - 0.5);
      if (z < 0) v[j * n + i] = NaN;
      else {
        v[j * n + i] = z;
        m += z;
        k++;
      }
    }
  m /= k || 1;
  let d = 0;
  for (const z of v) if (z === z) d += (z - m) ** 2;
  d = Math.sqrt(d / (k || 1));
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - m) / (d || 1);
  return { v, dentro: k / v.length, contraste: d };
}
/** Parecido de dos trozos (−1 a 1), solo con lo que está en los dos. */
function parecido(a, b) {
  let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i], b[i]];
    if (x !== x || y !== y) continue;
    n++;
    sa += x;
    sb += y;
    saa += x * x;
    sbb += y * y;
    sab += x * y;
  }
  const [va, vb] = [saa - (sa * sa) / n, sbb - (sb * sb) / n];
  return n && va > 1e-9 && vb > 1e-9 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : 0;
}

/** Resuelve A·x = b (4 × 4). */
function resolver(A, b) {
  const M = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let j = c; j < 5; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((f, i) => f[4] / f[i]);
}

/** Muestra de referencia: el trozo a su tamaño y las gradientes con las que se ajusta. */
function plantilla(pir, e, radio) {
  const n = lim(Math.round(radio * 1.4) | 1, 15, 45);
  const paso = (2 * radio) / (n - 1);
  const nivel = nivelDe(paso * e.s, pir);
  const t = trozo(pir, e, radio, n, nivel);
  const [gx, gy] = [new Float64Array(n * n), new Float64Array(n * n)];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const d = (a, b, h) => (a === a && b === b ? (b - a) / h : 0);
      gx[k] = i && i < n - 1 ? d(t.v[k - 1], t.v[k + 1], 2 * paso) : 0;
      gy[k] = j && j < n - 1 ? d(t.v[k - n], t.v[k + n], 2 * paso) : 0;
    }
  return { ...t, n, paso, radio, gx, gy, e };
}

/**
 * Ajusta `e` para que el trozo de `pir` se parezca al de la plantilla: composición inversa con posición,
 * escala y giro; lo que no encaja (algo que pasa por delante) pesa menos. Devuelve { e, r (parecido) }.
 */
function ajustar(pir, T, e0, { vueltas = 14, mas = 0 } = {}) {
  let e = { ...e0 };
  const { n, radio, gx, gy } = T;
  const nivel = lim(nivelDe(T.paso * e.s, pir) + mas, 0, pir.length - 1);
  for (let it = 0; it < vueltas; it++) {
    const t = trozo(pir, e, radio, n, nivel);
    if (t.dentro < 0.5) break;
    const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
    const B = [0, 0, 0, 0];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const z = t.v[k] - T.v[k];
        if (z !== z) continue;
        const [a, b] = [((2 * i) / (n - 1) - 1) * radio, ((2 * j) / (n - 1) - 1) * radio];
        const J = [gx[k], gy[k], gx[k] * a + gy[k] * b, gy[k] * a - gx[k] * b];
        const w = 1 / (1 + (z / 0.7) ** 2);
        for (let p = 0; p < 4; p++) {
          B[p] += w * J[p] * z;
          for (let q = p; q < 4; q++) A[p][q] += w * J[p] * J[q];
        }
      }
    for (let p = 0; p < 4; p++) for (let q = 0; q < p; q++) A[p][q] = A[q][p];
    // Un poco de freno: con poca textura, la escala y el giro no se disparan.
    for (let p = 0; p < 4; p++) A[p][p] *= p < 2 ? 1.0001 : 1.01;
    const d = resolver(A, B);
    if (!d) break;
    // Lo que se ha movido la plantilla, al revés sobre lo de ahora.
    const ds = lim(1 + d[2], 0.8, 1.25);
    const dg = lim(d[3], -0.3, 0.3);
    const [ix, iy] = [-d[0], -d[1]].map((x) => lim(x, -radio, radio));
    const [c, s] = [Math.cos(e.g - dg) * (e.s / ds), Math.sin(e.g - dg) * (e.s / ds)];
    e = { x: e.x + c * ix - s * iy, y: e.y + s * ix + c * iy, s: e.s / ds, g: e.g - dg };
    if (Math.hypot(d[0], d[1]) * e.s < 0.004 && Math.abs(d[2]) * radio < 0.01 && Math.abs(d[3]) * radio < 0.01) break;
  }
  const t = trozo(pir, e, radio, n, nivelDe(T.paso * e.s, pir));
  return { e, r: parecido(t.v, T.v), t };
}

/** Busca la plantilla a la redonda (px de la imagen entera), en pequeño: el sitio que más se parece, mejor cuanto más cerca. */
function buscar(pir, T, e, alcance) {
  const nivel = lim(Math.floor(Math.log2(Math.max(1, (T.radio * e.s) / 7))), 0, pir.length - 1);
  const q = 2 ** nivel;
  const n = 15;
  const a = trozo(T.pir ?? pir, T.e, T.radio, n, Math.min(nivel, (T.pir ?? pir).length - 1)).v;
  let mejor = { p: -Infinity, e };
  const R = Math.ceil(alcance / q);
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      const x = { ...e, x: e.x + i * q, y: e.y + j * q };
      const t = trozo(pir, x, T.radio, n, nivel);
      if (t.dentro < 0.6) continue;
      const p = parecido(t.v, a) - 0.15 * (Math.hypot(i, j) / Math.max(1, R));
      if (p > mejor.p) mejor = { p, e: x };
    }
  return mejor.e;
}

/** Parecido por debajo del que se da por perdido, y el que hace falta para tomar una muestra nueva. */
const PERDIDO = 0.62;
/** Cuánto se parece cada novena parte del trozo: si una no encaja nada, algo está pasando por delante. */
function peorParte(a, b, n) {
  let peor = 1;
  for (let J = 0; J < 3; J++)
    for (let I = 0; I < 3; I++) {
      let [s, k] = [0, 0];
      for (let j = Math.floor((J * n) / 3); j < Math.floor(((J + 1) * n) / 3); j++)
        for (let i = Math.floor((I * n) / 3); i < Math.floor(((I + 1) * n) / 3); i++) {
          const z = a[j * n + i] - b[j * n + i];
          if (z === z) {
            s += z * z;
            k++;
          }
        }
      if (k) peor = Math.min(peor, 1 - s / k / 2);
    }
  return peor;
}

/**
 * Sigue un punto de fotograma en fotograma. `x`, `y`: el punto, y `radio`: medio lado del trozo (px de la
 * imagen `pir`). `siguiente(pir)` devuelve { x, y, s, g, r } o { perdido: 'motivo' }; perdido una vez, se acabó.
 */
export class Rastreador {
  constructor(pir, { x, y, radio }) {
    this.radio = Math.max(6, radio);
    this.e = { x, y, s: 1, g: 0 };
    this.v = { x: 0, y: 0 };
    this.primera = plantilla(pir, this.e, this.radio);
    this.primera.pir = pir;
    this.muestra = this.primera;
    // Ángulo de menos cambio: en una pared lisa o a lo largo de una raya no hay por dónde agarrarlo.
    const { gx, gy, contraste } = this.primera;
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < gx.length; i++) {
      a += gx[i] * gx[i];
      b += gx[i] * gy[i];
      c += gy[i] * gy[i];
    }
    const menor = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b);
    /** ¿Tiene algo que seguir? 'liso' (nada), 'raya' (se escurre a lo largo) o '' (bien). */
    this.pega = contraste < 3 ? 'liso' : (menor / gx.length) * this.primera.paso ** 2 < 4e-4 ? 'raya' : '';
  }
  siguiente(pir) {
    if (this.perdido) return { perdido: this.perdido };
    const fuera = (motivo) => ({ perdido: (this.perdido = motivo) });
    const { w, h } = pir[0];
    const previsto = { ...this.e, x: this.e.x + this.v.x, y: this.e.y + this.v.y };
    const T = this.muestra;
    // Primero desde donde se espera (en pequeño y luego fino); si no encaja, se busca alrededor.
    const fino = (desde, mt = T) => {
      const a = ajustar(pir, mt, { ...desde, s: desde.s / mt.e.s, g: desde.g - mt.e.g }, { mas: 1, vueltas: 8 });
      return ajustar(pir, mt, a.e);
    };
    const enTotal = (r, mt) => ({ ...r, e: { ...r.e, s: r.e.s * mt.e.s, g: r.e.g + mt.e.g } });
    let r = enTotal(fino(previsto), T);
    const lejos = (e) => Math.hypot(e.x - previsto.x, e.y - previsto.y);
    if (r.r < 0.9 || lejos(r.e) > this.radio * this.e.s) {
      for (const base of [previsto, this.e]) {
        const b = buscar(pir, T, { ...base, s: base.s / T.e.s, g: base.g - T.e.g }, Math.max(24, 0.12 * Math.max(w, h)));
        const r2 = enTotal(ajustar(pir, T, ajustar(pir, T, b, { mas: 1, vueltas: 8 }).e), T);
        if (r2.r > r.r + 0.02) r = r2;
        if (r.r > 0.9) break;
      }
    }
    // La muestra del principio manda mientras valga: así no se va corriendo poco a poco.
    if (T !== this.primera) {
      const r0 = fino(r.e, this.primera);
      if (r0.r > 0.75 && Math.hypot(r0.e.x - r.e.x, r0.e.y - r.e.y) < Math.max(1.5, 0.08 * this.radio * r.e.s)) r = { ...r0, conPrimera: true };
    }
    const cambioS = r.e.s / this.e.s;
    if (!(r.r >= PERDIDO) || !(cambioS > 0.7 && cambioS < 1.4) || !(r.e.s > 0.1 && r.e.s < 12)) return fuera(r.t?.dentro < 0.6 ? 'se sale del plano' : 'deja de verse');
    if (r.e.x < 0 || r.e.y < 0 || r.e.x > w - 1 || r.e.y > h - 1 || r.t.dentro < 0.6) return fuera('se sale del plano');
    this.v = { x: r.e.x - this.e.x, y: r.e.y - this.e.y };
    this.e = r.e;
    // Ha cambiado de aspecto (otro ángulo, otra luz): se toma una muestra nueva, si no hay nada delante.
    if (!r.conPrimera && r.r < 0.93 && r.r > 0.75 && r.t.dentro > 0.98 && peorParte(r.t.v, T.v, T.n) > 0.45) {
      this.muestra = plantilla(pir, this.e, this.radio);
      this.muestra.pir = pir;
    }
    return { ...this.e, r: r.r };
  }
}

// ── Del vídeo al lienzo ───────────────────────────────────────────────
/**
 * El recorrido `puntos` ([{ k (fotograma del clip), x, y (partes del bruto derecho), s, g }]) del clip de
 * vídeo `c`, en el lienzo: [{ f (fotograma del montaje), x, y (px), s, g (grados) }]. Con el zoom, el encuadre,
 * el giro, los volteos y la ventana que lleve el clip en cada fotograma.
 */
export function recorridoEnLienzo(p, c, puntos) {
  const { w: W, h: H } = FORMATOS[p.formato];
  const base = reposoDe(p, c, W, H);
  const m = p.medios[c.medio];
  const f0 = Math.round(c.start * p.fps);
  return puntos.map((q) => {
    const A = matrizContenido(p, c, q.k / p.fps, W, H);
    const a = (x, y) => {
      const [u, v] = puntoGirado(c, x, y);
      return aplicar(A, (u - 0.5) * base.bw, (v - 0.5) * base.bh);
    };
    const P = a(q.x, q.y);
    // Un paso de 1 px del bruto hacia la derecha del punto, con lo que ha crecido y girado.
    const D = 1e-3;
    const Q = a(q.x + D * q.s * Math.cos(q.g), q.y + (D * q.s * Math.sin(q.g) * m.ancho) / m.alto);
    return { f: f0 + q.k, x: P[0], y: P[1], s: Math.hypot(Q[0] - P[0], Q[1] - P[1]), g: (Math.atan2(Q[1] - P[1], Q[0] - P[0]) * 180) / Math.PI };
  });
}

/** Quita los puntos de en medio que quedan en la recta de sus vecinos (a menos de `tol`). [{ t, v }] → los que hacen falta. */
export function simplificar(l, tol) {
  if (l.length < 3) return l;
  const queda = new Set([0, l.length - 1]);
  const partir = (a, b) => {
    let [peor, i] = [tol, -1];
    for (let j = a + 1; j < b; j++) {
      const d = Math.abs(l[a].v + ((l[b].v - l[a].v) * (l[j].t - l[a].t)) / (l[b].t - l[a].t) - l[j].v);
      if (d > peor) [peor, i] = [d, j];
    }
    if (i < 0) return;
    queda.add(i);
    partir(a, i);
    partir(i, b);
  };
  partir(0, l.length - 1);
  return l.filter((_, i) => queda.has(i));
}
/** Los giros seguidos sin saltos de una vuelta. */
const seguidos = (gs) => gs.reduce((out, g) => [...out, out.length ? out[out.length - 1] + ((((g - out[out.length - 1] + 180) % 360) + 360) % 360) - 180 : g], []);

/** El clip con esos keyframes en el tramo que ocupan (los de fuera se quedan) y el valor `v` guardado. */
function conTramo(c, prop, lista, tol, poner) {
  const l = simplificar(lista, tol);
  const [a, b] = [l[0].t, l[l.length - 1].t];
  const fuera = (c.claves?.[prop] || []).filter((k) => k.t < a - 1 / 120 || k.t > b + 1 / 120);
  const ks = [...fuera, ...l.map(({ t, v }) => ({ t: Math.round(t * 1e6) / 1e6, v: Math.round(v * 1e6) / 1e6, curva: 'lineal' }))].sort((x, y) => x.t - y.t);
  return { ...poner(c, ks[0].v), claves: { ...(c.claves || {}), [prop]: ks } };
}

/**
 * Pega el recorrido (recorridoEnLienzo) al clip `destino.clip` o, con `destino.mascara`, a esa máscara suya.
 * En el fotograma `f0` del montaje se queda donde está (o, con `centrar`, encima del punto) y en los demás se
 * mueve con él. `escala` y `giro`: también crece y gira. `centro` = dónde está el centro del clip sin mover
 * (partes del lienzo: en un texto, el de su recuadro). `Mtexto(clip, f)`: la matriz de la capa de un texto, si la
 * máscara es de uno. Devuelve { clip, n: fotogramas } o null si no coinciden en el tiempo.
 */
export function pegarRecorrido(p, destino, recorrido, f0, { escala = false, giro = false, centrar = false, centro = [0.5, 0.5], Mtexto = null } = {}) {
  const { w: W, h: H } = FORMATOS[p.formato];
  const c0 = p.clips.find((x) => x.id === destino.clip);
  if (!c0) return null;
  const ini = Math.round(c0.start * p.fps);
  const l = recorrido.filter((q) => q.f >= ini && q.f < ini + Math.round(c0.dur * p.fps));
  if (l.length < 2) return null;
  const ref = l.reduce((a, b) => (Math.abs(b.f - f0) < Math.abs(a.f - f0) ? b : a));
  const gs = seguidos(l.map((q) => q.g));
  const gRef = gs[l.indexOf(ref)];
  const local = (f) => (f - ini) / p.fps;
  const t = (f) => fuenteEn(c0, local(f));
  /** Dónde cae en cada fotograma lo que en `ref` estaba en C0. */
  const donde = (C0) =>
    l.map((q, i) => {
      const s = escala ? q.s / ref.s : 1;
      const g = giro ? ((gs[i] - gRef) * Math.PI) / 180 : 0;
      const [dx, dy] = centrar ? [0, 0] : [C0[0] - ref.x, C0[1] - ref.y];
      return { f: q.f, x: q.x + s * (Math.cos(g) * dx - Math.sin(g) * dy), y: q.y + s * (Math.sin(g) * dx + Math.cos(g) * dy), s, g: (g * 180) / Math.PI };
    });
  const poner = (prop) => (c, v) => ({ ...c, [prop]: v });
  if (!destino.mascara) {
    const f = fuenteEn(c0, local(ref.f));
    const v = valoresClip(c0, f);
    const pts = donde([(centro[0] + v.x) * W, (centro[1] + v.y) * H]);
    // (si seguía el zoom de la escena, lo haría dos veces)
    const { seguirEscena: _s, ...sinEscena } = c0;
    let c = { ...sinEscena, siguePunto: true };
    c = conTramo(c, 'x', pts.map((q) => ({ t: t(q.f), v: q.x / W - centro[0] })), 0.25 / W, poner('x'));
    c = conTramo(c, 'y', pts.map((q) => ({ t: t(q.f), v: q.y / H - centro[1] })), 0.25 / H, poner('y'));
    if (escala) c = conTramo(c, 'escala', pts.map((q) => ({ t: t(q.f), v: v.escala * q.s })), 0.001 * v.escala, poner('escala'));
    if (giro) c = conTramo(c, 'giro', pts.map((q) => ({ t: t(q.f), v: v.giro + q.g })), 0.05, poner('giro'));
    return { clip: c, n: l.length };
  }
  const m = c0.mascaras?.find((x) => x.id === destino.mascara);
  if (!m) return null;
  const base = reposoDe(p, c0, W, H);
  const A = (f) => matrizContenido(p, c0, local(f), W, H, Mtexto?.(c0, f) ?? null);
  const v0 = valoresMascara(c0, m, local(ref.f));
  const A0 = A(ref.f);
  const C0 = aplicar(A0, v0.x * base.bw, v0.y * base.bh);
  const eje = [Math.cos((v0.giro * Math.PI) / 180), Math.sin((v0.giro * Math.PI) / 180)];
  const E0 = aplicar(A0, v0.x * base.bw + eje[0], v0.y * base.bh + eje[1]).map((x, i) => x - C0[i]);
  const largo = Math.hypot(...E0);
  const pts = donde(C0).map((q) => {
    const Ai = invertir(A(q.f)) || invertir(A0);
    const r = (q.g * Math.PI) / 180;
    const [x, y] = aplicar(Ai, q.x, q.y);
    // Hacia dónde mira y cuánto mide en el lienzo: el recorrido manda, no el zoom del clip que la lleva.
    const [ex, ey] = [q.s * (Math.cos(r) * E0[0] - Math.sin(r) * E0[1]), q.s * (Math.sin(r) * E0[0] + Math.cos(r) * E0[1])];
    const [bx, by] = aplicar(Ai, q.x + ex / largo, q.y + ey / largo);
    return { t: t(q.f), x: x / base.bw, y: y / base.bh, s: Math.hypot(bx - x, by - y) * largo, g: (Math.atan2(by - y, bx - x) * 180) / Math.PI };
  });
  const props = (k) => propMascara(m, k);
  const enMascara = (k) => (c, v) => ({ ...c, mascaras: c.mascaras.map((x) => (x.id === m.id ? { ...x, v: { ...x.v, [k]: v } } : x)) });
  const pone = (c, k, tol, val) => conTramo(c, props(k), pts.map((q, i) => ({ t: q.t, v: val(q, i) })), tol, enMascara(k));
  let c = pone(c0, 'x', 0.25 / base.bw, (q) => q.x);
  c = pone(c, 'y', 0.25 / base.bh, (q) => q.y);
  // (sin seguir la escala ni el giro, el tamaño de la máscara en el clip no se toca)
  if (escala) {
    c = pone(c, 'ancho', 0.001 * v0.ancho, (q) => v0.ancho * q.s);
    c = pone(c, 'alto', 0.001 * v0.alto, (q) => v0.alto * q.s);
  }
  if (giro) {
    const g = seguidos(pts.map((q) => q.g));
    const vuelta = v0.giro - g[l.indexOf(ref)];
    c = pone(c, 'giro', 0.05, (_, i) => g[i] + vuelta);
  }
  return { clip: c, n: l.length };
}
function valoresClip(c, f) {
  const v = (k, de) => valorEn(c, k, f) ?? de;
  return { x: v('x', 0), y: v('y', 0), escala: v('escala', 1), giro: v('giro', 0) };
}
