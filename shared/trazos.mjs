// Curvas de los diseños (shared/lamina.mjs): la figura de cada nodo como tramos de Bézier, y con eso todo lo
// demás (el `d` del SVG, su caja exacta, si un punto cae dentro, cortarla para que se dibuje sola). Una sola
// geometría para lo que se pinta, lo que se toca con el ratón y lo que se exporta.
//
// Un trazo es { cerrado, s: [[x0, y0, x1, y1, x2, y2, x3, y3], …] }: cada tramo, una cúbica. Las rectas también lo
// son, con los tiradores en la propia recta.

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const K = 0.5522847498307936; // cuarto de círculo con una cúbica

// ── Matrices 2D [a, b, c, d, e, f], como las de CSS y SVG ─────────────
export const ID2 = [1, 0, 0, 1, 0, 0];
export const por = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const punto = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** Un desplazamiento (sin el sitio). */
export const vector = (m, x, y) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
export function inversa(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return ID2;
  const [a, b, c, d] = [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

// ── Tramos ────────────────────────────────────────────────────────────
export const recta = (x0, y0, x1, y1) => [x0, y0, x0 + (x1 - x0) / 3, y0 + (y1 - y0) / 3, x0 + ((x1 - x0) * 2) / 3, y0 + ((y1 - y0) * 2) / 3, x1, y1];
export function esRecta(s) {
  const [dx, dy] = [s[6] - s[0], s[7] - s[1]];
  const L = Math.hypot(dx, dy) || 1;
  return Math.abs((s[2] - s[0]) * dy - (s[3] - s[1]) * dx) / L < 1e-6 && Math.abs((s[4] - s[0]) * dy - (s[5] - s[1]) * dx) / L < 1e-6;
}
export function enTramo(s, t) {
  const w = 1 - t;
  const [a, b, c, d] = [w * w * w, 3 * w * w * t, 3 * w * t * t, t * t * t];
  return [a * s[0] + b * s[2] + c * s[4] + d * s[6], a * s[1] + b * s[3] + c * s[5] + d * s[7]];
}
/** Un tramo partido en `t` (juntos dibujan lo mismo). */
export function partirTramo(s, t) {
  const m = (a, b) => a + (b - a) * t;
  const [ax, ay, bx, by, cx, cy] = [m(s[0], s[2]), m(s[1], s[3]), m(s[2], s[4]), m(s[3], s[5]), m(s[4], s[6]), m(s[5], s[7])];
  const [dx, dy, ex, ey] = [m(ax, bx), m(ay, by), m(bx, cx), m(by, cy)];
  const [fx, fy] = [m(dx, ex), m(dy, ey)];
  return [[s[0], s[1], ax, ay, dx, dy, fx, fy], [fx, fy, ex, ey, cx, cy, s[6], s[7]]];
}
/** Hacia dónde va el trazo en un extremo de un tramo (unitario). `fin` = el final. */
export function direccion(s, fin) {
  const p = [[s[0], s[1]], [s[2], s[3]], [s[4], s[5]], [s[6], s[7]]];
  if (fin) p.reverse();
  for (let i = 1; i < 4; i++) {
    const [dx, dy] = [p[i][0] - p[0][0], p[i][1] - p[0][1]];
    const L = Math.hypot(dx, dy);
    if (L > 1e-6) return fin ? [-dx / L, -dy / L] : [dx / L, dy / L];
  }
  return [1, 0];
}
/** Puntos seguidos de un tramo (sin el primero), con más donde hace falta. */
function aplanar(s) {
  if (esRecta(s)) return [[s[6], s[7]]];
  const L = Math.hypot(s[2] - s[0], s[3] - s[1]) + Math.hypot(s[4] - s[2], s[5] - s[3]) + Math.hypot(s[6] - s[4], s[7] - s[5]);
  const n = lim(Math.ceil(Math.sqrt(L) * 1.2), 6, 48);
  return Array.from({ length: n }, (_, i) => enTramo(s, (i + 1) / n));
}
const largoTramo = (s) => {
  let [x, y, L] = [s[0], s[1], 0];
  for (const [a, b] of aplanar(s)) {
    L += Math.hypot(a - x, b - y);
    [x, y] = [a, b];
  }
  return L;
};
export const contorno = (t) => (t.s.length ? [[t.s[0][0], t.s[0][1]], ...t.s.flatMap(aplanar)] : []);
export const largo = (trazos) => trazos.reduce((a, t) => a + t.s.reduce((b, s) => b + largoTramo(s), 0), 0);

// ── Figuras (en su caja: 0 … w, 0 … h) ────────────────────────────────
/** Los cuatro radios de un rectángulo, encogidos a la vez si no caben (como hace CSS). */
export function radiosQueCaben(radio, w, h) {
  const r = Array.isArray(radio) ? radio.map((x) => Math.max(0, x || 0)) : [radio, radio, radio, radio].map((x) => Math.max(0, x || 0));
  const f = Math.min(1, ...[[w, r[0] + r[1]], [h, r[1] + r[2]], [w, r[2] + r[3]], [h, r[3] + r[0]]].map(([t, s]) => (s > 0 ? t / s : 1)));
  return r.map((x) => x * f);
}
export function trazoRect(w, h, radio = 0) {
  const [a, b, c, d] = radiosQueCaben(radio, w, h);
  const s = [];
  const lado = (x0, y0, x1, y1) => (Math.abs(x1 - x0) + Math.abs(y1 - y0) > 1e-9 || !(a + b + c + d)) && s.push(recta(x0, y0, x1, y1));
  const q = 1 - K;
  lado(a, 0, w - b, 0);
  if (b) s.push([w - b, 0, w - b * q, 0, w, b * q, w, b]);
  lado(w, b, w, h - c);
  if (c) s.push([w, h - c, w, h - c * q, w - c * q, h, w - c, h]);
  lado(w - c, h, d, h);
  if (d) s.push([d, h, d * q, h, 0, h - d * q, 0, h - d]);
  lado(0, h - d, 0, a);
  if (a) s.push([0, a, 0, a * q, a * q, 0, a, 0]);
  return [{ cerrado: true, s }];
}
/** Arco de una elipse: de `ini` a `ini + barre` grados (0 = derecha, en el sentido de las agujas). */
function arco(cx, cy, rx, ry, ini, barre) {
  const n = Math.max(1, Math.ceil(Math.abs(barre) / 90 - 1e-9));
  const paso = ((barre / n) * Math.PI) / 180;
  const k = (4 / 3) * Math.tan(paso / 4);
  const s = [];
  for (let i = 0; i < n; i++) {
    const a = (ini * Math.PI) / 180 + paso * i;
    const b = a + paso;
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    s.push([cx + rx * ca, cy + ry * sa, cx + rx * (ca - k * sa), cy + ry * (sa + k * ca), cx + rx * (cb + k * sb), cy + ry * (sb - k * cb), cx + rx * cb, cy + ry * sb]);
  }
  return s;
}
const alReves = (s) => s.map((t) => [t[6], t[7], t[4], t[5], t[2], t[3], t[0], t[1]]).reverse();
/** Elipse entera, porción (`barre` < 360) o anillo (`hueco` 0-1). */
export function trazoElipse(w, h, { ini = 0, barre = 360, hueco = 0 } = {}) {
  const [rx, ry] = [w / 2, h / 2];
  const entera = Math.abs(barre) >= 359.999;
  const fuera = arco(rx, ry, rx, ry, ini, entera ? 360 : barre);
  const dentro = hueco > 0 ? alReves(arco(rx, ry, rx * hueco, ry * hueco, ini, entera ? 360 : barre)) : null;
  if (entera) return [{ cerrado: true, s: fuera }, ...(dentro ? [{ cerrado: true, s: dentro }] : [])];
  const p = fuera[0];
  const u = fuera[fuera.length - 1];
  if (!dentro) return [{ cerrado: true, s: [...fuera, recta(u[6], u[7], rx, ry), recta(rx, ry, p[0], p[1])] }];
  const [d0, d1] = [dentro[0], dentro[dentro.length - 1]];
  return [{ cerrado: true, s: [...fuera, recta(u[6], u[7], d0[0], d0[1]), ...dentro, recta(d1[6], d1[7], p[0], p[1])] }];
}
/** Polígono con las esquinas redondeadas. */
export function redondeado(pts, radio) {
  const n = pts.length;
  if (!(radio > 0.01)) return [{ cerrado: true, s: pts.map((p, i) => recta(p[0], p[1], pts[(i + 1) % n][0], pts[(i + 1) % n][1])) }];
  const esq = pts.map((p, i) => {
    const [a, b] = [pts[(i + n - 1) % n], pts[(i + 1) % n]];
    const u = [a[0] - p[0], a[1] - p[1]];
    const v = [b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [Math.hypot(...u) || 1, Math.hypot(...v) || 1];
    const cos = lim((u[0] * v[0] + u[1] * v[1]) / (lu * lv), -1, 1);
    const ang = Math.acos(cos);
    const tan = Math.tan(ang / 2) || 1e-6;
    const t = Math.min(radio / tan, lu / 2, lv / 2); // lo que se come de cada lado
    const r = t * tan;
    const k = ((4 / 3) * Math.tan((Math.PI - ang) / 4) * r) / (t || 1);
    const [pa, pb] = [[p[0] + (u[0] / lu) * t, p[1] + (u[1] / lu) * t], [p[0] + (v[0] / lv) * t, p[1] + (v[1] / lv) * t]];
    return { pa, pb, s: [...pa, pa[0] + (p[0] - pa[0]) * k, pa[1] + (p[1] - pa[1]) * k, pb[0] + (p[0] - pb[0]) * k, pb[1] + (p[1] - pb[1]) * k, ...pb] };
  });
  const s = [];
  esq.forEach((e, i) => {
    s.push(e.s);
    const q = esq[(i + 1) % n];
    if (Math.hypot(q.pa[0] - e.pb[0], q.pa[1] - e.pb[1]) > 1e-6) s.push(recta(...e.pb, ...q.pa));
  });
  return [{ cerrado: true, s }];
}
export function puntosPoligono(w, h, lados) {
  return Array.from({ length: lados }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / lados;
    return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)];
  });
}
export function puntosEstrella(w, h, puntas, interior) {
  return Array.from({ length: puntas * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / puntas;
    const r = i % 2 ? interior : 1;
    return [w / 2 + (w / 2) * r * Math.cos(a), h / 2 + (h / 2) * r * Math.sin(a)];
  });
}
/** Puntos de la pluma (partes de la caja, con sus tiradores) a tramos. */
export function trazosPluma(trazos, w, h) {
  return trazos.map(({ cerrado, puntos }) => {
    const s = [];
    const n = cerrado ? puntos.length : puntos.length - 1;
    for (let i = 0; i < n; i++) {
      const [a, b] = [puntos[i], puntos[(i + 1) % puntos.length]];
      const recto = !a.bx && !a.by && !b.ax && !b.ay;
      s.push(recto ? recta(a.x * w, a.y * h, b.x * w, b.y * h) : [a.x * w, a.y * h, (a.x + a.bx) * w, (a.y + a.by) * h, (b.x + b.ax) * w, (b.y + b.ay) * h, b.x * w, b.y * h]);
    }
    return { cerrado: !!cerrado, s };
  });
}

