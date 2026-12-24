// La pila de efectos, los modos de fusión y las capas de ajuste (shared/pila.mjs) con ffmpeg. Las
// cuentas son las de la vista previa (shared/pila-svg.mjs), efecto a efecto y en el mismo orden.
//
// - Se trabaja en RGB de 10 bits con los colores del vídeo dichos a las claras (bt709): sin decirlo,
//   ffmpeg supone los de definición estándar.
// - Lo que lleva transparencia va siempre en un formato con alfa (gbrap10le): gbrp la perdería.
// - Todo se cuenta desde el fotograma del clip en el que empieza la pieza y el grano, desde el fotograma
//   del montaje: da igual por dónde se parta la exportación.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { baldosaGrano, bloquePx, copiasDireccional, cromaticaPx, cuentaColor, desplaza, LADO_GRANO, matrizTinte, negroVineta, pesoGrano, rgbDe, sitioGrano } from '../shared/pila.mjs';
import { k1080 } from '../shared/ventana.mjs';
import { ponerMascaras } from './mascaras.mjs';

const MAX = 1023;
const n5 = (x) => Number(x).toFixed(5);
const escapar = (r) => r.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
let UNICO = 0;

/** De los colores del vídeo a RGB y vuelta, sin pasar por los de definición estándar. */
export const aRgb = (alfa, bits = 10) => `scale=in_color_matrix=bt709:in_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=gbr${alfa ? 'a' : ''}p${bits > 8 ? '10le' : ''}`;
export const aVideo = (pix) => `scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=${pix}`;

/**
 * Un filtro con sus ajustes de cada fotograma: `vals` = [{ opción: valor }] (uno solo si no cambia). Los
 * que cambian van con un sendcmd pegado delante, un cuarto de fotograma antes de que llegue el suyo.
 */
export function filtro(nombre, vals, { fps, dirTmp }, fijas = '') {
  const txt = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : n5(v)) : v);
  const ops = (o) => Object.entries(o).map(([k, v]) => `${k}=${txt(v)}`).join(':');
  const claves = Object.keys(vals[0]);
  const cambian = claves.filter((k) => vals.some((v) => txt(v[k]) !== txt(vals[0][k])));
  const cola = fijas ? `:${fijas}` : '';
  if (!cambian.length) return `${nombre}=${ops(vals[0])}${cola}`;
  const u = ++UNICO;
  const id = `${nombre}@px${u}`;
  const lineas = [];
  vals.forEach((v, j) => {
    const cs = cambian.filter((k) => j === 0 || txt(v[k]) !== txt(vals[j - 1][k])).map((k) => `${id} ${k} ${txt(v[k])}`);
    if (cs.length) lineas.push(`${Math.max(0, (j - 0.25) / fps).toFixed(5)} ${cs.join(', ')};`);
  });
  const ruta = path.join(dirTmp || os.tmpdir(), `pila-${process.pid}-${u}.cmd`);
  fs.writeFileSync(ruta, `${lineas.join('\n')}\n`);
  return `sendcmd=f='${escapar(ruta)}',${id}=${ops(vals[0])}${cola}`;
}

/**
 * Desenfoque de Gauss de `sigmas` (px, uno por fotograma o uno solo). Los grandes, a menos tamaño: sale
 * igual y tarda mucho menos (`min` = el más pequeño de todo el clip, para que todos los trozos lo hagan igual).
 */
export function gauss(sigmas, min, { W, H, ...op }) {
  let q = 1;
  while (q < 8 && min / (q * 2) >= 4 && W % (q * 2) === 0 && H % (q * 2) === 0) q *= 2;
  const g = filtro('gblur', sigmas.map((s) => ({ sigma: Math.max(0.01, s / q), sigmaV: Math.max(0.01, s / q) })), op, 'steps=3');
  return q === 1 ? g : `scale=${W / q}:${H / q}:flags=area,${g},scale=${W}:${H}:flags=bicubic`;
}
const matriz = (m) => Object.fromEntries(['r', 'g', 'b'].flatMap((a, i) => ['r', 'g', 'b'].map((b, j) => [a + b, m[i][j]])));
/** Los tres canales por `k` y más `o` (0-1), en la escala de 10 bits. */
const canales = (ks, o) => Object.fromEntries(['r', 'g', 'b'].map((c, i) => [c, `val*${n5(ks[i])}+${n5(o * MAX + 0.5)}`]));

