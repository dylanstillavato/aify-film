// Estilos de subtítulos (abajo del todo en Plantillas): una lista sencilla, sin vista previa.
// Se ponen en el clip o tramo elegido o, con la casilla marcada, en todo el vídeo.
import { useEffect, useState } from 'react';
import { subtitulosConEstilo } from '../acciones';
import { useEstado, useIa } from '../estado';
import type { Plantilla } from '../tipos';
import { cargarPlantillas } from './PanelPlantilla';

const forma = (pl: Plantilla) =>
  pl.subtitulos.bloques
    ? 'bloques grandes'
    : pl.subtitulos.modo === 'palabra'
      ? 'palabra a palabra'
      : pl.subtitulos.modo === 'frase'
        ? 'por frase'
        : `de ${pl.subtitulos.palabras} en ${pl.subtitulos.palabras}`;

export function GaleriaSubtitulos() {
  const proyecto = useEstado((e) => e.proyecto);
  const seleccion = useEstado((e) => e.seleccion);
  const { pensando, error } = useIa();
  const [lista, setLista] = useState<Plantilla[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const hay = seleccion.length > 0;
  const [todo, setTodo] = useState(!hay);
  // Sin nada elegido, siempre en todo el vídeo; al elegir algo, por defecto solo en eso.
  useEffect(() => setTodo(!hay), [hay]);
  useEffect(() => {
    cargarPlantillas().then((x) => setLista(x.plantillas));
  }, []);
  if (!lista.length) return null;
  const enTodo = todo || !hay;
  const subSel = proyecto.clips.find((c) => seleccion.includes(c.id) && !c.medio && !c.grafico && (c.texto || c.diseno));
  const actual = (!enTodo && subSel?.estilo) || proyecto.estilos.subtitulo;
  const esActual = (pl: Plantilla) => !!actual.bloques === !!pl.subtitulos.bloques && actual.fuente === pl.subtitulos.fuente && actual.tamano === pl.subtitulos.tamano && actual.color === pl.subtitulos.color;
  // Primero los estilos sueltos (palabra a palabra…), luego los de las plantillas.
  const orden = [...lista.filter((p) => p.tipo === 'estilo'), ...lista.filter((p) => p.tipo !== 'estilo')];
  return (
    <div className="galeria-subtitulos">
      <h4>
        Estilos de subtítulos
        {pensando && <span className="tenue mini"> · tu Claude lo está proponiendo…</span>}
      </h4>
      <label className="interruptor">
        <input type="checkbox" checked={enTodo} disabled={!hay} onChange={(e) => setTodo(e.target.checked)} />
        En todo el vídeo{hay ? ' (si no, solo en lo seleccionado)' : ''}
      </label>
      <div className="lista-plantillas">
        {orden.map((pl) => (
          <button
            key={pl.id}
            className={`plantilla${esActual(pl) ? ' activa' : ''}`}
            title={enTodo ? `Poner «${pl.nombre}» en todo el vídeo` : `Poner «${pl.nombre}» en lo seleccionado`}
            onClick={async () => {
              setAviso(null);
              const r: any = await subtitulosConEstilo(pl, enTodo);
              if (r && r.ok === false && r.motivo) setAviso(r.motivo);
              else if (r?.clips) setAviso(`Tu Claude ha propuesto ${r.deLaIA} de ${r.clips} clips; el resto, automático.`);
            }}
          >
            <span className="muestra" style={{ color: pl.subtitulos.color, background: pl.subtitulos.caja?.color || '#222', fontFamily: pl.subtitulos.fuente }}>
              Aa
            </span>
            <span>
              <b>{pl.nombre}</b>
              <br />
              <span className="tenue mini">{forma(pl)}</span>
            </span>
          </button>
        ))}
      </div>
      {(aviso || error) && <p className="ayuda">{aviso || error}</p>}
    </div>
  );
}
