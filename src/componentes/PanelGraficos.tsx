// Pestaña Gráficos: las plantillas de motion graphics con su animación en bucle; al pulsar una
// se pone en el cabezal. «Gráficos con IA»: tu Claude lee lo que se dice y los coloca.
import { useEffect, useState } from 'react';
import { anadirGrafico, graficosConIA } from '../acciones';
import { cambiar, reloj, useIa } from '../estado';
import { RECOMENDADAS, useFuentesMac } from './EditorBloque';
import type { Clip, TipoGrafico } from '../tipos';
import { GraficoEnPantalla, TIPOS_GRAFICO } from './Graficos';

const ANCHO = 150;

function Muestra({ tipo }: { tipo: TipoGrafico }) {
  const def = TIPOS_GRAFICO[tipo];
  const [t, setT] = useState(0);
  useEffect(() => {
    let vivo = true;
    const t0 = performance.now();
    let ultimo = 0;
    const paso = (ahora: number) => {
      if (!vivo) return;
      requestAnimationFrame(paso);
      // Quietas mientras reproduces (que no le quiten fluidez a la vista previa) y a 30 fps.
      if (reloj.get().reproduciendo || ahora - ultimo < 33) return;
      ultimo = ahora;
      setT(((ahora - t0) / 1000) % (def.dur + 0.6));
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

const COLORES_GRAFICO = ['#FFFFFF', '#0F0F0F', '#F2E14C', '#FF6A00', '#1E78FF', '#3DF0F5', '#22C55E', '#E0284B'];

function Colores({ valor, poner, defecto }: { valor?: string; poner: (c: string | undefined) => void; defecto: string }) {
  return (
    <div className="chips">
      {COLORES_GRAFICO.map((c) => (
        <button key={c} className={`chip-color${(valor || defecto).toLowerCase() === c.toLowerCase() ? ' activo' : ''}`} style={{ background: c }} title={c} onClick={() => poner(c)} />
      ))}
      <input type="color" value={valor || defecto} onChange={(e) => poner(e.target.value)} title="Otro color" />
      {valor && (
        <button className="boton-enlace" onClick={() => poner(undefined)}>
          El suyo
        </button>
      )}
    </div>
  );
}

/** Editor de un gráfico (pestaña Texto): datos, letra, colores, duración y sitio. */
export function EditorGrafico({ c, editar }: { c: Clip; editar: (cambios: Partial<NonNullable<Clip['grafico']>>) => void }) {
  const g = c.grafico!;
  const def = TIPOS_GRAFICO[g.tipo];
  const fuentesMac = useFuentesMac();
  const textoOscuro = g.tipo === 'comentario';
  const conFondo = g.tipo === 'grafica' || g.tipo === 'comentario';
  const conAcento = g.tipo === 'grafica' || g.tipo === 'titular' || g.tipo === 'etiqueta';
  const moverClip = (cambios: Partial<Clip>) => cambiar((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ...cambios } : x)) }));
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

      <h4 className="seccion-editor">Letra y color</h4>
      <select value={g.fuente || ''} onChange={(e) => editar({ fuente: e.target.value || undefined })}>
        <option value="">La suya</option>
        <optgroup label="Recomendadas">
          {RECOMENDADAS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </optgroup>
        {fuentesMac.length > 0 && (
          <optgroup label="Todas las del Mac">
            {fuentesMac.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <span className="etiqueta-mini">Texto</span>
      <Colores valor={g.color} defecto={textoOscuro ? '#0F0F0F' : '#FFFFFF'} poner={(color) => editar({ color })} />
      {conAcento && (
        <>
          <span className="etiqueta-mini">{g.tipo === 'titular' ? 'Palabra destacada' : g.tipo === 'grafica' ? 'Último punto' : 'Destellos'}</span>
          <Colores valor={g.acento} defecto={g.tipo === 'etiqueta' ? '#FFFFFF' : '#F2E14C'} poner={(acento) => editar({ acento })} />
        </>
      )}
      {conFondo && (
        <>
          <span className="etiqueta-mini">Fondo</span>
          <Colores valor={g.fondo} defecto={g.tipo === 'grafica' ? '#1F2BD9' : '#FFFFFF'} poner={(fondo) => editar({ fondo })} />
        </>
      )}

      <h4 className="seccion-editor">Duración y sitio</h4>
      <label className="campo">
        <span>Duración</span>
        <input type="range" min={0.5} max={10} step={0.1} value={c.dur} onChange={(e) => moverClip({ dur: Number(e.target.value) })} />
        <span className="valor">{c.dur.toFixed(1)} s</span>
      </label>
      <label className="campo">
        <span>Tamaño</span>
        <input type="range" min={0.3} max={2.5} step={0.05} value={g.escala ?? 1} onChange={(e) => editar({ escala: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.escala ?? 1) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Altura</span>
        <input type="range" min={0.03} max={0.97} step={0.01} value={g.y ?? def.y} onChange={(e) => editar({ y: Number(e.target.value) })} />
        <span className="valor">{Math.round((g.y ?? def.y) * 100)}%</span>
      </label>
      <label className="campo">
        <span>Horizontal</span>
        <input type="range" min={-0.5} max={0.5} step={0.01} value={c.x ?? 0} onChange={(e) => moverClip({ x: Number(e.target.value) })} />
        <span className="valor">{Math.round((c.x ?? 0) * 100)}</span>
      </label>
      <p className="ayuda">También lo puedes arrastrar en el visor, y estirar el clip en la línea de tiempo.</p>
    </div>
  );
}
