// Medios incluidos: colores lisos, degradados y texturas (grano, papel, ruido suave, viñeta,
// destellos de luz) hechos por código. En el proyecto son un medio de tipo imagen sin archivo: su
// dibujo sale de `medio.incluido` ({ tipo, …ajustes }), así que no se pierden al mover el proyecto
// de sitio ni de Mac. El PNG que ven el visor y la exportación lo pinta `pintarIncluido` cuando hace
// falta (electron/incluidos.mjs) y es el mismo en los dos.
//
// `medio.clave` sale de sus ajustes: al cambiarlos cambia la clave y todo lo guardado con la de
// antes (miniaturas, trozos exportados) deja de valer solo.
import { clipsDeOtras, FORMATOS } from './modelo.mjs';
import { mediosDeGrafico } from './lamina.mjs';

const VERSION = 1; // súbela si cambia el dibujo de alguno: rehace lo guardado
const pct = (v) => `${Math.round(v * 100)} %`;
const num = (k, n, min, max, paso, fmt = pct, ayuda = undefined) => ({ t: 'num', k, n, min, max, paso, fmt, ayuda });
const col = (k, n) => ({ t: 'color', k, n });
const OPACIDAD = num('opacidad', 'Opacidad', 0, 1, 0.01);
const TAMANO = num('tamano', 'Tamaño', 0.25, 4, 0.05, (v) => `×${v.toFixed(2).replace('.', ',')}`);
const SEMILLA = { t: 'semilla', k: 'semilla', n: 'Otra variación' };

/** Cada tipo con lo de fábrica y lo que se puede cambiar en el inspector. */
export const INCLUIDOS = {
  color: { nombre: 'Color liso', de: { color: '#1C1C1F', opacidad: 1 }, campos: [col('color', 'Color'), OPACIDAD] },
  degradado: {
    nombre: 'Degradado',
    de: { color: '#FF7A1A', color2: '#7A1FA2', forma: 'lineal', angulo: 160, opacidad: 1 },
    campos: [col('color', 'De'), col('color2', 'A'), { t: 'forma', k: 'forma', n: 'Forma' }, num('angulo', 'Ángulo', 0, 360, 1, (v) => `${Math.round(v)}°`), OPACIDAD],
  },
  grano: {
    nombre: 'Grano',
    de: { intensidad: 0.35, tamano: 1, vivo: true, semilla: 1, opacidad: 1 },
    campos: [num('intensidad', 'Intensidad', 0, 1, 0.01), TAMANO, { t: 'casilla', k: 'vivo', n: 'Se mueve (como el de la película)' }, SEMILLA],
  },
  papel: { nombre: 'Papel', de: { color: '#EFE7D8', intensidad: 0.5, tamano: 1, semilla: 1, opacidad: 1 }, campos: [col('color', 'Color'), num('intensidad', 'Relieve', 0, 1, 0.01), TAMANO, OPACIDAD, SEMILLA] },
  ruido: {
    nombre: 'Ruido suave',
    de: { color: '#1B2A4A', color2: '#5B7FB8', tamano: 1, contraste: 0.5, semilla: 1, opacidad: 1 },
    campos: [col('color', 'De'), col('color2', 'A'), num('contraste', 'Contraste', 0, 1, 0.01), TAMANO, OPACIDAD, SEMILLA],
  },
  vineta: { nombre: 'Viñeta', de: { color: '#000000', intensidad: 0.75, abierta: 0.45, opacidad: 1 }, campos: [col('color', 'Color'), num('intensidad', 'Intensidad', 0, 1, 0.01), num('abierta', 'Centro limpio', 0, 0.95, 0.01)] },
  // No pinta nada: sus efectos se aplican a lo que tiene debajo (shared/pila.mjs).
  ajuste: { nombre: 'Capa de ajuste', de: { opacidad: 0 }, campos: [] },
  destellos: {
    nombre: 'Destellos de luz',
    de: { color: '#FF7A2A', color2: '#FFE7C2', intensidad: 0.8, tamano: 1, vivo: true, semilla: 1, opacidad: 1 },
    campos: [col('color', 'Luz'), col('color2', 'Centro'), num('intensidad', 'Intensidad', 0, 1, 0.01), TAMANO, { t: 'casilla', k: 'vivo', n: 'Se mueven despacio' }, SEMILLA],
  },
};

