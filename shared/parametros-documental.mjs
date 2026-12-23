// Ajustes de los rótulos y efectos de «Vlog documental» (Gráficos → Efectos). Cada número que
// antes iba fijo en el código (letra, tamaño, grosor, espaciado, color, sombra, tiempos de la
// animación…) es aquí un ajuste con su valor de siempre: sin tocar nada, el rótulo sale igual
// que antes (los proyectos viejos no cambian) y el Inspector enseña todos con su rango.
//
// Se guardan en `grafico.datos` (texto) y solo si cambian. Lo leen la vista previa y la captura
// de la exportación (que pinta la misma capa), así que salen igual en las dos.
//
// Tipos de ajuste: num (deslizador), color, fuente, peso (grosor), si (casilla), sel (opciones), texto.

const HN = 'Helvetica Neue';
// La SF Mono del script no la ve Chromium (es de sistema): Menlo, la monoespaciada del Mac que más se le parece.
const MONO = 'Menlo';
const NARANJA = '#FF7A1A';

/**
 * Silueta en negro y parpadeo: color, opacidad, borde (crecer o encoger), suavizado,
 * desplazamiento, la persona por delante y el color del fondo. Por defecto, la de siempre:
 * blanco 242 opaco, el borde de la silueta tal cual, sin mover, la persona tapada, fondo negro.
 */
const silueta = () => [
  { k: 'silColor', n: 'Color', t: 'color', d: '#F2F2F2', grupo: 'Silueta' },
  { k: 'silOpacidad', n: 'Opacidad', t: 'num', d: 1, min: 0, max: 1, paso: 0.01, grupo: 'Silueta', ver: (v) => `${Math.round(v * 100)} %` },
  { k: 'silBorde', n: 'Grosor del borde', t: 'num', d: 0, min: -40, max: 120, paso: 1, u: 'px', grupo: 'Silueta' },
  { k: 'silSuave', n: 'Suavizado', t: 'num', d: 0, min: 0, max: 60, paso: 0.5, u: 'px', grupo: 'Silueta' },
  { k: 'silX', n: 'Desplazamiento horizontal', t: 'num', d: 0, min: -600, max: 600, paso: 1, u: 'px', grupo: 'Silueta' },
  { k: 'silY', n: 'Desplazamiento vertical', t: 'num', d: 0, min: -600, max: 600, paso: 1, u: 'px', grupo: 'Silueta' },
  { k: 'silDetras', n: 'Detrás de la persona (la persona se ve encima)', t: 'si', d: 'no', grupo: 'Silueta' },
  { k: 'fondoColor', n: 'Color del fondo', t: 'color', d: '#000000', grupo: 'Fondo' },
];

/** Ajustes de una letra: fuente, grosor, tamaño, espaciado y color (prefijo `p`). */
function letra(p, nombre, d) {
  return [
    { k: `${p}Fuente`, n: 'Fuente', t: 'fuente', d: d.familia, grupo: nombre },
    { k: `${p}Peso`, n: 'Grosor', t: 'peso', d: d.peso, grupo: nombre },
    { k: `${p}Tam`, n: 'Tamaño', t: 'num', d: d.px, min: 8, max: typeof d.px === 'function' ? 1200 : Math.max(200, d.px * 3), paso: 1, u: 'px', grupo: nombre },
    { k: `${p}Esp`, n: 'Espaciado', t: 'num', d: d.tr, min: -40, max: 60, paso: 0.5, u: 'px', grupo: nombre },
    { k: `${p}Color`, n: 'Color', t: 'color', d: '#FFFFFF', grupo: nombre },
  ];
}
const sombra = (r, a) => [
  { k: 'sombra', n: 'Desenfoque de la sombra', t: 'num', d: r, min: 0, max: 60, paso: 1, u: 'px', grupo: 'Sombra' },
  { k: 'sombraAlfa', n: 'Opacidad de la sombra', t: 'num', d: a, min: 0, max: 255, paso: 1, grupo: 'Sombra', ver: (v) => `${Math.round((v / 255) * 100)} %` },
];
const posicion = (x, y) => [
  { k: 'x0', n: 'Horizontal', t: 'num', d: x, min: -200, max: 2100, paso: 1, u: 'px', grupo: 'Sitio' },
  { k: 'y0', n: 'Vertical', t: 'num', d: y, min: -200, max: 1300, paso: 1, u: 'px', grupo: 'Sitio' },
];
const animacion = (extra = []) => [
  { k: 'ritmo', n: 'Velocidad de la animación', t: 'num', d: 1, min: 0.25, max: 4, paso: 0.05, grupo: 'Animación', ver: (v) => `×${v.toFixed(2)}` },
  { k: 'curva', n: 'Curva', t: 'sel', d: 'cubica', ops: [['cubica', 'Frena al final'], ['suave', 'Suave (entra y sale)'], ['lineal', 'Lineal'], ['rebote', 'Con rebote']], grupo: 'Animación' },
  ...extra,
];

