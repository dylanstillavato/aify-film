// Mide lo que ocupa un texto o un gráfico en un lienzo que no es el del visor, pintándolo aparte con la misma
// capa. Lo usa «Duplicar en otro formato» para dejar los textos dentro de la zona segura (shared/secuencias.mjs).
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { FORMATOS } from '../shared/modelo.mjs';
import { CapaTextos } from './componentes/CapaTextos';
import { medirTexto, tipoTransformable } from './componentes/CajaTransformar';
import { esperarFuentes } from './fuentes';
import type { Clip, Proyecto } from './tipos';

const ANCHO = 540;
type Caja = { x: number; y: number; w: number; h: number };
type Medir = (q: Proyecto, c: Clip) => Caja | null;

/** `fn` recibe la función que mide, y se le pide dos veces si alguna letra no estaba aún cargada (se mediría con la de repuesto). */
export async function conMedidor<T>(fn: (medir: Medir) => T): Promise<T> {
  const caja = document.createElement('div');
  caja.style.cssText = `position:fixed;left:-10000px;top:0;width:${ANCHO}px;overflow:hidden;visibility:hidden;pointer-events:none`;
  document.body.append(caja);
  const raiz = createRoot(caja);
  const medir: Medir = (q, c) => {
    // Los efectos de pantalla completa y lo que se coloca según la persona, como están.
    if (tipoTransformable(q, c) !== 'texto' || c.grafico?.tipo === 'cabeza') return null;
    const { w, h } = FORMATOS[q.formato];
    caja.style.height = `${(ANCHO * h) / w}px`;
    const solo = { ...q, clips: [c] };
    // Los rótulos documentales miran el formato en el proyecto que se está pintando (proyectoPintado, Documental.tsx).
    (window as any).__proyectoCaptura = solo;
    try {
      flushSync(() => raiz.render(<CapaTextos ancho={ANCHO} proyectoFijo={solo} tFijo={c.start + c.dur * 0.6} />));
      return medirTexto(c.id, caja);
    } finally {
      delete (window as any).__proyectoCaptura;
    }
  };
  try {
    const r = fn(medir);
    return (await esperarFuentes()) ? fn(medir) : r;
  } finally {
    raiz.unmount();
    caja.remove();
  }
}