/** Lo que sale en Medios › Incluidos: cada tipo con algunos ajustes ya puestos. */
export const GALERIA_INCLUIDOS = [
  { titulo: 'Colores', items: [['Negro', '#000000'], ['Blanco', '#FFFFFF'], ['Grafito', '#1C1C1F'], ['Azul', '#1E78FF'], ['Naranja', '#FF7A1A'], ['Crema', '#EFE7D8']].map(([nombre, color]) => ({ nombre, d: { tipo: 'color', color } })) },
  {
    titulo: 'Degradados',
    items: [
      ['Atardecer', '#FF7A1A', '#7A1FA2', 'lineal', 160],
      ['Noche', '#0B1026', '#2B4C9B', 'lineal', 180],
      ['Mar', '#0FA3B1', '#0B3C5D', 'lineal', 180],
      ['Melocotón', '#FFE1C6', '#FF9E80', 'lineal', 135],
      ['Grafito', '#3A3A42', '#0E0E11', 'radial', 0],
      ['Foco', '#FFFFFF', '#BFC4CE', 'radial', 0],
    ].map(([nombre, color, color2, forma, angulo]) => ({ nombre, d: { tipo: 'degradado', color, color2, forma, angulo } })),
  },
  { titulo: 'Ajuste', items: [{ nombre: 'Capa de ajuste', d: { tipo: 'ajuste' } }] },
  { titulo: 'Texturas', items: ['grano', 'papel', 'ruido', 'vineta', 'destellos'].map((tipo) => ({ nombre: INCLUIDOS[tipo].nombre, d: { tipo } })) },
];

const HEX = /^#[0-9a-f]{6}$/i;
/**
 * Los ajustes de un incluido, completos y dentro de sus límites.
 * @returns {any}
 */
export function cfgIncluido(d) {
  const tipo = INCLUIDOS[d?.tipo] ? d.tipo : 'color';
  const def = INCLUIDOS[tipo];
  const out = { tipo };
  for (const [k, v0] of Object.entries(def.de)) {
    const v = d?.[k];
    const campo = def.campos.find((x) => x.k === k);
    if (k === 'forma') out[k] = v === 'radial' ? 'radial' : v === 'lineal' ? 'lineal' : v0;
    else if (typeof v0 === 'string') out[k] = HEX.test(v) ? v.toUpperCase() : v0;
    else if (typeof v0 === 'boolean') out[k] = typeof v === 'boolean' ? v : v0;
    else if (!Number.isFinite(v)) out[k] = v0;
    else out[k] = campo?.t === 'num' ? Math.max(campo.min, Math.min(campo.max, v)) : k === 'opacidad' ? Math.max(0, Math.min(1, v)) : v;
  }
  return out;
}

/** ¿Deja ver lo que tiene debajo? */
export const translucido = (m) => !!m?.incluido && (['grano', 'vineta', 'destellos'].includes(m.incluido.tipo) || (m.incluido.opacidad ?? 1) < 1);

function huella(txt) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < txt.length; i++) {
    a = Math.imul(a ^ txt.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ txt.charCodeAt(i), 1597334677);
  }
  return ((a ^ (b >>> 13)) >>> 0).toString(16).padStart(8, '0') + ((b ^ (a >>> 16)) >>> 0).toString(16).padStart(8, '0');
}

/**
 * El medio (tipo imagen, del tamaño del lienzo) de un incluido.
 * @param {string} [nombre]
 */
export function medioIncluido(d, formato, nombre) {
  const c = cfgIncluido(d);
  const { w, h } = FORMATOS[formato];
  return { ruta: '', nombre: nombre || INCLUIDOS[c.tipo].nombre, tipo: 'imagen', duracion: 5, ancho: w, alto: h, fps: 0, audio: false, codec: '', log: false, clave: `incluido-${huella(JSON.stringify([VERSION, c, w, h]))}`, incluido: c };
}

/**
 * El proyecto con unos ajustes nuevos en los incluidos de los clips `ids`. Un medio que también usan
 * otros clips no se toca: estos pasan a tener el suyo (cambiar el color de uno no cambia los demás).
 * `nuevoId` = función que da un id libre.
 */
