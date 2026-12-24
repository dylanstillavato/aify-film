// Modo captura (#capa-textos): solo la capa de subtítulos sobre fondo transparente, a tamaño
// real. El proceso principal la fotografía fotograma a fotograma para exportar exactamente
// lo que se ve en la vista previa (desenfoques, degradados, brillo).
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { CapaTextos, esperarFuentes } from './componentes/CapaTextos';
import { esperarSiluetas } from './componentes/CapaPersona';
import type { Proyecto } from './tipos';

/** Qué pinta la foto (electron/main.mjs, capturarSubtitulos): las pistas de una tanda y qué parte de ellas. */
interface Foto {
  pistas?: string[];
  cromos?: string[];
  parte?: 'normal' | 'negativo' | null;
  capa?: 'detras' | 'delante' | null;
  titulos?: boolean;
}

/** true si había siluetas por llegar (entonces hay que volver a pintar). */
async function esperarSiluetasPedidas() {
  const antes = Date.now();
  await esperarSiluetas();
  return Date.now() - antes > 1;
}

export function SoloTextos() {
  const [estado, setEstado] = useState<{ p: Proyecto; t: number; k: number; foto: Foto; provisional?: boolean; otra?: number } | null>(null);
  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const raiz = document.getElementById('raiz');
    if (raiz) raiz.style.background = 'transparent';
    let proyecto: Proyecto | null = null;
    let foto: Foto = {};
    (window as any).__cargar = (json: string, f?: Foto) => {
      proyecto = JSON.parse(json);
      (window as any).__proyectoCaptura = proyecto;
      foto = f || {};
      return true;
    };
    // `k` = número de serie: se pinta en el píxel (0,0) para que el proceso principal sepa
    // que el fotograma que recibe es este y no uno anterior.
    (window as any).__pintar = (t: number, k: number) =>
      new Promise(async (res) => {
        // Subtítulos detrás de la cabeza: hace falta la silueta de la persona antes de pintar. Si
        // aún no estaba, el primer pintado lleva la marca de «provisional» (azul 8): el proceso
        // principal espera al que lleva la marca buena (azul 7) y no fotografía el de sin silueta.
        flushSync(() => setEstado({ p: proyecto!, t, k, foto, provisional: true }));
        await esperarSiluetasPedidas();
        // Y las letras: sin esto, el primer fotograma podía salir en Helvetica.
        await esperarFuentes();
        // Sigue «provisional» hasta que estén también las imágenes y los vídeos: si no, el proceso
        // principal podía fotografiar un pintado con la marca buena y sin el logo aún dibujado.
        flushSync(() => setEstado({ p: proyecto!, t, k, foto, provisional: true, otra: Math.random() }));
        // Vídeos e imágenes de los efectos: al fotograma exacto antes de fotografiar.
        const esperas = [...document.querySelectorAll<HTMLVideoElement | HTMLImageElement>('[data-efecto]')].map(
          (el) =>
            new Promise<void>((ok) => {
              const fin = setTimeout(ok, 3000);
              const listo = () => (clearTimeout(fin), ok());
              // Cargada no basta: hasta que no está descodificada, el primer fotograma sale sin ella.
              if (el instanceof HTMLImageElement) return void el.decode().then(listo, listo);
              const ir = () => {
                const obj = Number(el.dataset.t || 0) % (el.duration || 1e9);
                if (Math.abs(el.currentTime - obj) < 0.01 && el.readyState >= 2) return listo();
                el.addEventListener('seeked', () => requestAnimationFrame(() => listo()), { once: true });
                el.currentTime = obj;
              };
              if (el.readyState >= 1) ir();
              else el.addEventListener('loadedmetadata', ir, { once: true });
            }),
        );
        await Promise.all(esperas);
        flushSync(() => setEstado({ p: proyecto!, t, k, foto, otra: Math.random() }));
        requestAnimationFrame(() => res(true));
      });
  }, []);
  if (!estado) return null;
  const { foto } = estado;
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      <CapaTextos ancho={window.innerWidth} proyectoFijo={estado.p} tFijo={estado.t} pistas={foto.pistas} cromos={foto.cromos} sinTitulos={!foto.titulos} parte={foto.parte ?? undefined} capa={foto.capa ?? undefined} tinte={foto.parte === 'negativo'} />
      <div style={{ position: 'fixed', left: 0, top: 0, width: 2, height: 2, background: `rgb(${estado.k % 256}, ${Math.floor(estado.k / 256) % 256}, ${estado.provisional ? 8 : 7})` }} />
    </div>
  );
}
