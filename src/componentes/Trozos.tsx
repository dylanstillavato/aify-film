// Exportación por trozos: debajo de la regla, una línea con los trozos de 5 s que @Film ya ha
// exportado por detrás (verde), el que está haciendo (ámbar) y los que faltan (gris). Al exportar
// solo se hacen los grises. Un clic en la línea la apaga o la enciende.
import { useEffect, useState } from 'react';
import { reloj } from '../estado';
import './trozos.css';

type Estado = { activo: boolean; sinEspacio?: boolean; total: number; trozos: { a: number; b: number; listo: boolean; haciendo: boolean }[] };

export function useTrozos() {
  const [e, setE] = useState<Estado | null>(null);
  useEffect(() => {
    const quitar = window.film.alTrozos((d) => setE(d));
    window.film.trozosEstado().then((d) => d && setE(d));
    return quitar;
  }, []);
  return e;
}

/** Mientras reproduces no se exporta nada por detrás (la vista previa va primero). */
export function usePausaTrozos() {
  useEffect(() => {
    let antes = reloj.get().reproduciendo;
    const quitar = reloj.suscribir(() => {
      const r = reloj.get().reproduciendo;
      if (r !== antes) window.film.trozosPausar(r);
      antes = r;
    });
    return () => {
      quitar();
    };
  }, []);
}

export function LineaTrozos({ zoom }: { zoom: number }) {
  const e = useTrozos();
  if (!e || !e.trozos.length) return null;
  const listos = e.trozos.filter((t) => t.listo).length;
  const titulo = e.activo
    ? `Exportación por trozos: ${listos} de ${e.trozos.length} listos.${e.sinEspacio ? ' Parada: queda muy poco disco (libera espacio en Archivo → Almacenamiento).' : ''} Al exportar solo se hacen los que faltan. Clic para apagarla.`
    : 'Exportación por trozos apagada. Clic para encenderla.';
  return (
    <div
      className={`linea-trozos${e.activo ? '' : ' apagada'}`}
      title={titulo}
      onPointerDown={(ev) => {
        ev.stopPropagation();
        window.film.trozosActivar(!e.activo);
      }}
    >
      {e.trozos.map((t) => (
        <div key={t.a} className={`trozo${t.listo ? ' listo' : t.haciendo ? ' haciendo' : ''}`} style={{ left: t.a * zoom, width: Math.max(1, (t.b - t.a) * zoom - 1) }} />
      ))}
    </div>
  );
}