export function editarIncluidos(p, ids, cambios, nuevoId) {
  const suyos = new Set(ids);
  const medios = { ...p.medios };
  const cambiado = new Map(); // medio de antes → medio de ahora
  let algo = false;
  const clips = p.clips.map((c) => {
    const m = p.medios[c.medio];
    if (!suyos.has(c.id) || !m?.incluido) return c;
    if (!cambiado.has(c.medio)) {
      const n = medioIncluido({ ...m.incluido, ...cambios }, p.formato, m.nombre);
      const deOtros = p.clips.some((x) => x.medio === c.medio && !suyos.has(x.id)) || clipsDeOtras(p).some((x) => x.medio === c.medio);
      const id = deOtros ? nuevoId('m') : c.medio;
      medios[id] = n;
      cambiado.set(c.medio, id);
      algo ||= n.clave !== m.clave;
    }
    const id = cambiado.get(c.medio);
    return id === c.medio ? c : { ...c, medio: id };
  });
  return algo ? { ...p, medios, clips } : p;
}

/** Los incluidos, del tamaño del lienzo del proyecto (al cambiar de 9:16 a 16:9, un degradado se vuelve a hacer entero). */
export function incluidosAlFormato(p) {
  const { w, h } = FORMATOS[p.formato] ?? {};
  let medios = null;
  for (const [id, m] of Object.entries(p.medios || {})) {
    if (!m.incluido || !w || (m.ancho === w && m.alto === h)) continue;
    medios ??= { ...p.medios };
    medios[id] = medioIncluido(m.incluido, p.formato, m.nombre);
  }
  return medios ? { ...p, medios } : p;
}

/** Sin los incluidos que ya no usa ningún clip (al poner otro: no se amontonan en el proyecto). */
export function sinIncluidosSueltos(p) {
  const todos = [...p.clips, ...clipsDeOtras(p)];
  const usados = new Set(todos.map((c) => c.medio));
  for (const c of todos) for (const id of mediosDeGrafico(c.grafico)) usados.add(id);
  const fuera = Object.keys(p.medios).filter((id) => p.medios[id].incluido && !usados.has(id));
  if (!fuera.length) return p;
  const medios = { ...p.medios };
  for (const id of fuera) delete medios[id];
  return { ...p, medios };
}

// ── Lo que se mueve ───────────────────────────────────────────────────
const azar = (i, j, s) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const estaVivo = (m) => !!m?.incluido?.vivo && ['grano', 'destellos'].includes(m.incluido.tipo);

/**
 * Cuánto se corre y crece un incluido «vivo» en el segundo `local` del clip, en fracciones de su
 * tamaño: { s, dx, dy }. El grano salta en cada fotograma; los destellos van despacio. Con lo que
 * crece nunca se le ve el borde. Solo depende del fotograma: el visor y la exportación dan lo mismo.
 */
export function vaivenIncluido(m, local, fps) {
  const f = Math.floor(local * fps + 1e-4);
  if (m.incluido.tipo === 'grano') return { s: 1.12, dx: (azar(f, 1, 7) - 0.5) * 0.11, dy: (azar(f, 2, 7) - 0.5) * 0.11 };
  const t = f / fps;
  const k = m.incluido.semilla * 1.7;
  return { s: 1.4, dx: 0.12 * Math.sin(t * 0.55 + k) + 0.05 * Math.sin(t * 1.3 + 2 * k), dy: 0.1 * Math.sin(t * 0.43 + 3 * k) + 0.05 * Math.sin(t * 1.1) };
}

// ── Dibujo ────────────────────────────────────────────────────────────
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lim = (x) => Math.max(0, Math.min(1, x));
const suave = (x) => {
  const u = lim(x);
  return u * u * (3 - 2 * u);
};

