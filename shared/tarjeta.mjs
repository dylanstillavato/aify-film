// Tarjeta flotante (Gráficos → Tarjetas): la tarjeta casi negra con iconos de acento del estilo
// de Mejuto (analizada fotograma a fotograma a 24 fps). Aquí va solo la matemática, sin React:
// qué se ve en cada segundo del clip. La pinta src/componentes/TarjetaFlotante.tsx, igual en la
// vista previa y en la captura de la exportación (todo depende solo del segundo local del clip).
//
// Los datos del gráfico son texto (Record<string, string>), así que las líneas van en JSON:
//   lineas = '[{"texto":"Ir a casa","icono":"casa","t":0.4,"tiempos":[0.4,0.6]}]'
// `t` y `tiempos` son segundos desde el principio del clip. `icono` es uno de ICONOS_TARJETA o
// «m:<id>» (una imagen del proyecto). El logo del título también es el id de una imagen.

const lim = (x) => Math.max(0, Math.min(1, x));
/** Sale rápido y frena (cúbica). */
export const easeOut = (x) => 1 - Math.pow(1 - lim(x), 3);
/** Arranca despacio y acelera (cúbica). */
export const easeIn = (x) => Math.pow(lim(x), 3);
/** Sube y se pasa un poco antes de quedarse (el pop de los iconos). */
export function rebote(x) {
  const t = lim(x);
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

/** Iconos de la tarjeta (dibujos rellenos; las formas están en TarjetaFlotante.tsx). */
export const ICONOS_TARJETA = ['casa', 'cubiertos', 'calendario', 'telefono', 'grafico', 'check', 'rayo', 'usuario', 'mensaje', 'dinero', 'libro', 'reloj', 'estrella', 'corazon', 'ubicacion', 'megafono', 'diana', 'lista', 'camara'];

export const ENTRADAS_TARJETA = ['izquierda', 'abajo', 'pop', 'fundido', 'desenfocado'];
export const SALIDAS_TARJETA = ['izquierda', 'abajo', 'pop', 'fundido', 'desenfocado'];

/** Lo de fábrica = lo que se ve en el vídeo de referencia. */
export const DATOS_TARJETA = {
  titulo: '',
  logo: '',
  tTitulo: '', // segundo en que entra el título (vacío = cuando la tarjeta llega)
  tiemposTitulo: '', // segundo de cada palabra del título, separados con | (opcional)
  lineas: JSON.stringify([
    { texto: 'Ir a casa', icono: 'casa', t: 0.5 },
    { texto: 'Comer', icono: 'cubiertos', t: 1.1 },
    { texto: 'Preparar el contenido', icono: 'calendario', t: 1.7 },
    { texto: 'Estudiar', icono: 'libro', t: 2.6 },
  ]),
  palabra: 'si', // palabra a palabra (si no, la línea entera de golpe)
  ritmo: '0.18', // s entre palabra y palabra cuando no llevan sus tiempos (unos 4-5 fotogramas a 24)
  tam: '40', // px de la letra con el lienzo a 1080 (de alto en horizontal, de ancho en vertical)
  tamTitulo: '44',
  radio: '40', // px a 1080 (medido en la referencia: esquinas muy redondas)
  relleno: '30', // margen de arriba y abajo; a los lados, 1,85× a la izquierda y 3,4× a la derecha
  opacidad: '0.97',
  sombra: '1', // 0 sin sombra … 2 muy marcada
  giroY: '8', // grados: el lado derecho se aleja (como en la referencia)
  giroX: '4', // grados: el borde de arriba se aleja
  giroZ: '1.5', // grados: inclinada en el sentido de las agujas
  perspectiva: '900', // px a 1080: cuanto menos, más se nota el giro
  flota: 'si',
  deriva: '0', // grados que se va inclinando de más mientras está en pantalla
  crece: 'si', // la tarjeta crece al llegar cada línea; si no, guarda sitio para todas desde el principio
  entra: 'izquierda',
  durEntra: '0.3',
  sale: 'izquierda',
  durSale: '0.35',
  x: '5', // % del ancho: borde izquierdo de la tarjeta
  medios: '', // imágenes que usa (logo e iconos), para que la exportación las sirva
  tipos: '',
  // Cifras que cuentan (de `cuentaDesde` a la del texto) cuando entra su palabra. Sin `cuenta`
  // (tarjetas de antes) no cuentan.
  cuenta: 'si',
  cuentaDesde: '0',
  cuentaDur: '0.8',
  cuentaCurva: 'suave',
};

/** Cómo cuentan las cifras de la tarjeta (null = no cuentan). */
export function cuentaTarjeta(datos) {
  if (datos?.cuenta !== 'si') return null;
  return { desde: numTarjeta(datos, 'cuentaDesde', 0), dur: Math.max(0, numTarjeta(datos, 'cuentaDur', 0.8)), curva: datos.cuentaCurva || 'suave' };
}

/** Colores de la referencia (si el gráfico no lleva los suyos). */
export const COLORES_TARJETA = { fondo: '#141416', texto: '#FFFFFF', acento: '#E8473C' };

/** El título como una línea más (sin icono): su segundo y los de sus palabras. */
export function lineaTitulo(datos) {
  const tiempos = String(datos?.tiemposTitulo || '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => Number(x.replace(',', '.')));
  const t = numTarjeta(datos, 'tTitulo', Number.isFinite(tiempos[0]) ? tiempos[0] : numTarjeta(datos, 'durEntra', 0.3) * 0.8);
  return { texto: String(datos?.titulo || ''), icono: '', t, ...(tiempos.length ? { tiempos } : {}) };
}

/** Número de un dato (con coma o punto), o `d` si no hay. */
export function numTarjeta(datos, k, d) {
  const s = String(datos?.[k] ?? '').trim();
  if (s === '') return d;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : d;
}

/** Las líneas de la tarjeta (sin romperse con datos raros). */
export function leerLineas(datos) {
  let ls;
  try {
    ls = JSON.parse(datos?.lineas || '[]');
  } catch {
    ls = [];
  }
  if (!Array.isArray(ls)) return [];
  return ls
    .filter((l) => l && typeof l === 'object')
    .map((l) => ({
      texto: String(l.texto ?? ''),
      icono: String(l.icono ?? ''),
      t: Number.isFinite(Number(l.t)) ? Number(l.t) : 0,
      ...(Array.isArray(l.tiempos) && l.tiempos.length ? { tiempos: l.tiempos.map(Number).filter(Number.isFinite) } : {}),
    }));
}

/** Datos con estas líneas (y la lista de imágenes al día). */
export function conLineas(datos, lineas) {
  const d = { ...datos, lineas: JSON.stringify(lineas) };
  return { ...d, ...mediosTarjeta(d) };
}

/** Imágenes que usa la tarjeta (logo e iconos «m:id»), en el formato de `medios`/`tipos` de los efectos. */
export function mediosTarjeta(datos) {
  const ids = [];
  if (datos?.logo) ids.push(datos.logo);
  for (const l of leerLineas(datos)) if (l.icono.startsWith('m:') && l.icono.length > 2) ids.push(l.icono.slice(2));
  const unicos = [...new Set(ids)];
  return { medios: unicos.join(','), tipos: unicos.map(() => 'i').join(',') };
}

/** Palabras de un texto (los espacios no cuentan). */
export const palabras = (texto) => String(texto || '').split(/\s+/).filter(Boolean);

/**
 * Segundo (desde el principio del clip) en que entra cada palabra de una línea: los suyos si los
 * lleva (los que falten siguen al ritmo desde el último), si no uno cada `ritmo` desde `t`.
 * Con «palabra a palabra» apagado, todas a la vez en `t`.
 */
export function tiemposDeLinea(l, ritmo, palabraAPalabra = true) {
  const ps = palabras(l.texto);
  if (!palabraAPalabra) return ps.map(() => l.t);
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    const propio = l.tiempos?.[i];
    if (Number.isFinite(propio)) out.push(propio);
    else out.push(i ? out[i - 1] + ritmo : l.t);
  }
  return out;
}

/** Cuánto dura la entrada de una palabra (de desenfocada a nítida). */
export const DUR_PALABRA = 0.2;

/**
 * Una palabra en el segundo `local`: entra desenfocada, un poco más abajo y más pequeña, y se
 * asienta; llega gris (40 %) y se aclara hasta el color del texto. `blur` y `dy` en px a 1080.
 */
export function estadoPalabra(local, tw) {
  if (local < tw) return { a: 0, blur: 10, dy: 12, escala: 0.82, gris: 0.4 };
  const u = easeOut((local - tw) / DUR_PALABRA);
  const g = easeOut((local - tw - 0.06) / 0.38);
  return { a: lim((local - tw) / (DUR_PALABRA * 0.6)), blur: 10 * (1 - u), dy: 12 * (1 - u), escala: 0.82 + 0.18 * u, gris: 0.4 + 0.6 * g };
}

/**
 * Entrada «sube» (la de la referencia de Mejuto, fotograma a fotograma): la palabra llega desde
 * abajo y pasa de gris oscuro a blanco, siempre nítida. `dy` en partes del tamaño de la letra.
 */
export function estadoPalabraSube(local, tw) {
  if (local < tw) return { a: 0, dyEm: 0.62 };
  const u = easeOut((local - tw) / 0.42);
  return { a: 0.12 + 0.88 * lim((local - tw) / 0.24), dyEm: 0.62 * (1 - u) };
}

/** Icono de una línea: pop de 0,6 a 1 con fundido, en unos 5 fotogramas. */
export function estadoIcono(local, ti) {
  if (local < ti) return { a: 0, escala: 0.6 };
  const u = (local - ti) / 0.22;
  return { a: lim(u * 1.8), escala: 0.6 + 0.4 * rebote(u) };
}

/**
 * Cuándo sale el icono de cada línea: con su línea, pero si varias llegan a la vez (o casi), uno
 * cada 2 fotogramas, como en la referencia.
 */
export function tiemposIconos(lineas, fps = 25) {
  const paso = 2 / fps;
  const out = [];
  lineas.forEach((l, i) => {
    out.push(i && l.t < out[i - 1] + paso ? out[i - 1] + paso : l.t);
  });
  return out;
}

/** Cuánto está abierta una línea (0-1) cuando la tarjeta crece al llegar cada una. */
export function abiertaLinea(local, t, crece = true) {
  if (!crece) return 1;
  return easeOut((local - t + 0.12) / 0.28);
}

/**
 * Entrada y salida de la tarjeta en el segundo `local` de un clip de `dur` s.
 * - `dx`, `dy`: desplazamiento en fracciones de lo que tiene que recorrer (−1 = fuera a la izquierda).
 * - `vx`, `vy`: velocidad en las mismas unidades por segundo (para el desenfoque de movimiento).
 * - `pildora`: 0 = tarjeta entera, 1 = píldora pequeña (entrada y salida «pop»).
 * - `a`: opacidad; `contenido`: opacidad de lo de dentro (en el pop, solo con la tarjeta abierta).
 * - `giro`: grados de más en Y (la píldora llega más girada y se endereza).
 * - `blur`: desenfoque en px a 1080 (entrada y salida «desenfocado», como la de los subtítulos).
 */
export function estadoTarjeta(local, dur, d = {}) {
  const entra = d.entra || 'izquierda';
  const sale = d.sale || 'izquierda';
  const te = Math.max(0.04, d.durEntra ?? 0.3);
  const ts = Math.max(0.04, d.durSale ?? 0.25);
  const out = { dx: 0, dy: 0, vx: 0, vy: 0, pildora: 0, a: 1, contenido: 1, giro: 0, escala: 1, blur: 0 };
  if (local < 0 || local >= dur) return { ...out, a: 0 };
  // Recorrido de entrada (0 → 1) y de salida (0 → 1), y sus velocidades.
  const pe = local / te;
  const ps = (local - (dur - ts)) / ts;
  const h = 1e-3;
  if (pe < 1) {
    const e = easeOut(pe);
    const v = (easeOut(pe + h / te) - easeOut(pe)) / h;
    if (entra === 'izquierda') ((out.dx = -(1 - e)), (out.vx = v));
    else if (entra === 'abajo') ((out.dy = 1 - e), (out.vy = -v), (out.giro = 10 * (1 - e)));
    else if (entra === 'pop') {
      // Píldora oscura que aparece (primer 35 %) y se abre en tarjeta (resto), girada.
      const ap = easeOut(pe / 0.35);
      const ab = easeOut((pe - 0.3) / 0.7);
      out.pildora = 1 - ab;
      out.a = ap;
      out.escala = 0.7 + 0.3 * ap;
      out.giro = 14 * (1 - ab);
      out.contenido = lim((ab - 0.8) / 0.2);
    } else {
      out.a = e;
      if (entra === 'desenfocado') ((out.escala = 1.8 - 0.8 * e), (out.blur = 10 * (1 - e) * out.escala));
    }
  }
  if (ps > 0) {
    const e = easeIn(ps);
    const v = (easeIn(Math.min(1, ps + h / ts)) - easeIn(ps)) / h;
    if (sale === 'izquierda') ((out.dx = -e), (out.vx = -v));
    else if (sale === 'abajo') ((out.dy = e), (out.vy = v), (out.giro = 10 * e));
    else if (sale === 'pop') {
      // Al revés: se recoge en píldora (65 %) y se va (35 %).
      const ci = easeOut(ps / 0.65);
      const va = easeIn((ps - 0.6) / 0.4);
      out.pildora = Math.max(out.pildora, ci);
      out.contenido = Math.min(out.contenido, lim(1 - ci / 0.2));
      out.giro = Math.max(out.giro, 10 * ci);
      out.a = Math.min(out.a, 1 - va);
      out.escala = Math.min(out.escala, 1 - 0.3 * va);
    } else {
      out.a = Math.min(out.a, 1 - e);
      if (sale === 'desenfocado') ((out.escala *= 1 + 0.8 * e), (out.blur = Math.max(out.blur, 10 * e * (1 + 0.8 * e))));
    }
  }
  return out;
}

/**
 * Desenfoque de movimiento (px a 1080) para un desplazamiento de `recorrido` px a velocidad `v`
 * (recorridos por segundo): lo que avanza en medio fotograma, con tope.
 */
export function desenfoqueMovimiento(v, recorrido, fps = 25, tope = 70) {
  return Math.min(tope, (Math.abs(v) * recorrido) / fps / 2.2);
}

/** Deriva del giro (0 al entrar → 1 al irse), a ritmo casi constante. */
export const deriveTarjeta = (local, dur) => {
  const u = lim(local / Math.max(0.1, dur));
  return 0.75 * u + 0.25 * u * u * (3 - 2 * u);
};

/** Flotar: deriva lenta arriba y abajo y un poco de giro (px a 1080 y grados). */
export function flotar(local) {
  return {
    y: -5 * Math.sin((2 * Math.PI * local) / 5.2),
    x: 2.5 * Math.sin((2 * Math.PI * local) / 7.3 + 1),
    giroY: 1.6 * Math.sin((2 * Math.PI * local) / 6.1 + 0.6),
    giroX: 1.0 * Math.sin((2 * Math.PI * local) / 4.7 + 2),
  };
}
