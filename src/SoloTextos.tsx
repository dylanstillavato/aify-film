// Modo captura (#capa-textos): solo la capa de subtítulos sobre fondo transparente, a tamaño
// real. El proceso principal la fotografía fotograma a fotograma para exportar exactamente
// lo que se ve en la vista previa (desenfoques, degradados, brillo).
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { CapaTextos } from './componentes/CapaTextos';
import { esperarFuentes } from './fuentes';
import { esperarSiluetas, haySiluetasPendientes } from './componentes/CapaPersona';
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
  const habia = haySiluetasPendientes();
  await esperarSiluetas();
  return habia;
}

/**
 * ¿La capa es exactamente la del fotograma anterior? Entonces el proceso principal repite la foto que ya
 * tiene: un subtítulo quieto dos segundos son una foto y no sesenta. Se comparan el HTML con sus estilos,
 * los lienzos píxel a píxel y las fuentes ya cargadas; con algo que se mueva solo, nunca es igual.
 */
let previa: { html: string; fuentes: string; lienzos: Uint32Array[] } | null = null;
function igualQueAntes() {
  const raiz = document.querySelector('.capa-textos');
  const lienzos = [...(raiz?.querySelectorAll('canvas') ?? [])].map((cv) =>
    cv.width && cv.height ? new Uint32Array(cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height).data.buffer) : new Uint32Array(),
  );
  const ahora = {
    html: raiz?.innerHTML ?? '',
    fuentes: `${document.fonts.status} ${[...document.fonts].filter((f) => f.status === 'loaded').length}`,
    lienzos,
  };
  const antes = previa;
  previa = ahora;
  if (!antes || document.getAnimations().some((a) => a.playState === 'running') || raiz?.querySelector('video, iframe')) return false;
  return (
    antes.html === ahora.html &&
    antes.fuentes === ahora.fuentes &&
    antes.lienzos.length === lienzos.length &&
    lienzos.every((x, i) => {
      const y = antes.lienzos[i];
      if (x.length !== y.length) return false;
      for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) return false;
      return true;
    })
  );
}

const colorMarca = (k: number, provisional?: boolean) => `rgb(${k % 256}, ${Math.floor(k / 256) % 256}, ${provisional ? 8 : 7})`;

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
      previa = null;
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
        // (y las letras: sin esto, el primer fotograma podía salir en Helvetica)
        const faltaban = await esperarFuentes();
        const otraVez = (await esperarSiluetasPedidas()) || faltaban;
        // Sigue «provisional» hasta que estén también las imágenes y los vídeos: si no, el proceso
        // principal podía fotografiar un pintado con la marca buena y sin el logo aún dibujado.
        if (otraVez) flushSync(() => setEstado({ p: proyecto!, t, k, foto, provisional: true, otra: Math.random() }));
        // Vídeos e imágenes de los efectos: al fotograma exacto antes de fotografiar.
        const esperas = [...document.querySelectorAll<HTMLVideoElement | HTMLImageElement | SVGImageElement>('[data-efecto]')].map(
          (el) =>
            new Promise<void>((ok) => {
              const fin = setTimeout(ok, 3000);
              const listo = () => (clearTimeout(fin), ok());
              // Cargada no basta: hasta que no está descodificada, el primer fotograma sale sin ella.
              // (las de los diseños son <image> de un SVG)
              if (el instanceof HTMLImageElement || el instanceof SVGImageElement) return void (el as HTMLImageElement).decode().then(listo, listo);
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
        // Si no ha habido que esperar a nada, lo pintado ya vale: basta con poner la marca buena (pintar otra
        // vez los rótulos de lienzo costaba el doble).
        const marca = document.getElementById('marca-captura');
        if (!otraVez && !esperas.length && marca) marca.style.background = colorMarca(k, false);
        else flushSync(() => setEstado({ p: proyecto!, t, k, foto, otra: Math.random() }));
        // Igual que el anterior: no hay que esperar a que se pinte.
        if (igualQueAntes()) return void res('igual');
        requestAnimationFrame(() => res('nuevo'));
      });
  }, []);
  if (!estado) return null;
  const { foto } = estado;
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      <CapaTextos ancho={window.innerWidth} proyectoFijo={estado.p} tFijo={estado.t} pistas={foto.pistas} cromos={foto.cromos} sinTitulos={!foto.titulos} parte={foto.parte ?? undefined} capa={foto.capa ?? undefined} tinte={foto.parte === 'negativo'} />
      <div id="marca-captura" style={{ position: 'fixed', left: 0, top: 0, width: 2, height: 2, background: colorMarca(estado.k, estado.provisional) }} />
    </div>
  );
}
