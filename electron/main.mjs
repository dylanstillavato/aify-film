// Proceso principal de @Film.

import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportar } from './exportar.mjs';
import { analizar, onda, proxy, tira } from './medios.mjs';
import { arrancarServidor } from './servidor.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const BOVEDA = process.env.AIFY_BOVEDA || path.join(os.homedir(), 'Desktop/AIFY OS');
const AUTOGUARDADO = () => path.join(app.getPath('userData'), 'autoguardado.aifyfilm');

app.setName('@Film');
let ventana;
let servidor;
let exportActual = null;

function enviar(canal, datos) {
  if (ventana && !ventana.isDestroyed()) ventana.webContents.send(canal, datos);
}

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1680,
    height: 1020,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#111214',
    titleBarStyle: 'hiddenInset',
    title: '@Film',
    webPreferences: {
      preload: path.join(AQUI, 'preload.cjs'),
      contextIsolation: true,
      sandbox: false,
    },
  });
  if (process.env.VITE_DEV_URL) ventana.loadURL(process.env.VITE_DEV_URL);
  else ventana.loadFile(path.join(AQUI, '..', 'dist', 'index.html'));
  ventana.webContents.on('console-message', (e) => {
    if (process.env.AIFY_FILM_LOG) console.log(`[ui] ${e.message}`);
  });
}

function menu() {
  const accion = (id) => () => enviar('menu', id);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'Archivo',
        submenu: [
          { label: 'Nuevo proyecto', accelerator: 'CmdOrCtrl+N', click: accion('nuevo') },
          { label: 'Abrir…', accelerator: 'CmdOrCtrl+O', click: accion('abrir') },
          { label: 'Guardar', accelerator: 'CmdOrCtrl+S', click: accion('guardar') },
          { label: 'Guardar como…', accelerator: 'CmdOrCtrl+Shift+S', click: accion('guardarComo') },
          { type: 'separator' },
          { label: 'Importar medios…', accelerator: 'CmdOrCtrl+I', click: accion('importar') },
          { label: 'Exportar…', accelerator: 'CmdOrCtrl+E', click: accion('exportar') },
        ],
      },
      {
        label: 'Edición',
        submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
      },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );
}

/** Destinos de exportación: la carpeta exportar/ de cada cliente o línea de la bóveda. */
function destinos() {
  const res = path.join(BOVEDA, 'resources');
  const out = [];
  if (!fs.existsSync(res)) return out;
  const fuera = new Set(['looks', 'referencias', 'sold-out']);
  for (const c of fs.readdirSync(path.join(res, 'sold-out'), { withFileTypes: true })) {
    if (c.isDirectory() && !c.name.startsWith('_')) {
      out.push({ etiqueta: `SOLD OUT · ${c.name}`, linea: `sold-out/${c.name}`, carpeta: path.join(res, 'sold-out', c.name, 'exportar') });
    }
  }
  for (const c of fs.readdirSync(res, { withFileTypes: true })) {
    if (c.isDirectory() && !fuera.has(c.name) && !c.name.startsWith('.')) {
      out.push({ etiqueta: c.name, linea: c.name, carpeta: path.join(res, c.name, 'exportar') });
    }
  }
  return out;
}

async function prepararMedio(id, medio) {
  const avisar = (cambios) => enviar('medio:progreso', { id, ...cambios });
  try {
    if (medio.tipo === 'video') {
      const t = tira(medio).then((info) => avisar({ tira: { ...info, url: servidor.url(info.ruta) } }));
      const o = medio.audio ? onda(medio).then((picos) => avisar({ picos })).catch(() => {}) : null;
      const p = await proxy(medio, (pct) => avisar({ proxyPct: pct }));
      avisar({ proxyPct: 1, urlProxy: servidor.url(p) });
      await Promise.all([t, o]);
    } else if (medio.tipo === 'audio') {
      avisar({ urlProxy: servidor.url(medio.ruta), proxyPct: 1 });
      avisar({ picos: await onda(medio) });
    } else {
      avisar({ urlProxy: servidor.url(medio.ruta), proxyPct: 1 });
      const info = await tira(medio);
      avisar({ tira: { ...info, url: servidor.url(info.ruta) } });
    }
  } catch (e) {
    avisar({ error: String(e.message || e).slice(0, 400) });
  }
}

