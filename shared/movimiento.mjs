// Entrada, salida, «Se queda atrás» y «Seguir el zoom de la escena» de una imagen o un vídeo: la
// matriz que lleva el clip ya colocado (px del lienzo → px del lienzo) a donde se ve en cada instante,
// con su opacidad y su desenfoque. La usan la vista previa (src/motor.ts) y la exportación
// (electron/movimiento.mjs); los textos y los gráficos, en su capa (shared/animar-texto.mjs).
import { matrizEscena } from './animar-texto.mjs';
import { estadoMovimiento, QUIETO, tieneMovimiento } from './entradas.mjs';
import { encuadreEn } from './modelo.mjs';
import { aplicar, dentro, encadenar, escalado, esquinasVisibles, IDENTIDAD, matrizMedio, radioDe, rectVisible, traslacion } from './transformar.mjs';

/** ¿Hay que colocar este vídeo o imagen fotograma a fotograma por algo de esto? */
export const seMueve = (p, c) => tieneMovimiento(c) || (!!c?.seguirEscena && !c.ventana);

/** Matriz de un estado (escala alrededor de `centro` y desplazamiento), en px del lienzo. */
export function matrizEstado(e, [cx, cy], W, H) {
  if (e === QUIETO) return IDENTIDAD;
  return encadenar(traslacion(cx + e.dx * W, cy + e.dy * H), escalado(e.s, e.s), traslacion(-cx, -cy));
}

/** Ni un formato con transparencia: solo estos pueden taparlo todo. */
const opaco = (m) => (m?.tipo === 'video' ? !/prores|qtrle|png|vp8|vp9|ffv1|gif|animation|hap/i.test(m.codec || '') && !/\.(webm|gif)$/i.test(m.ruta || '') : /\.jpe?g$/i.test(m?.ruta || ''));

/**
 * El vídeo o la imagen `c` en el segundo `local` del clip:
 * { M (px del lienzo → px del lienzo), op, blur (px del lienzo), cubre (llena el lienzo sin
 * transparencia: el desenfoque no aclara los bordes), quieto }.
 */
export function movimientoMedio(p, c, m, local, W, H) {
  const e = estadoMovimiento(c, local, W, H);
  const E = c.seguirEscena && !c.ventana ? matrizEscena(p, c, c.start + local, W, H) : null;
  if (e === QUIETO && !E) return { M: IDENTIDAD, op: 1, blur: 0, cubre: false, quieto: true };
  const enc = encuadreEn(c, local);
  const M0 = matrizMedio(m, enc, W, H);
  const r = rectVisible(enc);
  const Mov = matrizEstado(e, aplicar(M0, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2), W, H);
  const M = E ? encadenar(E, Mov) : Mov;
  const blur = e.blur * (E ? E[0] : 1);
  let cubre = false;
  if (blur > 0.05 && opaco(m) && !radioDe(c)) {
    const q = esquinasVisibles(encadenar(M, M0), r);
    cubre = [[1, 1], [W - 1, 1], [W - 1, H - 1], [1, H - 1]].every((x) => dentro(q, x));
  }
  return { M, op: e.op, blur, cubre, quieto: false };
}
