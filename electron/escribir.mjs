// Guardar un archivo entero o nada: se escribe al lado y se cambia por el de antes. Si la app se cierra, se
// quita el USB o no cabe a mitad, el de antes sigue como estaba (con writeFileSync se quedaba cortado).
import crypto from 'node:crypto';
import fs from 'node:fs';

/** `seguro`: espera a que esté en el disco de verdad (al guardar a mano; el autoguardado no lo necesita). */
export function escribirEntero(ruta, datos, { seguro = false } = {}) {
  let real = ruta;
  let modo = 0o644;
  try {
    real = fs.realpathSync(ruta); // un alias sigue siendo un alias
    modo = fs.statSync(real).mode & 0o777;
  } catch {}
  const tmp = `${real}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', modo);
  } catch (e) {
    // Carpetas donde se puede cambiar el archivo pero no crear otro: como antes.
    if (e.code !== 'EACCES' && e.code !== 'EPERM') throw e;
    fs.writeFileSync(real, datos);
    return;
  }
  try {
    try {
      fs.writeFileSync(fd, datos);
      if (seguro) fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, real);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}
