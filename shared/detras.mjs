// «Detrás de la persona» por clip: cualquier texto (subtítulo, título, texto libre, bloque) o
// gráfico (rótulos, gráficos, tarjeta flotante…) puede ir detrás de la persona recortada.
//
// `clip.detras`: true = detrás, false = delante, sin poner = como hasta ahora (lo que diga su
// estilo, sus líneas o el efecto). Lo usan la vista previa (Visor, CapaTextos, CapaPersona) y la
// exportación (electron/main.mjs), así que deciden lo mismo.

import { esTitulo } from './pistas.mjs';

/** Efectos de Gráficos que ya van en parte detrás de la persona (cada uno decide qué parte). */
export const EFECTOS_PERSONA = ['muro', 'orbita', 'cabeza'];

const pistaDe = (p, c) => (p.pistas || []).find((t) => t.id === c.pista);
const esTextoOGrafico = (p, c) => pistaDe(p, c)?.tipo === 'texto' && !!(c.texto || c.grafico);

/** Clips marcados «detrás de la persona» a mano (en pistas que se ven). */
export const detrasAMano = (p, c) => c.detras === true && esTextoOGrafico(p, c) && !pistaDe(p, c)?.oculta;

/** ¿Hay algo marcado a mano detrás de la persona en el montaje? */
export const hayDetrasAMano = (p) => (p.clips || []).some((c) => detrasAMano(p, c));

/**
 * Si este texto o gráfico, sin tocar, va detrás de la persona (entero o en parte). Los títulos y
 * los gráficos normales, delante; los subtítulos, según su estilo (y «delante» del clip); los
 * efectos con la persona (muro, órbita, cabeza), en parte detrás.
 */
export function detrasPorDefecto(p, c) {
  if (c.grafico) return EFECTOS_PERSONA.includes(c.grafico.tipo);
  if (esTitulo(p, c)) return false;
  const e = c.estilo ?? p.estilos?.subtitulo ?? {};
  return !!e.detras && !c.delante;
}

/** Lo que vale de verdad: lo puesto a mano o, si no, lo de siempre. */
export const detrasEfectivo = (p, c) => c.detras ?? detrasPorDefecto(p, c);

/** Cambia «detrás de la persona» de un clip: guarda solo lo que no sea lo de siempre. */
export function ponerDetras(p, c, detras) {
  const r = { ...c };
  // Muro, órbita y cabeza ya van en parte detrás: marcado = entero detrás; sin marcar = como siempre.
  if (c.grafico && EFECTOS_PERSONA.includes(c.grafico.tipo)) {
    if (detras) r.detras = true;
    else delete r.detras;
  } else {
    // Líneas de un bloque puestas a mano al otro lado: la casilla es para el texto entero, así que manda ella.
    const alReves = (c.diseno?.lineas || []).some((l) => l.delante !== undefined && l.delante === detras);
    if (detras === detrasPorDefecto(p, c) && !alReves) delete r.detras;
    else r.detras = detras;
  }
  return r;
}

/** El mismo clip con sus líneas (bloques) forzadas al lado elegido a mano. */
export function conLadoForzado(c) {
  if (c.detras === undefined) return c;
  const delante = !c.detras;
  return { ...c, delante, diseno: c.diseno ? { ...c.diseno, lineas: c.diseno.lineas.map((l) => ({ ...l, delante })) } : c.diseno };
}
