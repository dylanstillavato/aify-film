// Salida de sonido de la vista previa (src/audioPrevia.ts).
//
// El AudioContext se crea una vez por ventana y vive toda la sesión. Si la salida del sistema se
// cae (unos auriculares Bluetooth que se desconectan y vuelven, otra salida por defecto), Chromium
// puede dejarlo «running», con el reloj avanzando, pero mandando el sonido a ninguna parte; y como
// los reproductores van por Web Audio (el vídeo está silenciado), la vista previa se queda muda
// hasta reiniciar @Film. Con un error del dispositivo o un cambio de la salida por defecto se
// vuelve a abrir la salida: pasar por «ninguna» y volver a la que tenía crea un dispositivo nuevo
// sin tocar el grafo (un reproductor no se puede enganchar a otro contexto).

/**
 * Firma de la salida por defecto: su nombre («Default - JBL…») o, si el sistema no da nombres, la
 * lista de salidas. Un micrófono que aparece no la cambia.
 * @param {{ kind: string, deviceId: string, label: string, groupId?: string }[]} dispositivos
 */
export function firmaSalida(dispositivos) {
  const salidas = dispositivos.filter((d) => d.kind === 'audiooutput');
  const def = salidas.find((d) => d.deviceId === 'default');
  if (def?.label) return def.label;
  return salidas.map((d) => `${d.deviceId}|${d.groupId || ''}|${d.label}`).join(';');
}

/**
 * Vigila la salida del contexto y la vuelve a abrir cuando hace falta.
 * @param {any} ctx AudioContext
 * @param {any} [mediaDevices] navigator.mediaDevices
 * @param {(msg: string, err?: unknown) => void} [avisar]
 * @returns {{ reabrir: (motivo: string) => Promise<void>, comprobar: () => Promise<void>, listo: Promise<void> }}
 */
export function vigilarSalida(ctx, mediaDevices, avisar = () => {}) {
  /** @type {Promise<void> | null} */
  let enCurso = null;
  const reabrir = (motivo) => {
    if (ctx.state === 'closed') return Promise.resolve();
    if (enCurso) return enCurso;
    enCurso = (async () => {
      try {
        if (typeof ctx.setSinkId === 'function') {
          const actual = typeof ctx.sinkId === 'string' ? ctx.sinkId : '';
          await ctx.setSinkId({ type: 'none' });
          await ctx.setSinkId(actual);
        }
        if (ctx.state !== 'running') await ctx.resume();
        avisar(`salida reabierta (${motivo})`);
      } catch (e) {
        avisar(`no se pudo reabrir la salida (${motivo})`, e);
      } finally {
        enCurso = null;
      }
    })();
    return enCurso;
  };
  ctx.addEventListener('error', () => reabrir('error del dispositivo'));
  let listo = Promise.resolve();
  let comprobar = () => Promise.resolve();
  if (mediaDevices?.enumerateDevices) {
    /** @type {string | null} */
    let firma = null;
    const leer = () => mediaDevices.enumerateDevices().then(firmaSalida, () => null);
    // Si la salida por defecto ya no es la de antes, se vuelve a abrir.
    const mirar = async (cuando) => {
      const f = await leer();
      if (f === null || f === firma) return;
      const antes = firma;
      firma = f;
      if (antes !== null) await reabrir(`${cuando}: ${f}`);
    };
    listo = leer().then((f) => {
      firma = f;
    });
    mediaDevices.addEventListener?.('devicechange', () => mirar('cambio de salida'));
    // Al darle a reproducir (por si el aviso del cambio no llegó).
    comprobar = () => mirar('al reproducir');
  }
  return { reabrir, comprobar, listo };
}
