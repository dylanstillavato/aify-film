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
  nombreExportacion: (carpeta, fecha, pieza, ext) => ipcRenderer.invoke('exportar:nombre', carpeta, fecha, pieza, ext),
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
  porAbrir: () => ipcRenderer.invoke('proyecto:porAbrir'),
  alAbrirDeFuera: escuchar('proyecto:deFuera'),
  textoDisponible: () => ipcRenderer.invoke('texto:disponible'),
  textoCache: (medio) => ipcRenderer.invoke('texto:cache', medio),
  transcribir: (medio) => ipcRenderer.invoke('texto:transcribir', medio),
  rellenarTexto: (medio, desde, hasta) => ipcRenderer.invoke('texto:rellenar', medio, desde, hasta),
  brollIA: (datos) => ipcRenderer.invoke('ia:broll', datos),
  alProgresoTexto: escuchar('texto:progreso'),
  looks: () => ipcRenderer.invoke('looks:listar'),
  elegirLook: () => ipcRenderer.invoke('looks:elegir'),
  cuboLook: (ruta) => ipcRenderer.invoke('looks:cubo', ruta),
  proxyLook: (id, medio, look) => ipcRenderer.invoke('medios:proxyLook', id, medio, look),
  sonidos: () => ipcRenderer.invoke('sonidos:listar'),
  guardarSonido: (nombre, datos) => ipcRenderer.invoke('sonidos:guardar', nombre, datos),
  descargarSonido: (op) => ipcRenderer.invoke('sonidos:descargar', op),
  urlFuente: (ruta) => ipcRenderer.invoke('fuentes:url', ruta),
  proponer: (prompt) => ipcRenderer.invoke('ia:proponer', prompt),
  chatEdicion: (prompt) => ipcRenderer.invoke('ia:chat', prompt),
  chatCancelar: () => ipcRenderer.invoke('ia:chatCancelar'),
  iaDisponible: () => ipcRenderer.invoke('ia:disponible'),
  genEstado: () => ipcRenderer.invoke('gen:estado'),
  genCoste: (op) => ipcRenderer.invoke('gen:coste', op),
  genGenerar: (op, rutaProyecto) => ipcRenderer.invoke('gen:generar', op, rutaProyecto),
  genCancelar: () => ipcRenderer.invoke('gen:cancelar'),
  genCuenta: (proveedor) => ipcRenderer.invoke('gen:cuenta', proveedor),
  genClave: (k) => ipcRenderer.invoke('gen:clave', k),
  sonoridad: (ruta, desde, dur) => ipcRenderer.invoke('audio:sonoridad', ruta, desde, dur),
  limpiarVoz: (medio, rutaProyecto) => ipcRenderer.invoke('audio:limpiar', medio, rutaProyecto),
  plantillas: () => ipcRenderer.invoke('plantillas:listar'),
  guardarPlantilla: (id, cambios) => ipcRenderer.invoke('plantillas:guardar', id, cambios),
  crearPlantilla: (plantilla) => ipcRenderer.invoke('plantillas:crear', plantilla),
  borrarPlantilla: (id) => ipcRenderer.invoke('plantillas:borrar', id),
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
  trayectoriaCara: (medio, desde, dur) => ipcRenderer.invoke('medios:trayectoriaCara', medio, desde, dur),
  seguirPunto: (op) => ipcRenderer.invoke('medios:seguirPunto', op),
  seguirParar: () => ipcRenderer.invoke('medios:seguirParar'),
  alProgresoSeguir: escuchar('seguir:progreso'),
  silueta: (medio, rot) => ipcRenderer.invoke('medios:silueta', medio, rot),
  reverso: (medio) => ipcRenderer.invoke('medios:reverso', medio),
  fotograma: (medio, t) => ipcRenderer.invoke('medios:fotograma', medio, t),
  fotogramaLook: (medio, t, look) => ipcRenderer.invoke('medios:fotogramaLook', medio, t, look),
  alProgresoCaras: escuchar('caras:progreso'),
  priorizar: (clave) => ipcRenderer.invoke('medios:priorizar', clave),
  alMini: escuchar('inicio:mini'),
  hayAutoguardado: () => ipcRenderer.invoke('inicio:hayAutoguardado'),
  abrirEnFinder: (ruta) => ipcRenderer.invoke('finder:abrir', ruta),
});

// «Edita con IA»: análisis de brutos, versiones de tu Claude y lo que se aprende.
contextBridge.exposeInMainWorld('filmEdita', {
  analizar: (lista) => ipcRenderer.invoke('edita:analizar', lista),
  cancelar: () => ipcRenderer.invoke('edita:cancelar'),
  version: (datos) => ipcRenderer.invoke('edita:version', datos),
  preferencias: () => ipcRenderer.invoke('edita:preferencias'),
  guardarPreferencias: (prefs) => ipcRenderer.invoke('edita:guardarPreferencias', prefs),
  alProgreso: escuchar('edita:progreso'),
});

// Almacenamiento: cachés, espacio libre y limpiar o mover lo que sobra (electron/almacenamiento.mjs).
contextBridge.exposeInMainWorld('filmAlmacen', {
  revisar: () => ipcRenderer.invoke('almacen:revisar'),
  espacio: () => ipcRenderer.invoke('almacen:espacio'),
  elegirCarpeta: () => ipcRenderer.invoke('almacen:carpeta'),
  limpiar: (tipo, rutas, destino) => ipcRenderer.invoke('almacen:limpiar', tipo, rutas, destino),
  alEspacio: escuchar('almacen:espacio'),
});

// Editor de diseño: elementos guardados, la foto del visor de fondo, imágenes y archivos de letra.
contextBridge.exposeInMainWorld('filmDiseno', {
  abierto: (si) => ipcRenderer.send('diseno:abierto', si),
  fotoVentana: (r) => ipcRenderer.invoke('diseno:foto', r),
  elegirImagenes: () => ipcRenderer.invoke('diseno:imagenes'),
  elegirFuente: () => ipcRenderer.invoke('fuentes:elegir'),
  elementos: () => ipcRenderer.invoke('elementos:listar'),
  guardarElemento: (e) => ipcRenderer.invoke('elementos:guardar', e),
  renombrarElemento: (id, nombre) => ipcRenderer.invoke('elementos:renombrar', id, nombre),
  borrarElemento: (id) => ipcRenderer.invoke('elementos:borrar', id),
});
