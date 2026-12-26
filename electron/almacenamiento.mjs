// Almacenamiento: lo que ocupa cada caché de @Film, el espacio libre del disco y limpiar (o mover a
// otra carpeta, p. ej. Google Drive) lo que ya no hace falta.
//
// - Por medio (proxies, personas, ondas, fotogramas, miniaturas, caras, sonido al revés): cada archivo
//   empieza por la clave del medio (16 hex, ver medios.mjs). Sobra si su medio no está en ningún
//   proyecto abierto o reciente. Si luego hace falta, la app lo vuelve a hacer sola.
// - Trozos de la exportación por trozos: los que no son del montaje abierto tal y como está ahora
//   (ya se usaron para exportar o son de otra versión). También los restos de exportaciones que se
//   cortaron (carpetas aify-trozo-* y aify-final-* de más de 12 h en la carpeta temporal).
// Nada se borra sin que la interfaz enseñe antes la lista con el tamaño y se confirme; y solo se
// borra lo que vuelve a salir en la lista al confirmar (no rutas cualquiera de la interfaz).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Por debajo de esto la app avisa (bytes). */
export const POCO_ESPACIO = 3 * 1024 ** 3;

/** Cachés por medio: id, nombre y subcarpetas de la caché. */
export const POR_MEDIO = [
  { id: 'proxies', nombre: 'Proxies de la vista previa', dirs: ['proxies'] },
  { id: 'personas', nombre: 'Personas (máscaras)', dirs: ['personas'] },
  { id: 'ondas', nombre: 'Ondas de audio', dirs: ['ondas'] },
  { id: 'fotogramas', nombre: 'Fotogramas', dirs: ['fotogramas', 'tiras-broll'] },
  { id: 'miniaturas', nombre: 'Miniaturas', dirs: ['tiras', 'minis'] },
  { id: 'otros', nombre: 'Caras y sonido al revés', dirs: ['caras', 'reversos'] },
];
// Lo que se cuenta pero no se limpia: transcripciones y lo que aprende «Edita con IA» u «Ordenar».
const SOLO_CONTAR = ['textos', 'analisis', 'ordenar', 'voz'];

// (sec… y cmp…: las copias ligeras de las secuencias y de los clips unidos)
const CLAVE = /^((?:sec|cmp)?[0-9a-f]{16})(?=[-.])/;
/** Clave del medio de un archivo de la caché (o null si no es de un medio, p. ej. las minis). */
export const claveDeArchivo = (nombre) => CLAVE.exec(nombre)?.[1] ?? null;

/** Bytes libres del disco donde está `dir` (Infinity si no se sabe). */
export function espacioLibre(dir) {
  try {
    const st = fs.statfsSync(dir);
    return { libre: st.bavail * st.bsize, total: st.blocks * st.bsize };
  } catch {
    return { libre: Infinity, total: Infinity };
  }
}

/** Archivos (no carpetas) de `dir`, con subcarpetas: [{ ruta, nombre, bytes, mtime }]. */
function archivos(dir, hondo = 3) {
  const out = [];
  const andar = (d, nivel) => {
    let es = [];
    try {
      es = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of es) {
      const r = path.join(d, e.name);
      if (e.isDirectory()) {
        if (nivel < hondo) andar(r, nivel + 1);
        continue;
      }
      try {
        const st = fs.statSync(r);
        out.push({ ruta: r, nombre: e.name, bytes: st.size, mtime: st.mtimeMs });
      } catch {}
    }
  };
  andar(dir, 0);
  return out;
}
const suma = (xs) => xs.reduce((a, x) => a + x.bytes, 0);

/**
 * Claves de los medios de unos proyectos (rutas .aifyfilm o autoguardados), con los de dentro de
 * los clips unidos. Los proyectos que no se pueden leer no cuentan.
 */
export function clavesDeProyectos(rutas, extra = []) {
  const claves = new Set();
  const meter = (medios) => {
    for (const m of Object.values(medios || {})) {
      if (m?.clave) claves.add(m.clave);
      if (m?.compuesto?.medios) meter(m.compuesto.medios);
    }
  };
  for (const r of rutas) {
    try {
      const j = JSON.parse(fs.readFileSync(r, 'utf8'));
      meter((j.proyecto && !j.clips ? j.proyecto : j).medios);
    } catch {}
  }
  for (const p of extra) meter(p?.medios);
  return claves;
}

