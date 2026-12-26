// La pila de efectos (shared/pila.mjs) como filtro SVG: lo que pinta la vista previa, tanto sobre un
// vídeo o un texto (`filter`) como sobre todo lo que tiene debajo una capa de ajuste (`backdrop-filter`).
// Los textos y los gráficos se exportan fotografiando esa misma capa, así que salen idénticos; los
// vídeos y las capas de ajuste, con electron/pila.mjs, que hace estas mismas cuentas con ffmpeg.
//
// Los colores de un filtro SVG van multiplicados por su alfa: cada cuenta de aquí es sobre eso.
import { bloquePx, copiasDireccional, cromaticaPx, cuentaColor, desplaza, LADO_GRANO, matrizTinte, negroVineta, pesoGrano, rgbDe, sitioGrano } from './pila.mjs';
import { k1080 } from './ventana.mjs';

const f = (x) => String(Math.round(x * 1e5) / 1e5);
const matriz = (filas) => filas.map((x) => x.map(f).join(' ')).join(' ');
const IGUAL = [[1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0]];
const TAPADO = [0, 0, 0, 0, 1]; // fila del alfa: todo opaco
const uri = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const at = (x) => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * Las primitivas del filtro. `efectos` = pilaEn(…); `k` = px de pantalla por px del lienzo; `cuadro` =
 * fotograma del montaje (el grano); `opaco` = lo que llega llena el lienzo sin transparencia; `grano` =
 * dirección de la baldosa de grano (PNG). `mascaras` = SVG de las máscaras (svgMascaras): { clip: la que lo
 * recorta, antes de sus efectos; fx: { id del efecto: la que dice dónde actúa }; capa: la de una capa de
 * ajuste, que dice dónde actúa entera }.
 * @param {any} efectos
 * @param {{ W: number, H: number, k: number, cuadro?: number, opaco?: boolean, grano?: string, mascaras?: { clip?: string, capa?: string, fx?: Record<string, string> } | null }} op
 */
