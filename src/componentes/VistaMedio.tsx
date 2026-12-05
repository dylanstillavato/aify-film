// Mirar un bruto en el visor (clic en Medios): se reproduce solo, girado como va en el
// montaje, sin tocar la línea de tiempo. Esc o «Volver al montaje» para salir.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { colocar } from '../acciones';
import { almacen, medios, reloj, vistaMedio } from '../estado';

export function VistaMedio() {
  const id = useSyncExternalStore(vistaMedio.suscribir, vistaMedio.get);
  const est = useSyncExternalStore(medios.suscribir, medios.get);
  const video = useRef<HTMLVideoElement>(null);
  const [pos, setPos] = useState(0);
  useEffect(() => {
    if (!id) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && vistaMedio.set(null);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [id]);
  if (!id) return null;
  const p = almacen.get().proyecto;
  const m = p.medios[id];
  if (!m) return null;
  const url = est[id]?.urlProxy;
  // Girado como el resto del montaje (la cámara en vertical se graba tumbada).
  const suyos = p.clips.filter((c) => c.medio === id);
  const vs = p.clips.filter((c) => p.medios[c.medio]?.tipo === 'video');
  const rot = m.tipo === 'imagen' ? 0 : (suyos[0]?.rot ?? vs[0]?.rot ?? 0);
  const lado = ((rot % 360) + 360) % 180 === 90;
  return (
    <div className="vista-medio">
      <div className="vista-medio-marco">
        {!url ? (
          <div className="tenue">Preparando la vista previa…</div>
        ) : m.tipo === 'imagen' ? (
          <img src={url} alt="" />
        ) : (
          <video
            ref={video}
            key={url}
            src={url}
            autoPlay
            title="Clic: pausa / sigue"
            onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play() : e.currentTarget.pause())}
            onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              ...(lado ? { width: 'var(--alto-marco)', height: 'var(--ancho-marco)' } : { width: '100%', height: '100%' }),
              transform: `translate(-50%, -50%) rotate(${rot}deg)`,
            }}
          />
        )}
      </div>
      <div className="vista-medio-barra">
        <b>{m.nombre}</b>
        {m.tipo === 'video' && (
          <input
            type="range"
            className="vista-medio-pos"
            min={0}
            max={m.duracion || 1}
            step={0.01}
            value={pos}
            onChange={(e) => {
              const v = video.current;
              if (v) v.currentTime = Number(e.target.value);
              setPos(Number(e.target.value));
            }}
          />
        )}
        <button className="boton-sec" onClick={() => {
          colocar(id, null, reloj.get().t, 0, undefined, true);
          vistaMedio.set(null);
        }}>Poner en el cabezal</button>
        <button className="boton-sec" onClick={() => vistaMedio.set(null)}>Volver al montaje (Esc)</button>
      </div>
    </div>
  );
}
