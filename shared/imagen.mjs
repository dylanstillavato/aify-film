// Píxeles de las capas fotografiadas para la exportación.

/**
 * Chromium pinta fuera de pantalla con el alfa premultiplicado (BGRA) y ffmpeg (qtrle argb +
 * overlay) lo espera sin premultiplicar: sin esto, todo lo semitransparente (sombras, velos,
 * flashes, bordes de las letras) salía más oscuro o más flojo que en la vista previa.
 */
export function despremultiplicar(b) {
  for (let i = 0; i < b.length; i += 4) {
    const a = b[i + 3];
    if (a === 0 || a === 255) continue;
    const k = 255 / a;
    b[i] = Math.min(255, Math.round(b[i] * k));
    b[i + 1] = Math.min(255, Math.round(b[i + 1] * k));
    b[i + 2] = Math.min(255, Math.round(b[i + 2] * k));
  }
  return b;
}