/** Ruido de valor (0-1) de celda `cw × ch` px, w × h. */
function ruido(w, h, cw, ch, s) {
  const nx = Math.ceil(w / cw) + 2;
  const ny = Math.ceil(h / ch) + 2;
  const red = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) red[j * nx + i] = azar(i, j, s);
  const out = new Float32Array(w * h);
  const xi = new Int32Array(w);
  const xf = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    xi[x] = Math.floor(x / cw);
    xf[x] = suave(x / cw - xi[x]);
  }
  for (let y = 0; y < h; y++) {
    const j = Math.floor(y / ch);
    const v = suave(y / ch - j);
    const [a, b] = [j * nx, (j + 1) * nx];
    for (let x = 0; x < w; x++) {
      const i = xi[x];
      const u = xf[x];
      const p = red[a + i] + (red[a + i + 1] - red[a + i]) * u;
      const q = red[b + i] + (red[b + i + 1] - red[b + i]) * u;
      out[y * w + x] = p + (q - p) * v;
    }
  }
  return out;
}
/** Varias octavas de ruido, de celda `c` px hacia abajo (0-1, centrado en 0,5). */
function nubes(w, h, c, s, octavas) {
  const out = new Float32Array(w * h);
  let [a, suma] = [1, 0];
  for (let o = 0; o < octavas && c >= 1; o++, c /= 2, a /= 2) {
    const r = ruido(w, h, c, c, s + o * 13);
    for (let i = 0; i < out.length; i++) out[i] += r[i] * a;
    suma += a;
  }
  for (let i = 0; i < out.length; i++) out[i] /= suma;
  return out;
}

/** Avance (0-1) de un degradado en el centro de cada píxel: el mismo que linear-gradient y radial-gradient de CSS. */
export function avanceDegradado({ forma, angulo }, w, h) {
  if (forma === 'radial') {
    const R = Math.hypot(w / 2, h / 2);
    return (x, y) => Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) / R;
  }
  const a = (angulo * Math.PI) / 180;
  const [sx, sy] = [Math.sin(a), -Math.cos(a)];
  const L = Math.abs(w * sx) + Math.abs(h * sy);
  return (x, y) => ((x + 0.5 - w / 2) * sx + (y + 0.5 - h / 2) * sy) / L + 0.5;
}
/** El mismo degradado para el visor. */
export const cssDegradado = ({ forma, angulo, color, color2 }) => (forma === 'radial' ? `radial-gradient(circle farthest-corner at 50% 50%, ${color}, ${color2})` : `linear-gradient(${angulo}deg, ${color}, ${color2})`);

