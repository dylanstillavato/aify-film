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
    ...animacion([{ k: 'tEntra', n: 'Entrada', t: 'num', d: 1, min: 0.1, max: 4, paso: 0.05, u: 's', grupo: 'Animación' }]),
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
    { k: 'alfa1', n: 'Primer fotograma', t: 'num', d: 0.85, min: 0, max: 1, paso: 0.01, grupo: 'Destello', ver: (v) => `${Math.round(v * 100)} %` },
    { k: 'alfa2', n: 'Segundo fotograma', t: 'num', d: 0.35, min: 0, max: 1, paso: 0.01, grupo: 'Destello', ver: (v) => `${Math.round(v * 100)} %` },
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