// ── Lo que se saca de los tramos ──────────────────────────────────────
const f = (x) => String(Math.round(x * 1000) / 1000);
/** El atributo `d` del SVG. */
export function aD(trazos) {
  return trazos
    .filter((t) => t.s.length)
    .map((t) => {
      let d = `M${f(t.s[0][0])} ${f(t.s[0][1])}`;
      t.s.forEach((s, i) => {
        if (esRecta(s)) d += t.cerrado && i === t.s.length - 1 ? '' : `L${f(s[6])} ${f(s[7])}`;
        else d += `C${s.slice(2).map(f).join(' ')}`;
      });
      return d + (t.cerrado ? 'Z' : '');
    })
    .join('');
}
/** Caja exacta de la curva: { x, y, w, h }, o null sin tramos. */
export function cajaTrazos(trazos) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const ve = (x, y) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const t of trazos)
    for (const s of t.s) {
      ve(s[0], s[1]);
      ve(s[6], s[7]);
      if (esRecta(s)) continue;
      for (const e of [0, 1]) {
        // Donde la derivada de ese eje se hace cero.
        const [p0, p1, p2, p3] = [s[e], s[e + 2], s[e + 4], s[e + 6]];
        const a = -p0 + 3 * p1 - 3 * p2 + p3;
        const b = 2 * (p0 - 2 * p1 + p2);
        const c = p1 - p0;
        const rs = Math.abs(a) < 1e-9 ? (Math.abs(b) < 1e-9 ? [] : [-c / b]) : (() => { const D = b * b - 4 * a * c; return D < 0 ? [] : [(-b + Math.sqrt(D)) / (2 * a), (-b - Math.sqrt(D)) / (2 * a)]; })();
        for (const r of rs) if (r > 0 && r < 1) ve(...enTramo(s, r));
      }
    }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** ¿Está el punto dentro? (par-impar, como se rellena). Lo abierto se cierra con una recta. */
