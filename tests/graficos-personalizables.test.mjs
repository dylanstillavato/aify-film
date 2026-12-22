// Silueta, destello, máquina de escribir, featuring, terminal y palabras de la cabeza:
// personalizables, y sin tocar nada igual que antes (los proyectos viejos no cambian).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ajusteDe, fraseTerminal, moverPalabra, subtituloATerminal, tecleoTerminal } from '../shared/parametros-documental.mjs';
import { alfaFlashCorte, blendSilueta, claveMascaraSilueta, estiloSilueta, expresionesSilueta, filtrosMascaraSilueta, mascaraSiluetaPorDefecto, siluetaClipEn, siluetaEn } from '../shared/documental.mjs';

const n6 = (x) => Number(x).toFixed(6);
/** La expresión de blend de antes de los ajustes (copiada tal cual), para compararla. */
function blendAntes(clips, fps, A) {
  const F = [];
  const S = [];
  const K = [];
  const fA = Math.round(A * fps);
  const tabla = { siluetanegro: 10, siluetaparpadeo: 3 };
  const fondo = [0, 0, 0, 0.25, 0.7, 0.9];
  const rebote = [1.35, 1.22, 1.1, 1.03];
  for (const c of clips) {
    for (let j = 0; j < tabla[c.grafico.tipo]; j++) {
      let r = null;
      if (c.grafico.tipo === 'siluetanegro') r = j < 6 ? { fondo: fondo[j], silueta: true, brillo: 1 } : { fondo: 1, silueta: false, brillo: rebote[j - 6] };
      else if (j === 0 || j === 2) r = { fondo: 1, silueta: true, brillo: 1 };
      if (!r) continue;
      const en = `eq(N,${Math.round(c.start * fps + j) - fA + 1})`;
      if (r.fondo !== 1) F.push(`${en}*${n6(r.fondo - 1)}`);
      if (r.silueta) S.push(en);
      if (r.brillo !== 1) K.push(`${en}*${n6(r.brillo - 1)}`);
    }
  }
  const ex = { F: `(1${F.map((x) => `+${x}`).join('')})`, S: S.length ? `min(1,${S.join('+')})` : '0', K: `(1${K.map((x) => `+${x}`).join('')})` };
  const Sm = `${ex.S}*B/255`;
  return `min(255,(A*${ex.F}*(1-${Sm})+242*${Sm})*${ex.K})`;
}

const sil = (tipo, start, datos = {}) => ({ start, dur: 0.4, grafico: { tipo, datos } });

test('silueta: sin ajustes, la misma expresión de ffmpeg que antes', () => {
  const clips = [sil('siluetanegro', 14.6), sil('siluetaparpadeo', 18.6), sil('siluetanegro', 28.6)];
  for (const A of [0, 10, 15]) {
    const ex = expresionesSilueta(clips, 25, A);
    assert.equal(ex.porPlano, false);
    assert.equal(blendSilueta(ex, `${ex.S}*B/255`), blendAntes(clips, 25, A));
  }
  const e = estiloSilueta(clips[0].grafico);
  assert.deepEqual(e.color, [242, 242, 242]);
  assert.deepEqual(e.fondoColor, [0, 0, 0]);
  assert.equal(e.opacidad, 1);
  assert.ok(mascaraSiluetaPorDefecto(e));
  assert.equal(claveMascaraSilueta(e), '');
  assert.deepEqual(filtrosMascaraSilueta(e, 1920, 1080), []);
});