/**
 * Lo que ocupa cada caché y lo que sobra.
 * @param {{ cache: string, dirTrozos: string, dirTmp?: string, enUso: Set<string>, trozosVigentes: Set<string>, ahora?: number }} op
 */
export function revisar({ cache, dirTrozos, dirTmp = os.tmpdir(), enUso, trozosVigentes, ahora = Date.now() }) {
  const categorias = [];
  const sobran = [];
  // Lo de los últimos 10 min no se toca: puede ser de un medio recién importado aún sin guardar.
  const reciente = (f) => ahora - f.mtime < 10 * 60 * 1000;
  for (const cat of POR_MEDIO) {
    const fs_ = cat.dirs.flatMap((d) => archivos(path.join(cache, d)).map((f) => ({ ...f, sub: d })));
    const sob = fs_.filter((f) => {
      // Las minis van por proyecto, no por medio (son muy pequeñas): no se limpian.
      if (reciente(f) || f.nombre.includes('.tmp') || f.sub === 'minis') return false;
      const k = claveDeArchivo(f.nombre);
      return k !== null && !enUso.has(k);
    });
    categorias.push({ id: cat.id, nombre: cat.nombre, bytes: suma(fs_), archivos: fs_.length, sobran: suma(sob), nSobran: sob.length });
    sobran.push(...sob.map((f) => ({ ruta: f.ruta, nombre: f.nombre, bytes: f.bytes, categoria: cat.id, sub: f.sub })));
  }
  const otros = SOLO_CONTAR.flatMap((d) => archivos(path.join(cache, d)));
  // Trozos: los .mp4 que no son del montaje abierto, y los restos de exportaciones cortadas.
  const trozos = archivos(dirTrozos, 0).filter((f) => f.nombre.endsWith('.mp4'));
  const viejos = trozos.filter((f) => !trozosVigentes.has(path.basename(f.nombre, '.mp4')) && !reciente(f));
  const restos = [];
  try {
    for (const e of fs.readdirSync(dirTmp, { withFileTypes: true })) {
      if (!e.isDirectory() || !/^aify-(trozo|final)-/.test(e.name)) continue;
      const r = path.join(dirTmp, e.name);
      const fs_ = archivos(r);
      const ultimo = Math.max(fs.statSync(r).mtimeMs, ...fs_.map((f) => f.mtime));
      if (ahora - ultimo > 12 * 3600 * 1000) restos.push({ ruta: r, nombre: e.name, bytes: suma(fs_), carpeta: true });
    }
  } catch {}
  const trozosSobran = [...viejos.map((f) => ({ ruta: f.ruta, nombre: f.nombre, bytes: f.bytes, categoria: 'trozos', sub: 'trozos' })), ...restos.map((f) => ({ ...f, categoria: 'trozos', sub: 'restos' }))];
  categorias.push({ id: 'trozos', nombre: 'Trozos de exportación', bytes: suma(trozos) + suma(restos), archivos: trozos.length + restos.length, sobran: suma(trozosSobran), nSobran: trozosSobran.length });
  categorias.push({ id: 'textos', nombre: 'Transcripciones y análisis (no se limpian)', bytes: suma(otros), archivos: otros.length, sobran: 0, nSobran: 0 });
  return { categorias, sobran, trozosSobran, ...espacioLibre(cache) };
}

/** Lista de lo que se va a limpiar: `tipo` = 'medios' (lo que no usa ningún proyecto) o 'trozos'. */
export const listaDe = (r, tipo) => (tipo === 'trozos' ? r.trozosSobran : r.sobran);

/** Mueve un archivo o carpeta (entre discos: copia y borra). */
function mover(de, a) {
  fs.mkdirSync(path.dirname(a), { recursive: true });
  try {
    fs.renameSync(de, a);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.cpSync(de, a, { recursive: true, errorOnExist: false, force: true, preserveTimestamps: true });
    fs.rmSync(de, { recursive: true, force: true });
  }
}