/**
 * Pone la pila a lo que hay en [et] (RGB de 10 bits: aRgb) y devuelve la etiqueta nueva. `efectos` =
 * pilaPorFotogramas(…); `cuadro` = fotograma del montaje del primero; `N`, cuántos son; `opaco`, sin
 * transparencia. Añade a `filtros` y, con grano, a `entradas`. `mascaras` = { clip: la que lo recorta antes
 * de sus efectos, fx: Map(id del efecto → la que dice dónde actúa) }, de mascarasPorFotogramas.
 */
export function ponerPila(et, efectos, { W, H, fps, N, cuadro = 0, opaco, filtros, entradas, sig, dirTmp, mascaras = null }) {
  const K = k1080(W, H);
  const op = { fps, dirTmp, W, H };
  const pix = opaco ? 'gbrp10le' : 'gbrap10le';
  const nueva = () => `px${sig()}`;
  const fluye = (en, cadena) => {
    const r = nueva();
    filtros.push(`[${en}]${cadena}[${r}]`);
    return r;
  };
  const doble = (en) => {
    const [a, b] = [nueva(), nueva()];
    filtros.push(`[${en}]split[${a}][${b}]`);
    return [a, b];
  };
  const junta = (as, cadena) => {
    const r = nueva();
    // Las órdenes de un filtro de varias entradas viajan por la primera.
    const orden = /^(sendcmd=f='[^']*'),/.exec(cadena);
    if (orden) {
      as = [fluye(as[0], orden[1]), ...as.slice(1)];
      cadena = cadena.slice(orden[0].length);
    }
    filtros.push(`${as.map((x) => `[${x}]`).join('')}${cadena}[${r}]`);
    return r;
  };
  const PRE = opaco ? null : 'premultiply=inplace=1';
  const DES = opaco ? null : 'unpremultiply=inplace=1';
  const cad = (...xs) => xs.flat().filter(Boolean).join(',');
  const imagen = (ruta, w, h) => {
    const i = entradas.length;
    entradas.push(['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-framerate', String(fps), '-i', ruta]);
    return `${i}:v`;
  };
  const quieta = `loop=loop=${N + 8}:size=1,settb=1/${fps},setpts=N`;

  let cur = fluye(et, `settb=1/${fps},setpts=N`);
  const mascara = (m) => fluye(ponerMascaras(m, { W, H, fps, N, filtros, entradas, sig, dirTmp }), opaco ? 'format=gbrp10le' : DE_GRIS_A_TODO);
  if (mascaras?.clip) cur = recortarCon(cur, mascara(mascaras.clip), junta);
  for (const { id, tipo, vs, min = vs[0] } of efectos) {
    const suya = mascaras?.fx?.get(id);
    let antes = null;
    if (suya) [antes, cur] = doble(cur);
    const f = (nombre, fn, fijas) => filtro(nombre, vs.map(fn), op, fijas);
    if (tipo === 'gaussiano') cur = fluye(cur, cad(PRE, gauss(vs.map((v) => v.radio * K), min.radio * K, op), DES));
    else if (tipo === 'direccional') {
      const pasos = vs.map((v) => copiasDireccional(v, K));
      const n = Math.max(...pasos.map((x) => x.length));
      // Fuera del lienzo no hay imagen: la media es de lo que sí hay (como en la vista previa).
      const m = Math.ceil(Math.max(...vs.map((v) => v.largo)) * K * 0.55) + 4;
      cur = fluye(cur, cad(opaco ? 'format=gbrap10le' : PRE, `pad=${W + 2 * m}:${H + 2 * m}:${m}:${m}:color=black@0`));
      // Cada pasada mezcla la imagen con una copia corrida; lo que se va yendo hacia un lado lo endereza el
      // recorte del final (la vista previa corre las dos copias la mitad: sale lo mismo).
      for (let i = 0; i < n; i++) {
        const [a, b] = doble(cur);
        const corrida = fluye(b, filtro('rgbashift', pasos.map((x) => {
          const [ax, ay, bx, by] = x[i] ?? [0, 0, 0, 0];
          const [dx, dy] = [bx - ax, by - ay];
          return { rh: dx, rv: dy, gh: dx, gv: dy, bh: dx, bv: dy, ah: dx, av: dy };
        }), op, 'edge=smear'));
        cur = junta([a, corrida], 'blend=all_mode=average');
      }
      const recorte = filtro('crop', pasos.map((x) => ({ x: x.reduce((t, c) => t - c[0], m), y: x.reduce((t, c) => t - c[1], m) })), op, `w=${W}:h=${H}:exact=1`);
      cur = fluye(cur, `${recorte},unpremultiply=inplace=1,format=${pix}`);
      if (!opaco) {
        // Y la transparencia, entre la parte del desenfoque que cae dentro del lienzo.
        const mapa = rejilla(pasos.map((x) => dentroDelLienzo(x)));
        const [a, b] = doble(ampliar(mapa, pasos.length > 1));
        cur = junta([cur, junta([a, b], `alphamerge,format=${pix}`)], 'blend=c0_mode=normal:c1_mode=normal:c2_mode=normal:c3_mode=divide');
      }
    } else if (tipo === 'nitidez') {
      const [a, b0] = doble(cur);
      // (con transparencia, el desenfoque va con el color ya sin ella: el contorno no cambia)
      const b = fluye(b0, cad(PRE, gauss(vs.map((v) => v.radio * K), min.radio * K, op), DES));
      cur = junta([a, b], `${f('mix', (v) => ({ weights: `'${n5(1 + v.cantidad)} ${n5(-v.cantidad)}'` }), `inputs=2:scale=1:planes=7`)}`);
    } else if (tipo === 'resplandor') {
      const [a, b0] = doble(cur);
      const luz = cad(f('lutrgb', (v) => canales([1, 1, 1].map(() => 1 / (1 - v.umbral)), -v.umbral / (1 - v.umbral))), PRE, opaco ? null : 'format=gbrp10le', gauss(vs.map((v) => v.radio * K), min.radio * K, op), f('lutrgb', (v) => canales([v.intensidad, v.intensidad, v.intensidad], 0)));
      const g = fluye(b0, luz);
      if (opaco) cur = junta([a, g], 'blend=all_mode=screen');
      else {
        // Alrededor de un logo, el halo es luz: tan opaco como su canal más claro.
        const [g1, g2] = doble(g);
        const ps = [nueva(), nueva(), nueva()];
        filtros.push(`[${g2}]extractplanes=r+g+b${ps.map((x) => `[${x}]`).join('')}`);
        const m = junta([junta(ps.slice(0, 2), 'blend=all_mode=lighten'), ps[2]], 'blend=all_mode=lighten');
        cur = junta([fluye(a, PRE), junta([g1, m], 'alphamerge,format=gbrap10le')], `blend=all_mode=screen,${DES}`);
      }
    } else if (tipo === 'sombra') {
      const [a, b] = doble(cur);
      const [a1, a2] = doble(a);
      const s = fluye(b, cad(
        f('rgbashift', (v) => {
          const [dx, dy] = desplaza(v.distancia * K, v.angulo);
          return { ah: dx, av: dy };
        }, 'edge=smear'),
        filtro('lutrgb', vs.map((v) => ({ ...Object.fromEntries(rgbDe(v.color).map((x, i) => ['rgb'[i], String(Math.round(x * MAX))])), a: `val*${n5(v.opacidad)}` })), op),
        gaussAlfa(vs.map((v) => v.suavidad * K)),
        PRE,
      ));
      // La imagen encima de su sombra: donde es a medias transparente, se ven las dos.
      const mask = fluye(a2, 'colorchannelmixer=rr=0:ra=1:gg=0:ga=1:bb=0:ba=1');
      cur = junta([s, fluye(a1, 'lutrgb=a=maxval'), mask], `maskedmerge,${DES}`);
    } else if (tipo === 'color') {
      const c = vs.map(cuentaColor);
      cur = fluye(cur, cad(filtro('lutrgb', c.map((x) => canales(x.k, x.o)), op), vs.some((v) => Math.abs(v.saturacion - 1) > 1e-4) ? filtro('colorchannelmixer', c.map((x) => matriz(x.m)), op) : null));
    } else if (tipo === 'tinte') cur = fluye(cur, f('colorchannelmixer', (v) => matriz(matrizTinte(v))));
    else if (tipo === 'vineta') {
      const R = Math.hypot(W / 2, H / 2);
      const mapa = rejilla(vs.map((v) => (x, y) => 1 - negroVineta(v, Math.min(1, Math.hypot(x - W / 2, y - H / 2) / R))));
      cur = junta([cur, fluye(ampliar(mapa, vs.length > 1), `format=${pix}`)], `blend=${[0, 1, 2].map((i) => `c${i}_mode=multiply`).join(':')}:c3_mode=normal`);
    } else if (tipo === 'grano') {
      const v = vs[0];
      const g = imagen(granoGrande(v.tamano * K), ...ladosGrano(v.tamano * K));
      const T = v.tamano * K;
      const r = nueva();
      // La baldosa entera cabe varias veces: en cada fotograma se mira por otro sitio.
      const pos = Array.from({ length: N }, (_, j) => sitioGrano(cuadro + j).map((x) => Math.round(x * T)));
      filtros.push(`[${g}]${quieta},${filtro('crop', pos.map(([x, y]) => ({ x, y })), op, `w=${W}:h=${H}:exact=1`)},format=gbrp10le${opaco ? '' : `,format=${pix}`}[${r}]`);
      cur = junta([cur, r], filtroGrano(vs));
    } else if (tipo === 'cromatica') {
      const d = vs.map((v) => cromaticaPx(v, K));
      if (opaco) cur = fluye(cur, filtro('rgbashift', d.map(([x, y]) => ({ rh: x, rv: y, bh: -x, bv: -y })), op, 'edge=smear'));
      else {
        // Cada color con su contorno: alrededor de un logo se ve asomar el rojo por un lado y el azul por el otro.
        const [a, b0] = doble(fluye(cur, PRE));
        const [b, c] = doble(b0);
        const uno = (en, i, s) => fluye(en, cad(`lutrgb=${['r', 'g', 'b'].filter((_, j) => j !== i).map((x) => `${x}=0`).join(':')}`, s ? filtro('rgbashift', d.map(([x, y]) => ({ [`${'rgb'[i]}h`]: x * s, [`${'rgb'[i]}v`]: y * s, ah: x * s, av: y * s })), op, 'edge=smear') : null));
        cur = junta([junta([uno(a, 0, 1), uno(b, 1, 0)], 'blend=all_mode=addition'), uno(c, 2, -1)], `blend=all_mode=addition,${DES}`);
      }
    } else if (tipo === 'pixelar') cur = fluye(cur, cad(PRE, f('pixelize', (v) => ({ w: bloquePx(v, K), h: bloquePx(v, K) })), DES));
    // El efecto, solo donde se ve su máscara (mezclado con los colores ya atenuados por su transparencia).
    if (suya) cur = junta([fluye(antes, cad(PRE, `format=${pix}`)), fluye(cur, cad(PRE, `format=${pix}`)), mascara(suya)], cad('maskedmerge', DES));
  }
  return cur;

  /** Desenfoque solo del alfa (la sombra es de un color liso). */
  function gaussAlfa(sigmas) {
    if (!sigmas.some((s) => s > 0.05)) return null;
    return filtro('gblur', sigmas.map((s) => ({ sigma: Math.max(0.01, s), sigmaV: Math.max(0.01, s) })), op, 'steps=3:planes=8');
  }
  /**
   * Un mapa de grises suave (0-1 en cada punto del lienzo) en una rejilla de 16 px, con una celda de más por
   * lado: un cuadro por cada función de `fns`.
   */
  function rejilla(fns) {
    const [w, h] = [Math.ceil(W / CELDA) + 2, Math.ceil(H / CELDA) + 2];
    const b = Buffer.alloc(w * h * fns.length);
    fns.forEach((fn, j) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[(j * h + y) * w + x] = Math.round(255 * fn((x - 0.5) * CELDA, (y - 0.5) * CELDA));
    });
    const ruta = path.join(dirTmp || os.tmpdir(), `mapa-${process.pid}-${++UNICO}.gray`);
    fs.writeFileSync(ruta, b);
    return imagen(ruta, w, h);
  }
  /** Ese mapa, al tamaño del lienzo (`cambia`: uno por fotograma; si no, el mismo en todos). */
  function ampliar(et_, cambia) {
    const [w, h] = [Math.ceil(W / CELDA) + 2, Math.ceil(H / CELDA) + 2];
    return fluye(et_, `${cambia ? `settb=1/${fps},setpts=N` : quieta},format=gray10le,scale=${w * CELDA}:${h * CELDA}:flags=bilinear,crop=${W}:${H}:${CELDA}:${CELDA},format=gbrp10le`);
  }
  /** Qué parte de las copias de un desenfoque direccional cae dentro del lienzo en cada punto. */
  function dentroDelLienzo(copias) {
    const sitios = copias.reduce((l, [ax, ay, bx, by]) => l.flatMap(([x, y]) => [[x + ax, y + ay], [x + bx, y + by]]), [[0, 0]]);
    return (x, y) => {
      const [px, py] = [Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y))];
      return Math.max(0.02, sitios.filter(([dx, dy]) => px - dx >= 0 && px - dx <= W && py - dy >= 0 && py - dy <= H).length / sitios.length);
    };
  }
  function ladosGrano(T) {
    const L = Math.ceil(LADO_GRANO * T);
    return [W + L, H + L];
  }
  /** El lienzo y una baldosa más, lleno de grano. */
  function granoGrande(T) {
    const [w, h] = ladosGrano(T);
    const ruta = path.join(dirTmp || os.tmpdir(), `grano-${w}x${h}-${T.toFixed(3)}.gray`);
    if (fs.existsSync(ruta)) return ruta;
    const g = baldosaGrano();
    const L = LADO_GRANO;
    const b = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / T - 0.5;
      const [y0, fy] = [Math.floor(v), v - Math.floor(v)];
      const [f0, f1] = [((y0 % L) + L) % L, (((y0 + 1) % L) + L) % L];
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / T - 0.5;
        const [x0, fx] = [Math.floor(u), u - Math.floor(u)];
        const [c0, c1] = [((x0 % L) + L) % L, (((x0 + 1) % L) + L) % L];
        const arriba = g[f0 * L + c0] * (1 - fx) + g[f0 * L + c1] * fx;
        b[y * w + x] = Math.round(arriba * (1 - fy) + (g[f1 * L + c0] * (1 - fx) + g[f1 * L + c1] * fx) * fy);
      }
    }
    fs.writeFileSync(ruta, b);
    return ruta;
  }
  function filtroGrano(vals) {
    return filtro('blend', vals.map((v) => ({ c0_opacity: pesoGrano(v), c1_opacity: pesoGrano(v), c2_opacity: pesoGrano(v) })), op, 'c0_mode=grainmerge:c1_mode=grainmerge:c2_mode=grainmerge:c3_mode=normal');
  }
}
const CELDA = 16;
/** Un gris de 10 bits (una máscara), en los cuatro canales. */
export const DE_GRIS_A_TODO = 'format=gbrp10le,format=gbrap10le,colorchannelmixer=ar=1:aa=0';
/** La transparencia de [et], por la de la máscara. */
export const recortarCon = (et, m, junta) => junta([et, m], 'blend=c0_mode=normal:c1_mode=normal:c2_mode=normal:c3_mode=multiply');

