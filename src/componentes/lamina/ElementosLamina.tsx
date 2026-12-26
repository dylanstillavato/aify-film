// Pestaña «Elementos» del editor de diseño: las plantillas de partida y «Mis elementos» (lo que se ha guardado).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PLANTILLAS_LAMINA } from '../../../shared/lamina-plantillas.mjs';
import { cargarElementos, ed, elementos, enOrden, guardarElemento, ponerElemento, ponerNodos } from '../../lamina';
import type { Lamina, Nodo } from '../../tipos';
import { Miniatura } from './Lamina';
import { Ic } from './IconosLamina';

const [ANCHO, ALTO] = [105, 78];
export function ElementosLamina() {
  const l = useSyncExternalStore(ed.suscribir, () => ed.get().l);
  const hay = useSyncExternalStore(ed.suscribir, () => ed.get().sel.length > 0);
  const mios = useSyncExternalStore(elementos.suscribir, elementos.get);
  const [renombra, setRenombra] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  useEffect(() => void cargarElementos(), []);
  const plantillas = useMemo(() => PLANTILLAS_LAMINA.map((p) => ({ ...p, l: enOrden({ v: 1, ancho: l.ancho, alto: l.alto, nodos: [p.crear() as Nodo] }) })), [l.ancho, l.alto]);
  return (
    <div className="lm-elementos">
      <h5>Plantillas</h5>
      <div className="lm-rejilla">
        {plantillas.map((p) => (
          <button key={p.id} className="lm-elemento" title={p.ayuda} onClick={() => ponerNodos([p.crear() as Nodo], p.sitio)}>
            <Miniatura l={p.l as Lamina} ancho={ANCHO} alto={ALTO} />
            <span>{p.nombre}</span>
          </button>
        ))}
      </div>
      <h5>Mis elementos</h5>
      <button className="lm-boton ancho" disabled={!hay} title="Guarda una copia de lo elegido para volver a ponerla en cualquier diseño" onClick={() => void guardarElemento()}>
        <Ic n="guardar" t={14} /> Guardar lo elegido
      </button>
      {mios && mios.length > 0 && (
        <div className="lm-rejilla">
          {mios.map((e) => (
            <div key={e.id} className="lm-elemento">
              <button title={`Poner «${e.nombre}»`} onClick={() => void ponerElemento(e)}>
                <Miniatura l={{ v: 1, ancho: e.ancho, alto: e.alto, nodos: e.nodos }} ancho={ANCHO} alto={ALTO} />
              </button>
              {renombra === e.id ? (
                <input
                  autoFocus
                  defaultValue={e.nombre}
                  onFocus={(ev) => ev.target.select()}
                  onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
                  onBlur={async (ev) => {
                    const x = ev.target.value.trim();
                    setRenombra(null);
                    if (x && x !== e.nombre) await window.filmDiseno.renombrarElemento(e.id, x).then(cargarElementos, () => {});
                  }}
                />
              ) : (
                <span onDoubleClick={() => setRenombra(e.id)} title="Doble clic para cambiarle el nombre">
                  {e.nombre}
                </span>
              )}
              <button
                className={`lm-quitar${borrar === e.id ? ' seguro' : ''}`}
                title={borrar === e.id ? 'Pulsa otra vez para borrarlo' : 'Borrar'}
                onBlur={() => setBorrar(null)}
                onClick={async () => {
                  if (borrar !== e.id) return setBorrar(e.id);
                  setBorrar(null);
                  await window.filmDiseno.borrarElemento(e.id).then(cargarElementos, () => {});
                }}
              >
                {borrar === e.id ? 'Borrar' : <Ic n="papelera" t={13} />}
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="lm-ayuda">Son copias sueltas: si cambias un elemento guardado o una de sus copias, las demás no cambian.</p>
    </div>
  );
}
