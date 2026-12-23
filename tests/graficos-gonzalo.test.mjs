import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { curvaContador, leerCifra, escribirCifra, textoContando, trozosConCifras, reloj } from '../shared/contador.mjs';
import { DATOS_MARCADOR, estadoMarcador, leerClavesMarcador, presenciaMarcador } from '../shared/marcador.mjs';
import { DATOS_LLAMADA, estadoLlamada } from '../shared/llamada.mjs';
import { cfgVentana, estadoVentana, esquinasVentana, geqEsquinas, geometriaVentana } from '../shared/ventana.mjs';
import { zonaEn, zonasDe, ponerClaveZona, quitarClaveZona, zonaAnimada, hayDesenfoque } from '../shared/desenfoque.mjs';
import { cuentaTarjeta, DATOS_TARJETA } from '../shared/tarjeta.mjs';
import { congelarEn, fuenteEn, localDeFuente, normalizarProyecto, proyectoVacio, encuadreEn, fin } from '../shared/modelo.mjs';
import { libre, cssMedio } from '../shared/transformar.mjs';
import { construirGrafo, geqZona, tiempoVideo } from '../electron/exportar.mjs';

test('contador: curvas, cifras en español y cuenta de A a B', () => {
  for (const c of ['suave', 'rapida', 'lineal', 'lenta']) {
    assert.equal(curvaContador(c, 0), 0);
    assert.ok(Math.abs(curvaContador(c, 1) - 1) < 1e-9);
  }
  assert.deepEqual(leerCifra('1.250'), { v: 1250, dec: 0, miles: true });
  assert.equal(leerCifra('3,5').v, 3.5);
  assert.equal(escribirCifra(1250, 0, true), '1.250');
  // Al principio, el «desde»; al final, el número tal cual; a medias, entero (sin decimales raros).
  assert.equal(textoContando('+40 %', 0, { t0: 0, desde: 0, dur: 1, curva: 'lineal' }), '+0 %');
  assert.equal(textoContando('+40 %', 2, { t0: 0, desde: 0, dur: 1, curva: 'lineal' }), '+40 %');
  assert.match(textoContando('1.250 €', 0.5, { t0: 0, desde: 0, dur: 1, curva: 'lineal' }), /^\d{3} €$/);
  // Horas y números pegados a letras no cuentan.
  assert.equal(trozosConCifras('a las 10:30').some((x) => x.n), false);
  assert.equal(reloj(65), '01:05');
});

test('tarjeta: sin las claves nuevas no cuenta (proyectos viejos iguales)', () => {
  assert.equal(cuentaTarjeta({ titulo: 'x' }), null);
  assert.ok(cuentaTarjeta(DATOS_TARJETA));
});

test('marcador: sube con su keyframe, con cuenta, pulso y destello', () => {
  const d = { ...DATOS_MARCADOR, valor: '2', objetivo: '10', claves: '[{"t":3,"v":3}]', durCuenta: '0.6' };
  assert.deepEqual(leerClavesMarcador(d), [{ t: 3, v: 3 }]);
  assert.equal(estadoMarcador(1, d).texto, '2');
  const medio = estadoMarcador(3.3, d);
  assert.ok(medio.progreso > 0.2 && medio.progreso < 0.3); // la barra avanza; la cifra, entera
  assert.ok(medio.destello > 0 && medio.pulso > 0);
  const fin_ = estadoMarcador(5, d);
  assert.equal(fin_.texto, '3');
  assert.equal(fin_.destello, 0);
  assert.ok(Math.abs(fin_.progreso - 0.3) < 1e-9);
  assert.equal(presenciaMarcador(-0.1, 8, d).a, 0);
  assert.equal(presenciaMarcador(4, 8, d).a, 1);
});

test('llamada: entra, cuenta la duración y acaba en el estado final; sin nombres por defecto', () => {
  assert.equal(DATOS_LLAMADA.titulo, '');
  const d = { ...DATOS_LLAMADA };
  assert.ok(estadoLlamada(0, 4.2, d).a < 0.05);
  const e = estadoLlamada(2, 4.2, d);
  assert.equal(e.final, 0);
  assert.equal(e.crono, '00:01');
  assert.ok(estadoLlamada(4, 4.2, d).final > 0.9);
});

