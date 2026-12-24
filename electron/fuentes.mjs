// Las letras de libass, del mismo tamaño y en el mismo sitio que en la vista previa.
//
// El navegador mide la letra por su cuadratín (100 px = 100 px de cuadratín) y separa las líneas 1,18
// veces ese tamaño. libass reparte los 100 px entre el ascendente y el descendente de la fuente: con
// Helvetica Neue la letra salía a 0,84 veces, y con otras hasta a 0,6. Como cada fuente lleva los suyos,
// a libass se le da una copia con los suyos cambiados: juntos suman 1,18 cuadratines y dejan la línea
// base donde la pone el navegador. Pidiendo un tamaño 1,18 veces mayor, letra, renglón y sitio son los de
// la vista previa. Los dibujos de las letras no se tocan.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Separación entre líneas de los textos en la vista previa (estiloCss, src/componentes/CapaTextos.tsx). */
export const INTERLINEA = 1.18;

const CARPETAS = ['/System/Library/Fonts', '/Library/Fonts', path.join(os.homedir(), 'Library/Fonts')];
const plano = (x) => String(x || '').trim().toLowerCase();

/** Caras de un archivo (.ttf, .otf, .ttc): [{ tablas: { nombre → { a, l } } }]. `leer(a, l)` → Buffer. */
function caras(leer) {
  const cab = leer(0, 12);
  if (cab.length < 12) return [];
  let sitios = [0];
  if (cab.toString('latin1', 0, 4) === 'ttcf') {
    const n = Math.min(256, cab.readUInt32BE(8));
    const b = leer(12, 4 * n);
    sitios = Array.from({ length: n }, (_, i) => b.readUInt32BE(4 * i));
  } else if (![0x00010000, 0x4f54544f, 0x74727565].includes(cab.readUInt32BE(0))) return [];
  return sitios.map((s) => {
    const n = leer(s + 4, 2).readUInt16BE(0);
    const b = leer(s + 12, 16 * n);
    const tablas = {};
    for (let i = 0; i < n; i++) tablas[b.toString('latin1', 16 * i, 16 * i + 4)] = { a: b.readUInt32BE(16 * i + 8), l: b.readUInt32BE(16 * i + 12) };
    return { tablas };
  });
}

/** Nombres de una cara: { id → [textos] } de los ids 1 (familia), 2 (estilo), 4 (completo), 16 y 17 (los de verdad si la familia tiene más de cuatro estilos). */
function nombres(leer, { tablas }) {
  const t = tablas.name;
  const out = { 1: [], 2: [], 4: [], 16: [], 17: [] };
  if (!t) return out;
  const b = leer(t.a, t.l);
  const [n, base] = [b.readUInt16BE(2), b.readUInt16BE(4)];
  for (let i = 0; i < n; i++) {
    const r = 6 + 12 * i;
    if (r + 12 > b.length) break;
    const lista = out[b.readUInt16BE(r + 6)];
    if (!lista) continue;
    const txt = b.subarray(base + b.readUInt16BE(r + 10), base + b.readUInt16BE(r + 10) + b.readUInt16BE(r + 8));
    const x = b.readUInt16BE(r) === 1 ? txt.toString('latin1') : Buffer.from(txt.subarray(0, txt.length & ~1)).swap16().toString('utf16le');
    if (x) lista.push(x);
  }
  return out;
}
const familias = (n) => [...n[1], ...n[16]].map(plano);

const PESOS = [[/thin|hairline/, 100], [/extra ?light|ultra ?light/, 200], [/light/, 300], [/medium/, 500], [/semi ?bold|demi/, 600], [/extra ?bold|ultra ?bold|heavy/, 800], [/black/, 900], [/bold/, 700]];
/**
 * El nombre con el que libass encuentra la familia. Busca por el nombre corto (id 1), y hay fuentes que ahí
 * llevan otro (Montserrat SemiBold solo instalada en semibold: id 1 = «Montserrat SemiBold»): para esas, el
 * nombre completo de la cara que elige el navegador (la de peso más cercano). null = vale el de la familia.
 */
function nombreLibass(caras_, familia, { negrita, cursiva }) {
  const suyas = caras_.filter((n) => familias(n).includes(plano(familia)));
  if (!suyas.length || suyas.some((n) => n[1].map(plano).includes(plano(familia)))) return null;
  const quiere = negrita === false ? 400 : 700;
  const coste = (n) => {
    const estilo = plano([...n[17], ...n[2]].join(' '));
    const peso = PESOS.find(([x]) => x.test(estilo))?.[1] ?? 400;
    return Math.abs(peso - quiere) + (/italic|oblique/.test(estilo) === !!cursiva ? 0 : 1000) + (/condensed|narrow|extended/.test(estilo) ? 2000 : 0);
  };
  return suyas.sort((a, b) => coste(a) - coste(b))[0][4][0] ?? null;
}