/** La opacidad del clip en cada fotograma, como filtro sobre un formato con alfa; null si es toda. */
export function opacidadPorFotogramas(c, desdeF, N, fps, opacidadEn) {
  const cambia = !!c.claves?.opacidad?.length;
  const vals = Array.from({ length: cambia ? N : 1 }, (_, j) => Math.round(opacidadEn(c, (desdeF + j) / fps) * 1e4) / 1e4);
  return vals.every((v) => v >= 1) ? null : { filtro: (op) => filtro('colorchannelmixer', vals.map((v) => ({ aa: v })), op) };
}

// ── Modos de fusión ───────────────────────────────────────────────────
// La mezcla de cada canal, con `x` = lo de debajo y `y` = la capa (0-255), como las de CSS. Las que ya
// trae `blend` igual van con él; «luz suave» no es la misma cuenta y va con una tabla de 256 × 256.
const LUZ_SUAVE = "255*if(lte(y,127.5),x/255-(1-2*y/255)*x/255*(1-x/255),x/255+(2*y/255-1)*(if(lte(x,63.75),((16*x/255-12)*x/255+4)*x/255,sqrt(x/255))-x/255))+0.5";
const MEZCLAS = {
  multiplicar: 'blend=all_mode=multiply',
  trama: 'blend=all_mode=screen',
  superponer: 'blend=all_mode=overlay',
  aclarar: 'blend=all_mode=lighten',
  oscurecer: 'blend=all_mode=darken',
  luzsuave: `lut2=c0='${LUZ_SUAVE}':c1='${LUZ_SUAVE}':c2='${LUZ_SUAVE}'`,
  anadir: 'blend=all_mode=addition',
};