test('ventana: geometría, entrada y esquinas para perspective', () => {
  assert.equal(cfgVentana({}), null);
  const v = cfgVentana({ ventana: {} });
  const g = geometriaVentana(v, 1080, 1920);
  assert.ok(Math.abs(g.contenido.w / 1080 - 0.74) < 1e-9);
  assert.ok(Math.abs(g.contenido.h / g.contenido.w - 1920 / 1080) < 1e-9);
  const e0 = estadoVentana(0, 4, v, 1080, 1920);
  const e1 = estadoVentana(2, 4, v, 1080, 1920);
  assert.ok(e0.a < 0.05 && e1.a === 1);
  assert.ok(Math.abs(e1.contenido.w - g.contenido.w) < 1e-9);
  const esq = esquinasVentana({ x: 100, y: 200, w: 500, h: 800 }, 1080, 1920, 2);
  assert.ok(esq[0][0] < 100 && esq[3][0] > 600);
  assert.match(geqEsquinas(100, 100, [{ rx: 10, ry: 10 }, { rx: 0, ry: 0 }, { rx: 10, ry: 10 }, { rx: 10, ry: 10 }]), /^255\*if\(/);
  assert.equal(geqEsquinas(100, 100, [0, 1, 2, 3].map(() => ({ rx: 0, ry: 0 }))), '255*1');
});

test('desenfoque: zonas fijas y con keyframes en segundos del bruto', () => {
  assert.equal(hayDesenfoque({}), false);
  let z = { id: 'z', x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
  z = ponerClaveZona(z, 10, { x: 0.1, y: 0.1, w: 0.2, h: 0.2 });
  z = ponerClaveZona(z, 12, { x: 0.5, y: 0.1, w: 0.2, h: 0.2 });
  assert.ok(zonaAnimada(z));
  assert.ok(Math.abs(zonaEn(z, 11).x - 0.3) < 1e-9);
  assert.equal(zonaEn(z, 20).x, 0.5);
  const q = quitarClaveZona(quitarClaveZona(z, 12), 10);
  assert.equal(q.claves, undefined);
  assert.equal(zonasDe({ desenfoque: { zonas: [z] } })[0].radio, 18);
  assert.match(geqZona(1080, 1920, { x: 0.1, y: 0.1, w: 0.3, h: 0.1 }, 20), /^255\*clip\(/);
});

function proyectoPrueba(extra = {}) {
  const base = proyectoVacio();
  const pv = base.pistas.find((t) => t.tipo === 'video').id;
  const pa = base.pistas.find((t) => t.tipo === 'audio').id;
  const pt = base.pistas.find((t) => t.tipo === 'texto').id;
  const medio = { tipo: 'video', clave: 'k', ruta: '/x.mp4', ancho: 1920, alto: 1080, fps: 30, duracion: 60 };
  const v = { id: 'v', pista: pv, medio: 'm', start: 0, dur: 6, in: 10, enlace: 'e1', ...extra };
  const a = { id: 'a', pista: pa, medio: 'm', start: 0, dur: 6, in: 10, enlace: 'e1' };
  const s1 = { id: 's1', pista: pt, start: 1, dur: 1, texto: 'antes' };
  const s2 = { id: 's2', pista: pt, start: 3, dur: 1, texto: 'después' };
  const s3 = { id: 's3', pista: pt, start: 1.5, dur: 2, texto: 'cruza el corte' };
  return { ...base, formato: '9:16', fps: 30, medios: { m: medio }, clips: [v, a, s1, s2, s3] };
}

test('congelar: parte en el cabezal, mete el fotograma quieto y retrasa lo de después', () => {
  const p = proyectoPrueba({ escala: 1.2 });
  const r = congelarEn(p, 'v', 2.01, 1.5);
  assert.ok(r);
  const cs = r.proyecto.clips;
  const cg = cs.find((c) => c.id === r.id);
  assert.equal(cg.congelado, true);
  assert.equal(cg.start, 2);
  assert.equal(cg.dur, 1.5);
  assert.ok(Math.abs(cg.in - 12) < 1e-9);
  assert.equal(cg.enlace, undefined);
  assert.equal(cg.escala, 1.2);
  assert.equal(fuenteEn(cg, 1), cg.in);
  assert.equal(localDeFuente(cg, 50), 0);
  // El vídeo y el audio de después, juntos y 1,5 s más tarde, con su propio enlace.
  const vDer = cs.find((c) => c.pista === p.clips[0].pista && !c.congelado && c.start > 2);
  const aDer = cs.find((c) => c.pista === p.clips[1].pista && c.start > 2);
  assert.equal(vDer.start, 3.5);
  assert.equal(aDer.start, 3.5);
  assert.ok(Math.abs(vDer.in - 12) < 1e-9);
  assert.ok(vDer.enlace && vDer.enlace === aDer.enlace);
  assert.equal(cs.find((c) => c.id === 's1').start, 1);
  assert.equal(cs.find((c) => c.id === 's2').start, 4.5);
  assert.equal(cs.find((c) => c.id === 's3').start, 1.5); // cruza el corte: se queda
  // Duración total: 6 + 1,5.
  assert.equal(Math.max(...cs.map(fin)), 7.5);
  assert.equal(congelarEn(p, 'v', 6.5, 1), null);
});

test('congelar con keyframes: el congelado lleva el encuadre de ese instante, sin keyframes', () => {
  const p = proyectoPrueba({ escala: 1, claves: { escala: [{ t: 10, v: 1 }, { t: 14, v: 2 }] } });
  const r = congelarEn(p, 'v', 2, 1);
  const cg = r.proyecto.clips.find((c) => c.id === r.id);
  assert.equal(cg.claves, undefined);
  assert.ok(Math.abs(cg.escala - encuadreEn(p.clips[0], 2).escala) < 1e-9);
});

test('exportación: congelado = un fotograma repetido; sin él, igual que antes', () => {
  assert.match(tiempoVideo({ in: 3, dur: 2, congelado: true }, 3, 30), /^trim=end_frame=1,setpts=PTS-STARTPTS,loop=loop=64:size=1/);
  const p = proyectoPrueba();
  const r = congelarEn(p, 'v', 2, 1);
  const g = construirGrafo(r.proyecto).grafo;
  assert.match(g, /loop=loop=34:size=1/);
  assert.doesNotMatch(construirGrafo(p).grafo, /loop=loop/);
});

test('radio de las esquinas: va por la geometría libre, con máscara en la exportación y en la vista previa', () => {
  const p = proyectoPrueba({ escala: 0.3, radio: 40 });
  assert.ok(libre(p.clips[0]));
  assert.ok(!libre({ ...p.clips[0], radio: 0, escala: 1 }));
  const g = construirGrafo(p).grafo;
  assert.match(g, /alphamerge/);
  assert.match(g, /geq=lum='255\*if\(/);
  const css = cssMedio(p.medios.m, p.clips[0], 1080, 1920, 0.5);
  assert.match(css.clip, /round [\d.]+px \/ [\d.]+px\)$/);
  // Sin radio, el grafo y el CSS no cambian.
  const sin = proyectoPrueba({ escala: 0.3 });
  assert.doesNotMatch(construirGrafo(sin).grafo, /alphamerge/);
  assert.equal(cssMedio(sin.medios.m, sin.clips[0], 1080, 1920, 0.5).clip, '');
});

test('exportación: ventana flotante y desenfoque por zonas', () => {
  const dirTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ventana-'));
  const p = proyectoPrueba({ ventana: { url: 'aify.app' }, desenfoque: { todo: 0, zonas: [{ id: 'z', x: 0.1, y: 0.2, w: 0.3, h: 0.1 }] } });
  const g = construirGrafo(p, { dirTmp }).grafo;
  assert.match(g, /perspective=x0='.*sense=destination:interpolation=cubic:eval=frame,format=gbrap,sendcmd=f=/);
  assert.match(g, /color=c=0x1C1C1F/);
  assert.match(g, /gblur=sigma=28(\.0+)?/);
  assert.ok(fs.readdirSync(dirTmp).some((f) => f.startsWith('ventana-')));
  // Fondo desenfocado: el propio plano, desenfocado y oscurecido.
  const g2 = construirGrafo(proyectoPrueba({ ventana: { fondo: 'desenfoque', entra: { tipo: 'ninguno' }, sale: { tipo: 'ninguno' } } }), { dirTmp }).grafo;
  assert.match(g2, /gblur=sigma=40(\.0+)?,colorchannelmixer=rr=0\.75/);
  assert.doesNotMatch(g2, /sendcmd/); // sin fundido, sin comandos
  // La copia limpia: sin ventana (es un gráfico), con el desenfoque (tapa datos).
  const limpia = construirGrafo(p, { dirTmp, limpia: true }).grafo;
  assert.doesNotMatch(limpia, /sendcmd/);
  assert.match(limpia, /gblur/);
  fs.rmSync(dirTmp, { recursive: true, force: true });
});

test('proyectos viejos: normalizar no añade nada de lo nuevo', () => {
  const p = normalizarProyecto(proyectoPrueba());
  for (const c of p.clips) for (const k of ['congelado', 'radio', 'ventana', 'desenfoque']) assert.equal(c[k], undefined);
  assert.doesNotMatch(construirGrafo(p).grafo, /alphamerge|sendcmd|gblur/);
});

import { ajusteDe, conCuenta, fundidoFinal } from '../shared/parametros-documental.mjs';
test('rótulos: fundido al salir y número que cuenta, apagados por defecto', () => {
  const g = { tipo: 'lugar', datos: {} };
  assert.equal(fundidoFinal(g, 2.9, 3), 1);
  const f = { tipo: 'lugar', datos: { fundidoFinal: '0.5' } };
  assert.equal(fundidoFinal(f, 2, 3), 1);
  assert.ok(fundidoFinal(f, 2.75, 3) > 0 && fundidoFinal(f, 2.75, 3) < 1);
  const n = { tipo: 'numerogrande', datos: { numero: '30' } };
  assert.equal(conCuenta(n, 0.1, textoContando), n);
  assert.equal(ajusteDe(n, 'cuenta'), 'no');
  const c = { tipo: 'numerogrande', datos: { numero: '30', cuenta: 'si' } };
  assert.equal(conCuenta(c, 0, textoContando).datos.numero, '0');
  assert.equal(conCuenta(c, 2, textoContando).datos.numero, '30');
});