export function dentroDe(trazos, x, y) {
  let si = false;
  for (const t of trazos) {
    const p = contorno(t);
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) si = !si;
  }
  return si;
}
export function distSegmento(x, y, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const L = dx * dx + dy * dy;
  const t = L ? lim(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1) : 0;
  return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
}
/** Lo lejos que queda un punto de la línea. */
export function distancia(trazos, x, y) {
  let d = Infinity;
  for (const t of trazos) {
    const p = contorno(t);
    for (let i = 1; i < p.length; i++) d = Math.min(d, distSegmento(x, y, p[i - 1], p[i]));
  }
  return d;
}
/** Dónde de un tramo cae más cerca un punto: { t, d }. */
export function cercaDeTramo(s, x, y) {
  let mejor = { t: 0, d: Infinity };
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const [a, b] = enTramo(s, i / N);
    const d = Math.hypot(a - x, b - y);
    if (d < mejor.d) mejor = { t: i / N, d };
  }
  for (let paso = 1 / N; paso > 1e-4; paso /= 2)
    for (const t of [mejor.t - paso, mejor.t + paso]) {
      if (t < 0 || t > 1) continue;
      const [a, b] = enTramo(s, t);
      const d = Math.hypot(a - x, b - y);
      if (d < mejor.d) mejor = { t, d };
    }
  return mejor;
}
/**
 * La parte del dibujo que va de `u0` a `u1` (0-1 de todo lo que mide), para que se dibuje sola: los tramos
 * enteros que caben y los de los bordes partidos por donde toca.
 */
