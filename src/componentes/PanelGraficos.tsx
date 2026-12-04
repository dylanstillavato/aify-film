// Pestaña Gráficos: las plantillas de motion graphics con su animación en bucle; al pulsar una
// se pone en el cabezal. «Gráficos con IA»: tu Claude lee lo que se dice y los coloca.
import { useEffect, useState } from 'react';
import { anadirGrafico, graficosConIA } from '../acciones';
import { useIa } from '../estado';
import type { Clip, TipoGrafico } from '../tipos';
import { GraficoEnPantalla, TIPOS_GRAFICO } from './Graficos';

const ANCHO = 150;

function Muestra({ tipo }: { tipo: TipoGrafico }) {
  const def = TIPOS_GRAFICO[tipo];
  const [t, setT] = useState(0);
  useEffect(() => {
    let vivo = true;
    const t0 = performance.now();
    const paso = () => {
      if (!vivo) return;
      setT((((performance.now() - t0) / 1000) % (def.dur + 0.6)));
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
    return () => {
      vivo = false;
    };
  }, [def.dur]);
  const c: Clip = { id: 'muestra', medio: '', pista: 'g', start: 0, in: 0, dur: def.dur, grafico: { tipo, datos: def.datos, y: 0.5 } };
  return (
    <div className="muestra-grafico" style={{ width: ANCHO, height: (ANCHO * 16) / 9 }}>
      {t < def.dur && <GraficoEnPantalla c={c} local={t} ancho={ANCHO} />}
    </div>
  );
}

export function PanelGraficos() {
  const ia = useIa();
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <div className="panel-graficos">
      <button
        className="boton"
        disabled={ia.pensando}
        title="Tu Claude lee lo que se dice y pone cifras, contadores, gráficas, etiquetas y titulares donde ayudan"
        onClick={async () => {
          setAviso(null);
          const r = await graficosConIA();
          setAviso(r.ok ? (r.puestos ? `Puestos ${r.puestos} gráficos en la pista «Gráficos». ⌘Z para quitarlos.` : 'Tu Claude no ha visto sitio para ningún gráfico.') : r.motivo || 'No se pudo.');
        }}
      >
        {ia.pensando ? 'Tu Claude está mirando…' : 'Gráficos con IA'}
      </button>
      {aviso && <p className="ayuda">{aviso}</p>}
      <p className="ayuda">Pulsa uno para ponerlo en el cabezal. Luego lo editas en la pestaña Texto y lo arrastras en el visor.</p>
      <div className="rejilla-graficos">
        {(Object.keys(TIPOS_GRAFICO) as TipoGrafico[]).map((tipo) => (
          <button key={tipo} className="tarjeta-grafico" onClick={() => anadirGrafico(tipo)} title={`Poner «${TIPOS_GRAFICO[tipo].nombre}» en el cabezal`}>
            <Muestra tipo={tipo} />
            <span>{TIPOS_GRAFICO[tipo].nombre}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Editor de un gráfico (pestaña Texto). */
export function EditorGrafico({ c, editar }: { c: Clip; editar: (cambios: Partial<NonNullable<Clip['grafico']>>) => void }) {
  const g = c.grafico!;
  const def = TIPOS_GRAFICO[g.tipo];
  return (
    <div className="editor-grafico">
      <h4 className="seccion-editor">{def.nombre}</h4>
      {def.campos.map(([k, n]) => (
        <label key={k} className="campo campo-texto">
          <span>{n}</span>
          {k === 'texto' && g.tipo === 'comentario' ? (
            <textarea rows={3} value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          ) : (
            <input value={g.datos[k] ?? ''} onChange={(e) => editar({ datos: { [k]: e.target.value } })} />
          )}
        </label>
      ))}
      <h4 className="seccion-editor">Posición</h4>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.4} max={2} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.05} max={0.95} step={0.01} value={g.y ?? def.y} onChange={(e) => editar({ y: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.y ?? def.y) * 100)}%</span>
      </label>
      <p className="ayuda">También puedes arrastrarlo en el visor. La duración se cambia estirando el clip en la línea de tiempo.</p>
    </div>
  );
}