ipcMain.handle('medios:elegir', async () => {
  const r = await dialog.showOpenDialog(ventana, {
    title: 'Importar medios',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Vídeo, audio e imagen', extensions: ['mp4', 'mov', 'm4v', 'mxf', 'mts', 'avi', 'mkv', 'webm', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'aif', 'aiff', 'ogg', 'jpg', 'jpeg', 'png', 'webp', 'heic'] },
      { name: 'Todo', extensions: ['*'] },
    ],
  });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.handle('medios:analizar', async (_e, ruta) => analizar(ruta));
ipcMain.handle('medios:preparar', async (_e, id, medio) => {
  prepararMedio(id, medio);
  return true;
});

ipcMain.handle('proyecto:guardar', async (_e, json, ruta) => {
  let destino = ruta;
  if (!destino) {
    const r = await dialog.showSaveDialog(ventana, {
      title: 'Guardar proyecto',
      defaultPath: path.join(os.homedir(), 'Movies', `${JSON.parse(json).nombre || 'proyecto'}.aifyfilm`),
      filters: [{ name: 'Proyecto de @Film', extensions: ['aifyfilm'] }],
    });
    if (r.canceled) return null;
    destino = r.filePath;
  }
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, json);
  app.addRecentDocument(destino);
  return destino;
});

ipcMain.handle('proyecto:abrir', async () => {
  const r = await dialog.showOpenDialog(ventana, {
    title: 'Abrir proyecto',
    properties: ['openFile'],
    filters: [{ name: 'Proyecto de @Film', extensions: ['aifyfilm'] }],
  });
  if (r.canceled) return null;
  return { ruta: r.filePaths[0], json: fs.readFileSync(r.filePaths[0], 'utf8') };
});

ipcMain.handle('proyecto:autoguardar', async (_e, json) => {
  fs.writeFileSync(AUTOGUARDADO(), json);
  return true;
});
ipcMain.handle('proyecto:recuperar', async () => (fs.existsSync(AUTOGUARDADO()) ? fs.readFileSync(AUTOGUARDADO(), 'utf8') : null));

ipcMain.handle('exportar:destinos', async () => destinos());
ipcMain.handle('exportar:elegirCarpeta', async () => {
  const r = await dialog.showOpenDialog(ventana, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('exportar:empezar', async (_e, proyecto, op) => {
  if (exportActual) throw new Error('Ya hay una exportación en marcha');
  fs.mkdirSync(op.carpeta, { recursive: true });
  const salida = path.join(op.carpeta, `${op.fecha}_${op.pieza}.mp4`);
  const salidaLimpia = op.limpia ? path.join(os.tmpdir(), `${op.fecha}_${op.pieza}_limpio.mp4`) : null;
  const tarea = exportar(proyecto, { salida, salidaLimpia, rapido: !!op.rapido, onProgreso: (pct) => enviar('exportar:progreso', { pct }) });
  exportActual = tarea;
  try {
    await tarea.promesa;
    let biblioteca = null;
    if (salidaLimpia) {
      try {
        const out = await new Promise((res, rej) =>
          execFile('python3', [path.join(BOVEDA, 'scripts/biblioteca.py'), salidaLimpia, op.linea || 'otros', op.pieza, op.fecha], (err, so, se) =>
            err ? rej(new Error(String(se || err.message).slice(-600))) : res(String(so).trim()),
          ),
        );
        biblioteca = out.split('\n').pop();
        fs.rmSync(salidaLimpia, { force: true });
      } catch (e) {
        biblioteca = `No se pudo copiar a la Biblioteca (${e.message}). La copia limpia está en ${salidaLimpia}`;
      }
    }
    return { salida, biblioteca };
  } finally {
    exportActual = null;
  }
});
ipcMain.handle('exportar:cancelar', async () => {
  if (exportActual) exportActual.cancelar();
  return true;
});

ipcMain.handle('finder:mostrar', async (_e, ruta) => shell.showItemInFolder(ruta));

app.whenReady().then(async () => {
  servidor = await arrancarServidor();
  menu();
  crearVentana();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) crearVentana();
  });
});

app.on('window-all-closed', () => {
  if (exportActual) exportActual.cancelar();
  app.quit();
});