export function cortar(trazos, u0, u1) {
  if (u0 <= 0 && u1 >= 1) return trazos;
  const total = largo(trazos);
  const [a, b] = [lim(u0, 0, 1) * total, lim(u1, 0, 1) * total];
  if (b - a < 1e-6) return [];
  const out = [];
  let L = 0;
  for (const t of trazos) {
    const s = [];
    let entero = true;
    for (const x of t.s) {
      const l = largoTramo(x);
      const [d0, d1] = [Math.max(0, a - L), Math.min(l, b - L)];
      L += l;
      if (d1 - d0 <= 1e-9 && l > 0) {
        entero = false;
        continue;
      }
      let y = x;
      if (d1 < l - 1e-9) {
        y = partirTramo(y, enLargo(y, d1))[0];
        entero = false;
      }
      if (d0 > 1e-9) {
        y = partirTramo(y, enLargo(y, d0))[1];
        entero = false;
      }
      s.push(y);
    }
    if (s.length) out.push({ cerrado: t.cerrado && entero, s });
  }
  return out;
}
/** En qué `t` de un tramo se lleva recorrido `d`. */
function enLargo(s, d) {
  const N = 64;
  let [x, y, L] = [s[0], s[1], 0];
  for (let i = 1; i <= N; i++) {
    const [a, b] = enTramo(s, i / N);
    const l = Math.hypot(a - x, b - y);
    if (L + l >= d) return (i - 1 + (l ? (d - L) / l : 0)) / N;
    L += l;
    [x, y] = [a, b];
  }
  return 1;
}