/** Ajustes por tipo. `d` puede depender del gráfico (p. ej. del modo del número grande). */
export const AJUSTES_DOCUMENTAL = {
  subarriba: [...letra('l', 'Texto', { familia: HN, peso: 500, px: 44, tr: 0.5 }), { k: 'y', n: 'Altura', t: 'num', d: 118, min: 0, max: 1080, paso: 1, u: 'px', grupo: 'Sitio' }, ...sombra(10, 150)],
  numerogrande: [
    ...letra('l', 'Número', { familia: (g) => g.fuente || ((g.datos.modo || 'vlog') === 'fijo' ? 'Bodoni 72' : 'Didot'), peso: 400, px: (g) => ({ fijo: 440, intro: 560 }[g.datos.modo] ?? 430), tr: (g) => ({ fijo: -6, intro: -10 }[g.datos.modo] ?? -8) }),
    ...letra('k', 'Rótulo de encima', { familia: HN, peso: 500, px: (g) => ({ fijo: 23, intro: 26 }[g.datos.modo] ?? 24), tr: (g) => ((g.datos.modo || 'vlog') === 'fijo' ? 14 : 9) }),
    { k: 'separa', n: 'Separación número · rótulo', t: 'num', d: (g) => ({ fijo: 28, intro: 80 }[g.datos.modo] ?? 60), min: -200, max: 400, paso: 1, u: 'px', grupo: 'Sitio' },
    ...posicion((g) => ({ fijo: 1575, intro: 1780 }[g.datos.modo] ?? 1810), (g) => ({ intro: 170 }[g.datos.modo] ?? 250)),
    ...sombra((g) => ((g.datos.modo || 'vlog') === 'fijo' ? 16 : 18), 90),
    ...animacion([
      { k: 'tEntra', n: 'Entrada', t: 'num', d: (g) => (g.datos.modo === 'intro' ? 0.5 : 0.45), min: 0.05, max: 3, paso: 0.05, u: 's', grupo: 'Animación' },
      { k: 'desliza', n: 'Recorrido al entrar', t: 'num', d: (g) => (g.datos.modo === 'intro' ? 120 : 100), min: -600, max: 600, paso: 5, u: 'px', grupo: 'Animación' },
    ]),
  ],
  dia: [
    ...letra('l', 'Día', { familia: HN, peso: 700, px: (g) => ([...(g.datos.dia || '')].length < 8 ? 280 : 230), tr: -6 }),
    ...letra('k', 'Fecha', { familia: HN, peso: 500, px: 30, tr: 12 }),
    { k: 'y0', n: 'Altura del día', t: 'num', d: 340, min: -200, max: 1300, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'y1', n: 'Altura de la fecha', t: 'num', d: 690, min: -200, max: 1300, paso: 1, u: 'px', grupo: 'Sitio' },
    ...sombra(20, 110),
    ...animacion([{ k: 'zoom', n: 'Zoom al entrar', t: 'num', d: 0.06, min: 0, max: 0.5, paso: 0.01, grupo: 'Animación', ver: (v) => `${Math.round(v * 100)} %` }]),
  ],
  lugar: [...letra('l', 'Texto', { familia: HN, peso: 500, px: 30, tr: 7 }), ...posicion(110, 960), ...sombra(8, 140), ...animacion([{ k: 'glitch', n: 'Glitch al entrar', t: 'num', d: 0.35, min: 0, max: 2, paso: 0.05, u: 's', grupo: 'Animación' }, { k: 'tSale', n: 'Salida', t: 'num', d: 0.4, min: 0, max: 3, paso: 0.05, u: 's', grupo: 'Animación' }])],
  puntos: [...letra('l', 'Líneas', { familia: HN, peso: 500, px: 46, tr: 0.5 }), ...posicion(120, 380), { k: 'interlineado', n: 'Interlineado', t: 'num', d: 78, min: 20, max: 300, paso: 1, u: 'px', grupo: 'Sitio' }, ...sombra(14, 150), ...animacion([{ k: 'tEntra', n: 'Entrada de cada línea', t: 'num', d: 0.4, min: 0.05, max: 3, paso: 0.05, u: 's', grupo: 'Animación' }])],
  featuring: [
    ...letra('k', 'Rótulo de encima', { familia: HN, peso: 300, px: 21, tr: 12 }),
    ...letra('l', 'Nombre', { familia: (g) => g.fuente || 'Didot', peso: 400, px: 62, tr: 15 }),
    ...posicion(452, 152),
    { k: 'interlineado', n: 'Interlineado', t: 'num', d: 53, min: 0, max: 300, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'flecha', n: 'Flecha', t: 'si', d: 'si', grupo: 'Flecha' },
    { k: 'flechaX', n: 'Flecha: horizontal', t: 'num', d: 0, min: -1500, max: 1500, paso: 1, u: 'px', grupo: 'Flecha' },
    { k: 'flechaY', n: 'Flecha: vertical', t: 'num', d: 0, min: -900, max: 900, paso: 1, u: 'px', grupo: 'Flecha' },
    { k: 'flechaGiro', n: 'Flecha: giro', t: 'num', d: 0, min: -180, max: 180, paso: 1, u: '°', grupo: 'Flecha' },
    { k: 'flechaEscala', n: 'Flecha: tamaño', t: 'num', d: 1, min: 0.2, max: 4, paso: 0.05, grupo: 'Flecha', ver: (v) => `${Math.round(v * 100)} %` },
    { k: 'flechaGrosor', n: 'Flecha: grosor', t: 'num', d: 4, min: 1, max: 20, paso: 0.5, u: 'px', grupo: 'Flecha' },
    { k: 'flechaColor', n: 'Flecha: color', t: 'color', d: '#FFFFFF', grupo: 'Flecha' },
    { k: 'flechaVolteo', n: 'Flecha: al revés', t: 'si', d: 'no', grupo: 'Flecha' },
    ...sombra(10, 110),
    ...animacion([
      { k: 'tEntra', n: 'Entrada (flecha)', t: 'num', d: 1, min: 0.1, max: 4, paso: 0.05, u: 's', grupo: 'Animación' },
      // Fundido del texto: antes, la cuarta parte de la entrada (0,25 s); el original de Gonzalo, ~0,4 s.
      { k: 'tFundido', n: 'Fundido de entrada', t: 'num', d: (g) => Number(ajusteDe(g, 'tEntra')) / 4, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'tFundidoSale', n: 'Fundido de salida', t: 'num', d: 0, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
    ]),
  ],
  episodio: [
    ...letra('k', 'Rótulo de encima', { familia: HN, peso: 300, px: 21, tr: 17 }),
    ...letra('l', 'Número', { familia: (g) => g.fuente || 'Bodoni 72', peso: 400, px: 150, tr: 4 }),
    ...posicion(168, 748),
    { k: 'raya', n: 'Raya', t: 'num', d: 56, min: 0, max: 600, paso: 1, u: 'px', grupo: 'Sitio' },
    ...sombra(10, 110),
    ...animacion([{ k: 'tEntra', n: 'Entrada', t: 'num', d: 0.6, min: 0.05, max: 3, paso: 0.05, u: 's', grupo: 'Animación' }, { k: 'retraso', n: 'Retraso del rótulo', t: 'num', d: 0.35, min: 0, max: 3, paso: 0.05, u: 's', grupo: 'Animación' }]),
  ],
  maquina: [
    ...letra('l', 'Texto', { familia: HN, peso: 700, px: 196, tr: 2 }),
    ...letra('k', 'Fecha', { familia: HN, peso: 400, px: 36, tr: 9 }),
    { k: 'y0', n: 'Altura del texto', t: 'num', d: 430, min: -200, max: 1300, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'y1', n: 'Altura de la fecha', t: 'num', d: 648, min: -200, max: 1300, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'opacidad', n: 'Opacidad', t: 'num', d: 235, min: 0, max: 255, paso: 1, grupo: 'Texto', ver: (v) => `${Math.round((v / 255) * 100)} %` },
    ...sombra(18, 90),
    ...animacion([
      { k: 'intervalo', n: 'Tiempo entre letras', t: 'num', d: 0.07, min: 0.01, max: 0.5, paso: 0.005, u: 's', grupo: 'Animación' },
      { k: 'tFecha', n: 'Entrada de la fecha', t: 'num', d: 0.248, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'sale', n: 'Sale antes del final', t: 'num', d: 0.485, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'tSale', n: 'Salida', t: 'num', d: 0.4, min: 0.05, max: 3, paso: 0.05, u: 's', grupo: 'Animación' },
    ]),
    { k: 'punto', n: 'Punto a la izquierda', t: 'si', d: 'no', grupo: 'Punto' },
    { k: 'puntoColor', n: 'Color', t: 'color', d: '#FF7A1A', grupo: 'Punto' },
    // Cursor de máquina de escribir detrás de la última letra (antes no había: sale apagado).
    { k: 'cursor', n: 'Cursor', t: 'si', d: 'no', grupo: 'Cursor' },
    { k: 'cursorForma', n: 'Forma', t: 'sel', d: 'barra', ops: [['barra', 'Barra |'], ['bloque', 'Bloque'], ['guion', 'Guion bajo _']], grupo: 'Cursor' },
    { k: 'cursorColor', n: 'Color', t: 'color', d: (g) => ajusteDe(g, 'lColor'), grupo: 'Cursor' },
    { k: 'cursorParpadeo', n: 'Parpadeo (cada)', t: 'num', d: 0.5, min: 0, max: 2, paso: 0.05, u: 's', grupo: 'Cursor', ver: (v) => (v ? `${v.toFixed(2)} s` : 'fijo') },
    { k: 'cursorSigue', n: 'Sigue al acabar de escribir', t: 'si', d: 'si', grupo: 'Cursor' },
  ],
  oficina: [
    ...letra('k', 'Etiqueta', { familia: HN, peso: 700, px: 26, tr: 1.5 }),
    ...letra('l', 'Frase', { familia: HN, peso: 400, px: 74, tr: 1 }),
    ...posicion(72, 836),
    { k: 'barraColor', n: 'Color de la barra', t: 'color', d: '#FFFFFF', grupo: 'Sitio' },
    { k: 'barraAncho', n: 'Largo de la barra', t: 'num', d: 1600, min: 100, max: 2000, paso: 10, u: 'px', grupo: 'Sitio' },
    ...sombra(8, 120),
    ...animacion([
      { k: 'glitch', n: 'Glitch', t: 'si', d: 'si', grupo: 'Animación' },
      { k: 'sale', n: 'Sale antes del final', t: 'num', d: 0.422, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
    ]),
  ],
  cabeza: [
    ...letra('l', 'Palabras', { familia: HN, peso: 500, px: 60, tr: 0 }),
    { k: 'separaX', n: 'Separación de la cabeza', t: 'num', d: 34, min: -400, max: 600, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'separaY', n: 'Altura sobre la barbilla', t: 'num', d: 50, min: -600, max: 800, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'interlineado', n: 'Interlineado', t: 'num', d: 74, min: 20, max: 300, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'espacio', n: 'Espacio entre palabras', t: 'num', d: 18, min: 0, max: 120, paso: 1, u: 'px', grupo: 'Sitio' },
    { k: 'margen', n: 'Margen derecho', t: 'num', d: 70, min: 0, max: 800, paso: 1, u: 'px', grupo: 'Sitio' },
    ...sombra(8, 120),
    ...animacion([
      { k: 'tEntra', n: 'Entrada de cada palabra', t: 'num', d: 0.3, min: 0.02, max: 2, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'tFundido', n: 'Fundido de cada palabra', t: 'num', d: 0.12, min: 0, max: 2, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'desliza', n: 'Recorrido al entrar', t: 'num', d: 70, min: -600, max: 600, paso: 1, u: 'px', grupo: 'Animación' },
      { k: 'direccion', n: 'Entra desde', t: 'sel', d: 'izquierda', ops: [['izquierda', 'La izquierda'], ['derecha', 'La derecha'], ['arriba', 'Arriba'], ['abajo', 'Abajo']], grupo: 'Animación' },
      { k: 'desenfoque', n: 'Desenfoque al entrar', t: 'num', d: 14, min: 0, max: 60, paso: 1, u: 'px', grupo: 'Animación' },
      { k: 'detrasCabeza', n: 'La primera sale de detrás de la cabeza', t: 'si', d: 'si', grupo: 'Animación' },
    ]),
  ],
  flashcorte: [
    { k: 'colorFlash', n: 'Color', t: 'color', d: (g) => g.acento || '#FFFFFF', grupo: 'Destello' },
    { k: 'fuerza', n: 'Intensidad', t: 'num', d: 1, min: 0, max: 3, paso: 0.05, grupo: 'Destello', ver: (v) => `×${v.toFixed(2)}` },
    { k: 'alfa1', n: 'Primer fotograma', t: 'num', d: 0.85, min: 0, max: 1, paso: 0.01, grupo: 'Destello', ver: (v) => `${Math.round(v * 100)} %` },
    { k: 'alfa2', n: 'Segundo fotograma', t: 'num', d: 0.35, min: 0, max: 1, paso: 0.01, grupo: 'Destello', ver: (v) => `${Math.round(v * 100)} %` },
    { k: 'pasos', n: 'Duración de cada paso (alarga el clip)', t: 'num', d: 1, min: 1, max: 12, paso: 1, grupo: 'Destello', ver: (v) => `${v} fotograma${v === 1 ? '' : 's'}` },
    { k: 'forma', n: 'Forma', t: 'sel', d: 'pantalla', ops: [['pantalla', 'Pantalla entera'], ['circulo', 'Círculo de luz'], ['elipse', 'Óvalo de luz'], ['franja', 'Franja de luz']], grupo: 'Forma y sitio' },
    { k: 'tamano', n: 'Tamaño', t: 'num', d: 60, min: 5, max: 200, paso: 1, u: '%', grupo: 'Forma y sitio' },
    { k: 'suave', n: 'Borde suave', t: 'num', d: 60, min: 0, max: 100, paso: 1, u: '%', grupo: 'Forma y sitio' },
    { k: 'fx', n: 'Horizontal', t: 'num', d: 50, min: -50, max: 150, paso: 1, u: '%', grupo: 'Forma y sitio' },
    { k: 'fy', n: 'Vertical', t: 'num', d: 50, min: -50, max: 150, paso: 1, u: '%', grupo: 'Forma y sitio' },
    { k: 'giroFranja', n: 'Giro de la franja', t: 'num', d: 0, min: -90, max: 90, paso: 1, u: '°', grupo: 'Forma y sitio' },
  ],
  siluetanegro: silueta(),
  siluetaparpadeo: silueta(),
  terminal: [
    { k: 'etiqueta', n: 'Etiqueta', t: 'texto', d: '/subtitulos', grupo: 'Texto' },
    ...letra('l', 'Texto', { familia: MONO, peso: 600, px: 42, tr: 0 }),
    ...letra('k', 'Etiqueta', { familia: MONO, peso: 600, px: 26, tr: 0 }).map((a) => (a.k === 'kColor' ? { ...a, d: NARANJA } : a)),
    { k: 'acento', n: 'Acento (> y cursor)', t: 'color', d: NARANJA, grupo: 'Texto' },
    { k: 'columnas', n: 'Letras por línea', t: 'num', d: 20, min: 5, max: 80, paso: 1, grupo: 'Texto' },
    { k: 'maxLineas', n: 'Líneas como mucho', t: 'num', d: 3, min: 1, max: 10, paso: 1, grupo: 'Texto' },
    { k: 'interlineado', n: 'Interlineado', t: 'num', d: 60, min: 20, max: 200, paso: 1, u: 'px', grupo: 'Texto' },
    { k: 'cajaColor', n: 'Color', t: 'color', d: '#0C0C0E', grupo: 'Caja' },
    { k: 'cajaAlfa', n: 'Opacidad', t: 'num', d: 150, min: 0, max: 255, paso: 1, grupo: 'Caja', ver: (v) => `${Math.round((v / 255) * 100)} %` },
    { k: 'cajaAncho', n: 'Ancho', t: 'num', d: 600, min: 100, max: 1920, paso: 1, u: 'px', grupo: 'Caja' },
    { k: 'cajaAlto', n: 'Alto', t: 'num', d: 280, min: 60, max: 1080, paso: 1, u: 'px', grupo: 'Caja' },
    { k: 'cajaRadio', n: 'Esquinas', t: 'num', d: 14, min: 0, max: 140, paso: 1, u: 'px', grupo: 'Caja' },
    ...posicion(64, 736),
    ...sombra(18, 90),
    ...animacion([
      { k: 'entrada', n: 'Entra', t: 'sel', d: 'izquierda', ops: [['izquierda', 'Desde la izquierda'], ['derecha', 'Desde la derecha'], ['abajo', 'Desde abajo'], ['arriba', 'Desde arriba'], ['fundido', 'Fundido'], ['ninguna', 'De golpe']], grupo: 'Animación' },
      { k: 'tEntra', n: 'Entrada', t: 'num', d: 0.35, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'tSale', n: 'Salida', t: 'num', d: 0.35, min: 0, max: 3, paso: 0.01, u: 's', grupo: 'Animación' },
      { k: 'tecleo', n: 'Tiempo por letra', t: 'num', d: 0.035, min: 0, max: 0.3, paso: 0.005, u: 's', grupo: 'Animación' },
      { k: 'cursor', n: 'Cursor', t: 'si', d: 'si', grupo: 'Animación' },
      { k: 'cursorParpadeo', n: 'Parpadeo del cursor', t: 'num', d: 2.2, min: 0, max: 8, paso: 0.1, u: '/s', grupo: 'Animación', ver: (v) => (v ? `${v.toFixed(1)} por s` : 'fijo') },
    ]).filter((a) => a.k !== 'ritmo'), // va al ritmo de lo que se dice
  ],
  velonegro: [
    { k: 'colorVelo', n: 'Color', t: 'color', d: '#000000', grupo: 'Velo' },
    { k: 'curva', n: 'Curva', t: 'sel', d: 'lineal', ops: [['lineal', 'Lineal'], ['cubica', 'Frena al final'], ['suave', 'Suave (entra y sale)']], grupo: 'Velo' },
  ],
  bandas: [
    { k: 'alto', n: 'Alto de cada banda', t: 'num', d: 138, min: 0, max: 540, paso: 1, u: 'px', grupo: 'Bandas' },
    { k: 'colorBandas', n: 'Color', t: 'color', d: '#000000', grupo: 'Bandas' },
  ],
};

// Fundido al salir para todos los rótulos (0 = sale como siempre). El episodio ya tiene el suyo.
export const ROTULOS_CON_FUNDIDO = ['subarriba', 'numerogrande', 'dia', 'lugar', 'puntos', 'featuring', 'maquina', 'oficina', 'cabeza', 'terminal'];
for (const t of ROTULOS_CON_FUNDIDO)
  if (AJUSTES_DOCUMENTAL[t] && !AJUSTES_DOCUMENTAL[t].some((a) => a.k === 'fundidoFinal'))
    AJUSTES_DOCUMENTAL[t].push({ k: 'fundidoFinal', n: 'Fundido al salir', t: 'num', d: 0, min: 0, max: 3, paso: 0.05, u: 's', grupo: 'Animación' });

// Número grande que cuenta de A a su número (0 = no; como las cifras de la tarjeta flotante).
AJUSTES_DOCUMENTAL.numerogrande.push(
  { k: 'cuenta', n: 'El número cuenta', t: 'sel', d: 'no', ops: [['no', 'No'], ['si', 'Sí']], grupo: 'Cuenta' },
  { k: 'cuentaDesde', n: 'Cuenta desde', t: 'num', d: 0, min: -100000, max: 100000, paso: 1, grupo: 'Cuenta' },
  { k: 'cuentaDur', n: 'Dura la cuenta', t: 'num', d: 0.9, min: 0.05, max: 5, paso: 0.05, u: 's', grupo: 'Cuenta' },
);

/** El gráfico con su número contando en el segundo `local` (el mismo objeto si no cuenta). */
export function conCuenta(g, local, textoContando) {
  if (g?.tipo !== 'numerogrande' || ajusteDe(g, 'cuenta') !== 'si') return g;
  const numero = textoContando(g.datos?.numero || '', local, { t0: 0, desde: Number(ajusteDe(g, 'cuentaDesde')) || 0, dur: Number(ajusteDe(g, 'cuentaDur')) || 0.9, curva: 'rapida' });
  return { ...g, datos: { ...g.datos, numero } };
}

/** Opacidad del fundido al salir de un rótulo en el segundo `local` de un clip de `dur` s (1 = nada). */
export function fundidoFinal(g, local, dur) {
  if (!ROTULOS_CON_FUNDIDO.includes(g?.tipo)) return 1;
  const f = Number(ajusteDe(g, 'fundidoFinal')) || 0;
  if (!(f > 0)) return 1;
  const u = Math.max(0, Math.min(1, (dur - local) / f));
  return u * u * (3 - 2 * u);
}

/** El ajuste `k` de un gráfico: lo guardado o su valor de siempre. */
export function ajusteDe(g, k) {
  const a = (AJUSTES_DOCUMENTAL[g?.tipo] || []).find((x) => x.k === k);
  const guardado = g?.datos?.[k];
  const d = a ? (typeof a.d === 'function' ? a.d(g) : a.d) : undefined;
  if (guardado === undefined || guardado === '') return d;
  if (!a || a.t === 'num' || a.t === 'peso') {
    const v = Number(String(guardado).replace(',', '.'));
    return Number.isFinite(v) ? v : d;
  }
  return guardado;
}

/** Valor de siempre de un ajuste (para «Restablecer»). */
export function ajustePorDefecto(g, a) {
  return typeof a.d === 'function' ? a.d(g) : a.d;
}

/** Curvas de la animación (u de 0 a 1). */
export const CURVAS = {
  cubica: (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3),
  suave: (x) => {
    const u = Math.max(0, Math.min(1, x));
    return u * u * (3 - 2 * u);
  },
  lineal: (x) => Math.max(0, Math.min(1, x)),
  rebote: (x) => {
    const u = Math.max(0, Math.min(1, x));
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  },
};

/** Gira y escala un punto alrededor de un centro (la flecha del featuring). */
export function girarPunto([x, y], [cx, cy], grados, escala = 1, volteo = false) {
  const a = (grados * Math.PI) / 180;
  const dx = (volteo ? -(x - cx) : x - cx) * escala;
  const dy = (y - cy) * escala;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Reparte las palabras de un «cabeza» a intervalos fijos desde `desde` (s). */
export function repartirTiempos(n, desde, intervalo) {
  return Array.from({ length: n }, (_, i) => Math.round((desde + i * intervalo) * 10000) / 10000);
}

/**
 * Al mover el principio de un gráfico «cabeza» `d` s (recortarlo por la izquierda o retocar su
 * borde), sus palabras se quedan donde se dicen: los momentos (desde el principio del clip) se
 * corren `d` y no pasan del final (`dur`).
 */
export function moverTiemposGrafico(g, d, dur) {
  if (!g || g.tipo !== 'cabeza' || !g.datos?.tiempos || Math.abs(d) < 1e-6) return g;
  const ts = String(g.datos.tiempos).split('|').map((x) => Math.max(0, Math.min(Math.max(0, dur - 0.05), Number(x) + d)));
  return { ...g, datos: { ...g.datos, tiempos: ts.map((x) => x.toFixed(4)).join('|') } };
}

/**
 * Mueve la palabra `i` de un «cabeza» o «terminal» (arrastrada en la línea de tiempo) al segundo
 * `t` del clip, sin pasar a la anterior ni a la siguiente (el orden se queda) ni salir del clip.
 * Devuelve la lista nueva de momentos (texto con `|`, como se guarda).
 */
export function moverPalabra(tiempos, i, t, dur) {
  const ts = String(tiempos || '').split('|').map(Number);
  if (i < 0 || i >= ts.length) return String(tiempos || '');
  const min = i > 0 ? ts[i - 1] + 0.01 : 0;
  const max = i + 1 < ts.length ? ts[i + 1] - 0.01 : Math.max(0, dur - 0.05);
  ts[i] = Math.round(Math.max(min, Math.min(max, t)) * 10000) / 10000;
  return ts.map((x) => x.toFixed(4)).join('|');
}

/**
 * Frase del «terminal» que toca en `local`: la última cuya primera palabra ya ha empezado
 * (0,05 s antes, como el script). `frases` = índices de la primera palabra de cada frase ('0|5|9');
 * sin ellos, todas las palabras son una frase. null antes de la primera.
 */
export function fraseTerminal(palabras, tiempos, frases, local) {
  const cortes = String(frases || '')
    .split('|')
    .map(Number)
    .filter((x) => Number.isInteger(x) && x > 0 && x < palabras.length);
  const inicios = [0, ...new Set(cortes)].sort((a, b) => a - b);
  for (let k = inicios.length - 1; k >= 0; k--) {
    const a = inicios[k];
    const b = k + 1 < inicios.length ? inicios[k + 1] : palabras.length;
    if ((tiempos[a] ?? 0) - 0.05 <= local) return { palabras: palabras.slice(a, b), tiempos: tiempos.slice(a, b) };
  }
  return null;
}

/**
 * Tecleo del «terminal» (capa_subs del script): cada palabra se teclea desde que se dice, a
 * `porLetra` s por carácter; las líneas, de `columnas` letras como mucho y `maxLineas` líneas.
 * Devuelve las líneas de la frase entera y cuántos caracteres (contando espacios) se ven ya.
 */
export function tecleoTerminal(palabras, tiempos, local, porLetra = 0.035, columnas = 20, maxLineas = 3) {
  const pares = palabras.map((w, i) => [String(w).trim(), Number(tiempos[i]) || 0]).filter(([w]) => w);
  const ws = pares.map(([w]) => w);
  let visibles = 0;
  let pos = 0;
  pares.forEach(([w, Tw]) => {
    const len = [...w].length;
    const n = porLetra > 0 ? Math.min(len, Math.max(0, Math.trunc((local - Tw + 0.02) / porLetra))) : len;
    if (local >= Tw - 0.02) visibles = pos + n;
    pos += len + 1;
  });
  const lineas = [];
  let cur = '';
  for (const w of ws) {
    if (cur && [...cur].length + 1 + [...w].length > columnas) {
      lineas.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lineas.push(cur);
  return { lineas: lineas.slice(0, Math.max(1, maxLineas)), visibles };
}

/**
 * Un subtítulo normal (texto con sus momentos por palabra) pasado a «Subtítulos tipo terminal»:
 * mismo sitio en la línea de tiempo y misma pista, las palabras sin los asteriscos del destacado
 * y cada una con su momento (o repartidas si no los tiene).
 */
export function subtituloATerminal(c) {
  const palabras = String(c.texto || '')
    .replace(/\*/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (!palabras.length) return c;
  const ts = Array.isArray(c.tiempos) && c.tiempos.length >= palabras.length ? c.tiempos.slice(0, palabras.length) : repartirTiempos(palabras.length, 0, Math.min(0.3, c.dur / (palabras.length + 1)));
  const { texto, tiempos, diseno, estilo, cajaTexto, desplazaPalabras, efecto, delante, ...resto } = c;
  return {
    ...resto,
    grafico: { tipo: 'terminal', y: 0.5, escala: 1, datos: { palabras: palabras.join('|'), tiempos: ts.map((x) => Math.max(0, Number(x) || 0).toFixed(4)).join('|') } },
  };
}
