// Textos (subtítulos y títulos) → archivo ASS para quemarlos con libass al exportar.
// El mismo estilo que pinta la vista previa: fuente, tamaño (px sobre el lienzo), color,
// color de las palabras *destacadas*, mayúsculas, posición vertical, caja, contorno,
// sombra y brillo.

import fs from 'node:fs';
import path from 'node:path';
import { tiemposDePalabras } from '../shared/modelo.mjs';

/** #RRGGBB + opacidad (0-1) → &HAABBGGRR de ASS (AA = transparencia). */
export function colorAss(hex = '#FFFFFF', opacidad = 1) {
  const h = hex.replace('#', '').padEnd(6, 'F');
  const a = Math.round((1 - opacidad) * 255).toString(16).padStart(2, '0');
  return `&H${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

function tiempo(t) {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

const escapar = (t) => t.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\n/g, '\\N');

/** Texto con *destacadas* → ASS con color (y un poco más grande) en esas palabras. */
export function textoAss(texto, estilo) {
  let t = estilo.mayusculas ? texto.toUpperCase() : estilo.minusculas ? texto.toLowerCase() : texto;
  t = escapar(t);
  if (!estilo.colorDestacado) return t.replace(/\*/g, '');
  const base = colorAss(estilo.color);
  const dest = colorAss(estilo.colorDestacado);
  const k = Math.round((estilo.escalaDestacado ?? 1.12) * 100);
  return t.replace(/\*([^*]+)\*/g, `{\\c${dest}\\fscx${k}\\fscy${k}}$1{\\c${base}\\fscx100\\fscy100}`);
}

/** Karaoke: cada palabra con su \\k (centésimas hasta la siguiente); las destacadas, en su color. */
export function textoKaraoke(clip, estilo) {
  const ps = tiemposDePalabras(clip);
  return ps
    .map((p, i) => {
      const hasta = i + 1 < ps.length ? ps[i + 1].s : clip.dur;
      const cs = Math.max(1, Math.round((hasta - p.s) * 100));
      const pre = i === 0 && p.s > 0 ? `{\\k${Math.round(p.s * 100)}}` : '';
      return `${pre}{\\k${cs}}${textoAss(p.t, estilo)}`;
    })
    .join(' ');
}

function lineaEstilo(nombre, e) {
  const caja = !!e.caja;
  const contorno = e.contorno?.grosor ?? 0;
  // Con caja (BorderStyle 3) el contorno es el relleno de la caja.
  const colorBorde = caja ? colorAss(e.caja.color, e.caja.opacidad ?? 0.6) : colorAss(e.contorno?.color ?? '#000000');
  const bord = caja ? Math.round(e.tamano * 0.28) : contorno;
  const sombra = e.sombra ? Math.max(2, Math.round(e.tamano * 0.05)) : 0;
  return [
    `Style: ${nombre}`,
    e.fuente === 'Sistema' ? 'System Font' : e.fuente || 'Helvetica', // SFNS.ttf se llama así por dentro
    Math.round(e.tamano),
    colorAss(e.color),
    // En karaoke, SecondaryColour = las palabras que aún no se han dicho (al 32 %).
    e.animacion?.includes('karaoke') ? colorAss(e.color, 0.32) : colorAss(e.colorDestacado || e.color),
    colorBorde,
    colorAss('#000000', 0.55),
    e.negrita === false ? 0 : -1,
    e.cursiva ? -1 : 0,
    0, 0, 100, 100,
    Math.round((e.espaciado ?? 0) * e.tamano * 10) / 10,
    0,
    caja ? 3 : 1,
    bord,
    sombra,
    5, 40, 40, 0, 1,
  ].join(',');
}

/**
 * Construye el ASS. `textos` = [{ start, dur, texto, rol }] donde rol es 'subtitulo' o 'titulo';
 * `estilos` = { subtitulo, titulo }.
 */
export function construirAss(textos, estilosBase, W, H) {
  // Tamaños guardados en px sobre 1080 de ancho: se escalan al lienzo (1920 en 16:9, 1440 en 4:3).
  const k = W / 1080;
  const escalar = (e) => ({ ...e, tamano: e.tamano * k, contorno: e.contorno ? { ...e.contorno, grosor: e.contorno.grosor * k } : null });
  const estilos = { subtitulo: escalar(estilosBase.subtitulo), titulo: escalar(estilosBase.titulo) };
  const cab = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    lineaEstilo('subtitulo', estilos.subtitulo),
    lineaEstilo('titulo', estilos.titulo),
    // Texto sin caja: la caja va en su propia capa debajo (libass trocea la caja en cada cambio de estilo).
    lineaEstilo('subtitulo-texto', { ...estilos.subtitulo, caja: null }),
    lineaEstilo('titulo-texto', { ...estilos.titulo, caja: null }),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const ev = [];
  for (const t of textos) {
    const e = estilos[t.rol] || estilos.subtitulo;
    // Desplazado a mano en el visor: x/y en fracción del lienzo.
    const x = Math.round(W / 2 + (t.x ?? 0) * W);
    const y = Math.round((e.posicionY ?? 0.7) * H + (t.y ?? 0) * H);
    const ancho = Math.round(W * (e.ancho ?? 0.84));
    const margen = Math.round((W - ancho) / 2);
    const capa = t.rol === 'titulo' ? 4 : 1;
    // Brillo: una copia desenfocada debajo, del mismo color.
    if (e.brillo) {
      ev.push(`Dialogue: ${capa - 1},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol},,${margen},${margen},0,,{\\an5\\pos(${x},${y})\\blur12\\bord6\\3c${colorAss(e.color)}\\alpha&H90&}${textoAss(t.texto, { ...e, colorDestacado: null })}`);
    }
    const pop = e.animacion?.includes('pop') ? '\\fscx116\\fscy116\\t(0,40,\\fscx107\\fscy107)\\t(40,80,\\fscx102\\fscy102)\\t(80,120,\\fscx100\\fscy100)' : '';
    const cuerpo = e.animacion?.includes('karaoke') ? textoKaraoke(t, e) : textoAss(t.texto, e);
    if (e.caja?.franja) {
      // Franja a todo el ancho (texto de Snapchat): un rectángulo dibujado detrás, alto según las líneas.
      const lineas = lineasEstimadas(t.texto.replace(/\*/g, ''), e, ancho);
      const alto = Math.round(e.tamano * (1.2 * lineas + 0.5));
      const y0 = Math.round(y - alto / 2);
      ev.push(`Dialogue: ${capa},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol}-texto,,0,0,0,,{\\an7\\pos(0,${y0})\\bord0\\shad0\\1c${colorAss(e.caja.color)}\\1a&H${Math.round((1 - (e.caja.opacidad ?? 0.5)) * 255).toString(16).padStart(2, '0').toUpperCase()}&\\p1}m 0 0 l ${W} 0 ${W} ${alto} 0 ${alto}{\\p0}`);
      ev.push(`Dialogue: ${capa + 1},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol}-texto,,${margen},${margen},0,,{\\an5\\pos(${x},${y})${pop}}${cuerpo}`);
      continue;
    }
    if (e.caja) {
      const liso = escapar((e.mayusculas ? t.texto.toUpperCase() : e.minusculas ? t.texto.toLowerCase() : t.texto).replace(/\*/g, ''));
      ev.push(`Dialogue: ${capa},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol},,${margen},${margen},0,,{\\an5\\pos(${x},${y})${pop}\\1a&HFF&\\shad0}${liso}`);
      ev.push(`Dialogue: ${capa + 1},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol}-texto,,${margen},${margen},0,,{\\an5\\pos(${x},${y})${pop}}${cuerpo}`);
      continue;
    }
    ev.push(`Dialogue: ${capa},${tiempo(t.start)},${tiempo(t.start + t.dur)},${t.rol},,${margen},${margen},0,,{\\an5\\pos(${x},${y})${pop}}${cuerpo}`);
  }
  return [...cab, ...ev, ''].join('\n');
}

/** Cuántas líneas ocupará el texto (ancho medio de letra ≈ 0,52 del tamaño). */
export function lineasEstimadas(texto, e, ancho) {
  const letra = e.tamano * ((e.negrita === false ? 0.46 : 0.52) + (e.espaciado ?? 0));
  let lineas = 1;
  let actual = 0;
  for (const w of texto.split(/\s+/).filter(Boolean)) {
    const largo = (w.length + 1) * letra;
    if (actual && actual + largo > ancho) {
      lineas++;
      actual = largo;
    } else actual += largo;
  }
  return lineas;
}

/** Copia a `dir` las fuentes de los estilos (libass las busca por nombre en fontsdir). */
export function prepararFuentes(estilos, dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const e of Object.values(estilos)) {
    if (e?.archivoFuente && fs.existsSync(e.archivoFuente)) fs.copyFileSync(e.archivoFuente, path.join(dir, path.basename(e.archivoFuente)));
  }
  return dir;
}
