// Tarjeta flotante: tiempos de entrada y salida, palabra a palabra, iconos escalonados y datos
// raros o de proyectos de antes (la tarjeta se pinta igual en el visor y en la exportación porque
// todo sale de estas cuentas con el segundo local del clip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DATOS_TARJETA,
  abiertaLinea,
  conLineas,
  desenfoqueMovimiento,
  estadoIcono,
  estadoPalabra,
  estadoTarjeta,
  leerLineas,
  lineaTitulo,
  mediosTarjeta,
  numTarjeta,
  tiemposDeLinea,
  tiemposIconos,
} from '../shared/tarjeta.mjs';
import { normalizarProyecto } from '../shared/modelo.mjs';

const cerca = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('los datos de fábrica son todo texto y traen las líneas de la referencia', () => {
  for (const [k, v] of Object.entries(DATOS_TARJETA)) assert.equal(typeof v, 'string', k);
  const ls = leerLineas(DATOS_TARJETA);
  assert.deepEqual(
    ls.map((l) => l.icono),
    ['casa', 'cubiertos', 'calendario', 'libro'],
  );
  assert.ok(ls.every((l, i) => !i || l.t > ls[i - 1].t));
});

test('entra desde la izquierda en durEntra con ease-out y sale acelerando', () => {
  const d = { entra: 'izquierda', sale: 'izquierda', durEntra: 0.3, durSale: 0.35 };
  const e0 = estadoTarjeta(0, 5, d);
  cerca(e0.dx, -1);
  assert.ok(e0.vx > 0, 'se mueve hacia la derecha al entrar');
  // Ease-out: en el primer tercio ya ha recorrido más de la mitad.
  assert.ok(estadoTarjeta(0.1, 5, d).dx > -0.5);
  cerca(estadoTarjeta(0.3, 5, d).dx, 0);
  cerca(estadoTarjeta(2, 5, d).dx, 0);
  cerca(estadoTarjeta(2, 5, d).vx, 0);
  // Salida: ease-in (al principio apenas se mueve), velocidad hacia la izquierda, al final fuera.
  const s1 = estadoTarjeta(5 - 0.35 + 0.05, 5, d);
  assert.ok(s1.dx > -0.05 && s1.dx < 0);
  assert.ok(estadoTarjeta(4.95, 5, d).vx < 0);
  assert.ok(estadoTarjeta(4.999, 5, d).dx < -0.95);
  // Fuera del clip, nada.
  assert.equal(estadoTarjeta(-0.01, 5, d).a, 0);
  assert.equal(estadoTarjeta(5, 5, d).a, 0);
});

test('el desenfoque de movimiento va con la velocidad y se apaga parada', () => {
  const d = { entra: 'izquierda', durEntra: 0.3 };
  const fuerte = desenfoqueMovimiento(estadoTarjeta(0, 5, d).vx, 800, 25);
  const flojo = desenfoqueMovimiento(estadoTarjeta(0.25, 5, d).vx, 800, 25);
  assert.ok(fuerte > 20 && fuerte <= 70, `fuerte ${fuerte}`);
  assert.ok(flojo < fuerte / 4);
  assert.equal(desenfoqueMovimiento(estadoTarjeta(1, 5, d).vx, 800, 25), 0);
});

test('píldora: empieza pequeña y girada, se abre y luego enseña lo de dentro', () => {
  const d = { entra: 'pop', sale: 'pop', durEntra: 0.5, durSale: 0.4 };
  const a = estadoTarjeta(0.02, 4, d);
  assert.ok(a.pildora > 0.99 && a.giro > 10 && a.contenido === 0 && a.escala < 0.85);
  const b = estadoTarjeta(0.5, 4, d);
  cerca(b.pildora, 0);
  cerca(b.contenido, 1);
  const s = estadoTarjeta(3.85, 4, d);
  assert.ok(s.pildora > 0.5 && s.contenido < 0.5);
  assert.ok(estadoTarjeta(3.999, 4, d).a < 0.05);
});

test('abajo y fundido', () => {
  assert.ok(estadoTarjeta(0, 3, { entra: 'abajo' }).dy > 0.99);
  assert.ok(estadoTarjeta(0, 3, { entra: 'abajo' }).vy < 0);
  cerca(estadoTarjeta(0, 3, { entra: 'fundido' }).a, 0);
  cerca(estadoTarjeta(1, 3, { entra: 'fundido' }).a, 1);
});

test('palabra a palabra: al ritmo, con sus tiempos o todas a la vez', () => {
  const l = { texto: 'llamar a posibles  clientes', icono: 'telefono', t: 1 };
  assert.deepEqual(tiemposDeLinea(l, 0.2).map((x) => +x.toFixed(3)), [1, 1.2, 1.4, 1.6]);
  // Con sus tiempos; los que faltan siguen al ritmo desde el último.
  assert.deepEqual(tiemposDeLinea({ ...l, tiempos: [1, 1.1, 2.3] }, 0.2).map((x) => +x.toFixed(3)), [1, 1.1, 2.3, 2.5]);
  assert.deepEqual(tiemposDeLinea(l, 0.2, false), [1, 1, 1, 1]);
});

