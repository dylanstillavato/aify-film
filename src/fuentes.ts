// Fuentes de archivo (las de las plantillas y las de los diseños): se cargan una vez con FontFace. Las del sistema
// ya están. La captura de la exportación espera a que estén todas antes de fotografiar.
import { useEffect, useState } from 'react';

const cargadas = new Set<string>();
/** Fuentes pedidas que aún no han llegado. */
const cargando = new Set<Promise<unknown>>();
/** Avisos al llegar una letra: los textos que se ajustan solos hay que medirlos otra vez (editor de diseño). */
const avisos = new Set<() => void>();
export const alLlegarFuente = (f: () => void) => {
  avisos.add(f);
  return () => void avisos.delete(f);
};
/** Espera a todas las letras (true si faltaba alguna: hay que volver a pintar): la captura para exportar no puede fotografiar antes (saldría la de repuesto, y las palabras medidas con ella). */
export async function esperarFuentes() {
  const faltaban = cargando.size > 0 || document.fonts.status === 'loading';
  while (cargando.size) await Promise.all(cargando);
  await document.fonts.ready;
  return faltaban;
}

/** Carga con FontFace las fuentes de archivo de la plantilla (las del sistema ya están). */
export function useFuentes(estilos: { fuente: string; archivoFuente?: string | null }[]) {
  const [, repintar] = useState(0);
  useEffect(() => {
    for (const e of estilos) {
      const f = e.archivoFuente;
      if (!f || cargadas.has(f) || f.endsWith('.ttc') || (f.startsWith('/System/') && !f.endsWith('/SFNS.ttf'))) continue;
      cargadas.add(f);
      const pedida = window.film2
        .urlFuente(f)
        .then((url) => (url ? new FontFace(e.fuente, `url("${url}")`).load() : null))
        .then(
          (ff) => {
            if (!ff) return;
            (document.fonts as any).add(ff);
            repintar((x) => x + 1);
            avisos.forEach((a) => a());
          },
          () => {},
        )
        .finally(() => cargando.delete(pedida));
      cargando.add(pedida);
    }
  }, [estilos.map((e) => e.archivoFuente).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
}