test('silueta: color, opacidad y fondo van por plano; la forma, en filtros de la máscara', () => {
  const c = sil('siluetanegro', 1, { silColor: '#FF0000', silOpacidad: '0.5', fondoColor: '#000080' });
  const ex = expresionesSilueta([c], 25, 0);
  assert.ok(ex.porPlano);
  // gbrp: 0 = verde, 1 = azul, 2 = rojo
  assert.match(ex.color[2], /\+eq\(N,26\)\*13/); // 255 − 242
  assert.match(ex.color[0], /\*-242/);
  assert.match(ex.S, /eq\(N,26\)\*0\.500000/);
  assert.equal(ex.fondo[2], null);
  assert.match(ex.fondo[1], /\*128/);
  assert.match(blendSilueta(ex, 'S', 1), /^min\(255,\(\(A\*\(1.*\)\+\(.*\)\*\(1-\(1/);
  const forma = estiloSilueta({ tipo: 'siluetanegro', datos: { silBorde: '20', silSuave: '4', silX: '-30', silY: '10', silDetras: 'si' } });
  assert.ok(!mascaraSiluetaPorDefecto(forma));
  const f = filtrosMascaraSilueta(forma, 960, 540);
  assert.deepEqual(f, ['gblur=sigma=8.400000', "lut=y='clip((val-30)*25.5+127.5\\,0\\,255)'", 'gblur=sigma=2.000000', 'pad=975:545:0:5:black', 'crop=960:540:15:0', "lut=y='if(lte(val\\,16)\\,0\\,val)'"]);
  // Encoger: umbral alto.
  assert.match(filtrosMascaraSilueta({ ...forma, borde: -10, suave: 0, dx: 0, dy: 0 }, 1920, 1080)[1], /val-225/);
});

test('silueta: el clip que toca y lo de siempre en siluetaEn', () => {
  const c = sil('siluetanegro', 1);
  assert.deepEqual(siluetaEn([c], 1, 25), { fondo: 0, silueta: true, brillo: 1 });
  assert.equal(siluetaClipEn([c], 1, 25).c, c);
  assert.equal(siluetaClipEn([c], 2, 25), null);
});

test('destello: por defecto como siempre; intensidad y fotogramas por paso', () => {
  const g = { tipo: 'flashcorte', datos: { modo: 'corte' } };
  assert.equal(alfaFlashCorte(g, 0, 0.08, 25), 0.85);
  assert.equal(alfaFlashCorte(g, 0.04, 0.08, 25), 0.35);
  assert.equal(ajusteDe(g, 'forma'), 'pantalla');
  assert.equal(ajusteDe(g, 'colorFlash'), '#FFFFFF');
  assert.equal(ajusteDe({ ...g, acento: '#FF0000' }, 'colorFlash'), '#FF0000');
  const largo = { tipo: 'flashcorte', datos: { modo: 'corte', pasos: '2', fuerza: '0.5' } };
  assert.equal(alfaFlashCorte(largo, 0.04, 0.2, 25), 0.425); // fotograma 1, aún el primer paso
  assert.equal(alfaFlashCorte(largo, 0.08, 0.2, 25), 0.175);
  assert.equal(alfaFlashCorte(largo, 0.16, 0.2, 25), 0);
  assert.equal(alfaFlashCorte({ datos: { fuerza: '0' } }, 0, 0.08, 25), 0);
});

test('máquina de escribir: sin cursor y a 0,07 s por letra, como siempre', () => {
  const g = { tipo: 'maquina', datos: { texto: 'LUNES' } };
  assert.equal(ajusteDe(g, 'cursor'), 'no');
  assert.equal(ajusteDe(g, 'intervalo'), 0.07);
  assert.equal(ajusteDe({ ...g, datos: { intervalo: '0.1' } }, 'intervalo'), 0.1);
  assert.equal(ajusteDe({ ...g, datos: { lColor: '#FF0000' } }, 'cursorColor'), '#FF0000');
});

test('featuring: el fundido es la cuarta parte de la entrada (0,25 s) y sin salida', () => {
  const g = { tipo: 'featuring', datos: {} };
  assert.equal(ajusteDe(g, 'tFundido'), 0.25);
  assert.equal(ajusteDe({ tipo: 'featuring', datos: { tEntra: '2' } }, 'tFundido'), 0.5);
  assert.equal(ajusteDe({ tipo: 'featuring', datos: { tFundido: '0.4' } }, 'tFundido'), 0.4);
  assert.equal(ajusteDe(g, 'tFundidoSale'), 0);
});

test('palabras arrastradas: no pasan a sus vecinas ni salen del clip', () => {
  const ts = '0.0500|0.2300|0.3300|0.7400';
  assert.equal(moverPalabra(ts, 1, 0.3, 1), '0.0500|0.3000|0.3300|0.7400');
  assert.equal(moverPalabra(ts, 1, 0.9, 1), '0.0500|0.3200|0.3300|0.7400');
  assert.equal(moverPalabra(ts, 0, -1, 1), '0.0000|0.2300|0.3300|0.7400');
  assert.equal(moverPalabra(ts, 3, 5, 1), '0.0500|0.2300|0.3300|0.9500');
});

test('terminal: tecleo al ritmo de las palabras, líneas y frases', () => {
  const ps = ['hola', 'qué', 'tal', 'estamos', 'todos', 'hoy'];
  const ts = [0, 0.5, 1, 1.5, 2, 2.5];
  assert.equal(tecleoTerminal(ps, ts, -0.1).visibles, 0);
  assert.equal(tecleoTerminal(ps, ts, 0.06).visibles, 2); // 0,035 s por letra
  assert.equal(tecleoTerminal(ps, ts, 0.6).visibles, 5 + 3); // «hola » + «qué»
  const r = tecleoTerminal(ps, ts, 9, 0.035, 12, 2);
  assert.deepEqual(r.lineas, ['hola qué tal', 'estamos']);
  assert.equal(tecleoTerminal(ps, ts, 0.01, 0).visibles, 4);
  assert.equal(fraseTerminal(ps, ts, '', -1), null);
  assert.deepEqual(fraseTerminal(ps, ts, '3', 1.2).palabras, ['hola', 'qué', 'tal']);
  assert.deepEqual(fraseTerminal(ps, ts, '3', 1.6).palabras, ['estamos', 'todos', 'hoy']);
});

test('subtítulo normal → tipo terminal: mismo sitio, palabras y momentos', () => {
  const c = { id: 'a', pista: 't1', start: 3, dur: 2, in: 0, medio: '', texto: 'esto *es* muy fácil', tiempos: [0, 0.3, 0.6, 0.9], estilo: { fuente: 'X' } };
  const t = subtituloATerminal(c);
  assert.equal(t.texto, undefined);
  assert.equal(t.estilo, undefined);
  assert.equal(t.start, 3);
  assert.equal(t.grafico.tipo, 'terminal');
  assert.equal(t.grafico.datos.palabras, 'esto|es|muy|fácil');
  assert.equal(t.grafico.datos.tiempos, '0.0000|0.3000|0.6000|0.9000');
  assert.equal(subtituloATerminal({ ...c, tiempos: undefined }).grafico.datos.tiempos.split('|').length, 4);
});