const lector = (fd) => (a, l) => {
  const b = Buffer.alloc(l);
  return b.subarray(0, fs.readSync(fd, b, 0, l, a));
};

let indice = null; // familia → [archivos]
function archivosDe(familia) {
  if (!indice) {
    indice = new Map();
    const mirar = (dir) => {
      let es = [];
      try {
        es = fs.readdirSync(dir, { withFileTypes: true });
      } catch {}
      for (const e of es) {
        const r = path.join(dir, e.name);
        if (e.isDirectory()) mirar(r);
        else if (/\.(ttf|otf|ttc)$/i.test(e.name)) {
          let fd = null;
          try {
            fd = fs.openSync(r, 'r');
            const leer = lector(fd);
            for (const f of new Set(caras(leer).flatMap((c) => familias(nombres(leer, c))).filter(Boolean))) indice.set(f, [...(indice.get(f) || []), r]);
          } catch {
            /* fuente rara: como si no estuviera */
          } finally {
            if (fd !== null) fs.closeSync(fd);
          }
        }
      }
    };
    CARPETAS.forEach(mirar);
  }
  return indice.get(plano(familia)) || [];
}

/**
 * Cambia en `b` (el archivo entero) el ascendente y el descendente de todas sus caras. Devuelve los que
 * usa el navegador, en cuadratines: { asc, desc } (de la cara normal), o null si no se entiende el archivo.
 */
export function ajustarMetricas(b, familia = '') {
  const leer = (a, l) => b.subarray(a, a + l);
  let primera = null;
  const hechas = new Set(); // en un .ttc varias caras pueden compartir la misma tabla
  for (const { tablas: t } of caras(leer)) {
    if (!t.head || !t.hhea || hechas.has(t.hhea.a)) continue;
    hechas.add(t.hhea.a);
    const u = b.readUInt16BE(t.head.a + 18);
    let asc = b.readInt16BE(t.hhea.a + 4) / u;
    const desc = -b.readInt16BE(t.hhea.a + 6) / u;
    // Chromium sube un 15 % el ascendente de estas tres en el Mac, para que midan como las de Windows.
    if (['times', 'helvetica', 'courier'].includes(plano(familia))) asc += 0.15 * (asc + desc);
    primera ??= { asc, desc };
    // La línea base, a (asc − desc)/2 del centro del renglón, como en CSS.
    const A = Math.round(u * (INTERLINEA / 2 + (asc - desc) / 2));
    const D = Math.round(u * INTERLINEA) - A;
    b.writeInt16BE(A, t.hhea.a + 4);
    b.writeInt16BE(-D, t.hhea.a + 6);
    b.writeInt16BE(0, t.hhea.a + 8);
    // libass mira antes las de Windows (OS/2). Ahí el descendente va en positivo.
    if (t['OS/2'] && t['OS/2'].l >= 78) {
      b.writeInt16BE(A, t['OS/2'].a + 74);
      b.writeInt16BE(D, t['OS/2'].a + 76);
    }
  }
  return primera;
}

/**
 * Deja en `dir` las fuentes de los estilos ya ajustadas (libass las busca ahí antes que en el sistema).
 * Devuelve { dir, metricas: { familia → { asc, desc, nombre } } }: lo que mide en el navegador y, si no es
 * el de la familia, el nombre con el que la busca libass. Sin entrada, la fuente no se ha encontrado.
 */
export function prepararFuentes(estilos, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const metricas = {};
  for (const e of Object.values(estilos)) {
    const familia = e?.fuente || 'Helvetica';
    if (!e || metricas[familia]) continue;
    const propio = e.archivoFuente && fs.existsSync(e.archivoFuente) ? [e.archivoFuente] : archivosDe(familia);
    const todas = [];
    for (const r of propio) {
      try {
        const b = fs.readFileSync(r);
        const leer = (a, l) => b.subarray(a, a + l);
        todas.push(...caras(leer).map((c) => nombres(leer, c)));
        const m = ajustarMetricas(b, familia);
        if (m) metricas[familia] ??= m;
        fs.writeFileSync(path.join(dir, path.basename(r)), b);
      } catch {
        /* sin esa fuente, libass usa la que encuentre */
      }
    }
    if (metricas[familia] && !e.archivoFuente) metricas[familia].nombre = nombreLibass(todas, familia, e);
  }
  return { dir, metricas };
}
