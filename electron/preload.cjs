// Puente seguro entre la interfaz y el proceso principal.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const escuchar = (canal) => (fn) => {
  const h = (_e, d) => fn(d);
  ipcRenderer.on(canal, h);
  return () => ipcRenderer.removeListener(canal, h);
};

contextBridge.exposeInMainWorld('film', {
  elegirMedios: () => ipcRenderer.invoke('medios:elegir'),
  analizar: (ruta) => ipcRenderer.invoke('medios:analizar', ruta),
  preparar: (id, medio) => ipcRenderer.invoke('medios:preparar', id, medio),
  rutaDeArchivo: (file) => webUtils.getPathForFile(file),
  guardar: (json, ruta) => ipcRenderer.invoke('proyecto:guardar', json, ruta),
  abrir: () => ipcRenderer.invoke('proyecto:abrir'),
  autoguardar: (json) => ipcRenderer.invoke('proyecto:autoguardar', json),
  recuperar: () => ipcRenderer.invoke('proyecto:recuperar'),
  destinos: () => ipcRenderer.invoke('exportar:destinos'),
  elegirCarpeta: () => ipcRenderer.invoke('exportar:elegirCarpeta'),
  exportar: (proyecto, op) => ipcRenderer.invoke('exportar:empezar', proyecto, op),
  cancelarExportacion: () => ipcRenderer.invoke('exportar:cancelar'),
  mostrarEnFinder: (ruta) => ipcRenderer.invoke('finder:mostrar', ruta),
  alProgresoMedio: escuchar('medio:progreso'),
  alProgresoExport: escuchar('exportar:progreso'),
  alMenu: escuchar('menu'),
});
