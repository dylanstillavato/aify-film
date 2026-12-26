// «Mis elementos» del editor de diseño: trozos de diseño guardados para volver a ponerlos (copias, no instancias
// enlazadas). Un archivo por elemento en la carpeta de datos de la app. Todo lo que entra se limpia con
// normalizarLamina, y los ids son nuestros: desde la interfaz no se puede leer ni escribir en otro sitio.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mediosDeLamina, normalizarLamina } from '../shared/lamina.mjs';

const ID = /^e-[0-9a-f]{16}$/;
const MAX_ELEMENTOS = 500;
const MAX_BYTES = 4 * 1024 * 1024;
const nombreSano = (x) => String(x ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'Elemento';

/** Un elemento con solo lo suyo: sus nodos limpios y las imágenes que usan (ruta y medidas). */
export function elementoSano(e) {
  const l = normalizarLamina({ ancho: e?.ancho, alto: e?.alto, nodos: e?.nodos });
  const medios = {};
  for (const id of mediosDeLamina(l)) {
    const m = e?.medios?.[id];
    if (m && m.tipo === 'imagen' && typeof m.ruta === 'string' && path.isAbsolute(m.ruta) && m.ruta.length < 2000) medios[id] = { ruta: m.ruta, nombre: nombreSano(m.nombre), tipo: 'imagen', ancho: Number(m.ancho) || 1, alto: Number(m.alto) || 1 };
  }
  return { nombre: nombreSano(e?.nombre), ancho: l.ancho, alto: l.alto, nodos: l.nodos, medios };
}

export function crearElementos(dir) {
  const archivo = (id) => {
    if (typeof id !== 'string' || !ID.test(id)) throw new Error('Elemento desconocido');
    return path.join(dir, `${id}.json`);
  };
  const leer = (id) => {
    const r = archivo(id);
    if (fs.statSync(r).size > MAX_BYTES) throw new Error('Elemento demasiado grande');
    const e = JSON.parse(fs.readFileSync(r, 'utf8'));
    return { id, creado: Number(e.creado) || 0, ...elementoSano(e) };
  };
  const escribir = (id, e) => {
    const json = JSON.stringify(e);
    if (Buffer.byteLength(json) > MAX_BYTES) throw new Error('Este elemento es demasiado grande para guardarlo.');
    fs.mkdirSync(dir, { recursive: true });
    // De golpe: si se corta a medias, no queda un archivo roto.
    const tmp = `${archivo(id)}.tmp`;
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, archivo(id));
  };
  return {
    listar() {
      if (!fs.existsSync(dir)) return [];
      const out = [];
      for (const f of fs.readdirSync(dir)) {
        const id = f.replace(/\.json$/, '');
        if (!f.endsWith('.json') || !ID.test(id)) continue;
        try {
          const e = leer(id);
          if (e.nodos.length) out.push(e);
        } catch {
          /* uno roto no esconde a los demás */
        }
      }
      return out.sort((a, b) => b.creado - a.creado);
    },
    guardar(e) {
      const sano = elementoSano(e);
      if (!sano.nodos.length) throw new Error('No hay nada que guardar.');
      if (fs.existsSync(dir) && fs.readdirSync(dir).length >= MAX_ELEMENTOS) throw new Error(`Hay ${MAX_ELEMENTOS} elementos guardados: borra alguno.`);
      const id = `e-${crypto.randomBytes(8).toString('hex')}`;
      const creado = Date.now();
      escribir(id, { creado, ...sano });
      return { id, creado, ...sano };
    },
    renombrar(id, nombre) {
      const { id: _i, ...e } = leer(id);
      escribir(id, { ...e, nombre: nombreSano(nombre) });
      return true;
    },
    borrar(id) {
      fs.rmSync(archivo(id), { force: true });
      return true;
    },
  };
}

export function registrarElementos(ipcMain, dir) {
  const e = crearElementos(dir);
  ipcMain.handle('elementos:listar', async () => e.listar());
  ipcMain.handle('elementos:guardar', async (_e, x) => e.guardar(x));
  ipcMain.handle('elementos:renombrar', async (_e, id, nombre) => e.renombrar(id, nombre));
  ipcMain.handle('elementos:borrar', async (_e, id) => e.borrar(id));
}
