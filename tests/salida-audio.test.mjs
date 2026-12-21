// Salida de sonido de la vista previa: se vuelve a abrir si el dispositivo falla o cambia la salida
// por defecto (auriculares Bluetooth que se desconectan y vuelven), sin tocar el grafo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firmaSalida, vigilarSalida } from '../shared/salidaAudio.mjs';

const jbl = [
  { kind: 'audiooutput', deviceId: 'default', label: 'Default - JBL LIVE FLEX (Bluetooth)', groupId: 'g1' },
  { kind: 'audiooutput', deviceId: 'a', label: 'Internal Speakers (Built-in)', groupId: 'g2' },
  { kind: 'audiooutput', deviceId: 'b', label: 'JBL LIVE FLEX (Bluetooth)', groupId: 'g1' },
  { kind: 'audioinput', deviceId: 'default', label: 'Default - MacBook Microphone', groupId: 'g3' },
];
const altavoces = jbl.filter((d) => d.deviceId !== 'b').map((d) => (d.kind === 'audiooutput' && d.deviceId === 'default' ? { ...d, label: 'Default - Internal Speakers (Built-in)' } : d));

function eventos() {
  const oyentes = {};
  return {
    addEventListener: (n, f) => (oyentes[n] ||= []).push(f),
    emitir: (n) => Promise.all((oyentes[n] || []).map((f) => f())),
  };
}
function contexto(estado = 'running') {
  const c = { ...eventos(), state: estado, sinkId: '', llamadas: [], resumes: 0 };
  c.setSinkId = async (id) => {
    c.llamadas.push(id);
    c.sinkId = id;
  };
  c.resume = async () => {
    c.resumes++;
    c.state = 'running';
  };
  return c;
}
function dispositivos(lista) {
  const md = { ...eventos(), lista };
  md.enumerateDevices = async () => md.lista;
  return md;
}

test('firma: el nombre de la salida por defecto; un micrófono nuevo no la cambia', () => {
  assert.equal(firmaSalida(jbl), 'Default - JBL LIVE FLEX (Bluetooth)');
  assert.equal(firmaSalida([...jbl, { kind: 'audioinput', deviceId: 'x', label: 'USB mic', groupId: 'g9' }]), firmaSalida(jbl));
  assert.notEqual(firmaSalida(altavoces), firmaSalida(jbl));
  // Sin nombres (sin permiso), la lista de salidas.
  const sinNombre = jbl.map((d) => ({ ...d, label: '' }));
  assert.equal(firmaSalida(sinNombre), 'default|g1|;a|g2|;b|g1|');
});

test('un error del dispositivo vuelve a abrir la salida: ninguna y otra vez la que tenía', async () => {
  const c = contexto();
  const avisos = [];
  const s = vigilarSalida(c, dispositivos(jbl), (m) => avisos.push(m));
  await s.listo;
  await c.emitir('error');
  assert.deepEqual(c.llamadas, [{ type: 'none' }, '']);
  assert.match(avisos[0], /reabierta/);
});

test('Bluetooth que se va y vuelve: se reabre en cada cambio de la salida por defecto, no con un micrófono', async () => {
  const c = contexto();
  const md = dispositivos(jbl);
  const s = vigilarSalida(c, md);
  await s.listo;
  md.lista = [...jbl, { kind: 'audioinput', deviceId: 'x', label: 'USB mic', groupId: 'g9' }];
  await md.emitir('devicechange');
  assert.equal(c.llamadas.length, 0);
  md.lista = altavoces;
  await md.emitir('devicechange');
  md.lista = jbl;
  await md.emitir('devicechange');
  assert.deepEqual(c.llamadas, [{ type: 'none' }, '', { type: 'none' }, '']);
});

test('al reproducir: si el aviso del cambio no llegó, se reabre; si la salida es la misma, nada', async () => {
  const c = contexto();
  const md = dispositivos(jbl);
  const s = vigilarSalida(c, md);
  await s.listo;
  await s.comprobar();
  assert.equal(c.llamadas.length, 0);
  md.lista = altavoces; // sin devicechange
  await s.comprobar();
  assert.deepEqual(c.llamadas, [{ type: 'none' }, '']);
});

test('contexto parado o «interrupted»: se reanuda; dos avisos a la vez, una sola reapertura; cerrado, nada', async () => {
  const c = contexto('interrupted');
  const s = vigilarSalida(c, undefined);
  await Promise.all([s.reabrir('a'), s.reabrir('b')]);
  assert.equal(c.llamadas.length, 2);
  assert.equal(c.resumes, 1);
  assert.equal(c.state, 'running');
  const cerrado = contexto('closed');
  await vigilarSalida(cerrado, undefined).reabrir('x');
  assert.equal(cerrado.llamadas.length, 0);
});

test('sin setSinkId (otro navegador): solo se reanuda, sin romper', async () => {
  const c = contexto('suspended');
  delete c.setSinkId;
  const avisos = [];
  await vigilarSalida(c, undefined, (m, e) => avisos.push([m, e])).reabrir('x');
  assert.equal(c.state, 'running');
  assert.equal(avisos[0][1], undefined);
});