/**
 * [arriba] (con transparencia) sobre [abajo], con el modo de cada tramo de fotogramas: `tramos` =
 * [{ a, b, modo }] seguidos desde el fotograma 0. Devuelve la etiqueta nueva.
 */
export function mezclaFusion(abajo, arriba, tramos, { fps, filtros, sig }) {
  const nueva = () => `fu${sig()}`;
  const hay = tramos.some((t) => t.modo === 'normal');
  const especiales = tramos.filter((t) => t.modo !== 'normal');
  let cur = nueva();
  // (en YUV: lo que sale de poner un texto encima va en un RGB hecho con otra matriz, y vuelve a la suya)
  filtros.push(`[${abajo}]format=yuv420p,settb=1/${fps},setpts=N[${cur}]`);
  const copias = Array.from({ length: especiales.length + (hay ? 1 : 0) }, nueva);
  filtros.push(`[${arriba}]settb=1/${fps},setpts=N${copias.length > 1 ? `,split=${copias.length}` : ''}${copias.map((x) => `[${x}]`).join('')}`);
  if (hay) {
    const r = nueva();
    const zonas = tramos.filter((t) => t.modo === 'normal').map((t) => `between(n,${t.a},${t.b - 1})`).join('+');
    filtros.push(`[${cur}][${copias.pop()}]overlay=0:0:format=auto:eof_action=pass:enable='${zonas}',format=yuv420p[${r}]`);
    cur = r;
  }
  especiales.forEach(({ a, b, modo }, i) => {
    const [base, copia, bg, c, al, cc, m, r, x, y] = Array.from({ length: 10 }, nueva);
    const corte = `trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS`;
    filtros.push(`[${cur}]split[${base}][${copia}]`);
    filtros.push(`[${copia}]${corte},${aRgb(false, 8)}[${bg}]`);
    // «Añadir» suma la luz de la capa ya atenuada por su transparencia (plus-lighter de CSS).
    const suma = modo === 'anadir';
    filtros.push(`[${copias[i]}]${corte},${aRgb(true, 8)}${suma ? ',premultiply=inplace=1' : ''},split[${c}][${al}]`);
    filtros.push(`[${c}]format=gbrp[${cc}]`);
    filtros.push(`[${al}]alphaextract${suma ? ",lut=y='255*gt(val,0)'" : ''}[${m}]`);
    filtros.push(`[${bg}][${cc}]${MEZCLAS[modo]}[${x}]`);
    filtros.push(`[${x}][${m}]alphamerge,${aVideo('yuva420p')},settb=1/${fps},setpts=N+${a}[${y}]`);
    filtros.push(`[${base}][${y}]overlay=0:0:format=auto:eof_action=pass,format=yuv420p[${r}]`);
    cur = r;
  });
  return cur;
}
