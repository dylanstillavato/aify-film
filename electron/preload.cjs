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
  pantalla: (p) => ipcRenderer.send('pantalla', p),
  alTrozos: escuchar('trozos:estado'),
  trozosEstado: () => ipcRenderer.invoke('trozos:estado'),
  trozosPausar: (si) => ipcRenderer.invoke('trozos:pausar', si),
  trozosActivar: (si) => ipcRenderer.invoke('trozos:activar', si),
});

contextBridge.exposeInMainWorld('film2', {
  textoDisponible: () => ipcRenderer.invoke('texto:disponible'),
  textoCache: (medio) => ipcRenderer.invoke('texto:cache', medio),
  transcribir: (medio) => ipcRenderer.invoke('texto:transcribir', medio),
  rellenarTexto: (medio, desde, hasta) => ipcRenderer.invoke('texto:rellenar', medio, desde, hasta),
  brollIA: (datos) => ipcRenderer.invoke('ia:broll', datos),
  alProgresoTexto: escuchar('texto:progreso'),
  looks: () => ipcRenderer.invoke('looks:listar'),
  elegirLook: () => ipcRenderer.invoke('looks:elegir'),
  proxyLook: (id, medio, look) => ipcRenderer.invoke('medios:proxyLook', id, medio, look),
  sonidos: () => ipcRenderer.invoke('sonidos:listar'),
  guardarSonido: (nombre, datos) => ipcRenderer.invoke('sonidos:guardar', nombre, datos),
  descargarSonido: (op) => ipcRenderer.invoke('sonidos:descargar', op),
  urlFuente: (ruta) => ipcRenderer.invoke('fuentes:url', ruta),
  proponer: (prompt) => ipcRenderer.invoke('ia:proponer', prompt),
  iaDisponible: () => ipcRenderer.invoke('ia:disponible'),
  plantillas: () => ipcRenderer.invoke('plantillas:listar'),
  guardarPlantilla: (id, cambios) => ipcRenderer.invoke('plantillas:guardar', id, cambios),
  clientesAify: () => ipcRenderer.invoke('aify:clientes'),
  programar: (op) => ipcRenderer.invoke('aify:programar', op),
  alProgresoAify: escuchar('aify:progreso'),
  // Ordenar vídeos
  ordenarElegir: () => ipcRenderer.invoke('ordenar:elegir'),
  ordenarBuscar: (carpeta, op) => ipcRenderer.invoke('ordenar:buscar', carpeta, op),
  ordenarAnalizar: (brutos, op) => ipcRenderer.invoke('ordenar:analizar', brutos, op),
  ordenarAgrupar: (fichas) => ipcRenderer.invoke('ordenar:agrupar', fichas),
  ordenarCopiar: (videos) => ipcRenderer.invoke('ordenar:copiar', videos),
  ordenarCancelar: () => ipcRenderer.invoke('ordenar:cancelar'),
  alProgresoOrden: escuchar('ordenar:progreso'),
  alUsb: escuchar('usb:conectado'),
  leerProyecto: (ruta) => ipcRenderer.invoke('proyecto:leer', ruta),
  proyectos: () => ipcRenderer.invoke('inicio:proyectos'),
  frasesGuardadas: (rutas) => ipcRenderer.invoke('ordenar:frases', rutas),
  caras: (lista) => ipcRenderer.invoke('medios:caras', lista),
  silueta: (medio, rot) => ipcRenderer.invoke('medios:silueta', medio, rot),
  fotograma: (medio, t) => ipcRenderer.invoke('medios:fotograma', medio, t),
  alProgresoCaras: escuchar('caras:progreso'),
  priorizar: (clave) => ipcRenderer.invoke('medios:priorizar', clave),
  alMini: escuchar('inicio:mini'),
  hayAutoguardado: () => ipcRenderer.invoke('inicio:hayAutoguardado'),
  abrirEnFinder: (ruta) => ipcRenderer.invoke('finder:abrir', ruta),
});
