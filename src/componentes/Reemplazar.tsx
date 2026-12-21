// Ventana «Reemplazar…» (clic derecho en un clip o botón del Inspector): elige otro medio del
// proyecto o un archivo del disco. El clip se queda en su sitio con todos sus ajustes.
// Y el campo «Inicio en el original» del Inspector (deslizar el contenido sin mover el clip).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { finFuente, timecode } from '../../shared/modelo.mjs';
import { deslizable, margenDeslizar, medioCompatible } from '../../shared/reemplazar.mjs';
import { almacen, useEstado, useMedios } from '../estado';
import { abrirReemplazar, ponerInicio, reemplazando, reemplazarCon, reemplazarDesdeDisco } from '../reemplazo';
import type { Clip } from '../tipos';
import './reemplazar.css';

const dur = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function VentanaReemplazar() {
  const ids = useSyncExternalStore(reemplazando.suscribir, reemplazando.get);
  const est = useMedios();
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!ids) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && reemplazando.set(null);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ids]);
  if (!ids) return null;
  const p = almacen.get().proyecto;
  const clips = p.clips.filter((c) => ids.includes(c.id));
  const tipos = new Set(clips.map((c) => p.pistas.find((t) => t.id === c.pista)?.tipo));
  const actuales = new Set(clips.map((c) => c.medio));
  const lista = Object.entries(p.medios).filter(([id, m]) => !actuales.has(id) && [...tipos].some((t) => medioCompatible(t, m)));
  const n = clips.filter((c) => p.pistas.find((t) => t.id === c.pista)?.tipo === 'video').length || clips.length;
  const cerrar = () => !ocupado && reemplazando.set(null);
  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="modal">
        <h3>{n > 1 ? `Reemplazar ${n} clips` : 'Reemplazar clip'}</h3>
        <p className="ayuda">
          Se queda en su sitio, con la misma duración, sus efectos, color, encuadre, keyframes, velocidad y fundidos: solo cambia el medio. Si el nuevo es más corto, el clip se acorta. Su sonido enlazado del mismo bruto cambia con él.
          <br />
          También: arrastra un medio desde Medios encima del clip con ⌥ pulsado.
        </p>
        <div className="medios reemplazar-lista">
          {!lista.length && <div className="vacio">No hay otros medios en el proyecto que valgan aquí. Elige un archivo.</div>}
          {lista.map(([id, m]) => {
            const s = est[id] || {};
            return (
              <button key={id} className="medio reemplazar-medio" disabled={ocupado} onClick={() => reemplazarCon(id, ids)} title={m.ruta}>
                <div
                  className={`miniatura mini-${m.tipo}`}
                  style={s.tira ? { backgroundImage: `url("${s.tira.url}")`, backgroundSize: `${s.tira.n * 100}% 100%`, backgroundPosition: `${s.tira.n > 1 ? (Math.min(s.tira.n - 1, 1) / (s.tira.n - 1)) * 100 : 0}% 0` } : undefined}
                />
                <div className="medio-info">
                  <div className="medio-nombre">{m.nombre}</div>
                  <div className="medio-meta">
                    {m.tipo !== 'imagen' ? dur(m.duracion) : 'foto'}
                    {m.ancho ? ` · ${m.ancho}×${m.alto}` : ''}
                    {m.tipo === 'video' && !m.audio ? ' · sin sonido' : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="modal-botones">
          <button className="boton-sec" onClick={cerrar} disabled={ocupado}>
            Cancelar
          </button>
          <button
            className="boton"
            disabled={ocupado}
            onClick={async () => {
              setOcupado(true);
              try {
                await reemplazarDesdeDisco(ids);
              } finally {
                setOcupado(false);
              }
            }}
          >
            Elegir un archivo…
          </button>
        </div>
      </div>
    </div>
  );
}

/** Inspector: «Inicio en el original» (±1 fotograma) y el botón «Reemplazar…». */
export function OrigenClip({ clip }: { clip: Clip }) {
  const fps = useEstado((e) => e.proyecto.fps);
  const pistas = useEstado((e) => e.proyecto.pistas);
  const medios = useEstado((e) => e.proyecto.medios);
  const m = medios[clip.medio];
  const puede = deslizable(clip, pistas, medios);
  const [texto, setTexto] = useState(clip.in.toFixed(2));
  useEffect(() => setTexto(clip.in.toFixed(2)), [clip.in]);
  const [lo, hi] = puede ? margenDeslizar(clip, m.duracion) : [0, 0];
  const poner = (v: number) => ponerInicio(clip.id, v);
  const confirmar = () => {
    const v = Number(texto.replace(',', '.'));
    if (Number.isFinite(v)) poner(v);
    else setTexto(clip.in.toFixed(2));
  };
  return (
    <>
      {puede && (
        <div className="campo origen-clip" title="Qué parte del bruto se ve, sin mover el clip ni cambiar su duración (deslizar). También ⌥ + arrastrar dentro del clip, la herramienta Deslizar (Y) o ⌥, y ⌥. (un fotograma)">
          <span>Inicio en el original</span>
          <div className="origen-controles">
            <button className="boton-sec mini" disabled={lo > -1e-6} onClick={() => poner(clip.in - 1 / fps)} title="Un fotograma antes (⌥,)">
              −1 f
            </button>
            <input
              type="number"
              step={1 / fps}
              min={0}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onBlur={confirmar}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') {
                  setTexto(clip.in.toFixed(2));
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
            <span className="tenue mini">s</span>
            <button className="boton-sec mini" disabled={hi < 1e-6} onClick={() => poner(clip.in + 1 / fps)} title="Un fotograma después (⌥.)">
              +1 f
            </button>
          </div>
          <span className="valor tenue mini">
            {timecode(clip.in, fps)} → {timecode(finFuente(clip), fps)}
          </span>
        </div>
      )}
      <div className="fila-botones">
        <button className="boton-sec" onClick={() => abrirReemplazar()} title="Cambiar el medio del clip sin moverlo ni perder sus ajustes">
          Reemplazar…
        </button>
      </div>
    </>
  );
}