/**
 * Borra (o mueve a `destino`, en una carpeta «@Film caché AAAA-MM-DD/<categoría>») los elementos de
 * `lista` cuyas rutas estén en `rutas`. Devuelve { hechos, bytes, errores, carpeta }.
 */
export function limpiar(lista, rutas, { destino = null, fecha = new Date().toISOString().slice(0, 10) } = {}) {
  const pedidas = new Set(rutas);
  const carpeta = destino ? path.join(destino, `@Film caché ${fecha}`) : null;
  let hechos = 0;
  let bytes = 0;
  const errores = [];
  for (const x of lista) {
    if (!pedidas.has(x.ruta)) continue;
    try {
      if (carpeta) {
        let a = path.join(carpeta, x.sub || x.categoria, x.nombre);
        if (fs.existsSync(a)) a = path.join(carpeta, x.sub || x.categoria, `${Date.now()}-${x.nombre}`);
        mover(x.ruta, a);
      } else fs.rmSync(x.ruta, { recursive: true, force: true });
      hechos++;
      bytes += x.bytes;
    } catch (e) {
      errores.push(`${x.nombre}: ${String(e.message).slice(0, 120)}`);
    }
  }
  return { hechos, bytes, errores, carpeta };
}

/** Carpeta de Google Drive del Mac (Drive para ordenadores), si la hay: «Mi unidad» o la primera. */
export function carpetaDrive() {
  const base = path.join(os.homedir(), 'Library', 'CloudStorage');
  try {
    for (const e of fs.readdirSync(base)) {
      if (!e.startsWith('GoogleDrive')) continue;
      const raiz = path.join(base, e);
      for (const sub of ['Mi unidad', 'My Drive']) if (fs.existsSync(path.join(raiz, sub))) return path.join(raiz, sub);
      return raiz;
    }
  } catch {}
  return null;
}

/**
 * IPC de Almacenamiento y el aviso de poco espacio (cada minuto y al pedirlo).
 * `proyectos()` = rutas de los proyectos abiertos o recientes; `trozos()` = el motor de trozos; `otras()` =
 * las demás secuencias del proyecto abierto (sus trozos tampoco sobran).
 */
export function registrarAlmacenamiento({ ipcMain, dialog, ventana, enviar, cache, dirTrozos, proyectos, trozos, otras = () => [] }) {
  const ahora = () => {
    const t = trozos();
    return revisar({ cache, dirTrozos, enUso: clavesDeProyectos(proyectos()), trozosVigentes: t.vigentes(otras()) });
  };
  const resumen = (r) => ({ categorias: r.categorias, libre: r.libre, total: r.total, poco: r.libre < POCO_ESPACIO, sobran: r.sobran, trozosSobran: r.trozosSobran, proyectos: proyectos().length, drive: carpetaDrive() });
  const avisar = () => {
    const e = espacioLibre(cache);
    enviar('almacen:espacio', { libre: e.libre, total: e.total, poco: e.libre < POCO_ESPACIO });
    return e;
  };
  ipcMain.handle('almacen:revisar', async () => resumen(ahora()));
  ipcMain.handle('almacen:espacio', async () => {
    const e = espacioLibre(cache);
    return { libre: e.libre, total: e.total, poco: e.libre < POCO_ESPACIO };
  });
  ipcMain.handle('almacen:carpeta', async () => {
    const r = await dialog.showOpenDialog(ventana(), {
      title: 'Mover a otra carpeta',
      message: 'Elige dónde guardar lo que se quita (p. ej. Google Drive)',
      defaultPath: carpetaDrive() || undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('almacen:limpiar', async (_e, tipo, rutas, destino) => {
    // Se vuelve a mirar ahora: solo cuenta lo que sigue sobrando (no rutas cualquiera de la interfaz).
    const r = limpiar(listaDe(ahora(), tipo), rutas || [], { destino: destino || null });
    try {
      trozos().revisar();
    } catch {}
    avisar();
    return { ...r, resumen: resumen(ahora()) };
  });
  const id = setInterval(avisar, 60 * 1000);
  setTimeout(avisar, 3000);
  return { avisar, parar: () => clearInterval(id) };
}
