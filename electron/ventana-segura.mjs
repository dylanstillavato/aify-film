// Las ventanas de @Film solo enseñan su interfaz. Si algo consiguiera llevarlas a otra página (un enlace, un
// archivo soltado encima, un proyecto con trampa), esa página tendría el puente de preload.cjs en la mano: por
// eso no se navega, no se abren ventanas nuevas y el proceso principal solo atiende a la interfaz.
import { app, session } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const INTERFAZ = path.join(AQUI, '..', 'dist', 'index.html');

/** Vite (npm run dev). Dentro de la app empaquetada no se mira, y fuera solo vale una dirección de este Mac. */
export const urlDev = (() => {
  const u = process.env.VITE_DEV_URL;
  if (!u || app.isPackaged) return null;
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(u).hostname) ? u : null;
  } catch {
    return null;
  }
})();

/** ¿Es la dirección de la interfaz (con cualquier `#`)? */
export function esInterfaz(url) {
  try {
    const u = new URL(url);
    if (urlDev && u.origin === new URL(urlDev).origin) return true;
    return u.protocol === 'file:' && u.host === '' && fileURLToPath(u) === INTERFAZ;
  } catch {
    return false;
  }
}

/** Preferencias de todas las ventanas. El puente va aislado y en el recinto de Chromium. */
export const preferencias = (mas = {}) => ({ ...mas, preload: path.join(AQUI, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false });

/** Carga la interfaz (`hash` = la capa de textos de la exportación). */
export function cargarInterfaz(win, hash = '') {
  return urlDev ? win.loadURL(hash ? `${urlDev}#${hash}` : urlDev) : win.loadFile(INTERFAZ, hash ? { hash } : undefined);
}

// Lo que pide la interfaz: copiar el texto de la publicación, la lista de fuentes del Mac y saber por dónde
// suena (salidaAudio.mjs). «media» solo se consulta para los nombres de las salidas: nunca se da el micro.
// «display-capture» es para los medidores de color (src/capturaVisor.ts), y solo les da su propia ventana.
const PERMISOS = new Set(['clipboard-sanitized-write', 'local-fonts', 'speaker-selection', 'display-capture']);

export function blindarVentanas() {
  app.on('web-contents-created', (_e, wc) => {
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    const quieta = (e, url = e.url) => {
      if (!esInterfaz(url)) e.preventDefault();
    };
    wc.on('will-navigate', quieta);
    wc.on('will-redirect', quieta);
    wc.on('will-frame-navigate', quieta);
    wc.on('will-attach-webview', (e) => e.preventDefault());
  });
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permiso, si) => si(PERMISOS.has(permiso) && esInterfaz(wc.getURL())));
  // Nunca la pantalla ni otra ventana: la interfaz puede verse a sí misma, sin sonido, y nada más.
  ses.setDisplayMediaRequestHandler((r, dar) => dar(r.frame && r.videoRequested && !r.audioRequested && !r.frame.parent && esInterfaz(r.frame.url) ? { video: r.frame } : {}));
  ses.setPermissionCheckHandler((wc, permiso) => (PERMISOS.has(permiso) || permiso === 'media') && (!wc || esInterfaz(wc.getURL())));
}

/** `ipcMain`, pero solo para la interfaz (su marco principal). Otra página recibe un error. */
export function soloInterfaz(ipcMain) {
  const suya = (e) => !!e.senderFrame && e.senderFrame === e.sender.mainFrame && esInterfaz(e.senderFrame.url);
  return {
    handle: (canal, fn) =>
      ipcMain.handle(canal, (e, ...a) => {
        if (!suya(e)) throw new Error('Esa página no es la interfaz de @Film.');
        return fn(e, ...a);
      }),
    on: (canal, fn) => ipcMain.on(canal, (e, ...a) => (suya(e) ? fn(e, ...a) : undefined)),
  };
}
