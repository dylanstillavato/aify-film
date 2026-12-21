// Inspector: fundidos del clip de vídeo, al empezar y al acabar. En un corte con otro clip pegado,
// «Encadenado» (uno se disuelve en el otro) o «A negro»; en un borde sin vecino, desde / a negro.
// Cada cambio, un paso de deshacer (la duración, al soltar el deslizador).
import { useEffect, useState } from 'react';
import { bordeFundido, ponerFundido } from '../acciones';
import { almacen } from '../estado';
import type { Clip, Fundido } from '../tipos';
import { FUNDIDO_DEF, FUNDIDO_MAX, FUNDIDO_MIN } from '../../shared/transiciones.mjs';

const coma = (v: number) => v.toFixed(1).replace('.', ',');

function Lado({ clip, lado }: { clip: Clip; lado: 'entra' | 'sale' }) {
  const p = almacen.get().proyecto;
  const b = bordeFundido(p, clip, lado);
  const f = b.clip.transicion?.[b.lado];
  const [dur, setDur] = useState(f?.dur ?? FUNDIDO_DEF);
  useEffect(() => setDur(f?.dur ?? FUNDIDO_DEF), [f?.dur]);
  const poner = (g: Partial<Fundido> | null) =>
    ponerFundido(clip.id, lado, g === null ? null : { tipo: f?.tipo ?? 'encadenado', dur, audio: f ? !!f.audio : true, ...g });
  const conVecino = !!b.vecino;
  return (
    <div className="lado-fundido">
      <div className="fila-botones">
        <span className="tenue mini">{lado === 'entra' ? 'Al empezar' : 'Al acabar'}</span>
        <button className={`boton-sec mini${!f ? ' activo' : ''}`} onClick={() => poner(null)}>
          En seco
        </button>
        {conVecino ? (
          <>
            <button className={`boton-sec mini${f?.tipo === 'encadenado' ? ' activo' : ''}`} title="Un plano se disuelve en el otro (usa un poco más de cada bruto)" onClick={() => poner({ tipo: 'encadenado' })}>
              Encadenado
            </button>
            <button className={`boton-sec mini${f?.tipo === 'negro' ? ' activo' : ''}`} title="El plano se va a negro y el siguiente sale de negro" onClick={() => poner({ tipo: 'negro' })}>
              A negro
            </button>
          </>
        ) : (
          <button className={`boton-sec mini${f ? ' activo' : ''}`} onClick={() => poner({ tipo: 'negro' })}>
            {lado === 'entra' ? 'Desde negro' : 'A negro'}
          </button>
        )}
      </div>
      {f && (
        <>
          <label className="campo">
            <span>Duración</span>
            <input
              type="range"
              min={FUNDIDO_MIN}
              max={FUNDIDO_MAX}
              step={0.1}
              value={dur}
              onChange={(e) => setDur(Number(e.target.value))}
              onPointerUp={() => dur !== f.dur && poner({ dur })}
              onKeyUp={() => dur !== f.dur && poner({ dur })}
              onDoubleClick={() => poner({ dur: FUNDIDO_DEF })}
            />
            <span className="valor">{coma(dur)} s</span>
          </label>
          <label className="casilla">
            <input type="checkbox" checked={!!f.audio} onChange={(e) => poner({ audio: e.target.checked })} /> También la voz enlazada
          </label>
        </>
      )}
    </div>
  );
}

export function EditorFundido({ clip }: { clip: Clip }) {
  return (
    <>
      <h4>Fundido</h4>
      <Lado clip={clip} lado="entra" />
      <Lado clip={clip} lado="sale" />
      <p className="ayuda">En la línea de tiempo sale una marca en el corte; pasa el ratón por encima para quitarlo.</p>
    </>
  );
}
