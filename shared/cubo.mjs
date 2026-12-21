// LUT 3D .cube: lectura y la interpolación tetraédrica de lut3d de ffmpeg (vf_lut3d.c), la misma
// que hace el shader de la vista previa (src/lutVivo.ts). Aquí en JS para poder probarla.

/**
 * Lee un .cube (TITLE, LUT_3D_SIZE, DOMAIN_MIN/MAX y las filas «r g b», el rojo varía más rápido).
 * @returns {{n: number, datos: Float32Array, min: number[], max: number[]} | null}
 */
export function leerCubo(txt) {
  let n = 0;
  let min = [0, 0, 0];
  let max = [1, 1, 1];
  const v = [];
  for (const linea of String(txt).split(/\r?\n/)) {
    const l = linea.trim();
    if (!l || l.startsWith('#') || l.startsWith('TITLE')) continue;
    const p = l.split(/\s+/);
    if (p[0] === 'LUT_3D_SIZE') n = Number(p[1]);
    else if (p[0] === 'DOMAIN_MIN') min = [Number(p[1]), Number(p[2]), Number(p[3])];
    else if (p[0] === 'DOMAIN_MAX') max = [Number(p[1]), Number(p[2]), Number(p[3])];
    else if (/^[-+.\d]/.test(p[0]) && p.length >= 3) v.push(Number(p[0]), Number(p[1]), Number(p[2]));
  }
  if (!n || n < 2 || v.length !== n * n * n * 3 || v.some((x) => !Number.isFinite(x))) return null;
  return { n, datos: new Float32Array(v), min, max };
}

/** Color [r, g, b] (0-1) por el cubo, tetraédrica como ffmpeg. */
export function aplicarCubo(c, [r, g, b]) {
  const n1 = c.n - 1;
  const s = [r, g, b].map((x, i) => Math.min(n1, Math.max(0, ((x - c.min[i]) * n1) / (c.max[i] - c.min[i]))));
  const a = s.map(Math.floor);
  const e = a.map((x) => Math.min(x + 1, n1));
  const d = s.map((x, i) => x - a[i]);
  const L = (ir, ig, ib) => {
    const k = 3 * (ir + c.n * (ig + c.n * ib));
    return [c.datos[k], c.datos[k + 1], c.datos[k + 2]];
  };
  const mezcla = (pares) => [0, 1, 2].map((q) => pares.reduce((t, [w, v]) => t + w * v[q], 0));
  const c000 = L(a[0], a[1], a[2]);
  const c111 = L(e[0], e[1], e[2]);
  const [dr, dg, db] = d;
  if (dr > dg) {
    if (dg > db) return mezcla([[1 - dr, c000], [dr - dg, L(e[0], a[1], a[2])], [dg - db, L(e[0], e[1], a[2])], [db, c111]]);
    if (dr > db) return mezcla([[1 - dr, c000], [dr - db, L(e[0], a[1], a[2])], [db - dg, L(e[0], a[1], e[2])], [dg, c111]]);
    return mezcla([[1 - db, c000], [db - dr, L(a[0], a[1], e[2])], [dr - dg, L(e[0], a[1], e[2])], [dg, c111]]);
  }
  if (db > dg) return mezcla([[1 - db, c000], [db - dg, L(a[0], a[1], e[2])], [dg - dr, L(a[0], e[1], e[2])], [dr, c111]]);
  if (db > dr) return mezcla([[1 - dg, c000], [dg - db, L(a[0], e[1], a[2])], [db - dr, L(a[0], e[1], e[2])], [dr, c111]]);
  return mezcla([[1 - dg, c000], [dg - dr, L(a[0], e[1], a[2])], [dr - db, L(e[0], e[1], a[2])], [db, c111]]);
}
