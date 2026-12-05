// Efectos de un clic: tarjetas para ponerlos y la ventana para elegir qué imágenes o vídeos salen.
import { useState } from 'react';
import { anadirGrafico } from '../acciones';
import { almacen, useMedios } from '../estado';
import type { TipoGrafico } from '../tipos';
import { MEDIOS_EFECTO } from './Efectos';

const LISTA: { tipo: TipoGrafico; nombre: string; ayuda: string }[] = [
  { tipo: 'flash', nombre: 'Flash', ayuda: 'Fogonazo blanco' },
  { tipo: 'flashpersona', nombre: 'Flash en la persona', ayuda: 'Fogonazo blanco solo sobre la persona' },
  { tipo: 'destello', nombre: 'Destello de luz', ayuda: 'Luz cálida que cruza' },
  { tipo: 'muro', nombre: 'Muro detrás', ayuda: '6 imágenes o vídeos detrás de la persona' },
  { tipo: 'orbita', nombre: 'Órbita', ayuda: '5 tarjetas girando alrededor' },
  { tipo: 'tarjeta', nombre: 'Tarjeta', ayuda: 'Una imagen o vídeo que entra' },
  { tipo: 'sello', nombre: 'Sello de logo', ayuda: 'Círculo con tu logo' },
];

export function EfectosGraficos() {
  const [eligiendo, setEligiendo] = useState<TipoGrafico | null>(null);
  return (
    <>
      <h4>Efectos</h4>
      <p className="ayuda">Un clic y se pone en el cabezal. Los que llevan imágenes te dejan elegir cuáles.</p>
      <div className="rejilla-efectos">
        {LISTA.map((e) => (
          <button key={e.tipo} className="boton" onClick={() => (MEDIOS_EFECTO[e.tipo] ? setEligiendo(e.tipo) : anadirGrafico(e.tipo))}>
            <b>{e.nombre}</b>
            <span>{e.ayuda}</span>
          </button>
        ))}
      </div>
      {eligiendo && <ElegirMedios tipo={eligiendo} cerrar={() => setEligiendo(null)} />}
    </>
  );
}

function ElegirMedios({ tipo, cerrar }: { tipo: TipoGrafico; cerrar: () => void }) {
  const n = MEDIOS_EFECTO[tipo] || 1;
  const proyecto = almacen.get().proyecto;
  const estados = useMedios();
  const lista = Object.entries(proyecto.medios).filter(([, m]) => m.tipo === 'video' || m.tipo === 'imagen');
  const [sel, setSel] = useState<string[]>([]);
  const nombre = LISTA.find((x) => x.tipo === tipo)?.nombre;
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : n === 1 ? [id] : s.length >= n ? s : [...s, id]));
  const poner = () => {
    anadirGrafico(tipo, undefined, { medios: sel.join(','), tipos: sel.map((id) => (proyecto.medios[id].tipo === 'imagen' ? 'i' : 'v')).join(',') });
    cerrar();
  };
  return (
    <div className="modal-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="modal modal-ancho">
        <h3>{nombre}</h3>
        <p className="ayuda">
          {n === 1 ? 'Elige la imagen o el vídeo.' : `Elige hasta ${n} imágenes o vídeos, en el orden en que quieres que salgan (si eliges menos, se repiten).`} Para usar otros, impórtalos antes en Medios.
        </p>
        <div className="elegir-medios">
          {lista.map(([id, m]) => {
            const url = estados[id]?.urlProxy;
            const i = sel.indexOf(id);
            return (
              <button key={id} className={i >= 0 ? 'activo' : ''} onClick={() => alternar(id)} title={m.nombre}>
                {url ? m.tipo === 'imagen' ? <img src={url} alt="" /> : <video src={`${url}#t=${Math.min(1, m.duracion / 3)}`} muted preload="metadata" /> : null}
                {i >= 0 && <span className="numero">{i + 1}</span>}
                <span className="nombre">{m.nombre}</span>
              </button>
            );
          })}
          {!lista.length && <p className="ayuda">No hay imágenes ni vídeos en el proyecto.</p>}
        </div>
        <div className="modal-botones">
          <button className="boton-enlace" onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton" disabled={!sel.length} onClick={poner}>
            Poner efecto{sel.length ? ` (${sel.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