export function primitivasPila(efectos, { W, H, k, cuadro = 0, opaco = false, grano = '', mascaras = null }) {
  const K = k1080(W, H);
  const [AW, AH] = [W * k, H * k];
  const out = [];
  let n = 0;
  // Cada paso, del tamaño justo del lienzo; el desenfoque direccional necesita además lo que se sale por
  // los lados entre una pasada y la siguiente (`amplio`).
  const LIENZO = { x: 0, y: 0, width: f(AW), height: f(AH) };
  let amplio = false;
  let margen = 0;
  const pon = (nombre, atributos, dentro = '') => {
    const r = `p${n++}`;
    out.push(`<${nombre} ${Object.entries(amplio ? atributos : { ...LIENZO, ...atributos }).map(([a, v]) => `${a}="${v}"`).join(' ')} result="${r}"${dentro ? `>${dentro}</${nombre}>` : ' />'}`);
    return r;
  };
  const color = (en, filas) => pon('feColorMatrix', { in: en, type: 'matrix', values: matriz(filas) });
  const sumar = (a, b, k2, k3, k4 = 0, k1 = 0) => pon('feComposite', { in: a, in2: b, operator: 'arithmetic', k1: f(k1), k2: f(k2), k3: f(k3), k4: f(k4) });
  const mover = (en, [dx, dy], zona = {}) => pon('feOffset', { in: en, dx: f(dx * k), dy: f(dy * k), ...zona });
  const canales = (en, pend, orden) => pon('feComponentTransfer', { in: en }, ['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="linear" slope="${f(pend[i])}" intercept="${f(orden)}" />`).join(''));
  const relleno = (c, a = 1) => pon('feFlood', { 'flood-color': c, 'flood-opacity': f(a) });
  const dentroDe = (a, b) => pon('feComposite', { in: a, in2: b, operator: 'in' });
  const gauss = (en, s) => pon('feGaussianBlur', { in: en, stdDeviation: f(s * k) });
  /**
   * Un desenfoque (`borrar`) sin que el borde del lienzo se vuelva transparente: fuera no hay imagen, y
   * sin esto un vídeo a pantalla completa se aclararía por los lados. El color queda como media de lo que
   * sí hay; el alfa, dividido entre cuánto del desenfoque cae dentro del lienzo.
   */
  const limpio = (en, borrar) => {
    const c = color(borrar(en), [...IGUAL, TAPADO]);
    if (opaco) return c;
    const a = borrar(color(en, [[0, 0, 0, 1, 0], [0, 0, 0, 1, 0], [0, 0, 0, 1, 0], TAPADO]));
    return dentroDe(c, color(a, [...IGUAL, [1, 0, 0, 0, 0]]));
  };
  const imagenes = [];
  const foto = (href) => {
    imagenes.push(href);
    return at(href);
  };
  const mascara = (svg) => pon('feImage', { href: foto(uri(svg)), preserveAspectRatio: 'none' });
  /** `despues` donde se ve la máscara y `antes` en lo demás. */
  const soloEn = (antes, despues, svg) => {
    const m = mascara(svg);
    const r = sumar(dentroDe(despues, m), pon('feComposite', { in: antes, in2: m, operator: 'out' }), 1, 1);
    return opaco ? color(r, [...IGUAL, TAPADO]) : r;
  };
  let cur = 'SourceGraphic';
  if (mascaras?.clip) cur = dentroDe(cur, mascara(mascaras.clip));
  for (const { id, tipo, v } of efectos) {
    const antes = cur;
    if (tipo === 'gaussiano') cur = limpio(cur, (x) => gauss(x, v.radio * K));
    else if (tipo === 'direccional') {
      const pasos = copiasDireccional(v, K);
      margen = Math.max(margen, Math.ceil(v.largo * K * k * 0.6) + 2);
      cur = limpio(cur, (x) => {
        amplio = true;
        const r = pasos.reduce((y, [ax, ay, bx, by]) => (ax === bx && ay === by ? y : sumar(mover(y, [ax, ay]), mover(y, [bx, by]), 0.5, 0.5)), x);
        amplio = false;
        return r;
      });
    } else if (tipo === 'nitidez') {
      const b = limpio(cur, (x) => gauss(x, v.radio * K));
      const r = sumar(cur, b, 1 + v.cantidad, -v.cantidad);
      // (el contorno no cambia: solo se afila lo de dentro)
      cur = opaco ? color(r, [...IGUAL, TAPADO]) : dentroDe(color(r, [...IGUAL, TAPADO]), cur);
    } else if (tipo === 'resplandor') {
      const p = 1 / (1 - v.umbral);
      const luz = canales(cur, [p, p, p], -v.umbral * p);
      const sobreNegro = opaco ? luz : pon('feMerge', {}, `<feMergeNode in="${relleno('#000')}" /><feMergeNode in="${luz}" />`);
      const g = canales(limpioOpaco(sobreNegro, v.radio * K), [v.intensidad, v.intensidad, v.intensidad], 0);
      if (opaco) cur = pon('feBlend', { in: g, in2: cur, mode: 'screen' });
      else {
        // Alrededor de un logo, el halo es luz: tan opaco como su canal más claro.
        const canal = (i) => color(g, [0, 1, 2].map(() => [0, 1, 2, 3, 4].map((j) => (j === i ? 1 : 0))).concat([TAPADO]));
        const m = pon('feBlend', { in: pon('feBlend', { in: canal(0), in2: canal(1), mode: 'lighten' }), in2: canal(2), mode: 'lighten' });
        const resto = color(m, [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [-1, 0, 0, 0, 1]]);
        cur = pon('feBlend', { in: sumar(g, resto, 1, -1), in2: cur, mode: 'screen' });
      }
    } else if (tipo === 'sombra') {
      const [r, g, b] = rgbDe(v.color);
      const s = color(mover(cur, desplaza(v.distancia * K, v.angulo)), [[0, 0, 0, 0, r], [0, 0, 0, 0, g], [0, 0, 0, 0, b], [0, 0, 0, v.opacidad, 0]]);
      cur = pon('feMerge', {}, `<feMergeNode in="${v.suavidad * K * k > 0.05 ? gauss(s, v.suavidad * K) : s}" /><feMergeNode in="${cur}" />`);
    } else if (tipo === 'color') {
      const c = cuentaColor(v);
      cur = canales(cur, c.k, c.o);
      if (Math.abs(v.saturacion - 1) > 1e-4) cur = color(cur, [...c.m.map((x) => [...x, 0, 0]), [0, 0, 0, 1, 0]]);
    } else if (tipo === 'tinte') cur = color(cur, [...matrizTinte(v).map((x) => [...x, 0, 0]), [0, 0, 0, 1, 0]]);
    else if (tipo === 'vineta') {
      const R = Math.hypot(W / 2, H / 2);
      const paradas = Array.from({ length: 33 }, (_, i) => `<stop offset="${f(i / 32)}" stop-opacity="${f(negroVineta(v, i / 32))}"/>`).join('');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="${H / 2}" r="${f(R)}">${paradas}</radialGradient><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`;
      const im = pon('feImage', { href: foto(uri(svg)), preserveAspectRatio: 'none' });
      cur = pon('feComposite', { in: im, in2: cur, operator: 'atop' });
    } else if (tipo === 'grano') {
      // La baldosa, puesta en su sitio de este fotograma, y repetida por todo el lienzo desde ahí.
      const T = v.tamano * K;
      const L = LADO_GRANO * T;
      const [x, y] = sitioGrano(cuadro).map((o) => L - Math.round(o * T));
      const im = pon('feImage', { href: foto(grano), x: f((x % L) * k), y: f((y % L) * k), width: f(L * k), height: f(L * k), preserveAspectRatio: 'none' });
      const suelo = pon('feTile', { in: im });
      const q = pesoGrano(v);
      const r = color(sumar(opaco ? cur : color(cur, [...IGUAL, TAPADO]), suelo, 1, q, (-q * 128) / 255), [...IGUAL, TAPADO]);
      cur = opaco ? r : dentroDe(r, cur);
    } else if (tipo === 'cromatica') {
      const [dx, dy] = cromaticaPx(v, K);
      if (!dx && !dy) continue;
      const solo = (i) => [0, 1, 2].map((q) => [0, 1, 2, 3, 4].map((j) => (q === i && j === i ? 1 : 0))).concat([[0, 0, 0, 1, 0]]);
      // Al correr un canal se descubre una tira en el borde del lienzo: ahí se queda sin correr.
      const correr = (en, d) => {
        const r = mover(en, d);
        if (!opaco) return r;
        return pon('feMerge', {}, `<feMergeNode in="${en}" /><feMergeNode in="${r}" />`);
      };
      const [r, g, b] = [correr(color(cur, solo(0)), [dx, dy]), color(cur, solo(1)), correr(color(cur, solo(2)), [-dx, -dy])];
      cur = sumar(sumar(r, g, 1, 1), b, 1, 1);
    } else if (tipo === 'pixelar') {
      const B = bloquePx(v, K);
      // Media de cada bloque ≈ el desenfoque que abarca lo mismo, leído en su centro. Un mapa dice a cada
      // píxel cuánto le falta para el centro de su bloque.
      const b = limpio(cur, (x) => gauss(x, B / Math.sqrt(12)));
      // (rojo = en horizontal, verde = en vertical; los bloques cortados por el borde, con su propio centro)
      const eje = (id, lado, otro) => {
        const canal = id === 'x' ? (c) => `rgb(${c},0,0)` : (c) => `rgb(0,${c},0)`;
        const [w, h] = id === 'x' ? ['width', 'height'] : ['height', 'width'];
        const [entero, resto] = [Math.floor(lado / B) * B, lado % B];
        const r = (n_, de, largo, c0, c1) => `<linearGradient id="${n_}" gradientUnits="userSpaceOnUse" ${id}1="${de}" ${id}2="${de + largo}" ${id === 'x' ? 'y' : 'x'}1="0" ${id === 'x' ? 'y' : 'x'}2="0" spreadMethod="repeat"><stop offset="0" stop-color="${canal(c0)}"/><stop offset="1" stop-color="${canal(c1)}"/></linearGradient><rect ${id}="${de ? de : 0}" ${w}="${de ? resto : entero}" ${h}="${otro}" fill="url(#${n_})" style="mix-blend-mode:screen"/>`;
        const medio = Math.round((127.5 * resto) / B);
        return r(id, 0, B, 255, 0) + (resto ? r(`${id}f`, entero, resto, 127.5 + medio, 127.5 - medio) : '');
      };
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${eje('x', W, H)}${eje('y', H, W)}</svg>`;
      const mapa = pon('feImage', { href: foto(uri(svg)), preserveAspectRatio: 'none' });
      cur = pon('feDisplacementMap', { in: b, in2: mapa, scale: f(B * k), xChannelSelector: 'R', yChannelSelector: 'G' });
      if (opaco) cur = color(cur, [...IGUAL, TAPADO]);
    }
    if (mascaras?.fx?.[id]) cur = soloEn(antes, cur, mascaras.fx[id]);
  }
  if (mascaras?.capa && cur !== 'SourceGraphic') cur = soloEn('SourceGraphic', cur, mascaras.capa);
  return { cuerpo: out.join(''), hay: out.length > 0, imagenes, zona: [-margen, -margen, AW + 2 * margen, AH + 2 * margen].map(f) };

  /** Desenfoque de algo que ya no lleva transparencia (la luz del resplandor, sobre negro). */
  function limpioOpaco(en, s) {
    return color(gauss(en, s), [...IGUAL, TAPADO]);
  }
}

/** El <filter> entero. Mide el lienzo (más un margen que no se ve si hay desenfoque direccional). */
export const filtroPila = (id, { cuerpo, zona }) =>
  `<filter id="${id}" filterUnits="userSpaceOnUse" x="${zona[0]}" y="${zona[1]}" width="${zona[2]}" height="${zona[3]}" color-interpolation-filters="sRGB">${cuerpo}</filter>`;