// ── Puntas de flecha ──────────────────────────────────────────────────
export const PUNTAS = ['ninguna', 'flecha', 'triangulo', 'circulo', 'barra'];
/** Lo que mide una punta con ese grosor de línea. */
export const tamPunta = (tipo, g) => (tipo === 'circulo' ? 3 * g : tipo === 'triangulo' ? 3.6 * g + 2 : 3.4 * g + 4);
/**
 * Las puntas de los extremos de un trazo abierto: los tramos ya acortados (la línea no asoma por la punta) y
 * lo que hay que pintar encima: [{ d, relleno }].
 */
export function conPuntas(trazos, ini, fin, g) {
  const abiertos = trazos.filter((t) => !t.cerrado && t.s.length);
  if (!abiertos.length || ((!ini || ini === 'ninguna') && (!fin || fin === 'ninguna'))) return { trazos, puntas: [] };
  const puntas = [];
  const poner = (tipo, [x, y], [dx, dy]) => {
    const T = tamPunta(tipo, g);
    const q = (a, b) => `${f(x - dx * a - dy * b)} ${f(y - dy * a + dx * b)}`;
    if (tipo === 'flecha') puntas.push({ d: `M${q(T, T * 0.8)}L${q(0, 0)}L${q(T, -T * 0.8)}`, relleno: false });
    else if (tipo === 'triangulo') puntas.push({ d: `M${q(0, 0)}L${q(T, T * 0.58)}L${q(T, -T * 0.58)}Z`, relleno: true });
    else if (tipo === 'barra') puntas.push({ d: `M${q(0, T * 0.7)}L${q(0, -T * 0.7)}`, relleno: false });
    else if (tipo === 'circulo') puntas.push({ d: `M${q(0, 0)}A${f(T / 2)} ${f(T / 2)} 0 1 1 ${q(T, 0)}A${f(T / 2)} ${f(T / 2)} 0 1 1 ${q(0, 0)}Z`, relleno: true });
  };
  const quita = (tipo) => (tipo === 'triangulo' ? tamPunta(tipo, g) * 0.9 : tipo === 'circulo' ? tamPunta(tipo, g) * 0.6 : tipo === 'flecha' ? g * 0.6 : 0);
  const p = abiertos[0];
  const u = abiertos[abiertos.length - 1];
  const L = largo([p]);
  if (ini && ini !== 'ninguna') {
    const d = direccion(p.s[0], false);
    poner(ini, [p.s[0][0], p.s[0][1]], [-d[0], -d[1]]);
  }
  const s = u.s[u.s.length - 1];
  if (fin && fin !== 'ninguna') poner(fin, [s[6], s[7]], direccion(s, true));
  if (abiertos.length > 1 || trazos.length > 1) return { trazos, puntas };
  const c0 = lim(quita(ini) / (L || 1), 0, 0.5);
  return { trazos: cortar([p], c0, 1 - lim(quita(fin) / (L || 1), 0, 0.5)), puntas };
}
