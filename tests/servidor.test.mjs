import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { arrancarServidor } from '../electron/servidor.mjs';

test('servidor: si falta un archivo autorizado, avisa para rehacerlo y la URL nueva es otra', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'servidor-test-'));
  const ruta = path.join(d, 'proxy.mp4');
  fs.writeFileSync(ruta, 'uno');
  const faltan = [];
  const s = await arrancarServidor({ alFaltar: (r) => faltan.push(r) });
  const u1 = s.url(ruta);
  assert.equal((await fetch(u1)).status, 200);
  fs.rmSync(ruta);
  assert.equal((await fetch(u1)).status, 404);
  assert.deepEqual(faltan, [ruta]);
  // Una ruta no autorizada no avisa.
  assert.equal((await fetch(u1.replace(encodeURIComponent(ruta), encodeURIComponent(path.join(d, 'otra.mp4'))))).status, 404);
  assert.equal(faltan.length, 1);
  // Rehecho (otra fecha): otra URL, así la vista previa lo vuelve a cargar.
  fs.writeFileSync(ruta, 'dos');
  fs.utimesSync(ruta, Date.now() / 1000 + 5, Date.now() / 1000 + 5);
  const u2 = s.url(ruta);
  assert.notEqual(u1, u2);
  assert.equal(await (await fetch(u2)).text(), 'dos');
  s.cerrar();
  fs.rmSync(d, { recursive: true, force: true });
});
