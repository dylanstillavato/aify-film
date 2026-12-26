// Lo que el proceso principal acepta de fuera (la interfaz, un proyecto, la respuesta de la IA) cuando es una
// ruta: qué archivos se leen, cuáles se escriben y con qué nombre. Cada función devuelve lo que vale o lanza
// un error que se puede enseñar.
import fs from 'node:fs';
import path from 'node:path';
import { esRutaLocal } from '../shared/sanear.mjs';

/** Un archivo del Mac que existe y es un archivo (no una carpeta, ni /dev/zero, ni una tubería que no acaba nunca). */
export function archivoLocal(ruta) {
  if (!esRutaLocal(ruta)) throw new Error('Ese medio no es un archivo de este Mac.');
  let st;
  try {
    st = fs.statSync(ruta);
  } catch {
    throw new Error(`No encuentro el archivo ${path.basename(ruta)}.`);
  }
  if (!st.isFile()) throw new Error(`${path.basename(ruta)} no es un archivo.`);
  return ruta;
}

/** Más de esto no es un proyecto (los más largos, de 40 minutos, no llegan a 1 MB). */
export const MAX_PROYECTO = 200 * 1024 * 1024;
const esProyecto = (r) => esRutaLocal(r) && /\.aifyfilm$/i.test(r);

/** Lee un .aifyfilm: devuelve su JSON tal cual, ya comprobado que lo es. */
export function leerProyecto(ruta) {
  if (!esProyecto(ruta)) throw new Error('Solo se pueden abrir proyectos .aifyfilm.');
  archivoLocal(ruta);
  if (fs.statSync(ruta).size > MAX_PROYECTO) throw new Error('Ese archivo es demasiado grande para ser un proyecto de @Film.');
  const json = fs.readFileSync(ruta, 'utf8');
  let d;
  try {
    d = JSON.parse(json);
  } catch {
    throw new Error(`${path.basename(ruta)} está dañado: no se puede leer.`);
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`${path.basename(ruta)} no es un proyecto de @Film.`);
  return json;
}

/** Dónde se puede guardar un proyecto, y que lo que se guarda lo sea. */
export function destinoProyecto(ruta, json) {
  if (!esProyecto(ruta)) throw new Error('Los proyectos se guardan como .aifyfilm.');
  const d = JSON.parse(json);
  if (!d || typeof d !== 'object' || !Array.isArray(d.clips)) throw new Error('Eso no es un proyecto de @Film.');
  return ruta;
}

const nombreLimpio = (x) => typeof x === 'string' && x.length > 0 && x.length < 200 && !/[/\\\0]/.test(x) && !x.startsWith('.');
/** El nombre del vídeo que se exporta: «AAAA-MM-DD_pieza», sin carpetas por medio. */
export function nombreExportado(fecha, pieza) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new Error('La fecha de la exportación no vale.');
  if (!nombreLimpio(pieza)) throw new Error('El nombre de la pieza no puede llevar barras ni empezar por un punto.');
  return `${fecha}_${pieza}`;
}
export function carpetaDestino(carpeta) {
  if (!esRutaLocal(carpeta)) throw new Error('Elige una carpeta de este Mac.');
  return carpeta;
}

/** `sub` dentro de `raiz`, sin poder salirse con «..». */
export function dentroDe(raiz, ...sub) {
  const r = path.resolve(raiz);
  const f = path.resolve(r, ...sub.map(String));
  if (f !== r && !f.startsWith(r + path.sep)) throw new Error('Esa carpeta no vale.');
  return f;
}