/** El incluido pintado a w × h: RGBA de 8 bits (sin premultiplicar). */
export function pintarIncluido(d0, w, h) {
  const d = cfgIncluido(d0);
  const out = new Uint8ClampedArray(w * h * 4);
  const K = Math.min(w, h) / 1080;
  const A = d.opacidad * 255;
  const [r1, g1, b1] = rgb(d.color || '#000000');
  const [r2, g2, b2] = rgb(d.color2 || '#000000');
  // Medio nivel de azar: sin él, un degradado suave sale a franjas.
  const trama = (x, y) => azar(x, y, 99) - 0.5;
  const pon = (i, r, g, b, a) => {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  };
  if (d.tipo === 'ajuste') return out;
  if (d.tipo === 'color') {
    for (let i = 0; i < out.length; i += 4) pon(i, r1, g1, b1, A);
    return out;
  }
  if (d.tipo === 'degradado') {
    const en = avanceDegradado(d, w, h);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4) {
        const u = lim(en(x, y));
        const t = trama(x, y);
        pon(i, r1 + (r2 - r1) * u + t, g1 + (g2 - g1) * u + t, b1 + (b2 - b1) * u + t, A);
      }
    return out;
  }
  if (d.tipo === 'grano') {
    const c = Math.max(1, 1.6 * d.tamano * K);
    const n = ruido(w, h, c, c, d.semilla * 31 + 5);
    const fino = ruido(w, h, 1, 1, d.semilla * 31 + 6);
    for (let k = 0, i = 0; k < n.length; k++, i += 4) {
      const g = (n[k] - 0.5) * 1.5 + (fino[k] - 0.5) * 0.5;
      const v = g > 0 ? 255 : 0;
      pon(i, v, v, v, Math.abs(g) * d.intensidad * 0.75 * A);
    }
    return out;
  }
  if (d.tipo === 'papel') {
    const T = d.tamano * K;
    const manchas = nubes(w, h, 220 * T, d.semilla * 17, 3);
    const grueso = nubes(w, h, Math.max(2, 9 * T), d.semilla * 17 + 50, 3);
    // Fibras: ruido muy estirado en horizontal y en vertical.
    const fx = ruido(w, h, Math.max(2, 46 * T), Math.max(1, 1.8 * T), d.semilla * 17 + 90);
    const fy = ruido(w, h, Math.max(1, 1.8 * T), Math.max(2, 46 * T), d.semilla * 17 + 91);
    for (let y = 0, k = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, k++, i += 4) {
        // Luz de arriba a la izquierda sobre el relieve.
        const abajo = k + (x < w - 1 ? 1 : 0) + (y < h - 1 ? w : 0);
        const luz = (grueso[k] - grueso[abajo]) * 1.3 + (fx[k] - 0.5) * 0.09 + (fy[k] - 0.5) * 0.09 + (manchas[k] - 0.5) * 0.16;
        const f = 1 + luz * d.intensidad;
        const t = trama(x, y);
        pon(i, r1 * f + t, g1 * f + t, b1 * f + t, A);
      }
    return out;
  }
  if (d.tipo === 'ruido') {
    // Ondas largas en todas las direcciones, cada una torcida por las de antes: manchas suaves sin cuadrícula.
    const largo = 900 * d.tamano * K;
    const ondas = Array.from({ length: 9 }, (_, j) => {
      const q = (n) => azar(j, n, d.semilla * 23 + 1);
      const dir = ((j + q(1)) / 9) * 2 * Math.PI * 4;
      const k = (2 * Math.PI) / (largo * (0.55 + 0.9 * q(2)));
      return { kx: Math.cos(dir) * k, ky: Math.sin(dir) * k, f: q(3) * 2 * Math.PI };
    });
    // A la cuarta parte y ampliado: son manchas de cientos de píxeles.
    const [w4, h4] = [Math.ceil(w / 4) + 2, Math.ceil(h / 4) + 2];
    const red = new Float32Array(w4 * h4);
    for (let y = 0; y < h4; y++)
      for (let x = 0; x < w4; x++) {
        let v = 0;
        for (const o of ondas) v += Math.sin(o.kx * 4 * x + o.ky * 4 * y + o.f + v * 0.8);
        red[y * w4 + x] = v / 4.2;
      }
    const k0 = 0.35 + d.contraste * 1.1;
    for (let y = 0, i = 0; y < h; y++) {
      const j = y >> 2;
      const fy = (y & 3) / 4;
      for (let x = 0; x < w; x++, i += 4) {
        const q = j * w4 + (x >> 2);
        const fx = (x & 3) / 4;
        const p = red[q] + (red[q + 1] - red[q]) * fx;
        const n = p + (red[q + w4] + (red[q + w4 + 1] - red[q + w4]) * fx - p) * fy;
        const u = 0.5 + 0.5 * Math.tanh(n * k0 * 1.6);
        const t = trama(x, y);
        pon(i, r1 + (r2 - r1) * u + t, g1 + (g2 - g1) * u + t, b1 + (b2 - b1) * u + t, A);
      }
    }
    return out;
  }
  if (d.tipo === 'vineta') {
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4) {
        const r = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * Math.SQRT2;
        pon(i, r1, g1, b1, suave((r - d.abierta) / (1 - d.abierta)) * d.intensidad * A + trama(x, y) * (r > d.abierta ? 1 : 0));
      }
    return out;
  }
  // Destellos: manchas de luz que entran por los bordes, con el centro más claro.
  const R = Math.hypot(w, h) * 0.3 * d.tamano;
  const luces = Array.from({ length: 5 }, (_, j) => {
    const q = (n) => azar(j, n, d.semilla * 41 + 3);
    const a = ((j + q(1) * 0.8) / 5) * 2 * Math.PI + d.semilla;
    const eje = (n, centro, r) => Float32Array.from({ length: n }, (_x, i) => Math.exp(-2.4 * ((i - centro) / r) ** 2));
    const f = 0.35 + 0.9 * q(4);
    return { x: eje(w, w * (0.5 + 0.6 * Math.cos(a)), R * (0.5 + 0.9 * q(2))), y: eje(h, h * (0.5 + 0.56 * Math.sin(a)), R * (0.5 + 1.1 * q(3))).map((v) => v * f) };
  });
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      let v = 0;
      for (const l of luces) v += l.x[x] * l.y[y];
      const u = suave((v - 0.25) / 0.7);
      const a = (1 - Math.exp(-2.6 * v * Math.sqrt(v))) * d.intensidad * A;
      pon(i, r1 + (r2 - r1) * u, g1 + (g2 - g1) * u, b1 + (b2 - b1) * u, a + (a > 1 ? trama(x, y) : 0));
    }
  return out;
}