test('una palabra entra desenfocada, baja y pequeña, gris, y se asienta en blanco', () => {
  const antes = estadoPalabra(0.9, 1);
  assert.equal(antes.a, 0);
  const justo = estadoPalabra(1.02, 1);
  assert.ok(justo.blur > 5 && justo.dy > 6 && justo.escala < 0.9 && justo.gris < 0.6);
  const luego = estadoPalabra(1.5, 1);
  cerca(luego.a, 1);
  cerca(luego.blur, 0);
  cerca(luego.dy, 0);
  cerca(luego.escala, 1);
  cerca(luego.gris, 1, 1e-3);
});

test('iconos: pop de 0,6 a 1 y, si llegan juntos, uno cada 2 fotogramas', () => {
  assert.equal(estadoIcono(0.99, 1).a, 0);
  const i = estadoIcono(1.05, 1);
  assert.ok(i.escala > 0.6 && i.escala < 1.2 && i.a > 0);
  cerca(estadoIcono(2, 1).escala, 1);
  const ts = tiemposIconos([{ t: 0.5 }, { t: 0.5 }, { t: 0.5 }, { t: 3 }], 24);
  cerca(ts[1] - ts[0], 2 / 24);
  cerca(ts[2] - ts[1], 2 / 24);
  assert.equal(ts[3], 3);
});

test('la tarjeta crece al llegar cada línea (o guarda el sitio)', () => {
  assert.equal(abiertaLinea(0, 2, true), 0);
  cerca(abiertaLinea(2.5, 2, true), 1);
  assert.equal(abiertaLinea(0, 2, false), 1);
});

test('título: entra al llegar la tarjeta o en su segundo, con los tiempos de sus palabras', () => {
  cerca(lineaTitulo({ titulo: 'hola', durEntra: '0.3' }).t, 0.24);
  assert.equal(lineaTitulo({ titulo: 'hola', tTitulo: '1,5' }).t, 1.5);
  const t = lineaTitulo({ titulo: 'qué vamos a hacer hoy', tiemposTitulo: '0.1|0.2|0.25|0.3|0.6' });
  assert.equal(t.t, 0.1);
  assert.deepEqual(tiemposDeLinea(t, 0.18), [0.1, 0.2, 0.25, 0.3, 0.6]);
});

test('imágenes de la tarjeta: logo e iconos propios van a medios (la exportación los sirve)', () => {
  const d = conLineas({ ...DATOS_TARJETA, logo: 'm1' }, [
    { texto: 'a', icono: 'm:m2', t: 0 },
    { texto: 'b', icono: 'casa', t: 1 },
    { texto: 'c', icono: 'm:m1', t: 2 },
  ]);
  assert.equal(d.medios, 'm1,m2');
  assert.equal(d.tipos, 'i,i');
  assert.deepEqual(mediosTarjeta({}), { medios: '', tipos: '' });
});

test('datos raros o de antes no rompen nada', () => {
  assert.deepEqual(leerLineas({}), []);
  assert.deepEqual(leerLineas({ lineas: 'no es json' }), []);
  assert.deepEqual(leerLineas({ lineas: '{"a":1}' }), []);
  const ls = leerLineas({ lineas: '[null, {"texto": 3}, {"texto":"x","t":"2","tiempos":[1,"y"]}]' });
  assert.equal(ls.length, 2);
  assert.equal(ls[0].texto, '3');
  assert.equal(ls[0].t, 0);
  assert.equal(ls[1].t, 2);
  assert.deepEqual(ls[1].tiempos, [1]);
  assert.equal(numTarjeta({ tam: '' }, 'tam', 40), 40);
  assert.equal(numTarjeta({ tam: '36,5' }, 'tam', 40), 36.5);
  assert.equal(numTarjeta({ tam: 'grande' }, 'tam', 40), 40);
  // Sin entrada/salida conocidas: se comporta como un fundido, no se rompe.
  const e = estadoTarjeta(1, 3, { entra: 'otra', sale: 'otra' });
  assert.equal(e.a, 1);
});

test('un proyecto con tarjeta y uno de antes se abren igual (normalizarProyecto no toca el gráfico)', () => {
  const g = { tipo: 'tarjetaflotante', datos: { titulo: 't', lineas: '[]' }, y: 0.2, acento: '#FF7A1A' };
  const p = normalizarProyecto({ nombre: 'x', formato: '16:9', fps: 25, medios: {}, pistas: [{ id: 'g1', tipo: 'texto', papel: 'grafico', nombre: 'G' }], clips: [{ id: 'c1', medio: '', pista: 'g1', start: 1, in: 0, dur: 4, grafico: g }] });
  assert.deepEqual(p.clips.find((c) => c.id === 'c1').grafico, g);
  const viejo = normalizarProyecto({ nombre: 'y', formato: '9:16', fps: 30, medios: {}, pistas: [], clips: [{ id: 'c2', medio: '', pista: 't1', start: 0, in: 0, dur: 2, grafico: { tipo: 'emoji', datos: { emoji: '🔍' } } }] });
  assert.equal(viejo.clips[0].grafico.tipo, 'emoji');
});
