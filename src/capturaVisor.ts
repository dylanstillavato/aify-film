// Los píxeles del visor para los medidores de color.
//
// Lo que se ve es una pila de vídeos, lienzos con LUT, filtros SVG, fusiones y textos de React que solo el
// navegador sabe juntar. En vez de repetir ese trabajo, se le pide a Chromium su propia captura de ese elemento
// (Element Capture: `restrictTo`), que lee lo que ya ha compuesto en la gráfica: con todo lo del montaje y sin
// lo de la interfaz que va encima (zona segura, cajas de transformar, guías). Llega en vídeo bt709, ya
// convertido desde el perfil de la pantalla, y solo cuando cambia algo: parado no cuesta nada.
import { muestrasRgba, muestrasYuv } from '../shared/medidores.mjs';

// Parado, todo el detalle (el lado largo, algo más que el visor en un portátil) y seguido, para mover un control
// y verlo. Reproduciendo, cinco veces por segundo y en pequeño: las curvas son las mismas y las cuentas, una
// docena de veces menos. En el vlog de Gonzalo, el visor pasa de 60 a 56 repintados por segundo.
const PARADO = { frameRate: { max: 10 }, width: { max: 960 }, height: { max: 960 } };
const REPRODUCIENDO = { frameRate: { max: 5 }, width: { max: 256 }, height: { max: 256 } };

/**
 * Hace que Chromium vuelva a componer `el` sin que se note: la captura solo manda un fotograma cuando algo cambia,
 * y con el visor parado el último cambio puede haber caído entre dos.
 */
export function avivar(el: HTMLElement) {
  el.style.outline = el.style.outline ? '' : '1px solid transparent';
}

export type Muestras = ReturnType<typeof muestrasRgba>;

export interface Captura {
  parar(): void;
  /** Al empezar y al dejar de reproducir. */
  reproduciendo(si: boolean): void;
}
/** Empieza a mirar `el`. `alFotograma` recibe las muestras (reaprovechadas: valen hasta la siguiente). */
export async function capturarVisor(el: HTMLElement, alFotograma: (m: Muestras) => void, alPerder: () => void): Promise<Captura> {
  const w = window as any;
  const medios = navigator.mediaDevices as any;
  if (!w.RestrictionTarget || !w.MediaStreamTrackProcessor || !medios?.getDisplayMedia) throw new Error('Este Chromium no captura elementos.');
  const flujo: MediaStream = await medios.getDisplayMedia({ video: PARADO, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
  const pista = flujo.getVideoTracks()[0] as any;
  let vivo = true;
  const parar = () => {
    vivo = false;
    pista.stop();
  };
  try {
    await pista.restrictTo(await w.RestrictionTarget.fromElement(el));
  } catch (e) {
    parar();
    throw e;
  }
  pista.addEventListener('ended', () => vivo && (parar(), alPerder()));
  const lector = new w.MediaStreamTrackProcessor({ track: pista, maxBufferSize: 1 }).readable.getReader();
  let datos = new Uint8Array(0);
  let muestras: Muestras | null = null;
  // Parado, el primero no llega solo.
  const empujar = setInterval(() => (vivo && !muestras ? avivar(el) : clearInterval(empujar)), 60);
  (async () => {
    while (vivo) {
      const { value: f, done } = await lector.read();
      if (done || !f) break;
      try {
        // El recinto del fotograma: con otra proporción que la pedida puede traer bandas fuera de él.
        const { width: ancho, height: alto } = f.visibleRect;
        const yuv = f.format === 'I420' || f.format === 'NV12';
        const op = yuv ? {} : { format: 'RGBA' };
        const n = f.allocationSize(op);
        if (datos.length < n) datos = new Uint8Array(n);
        const planos = await f.copyTo(datos, op);
        if (!vivo) break;
        muestras = yuv ? muestrasYuv(datos, ancho, alto, planos, 1, muestras) : muestrasRgba(datos, ancho, alto, 1, muestras);
        alFotograma(muestras!);
      } catch (e) {
        console.warn('[medidores]', e);
      } finally {
        f.close();
      }
    }
  })();
  return {
    parar,
    reproduciendo: (si) => void pista.applyConstraints(si ? REPRODUCIENDO : PARADO).then(() => si || !vivo || avivar(el), () => {}),
  };
}
